import { useEffect, useMemo, type CSSProperties, type ReactNode } from "react";
import { accentPalette } from "./color.ts";
import "./tokens.css";

export type ColorScheme = "auto" | "light" | "dark";

export type ThemeScopeProps = {
  /** Brand color (e.g. the business's `attrs.public.brandColor`); applied only when it passes the contrast check. */
  accentColor?: string | undefined;
  /** `auto` follows `prefers-color-scheme`. */
  colorScheme?: ColorScheme;
  className?: string;
  children?: ReactNode;
};

/** Root of every app screen: provides the design tokens and the optional brand accent. */
export function ThemeScope({ accentColor, colorScheme = "auto", className, children }: ThemeScopeProps) {
  const palette = useMemo(() => (accentColor ? accentPalette(accentColor) : null), [accentColor]);

  useEffect(() => {
    if (import.meta.env.DEV && accentColor && !palette) console.warn("[ui/theme] accent color rejected");
  }, [accentColor, palette]);

  const style = palette
    ? ({ "--ncf-color-accent": palette.accent, "--ncf-color-on-accent": palette.onAccent } as CSSProperties)
    : undefined;

  return (
    <div
      className={className ? `ncf-root ${className}` : "ncf-root"}
      data-color-scheme={colorScheme === "auto" ? undefined : colorScheme}
      style={style}
    >
      {children}
    </div>
  );
}
