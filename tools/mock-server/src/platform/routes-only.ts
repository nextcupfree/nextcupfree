// Cuts the contract down to what routing needs: the in-browser mock checks no JSON Schemas,
// because `ajv` compiles them with `new Function`, which the apps' CSP forbids.
import type { ParamSpec, SchemaObject, Spec } from "./contract.ts";

function resolve<T>(spec: Spec, node: T): T {
  let cur = node as T & { $ref?: string };
  while (cur.$ref) {
    const [, , group = "", name = ""] = cur.$ref.split("/");
    const found = (spec.components as Record<string, Record<string, unknown>>)[group]?.[name];
    if (!found) throw new Error(`unknown reference ${cur.$ref}`);
    cur = found as typeof cur;
  }
  return cur;
}

export function routesOnly(spec: Spec): Spec {
  const paths: Spec["paths"] = {};
  for (const [path, item] of Object.entries(spec.paths)) {
    const operations: Spec["paths"][string] = {};
    for (const [method, op] of Object.entries(item)) {
      if (!op.operationId) continue;
      const parameters = (op.parameters ?? [])
        .map((p) => resolve<ParamSpec>(spec, p))
        .filter((p) => p.in === "path" || p.in === "query")
        .map(({ name, in: where, required, schema }): ParamSpec => {
          const type = schema ? resolve<SchemaObject>(spec, schema)["type"] : undefined;
          return { name, in: where, ...(required ? { required } : {}), ...(type !== undefined ? { schema: { type } } : {}) };
        });
      // JSON bodies lose their schema, so the router skips the check; raw media types still route to `readRaw`.
      const types = Object.keys(op.requestBody?.content ?? {});
      operations[method] = {
        operationId: op.operationId,
        ...(parameters.length > 0 ? { parameters } : {}),
        ...(op.requestBody ? { requestBody: { ...(op.requestBody.required ? { required: true } : {}), content: Object.fromEntries(types.map((t) => [t, {}])) } } : {}),
        ...(op["x-test-only"] ? { "x-test-only": true } : {}),
        ...(op["x-read-only"] ? { "x-read-only": true } : {}),
      };
    }
    paths[path] = operations;
  }
  return { info: { version: spec.info.version }, paths, components: { parameters: {}, schemas: {} } };
}

export function routesModule(spec: Spec): string {
  return `// Generated from openapi.yaml by \`pnpm --filter @nextcupfree/mock-server generate\`; do not edit.\nexport const routesSpec: unknown = ${JSON.stringify(routesOnly(spec), null, 1)};\n`;
}
