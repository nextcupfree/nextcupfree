// Byte helpers without `Buffer`, so the services run in a browser too (`src/browser.ts`).

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const utf8 = (text: string): Uint8Array => encoder.encode(text);
export const fromUtf8 = (bytes: Uint8Array): string => decoder.decode(bytes);

export function concatBytes(chunks: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(chunks.reduce((size, c) => size + c.length, 0));
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

/** Base64url without padding; a string is encoded as UTF-8. */
export function toBase64Url(value: Uint8Array | string): string {
  let binary = "";
  for (const b of typeof value === "string" ? utf8(value) : value) binary += String.fromCharCode(b);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

/** UTF-8 text of a base64url value; an empty string when it is not base64url. */
export function textFromBase64Url(value: string): string {
  try {
    return fromUtf8(Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0)));
  } catch {
    return "";
  }
}
