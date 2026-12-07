// Points `<link rel="manifest">` at a per-install manifest whose start_url carries the Install link token (ADR-0008).

export const manifestLinkId = "ncf-manifest";

export function setManifestHref(href: string, doc: Document = document): void {
  const link = doc.getElementById(manifestLinkId);
  if (link instanceof HTMLLinkElement) link.href = href;
}
