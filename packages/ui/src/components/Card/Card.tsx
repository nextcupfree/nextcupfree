import type { HTMLAttributes } from "react";
import "./Card.css";

export type CardProps = HTMLAttributes<HTMLDivElement> & {
  padding?: "none" | "m" | "l";
};

/** Surface container for grouped content. */
export function Card({ padding = "m", className, ...rest }: CardProps) {
  const classes = ["ncf-card", `ncf-card--pad-${padding}`];
  if (className) classes.push(className);
  return <div {...rest} className={classes.join(" ")} />;
}
