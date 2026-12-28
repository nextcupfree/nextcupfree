// Loads the protocol contract (openapi.yaml) and builds routes and validators from it.
import type { ErrorObject } from "ajv";
import { schemaChecks, type SchemaChecks } from "#schemas";
import { loadSpec } from "#spec";
import type { operations } from "../generated/schema.ts";
import { Failure, invalid } from "./errors.ts";
import { logger } from "./log.ts";

const log = logger("contract");

export type OperationId = keyof operations;

/** A schema check in ajv's shape: `errors` describe the last failure. */
export type Validate = ((value: unknown) => unknown) & { errors?: ErrorObject[] | null };
export type SchemaObject = Record<string, unknown>;
export type ParamSpec = { name: string; in: "path" | "query" | "header" | "cookie"; required?: boolean; schema?: SchemaObject; $ref?: string };
type OperationSpec = {
  operationId: OperationId;
  parameters?: ParamSpec[];
  requestBody?: { required?: boolean; content?: Record<string, { schema?: SchemaObject }> };
  "x-test-only"?: boolean;
  "x-read-only"?: boolean;
};
export type Spec = {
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
  validateBody: Validate | undefined;
  /** Whether the request body must be present (`requestBody.required`). */
  bodyRequired: boolean;
  /** Non-JSON media types of the body (image uploads): read as raw bytes, checked by the handler. */
  rawTypes: string[];
  params: Array<{ name: string; in: string; required: boolean; validate: Validate }>;
};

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
  private readonly checks: SchemaChecks;
  private readonly schemaCache = new Map<string, Validate>();

  constructor(spec: Spec) {
    this.version = spec.info.version;
    this.checks = schemaChecks(spec);

    const resolveParam = (p: ParamSpec): ParamSpec => {
      if (!p.$ref) return p;
      const name = p.$ref.split("/").pop() ?? "";
      const found = spec.components.parameters[name];
      if (!found) throw new Error(`unknown parameter ${p.$ref}`);
      return found;
    };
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
          validateBody: bodySchema ? this.checks.body(bodySchema) : undefined,
          bodyRequired: op.requestBody?.required === true,
          rawTypes,
          params: params.map((p) => ({
            name: p.name,
            in: p.in,
            required: p.required === true,
            validate: this.checks.param(p.schema ?? {}),
          })),
        });
      }
    }
    log.info("contract loaded", { version: this.version, operations: this.routes.length });
  }

  static load(): Contract {
    return new Contract(loadSpec());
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
      fn = this.checks.component(name);
      this.schemaCache.set(name, fn);
    }
    if (!fn(value)) throw invalidFrom(fn.errors?.[0], prefix);
  }
}

export function invalidFrom(err: ErrorObject | undefined, prefix = ""): Failure {
  const field = fieldOf(err, prefix);
  return invalid(field, `${field}: ${err?.message ?? "invalid"}`);
}
