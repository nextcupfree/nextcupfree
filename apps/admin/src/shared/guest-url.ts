// Register QR link: `<guest app>/q/<code>` (docs/protocol.md, Register code).

export function guestScanUrl(code: string, base: string = __GUEST_APP_URL__): string {
  return `${base.replace(/\/+$/, "")}/q/${encodeURIComponent(code)}`;
}
