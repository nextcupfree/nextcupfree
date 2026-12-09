import { useEffect } from "react";

const serviceTitle = "nextcupfree";

/**
 * While the card is open: the tab title names the business (alone with branding,
 * with the service name without it) and, with a logo, iOS «Add to Home Screen»
 * takes the logo as the icon. Both are restored when the card closes.
 */
export function useBrandedHead(name: string, branded: boolean, logoSrc: string | undefined) {
  useEffect(() => {
    document.title = branded ? name : `${name} — ${serviceTitle}`;
    return () => {
      document.title = serviceTitle;
    };
  }, [name, branded]);

  useEffect(() => {
    if (!logoSrc) return undefined;
    const icon = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
    if (!icon) return undefined;
    const original = icon.getAttribute("href");
    icon.setAttribute("href", logoSrc);
    return () => {
      if (original === null) icon.removeAttribute("href");
      else icon.setAttribute("href", original);
    };
  }, [logoSrc]);
}
