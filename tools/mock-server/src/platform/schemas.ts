// JSON Schema checks with ajv. Imported as `#schemas`; browsers get `schemas.browser.ts`.
import { Ajv } from "ajv";
import { Ajv2020 } from "ajv/dist/2020.js";
import addFormatsModule from "ajv-formats";
import type { SchemaObject, Spec, Validate } from "./contract.ts";

// ajv-formats is CommonJS; its default export shape differs between loaders.
const addFormats = ((addFormatsModule as unknown as { default?: unknown }).default ?? addFormatsModule) as (ajv: Ajv) => Ajv;

export type SchemaChecks = {
  /** Checks a request body. */
  body: (schema: SchemaObject) => Validate;
  /** Checks `{ v }` of a path or query parameter and converts `v` to the schema's type in place. */
  param: (schema: SchemaObject) => Validate;
  /** Checks `#/components/schemas/<name>`. */
  component: (name: string) => Validate;
};

export function schemaChecks(spec: Spec): SchemaChecks {
  const ajv = addFormats(new Ajv({ strict: false, validateSchema: false, allErrors: false }));
  ajv.addSchema(spec as unknown as SchemaObject, "openapi");
  const coercing = addFormats(new Ajv({ strict: false, validateSchema: false, coerceTypes: true }));
  coercing.addSchema(spec as unknown as SchemaObject, "openapi");
  const rewrite = (schema: SchemaObject): SchemaObject =>
    JSON.parse(JSON.stringify(schema).replaceAll('"#/components/', '"openapi#/components/')) as SchemaObject;
  return {
    body: (schema) => ajv.compile(rewrite(schema)),
    param: (schema) => coercing.compile({ type: "object", properties: { v: rewrite(schema) } }),
    component: (name) => ajv.compile({ $ref: `openapi#/components/schemas/${name}` }),
  };
}

/** Draft 2020-12 compiler for attrs schemas registered by businesses. */
export function attrsCompiler(): (schema: SchemaObject) => Validate {
  const ajv = addFormats(new Ajv2020({ strict: false, allErrors: false }) as unknown as Ajv);
  return (schema) => ajv.compile(schema);
}
