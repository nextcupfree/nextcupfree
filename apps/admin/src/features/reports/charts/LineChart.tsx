// Line chart: one point per value, the largest at the top; decorative (the data table carries the numbers).
const plotHeight = 100;
const plotWidth = 100;

export type LineChartProps = {
  /** `null` is "no data": the line breaks there. */
  values: readonly (number | null)[];
  /** Bottom and top of the axis; by default from 0 to the largest value. */
  domain?: readonly [number, number] | undefined;
  /** Text shown over each point on hover. */
  labels?: readonly string[];
};

type Point = { x: number; y: number; index: number };

export function LineChart({ values, domain, labels }: LineChartProps) {
  if (values.length === 0) return null;
  const [bottom, top] = domain ?? [0, Math.max(0, ...values.map((v) => v ?? 0))];
  const y = (value: number) => (top > bottom ? ((top - Math.min(top, Math.max(bottom, value))) * plotHeight) / (top - bottom) : plotHeight);
  const lines: Point[][] = [];
  values.forEach((value, index) => {
    if (value === null) return;
    const point = { x: values.length === 1 ? plotWidth / 2 : (index * plotWidth) / (values.length - 1), y: y(value), index };
    const line = lines.at(-1);
    if (line && line.at(-1)!.index === index - 1) line.push(point);
    else lines.push([point]);
  });
  return (
    <svg
      className="ncf-chart ncf-chart--line"
      aria-hidden="true"
      viewBox={`-2 -2 ${plotWidth + 4} ${plotHeight + 4}`}
      preserveAspectRatio="none"
      data-plot-height={plotHeight}
    >
      {lines.map((line) => (
        <polyline key={line[0]!.index} points={line.map((p) => `${p.x},${p.y}`).join(" ")} vectorEffect="non-scaling-stroke" />
      ))}
      {lines.flat().map((p) => (
        <circle key={p.index} cx={p.x} cy={p.y} r={0.01} vectorEffect="non-scaling-stroke">
          {labels?.[p.index] ? <title>{labels[p.index]}</title> : null}
        </circle>
      ))}
    </svg>
  );
}
