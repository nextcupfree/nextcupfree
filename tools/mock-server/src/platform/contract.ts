// Loads the protocol contract (openapi.yaml) and builds routes and validators from it.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { Ajv, type ErrorObject, type ValidateFunction } from "ajv";
import { Ajv2020 } from "ajv/dist/2020.js";
import addFormatsModule from "ajv-formats";
import { parse } from "yaml";
import type { operations } from "../generated/schema.ts";
import { Failure, invalid } from "./errors.ts";
import { logger } from "./log.ts";

const log = logger("contract");

export type OperationId = keyof operations;

type SchemaObject = Record<string, unknown>;
type ParamSpec = { name: string; in: "path" | "query" | "header" | "cookie"; required?: boolean; schema?: SchemaObject; $ref?: string };
type OperationSpec = {
  operationId: OperationId;
  parameters?: ParamSpec[];
  requestBody?: { required?: boolean; content?: Record<string, { schema?: SchemaObject }> };
  "x-test-only"?: boolean;
  "x-read-only"?: boolean;
};
type Spec = {
  info: { version: string };
  paths: Record<string, Record<string, OperationSpec>>;
  components: { parameters: Record<string, ParamSpec>; schemas: Record<string, SchemaObject> };
};

export type Route = {
  method: string;
  path: string;
  regex: RegExp;
  paramNames: string[];
  operationId: OperationId;
  testOnly: boolean;
  /** Mutation that needs no Idempotency-Key handling (WebAuthn option endpoints). */
  readOnly: boolean;
  validateBody: ValidateFunction | undefined;
  /** Whether the request body must be present (`requestBody.required`). */
  bodyRequired: boolean;
  /** Non-JSON media types of the body (image uploads): read as raw bytes, checked by the handler. */
  rawTypes: string[];
  params: Array<{ name: string; in: string; required: boolean; validate: ValidateFunction }>;
};

// ajv-formats is CommonJS; its default export shape differs between loaders.
const addFormats = ((addFormatsModule as unknown as { default?: unknown }).default ?? addFormatsModule) as (ajv: Ajv) => Ajv;

/** Converts an ajv error into a dotted field path. */
export function fieldOf(err: ErrorObject | undefined, prefix = ""): string {
  if (!err) return prefix || "body";
  const parts = err.instancePath.split("/").filter(Boolean);
  const params = err.params as { missingProperty?: string; additionalProperty?: string };
  if (err.keyword === "required" && params.missingProperty) parts.push(params.missingProperty);
  if (err.keyword === "additionalProperties" && params.additionalProperty) parts.push(params.additionalProperty);
  const path = parts.join(".");
  if (prefix && path) return `${prefix}.${path}`;
  return prefix || path || "body";
}

export class Contract {
  readonly version: string;
  readonly routes: Route[];
  private readonly ajv: Ajv;
  private readonly schemaCache = new Map<string, ValidateFunction>();

  constructor(spec: Spec) {
    this.version = spec.info.version;
    this.ajv = addFormats(new Ajv({ strict: false, validateSchema: false, allErrors: false }));
    this.ajv.addSchema(spec as unknown as SchemaObject, "openapi");
    const coercing = addFormats(new Ajv({ strict: false, validateSchema: false, coerceTypes: true }));
    coercing.addSchema(spec as unknown as SchemaObject, "openapi");

    const resolveParam = (p: ParamSpec): ParamSpec => {
      if (!p.$ref) return p;
      const name = p.$ref.split("/").pop() ?? "";
      const found = spec.components.parameters[name];
      if (!found) throw new Error(`unknown parameter ${p.$ref}`);
      return found;
    };
    const rewrite = (schema: SchemaObject | undefined): SchemaObject =>
      JSON.parse(JSON.stringify(schema ?? {}).replaceAll('"#/components/', '"openapi#/components/')) as SchemaObject;

    this.routes = [];
    for (const [path, item] of Object.entries(spec.paths)) {
      for (const [method, op] of Object.entries(item)) {
        if (!["get", "post", "put", "patch", "delete"].includes(method)) continue;
        const paramNames: string[] = [];
        const pattern = path.replace(/[.]/g, "\\.").replace(/\{(\w+)\}/g, (_m, name: string) => {
          paramNames.push(name);
          return "([^/]+)";
        });
        const bodySchema = op.requestBody?.content?.["application/json"]?.schema;
        const rawTypes = Object.keys(op.requestBody?.content ?? {}).filter((t) => t !== "application/json");
        const params = (op.parameters ?? []).map(resolveParam).filter((p) => p.in === "path" || p.in === "query");
        this.routes.push({
          method: method.toUpperCase(),
          path,
          regex: new RegExp(`^${pattern}$`),
          paramNames,
          operationId: op.operationId,
          testOnly: op["x-test-only"] === true,
          readOnly: op["x-read-only"] === true,
          validateBody: bodySchema ? this.ajv.compile(rewrite(bodySchema)) : undefined,
          bodyRequired: op.requestBody?.required === true,
          rawTypes,
          params: params.map((p) => ({
            name: p.name,
            in: p.in,
            required: p.required === true,
            validate: coercing.compile({ type: "object", properties: { v: rewrite(p.schema) } }),
          })),
        });
      }
    }
    log.info("contract loaded", { version: this.version, operations: this.routes.length });
  }

  static load(): Contract {
    const require = createRequire(import.meta.url);
    const file = require.resolve("@nextcupfree/protocol/openapi.yaml");
    return new Contract(parse(readFileSync(file, "utf8")) as Spec);
  }

  match(method: string, path: string): { route: Route; params: Record<string, string> } | undefined {
    for (const route of this.routes) {
      if (route.method !== method) continue;
      const m = route.regex.exec(path);
      if (!m) continue;
      const params: Record<string, string> = {};
      route.paramNames.forEach((name, i) => {
        params[name] = decodeURIComponent(m[i + 1] ?? "");
      });
      return { route, params };
    }
    return undefined;
  }

  /** Validates a value against `#/components/schemas/<name>`; throws VALIDATION_FAILED. */
  validate(name: string, value: unknown, prefix = ""): void {
    let fn = this.schemaCache.get(name);
    if (!fn) {
      fn = this.ajv.compile({ $ref: `openapi#/components/schemas/${name}` });
      this.schemaCache.set(name, fn);
    }
    if (!fn(value)) throw invalidFrom(fn.errors?.[0], prefix);
  }
}

export function invalidFrom(err: ErrorObject | undefined, prefix = ""): Failure {
  const field = fieldOf(err, prefix);
  return invalid(field, `${field}: ${err?.message ?? "invalid"}`);
}

/** Draft 2020-12 validator for attrs schemas registered by businesses. */
export function createAttrsAjv(): Ajv2020 {
  return addFormats(new Ajv2020({ strict: false, allErrors: false }) as unknown as Ajv) as unknown as Ajv2020;
}
