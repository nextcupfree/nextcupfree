// Cookie parsing and Set-Cookie building for the device and staff cookies.

export const deviceCookie = "ncf_device";
export const staffCookie = "ncf_staff";
/** Binds a Social sign-in state to the browser that started it (10 minutes, API paths only). */
export const socialCookie = "ncf_social";
const socialMaxAge = 600;

const deviceMaxAge = 400 * 24 * 3600;
/** A staff session lasts 30 days from sign-in and is not extended by use (protocol `staffSession`). */
export const staffSessionMaxAge = 30 * 24 * 3600;

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (header ?? "").split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    out[part.slice(0, eq).trim()] = decodeURIComponent(part.slice(eq + 1).trim());
  }
  return out;
}

export function setCookie(name: string, value: string, secure: boolean): string {
  const seconds = name === deviceCookie ? deviceMaxAge : name === staffCookie ? staffSessionMaxAge : undefined;
  const maxAge = seconds === undefined ? "" : `; Max-Age=${seconds}`;
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax${maxAge}${secure ? "; Secure" : ""}`;
}

export function clearCookie(name: string, secure: boolean): string {
  return `${name}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? "; Secure" : ""}`;
}

export function setSocialCookie(value: string, secure: boolean): string {
  return `${socialCookie}=${encodeURIComponent(value)}; Path=/api/v1/; HttpOnly; SameSite=Lax; Max-Age=${socialMaxAge}${secure ? "; Secure" : ""}`;
}

export function clearSocialCookie(secure: boolean): string {
  return `${socialCookie}=; Path=/api/v1/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? "; Secure" : ""}`;
}
