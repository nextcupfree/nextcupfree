import type { HTMLAttributes } from "react";
import "./Stack.css";

export type StackProps = HTMLAttributes<HTMLDivElement> & {
  direction?: "column" | "row";
  /** Step of the spacing scale (`--ncf-space-N`). */
  gap?: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  align?: "start" | "center" | "end" | "stretch";
  justify?: "start" | "center" | "end" | "between";
  wrap?: boolean;
};

/** Flex layout with gaps from the spacing scale. */
export function Stack({
  direction = "column",
  gap = 3,
  align = "stretch",
  justify = "start",
  wrap = false,
  className,
  ...rest
}: StackProps) {
  const classes = ["ncf-stack", `ncf-stack--${direction}`, `ncf-stack--gap-${gap}`, `ncf-stack--align-${align}`, `ncf-stack--justify-${justify}`];
  if (wrap) classes.push("ncf-stack--wrap");
  if (className) classes.push(className);
  return <div {...rest} className={classes.join(" ")} />;
}
