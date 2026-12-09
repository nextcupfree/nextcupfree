// JSON Merge Patch (RFC 7396) helpers shared by saved reports and attrs editors.

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function sameJson(a: unknown, b: unknown): boolean {
  if (isPlainObject(a) && isPlainObject(b)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    return [...keys].every((k) => sameJson(a[k], b[k]));
  }
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => sameJson(x, b[i]));
  return a === b;
}

/**
 * The JSON Merge Patch (RFC 7396) that turns `previous` into `next`: removed keys become `null`,
 * nested objects are patched key by key, arrays and other values are replaced, unchanged keys are left out.
 */
export function mergePatchFor(previous: unknown, next: unknown): unknown {
  if (!isPlainObject(next) || !isPlainObject(previous)) return next;
  const patch: Record<string, unknown> = {};
  for (const key of Object.keys(previous)) if (!(key in next)) patch[key] = null;
  for (const [key, value] of Object.entries(next)) {
    if (!sameJson(previous[key], value)) patch[key] = mergePatchFor(previous[key], value);
  }
  return patch;
}
