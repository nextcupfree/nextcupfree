// Mirrors apps/client/src/features/recovery/webauthn.ts; keep behavior in sync.
// WebAuthn JSON ⇄ browser objects. Uses the native JSON helpers where available
// (`parseCreationOptionsFromJSON`, `toJSON`) and a manual base64url fallback elsewhere (older Safari).

type Json = Record<string, unknown>;

export function base64UrlToBuffer(value: string): ArrayBuffer {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (value.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

export function bufferToBase64Url(buffer: ArrayBuffer | ArrayBufferView): string {
  const bytes = buffer instanceof ArrayBuffer ? new Uint8Array(buffer) : new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

type Descriptor = { id: string; type: string; transports?: string[] };

function descriptors(list: unknown): PublicKeyCredentialDescriptor[] | undefined {
  if (!Array.isArray(list)) return undefined;
  return (list as Descriptor[]).map((d) => ({ ...d, id: base64UrlToBuffer(d.id), type: "public-key", transports: d.transports as AuthenticatorTransport[] }));
}

type JsonParsers = {
  parseCreationOptionsFromJSON?: (json: Json) => PublicKeyCredentialCreationOptions;
  parseRequestOptionsFromJSON?: (json: Json) => PublicKeyCredentialRequestOptions;
};

function parsers(scope: typeof globalThis): JsonParsers {
  return ((scope as unknown as { PublicKeyCredential?: JsonParsers }).PublicKeyCredential ?? {});
}

/** `PublicKeyCredentialCreationOptionsJSON` (server) → options for `navigator.credentials.create`. */
export function toCreationOptions(json: Json, scope: typeof globalThis = globalThis): PublicKeyCredentialCreationOptions {
  const native = parsers(scope).parseCreationOptionsFromJSON;
  if (native) return native(json);
  const user = json["user"] as Json;
  const options = {
    ...json,
    challenge: base64UrlToBuffer(json["challenge"] as string),
    user: { ...user, id: base64UrlToBuffer(user["id"] as string) },
  } as unknown as PublicKeyCredentialCreationOptions;
  const exclude = descriptors(json["excludeCredentials"]);
  if (exclude) options.excludeCredentials = exclude;
  return options;
}

/** `PublicKeyCredentialRequestOptionsJSON` (server) → options for `navigator.credentials.get`. */
export function toRequestOptions(json: Json, scope: typeof globalThis = globalThis): PublicKeyCredentialRequestOptions {
  const native = parsers(scope).parseRequestOptionsFromJSON;
  if (native) return native(json);
  const options = { ...json, challenge: base64UrlToBuffer(json["challenge"] as string) } as unknown as PublicKeyCredentialRequestOptions;
  const allow = descriptors(json["allowCredentials"]);
  if (allow) options.allowCredentials = allow;
  return options;
}

type CredentialLike = {
  id: string;
  rawId: ArrayBuffer;
  type: string;
  authenticatorAttachment?: string | null;
  response: Record<string, unknown> & { clientDataJSON: ArrayBuffer; getTransports?: () => string[] };
  getClientExtensionResults?: () => unknown;
  toJSON?: () => Json;
};

const binaryResponseFields = ["clientDataJSON", "attestationObject", "authenticatorData", "signature", "userHandle"] as const;

/** Credential from `create`/`get` → `RegistrationResponseJSON` / `AuthenticationResponseJSON` for the server. */
export function credentialToJSON(credential: CredentialLike): Json {
  if (typeof credential.toJSON === "function") return credential.toJSON();
  const response: Json = {};
  for (const field of binaryResponseFields) {
    const value = credential.response[field];
    if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) response[field] = bufferToBase64Url(value);
  }
  if (typeof credential.response.getTransports === "function") response["transports"] = credential.response.getTransports();
  return {
    id: credential.id,
    rawId: bufferToBase64Url(credential.rawId),
    type: credential.type,
    response,
    clientExtensionResults: credential.getClientExtensionResults?.() ?? {},
    ...(credential.authenticatorAttachment ? { authenticatorAttachment: credential.authenticatorAttachment } : {}),
  };
}

/** The staff member closed or refused the system passkey sheet: not an error worth showing. */
export function isCancelled(error: unknown): boolean {
  return error instanceof DOMException && (error.name === "NotAllowedError" || error.name === "AbortError");
}
