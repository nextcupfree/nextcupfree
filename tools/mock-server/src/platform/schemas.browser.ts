// `#schemas` for the in-browser mock: no JSON Schema checks (see `routes-only.ts`), only the conversion
// of query parameters. The requests come from our own apps; the services still enforce every invariant.
import type { SchemaObject, Spec, Validate } from "./contract.ts";
import type { SchemaChecks } from "./schemas.ts";

const accept: Validate = () => true;

export function schemaChecks(_spec: Spec): SchemaChecks {
  return {
    body: () => accept,
    param: (schema) => (holder) => {
      const h = holder as { v: unknown };
      if (schema["type"] === "integer" || schema["type"] === "number") h.v = Number(h.v);
      if (schema["type"] === "boolean") h.v = h.v === "true";
      return !Number.isNaN(h.v);
    },
    component: () => accept,
  };
}

export function attrsCompiler(): (schema: SchemaObject) => Validate {
  return () => accept;
}
