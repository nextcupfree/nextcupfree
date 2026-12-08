// Line chart: one point per value, the largest at the top; decorative (the data table carries the numbers).
const plotHeight = 100;
const plotWidth = 100;

export function LineChart({ values }: { values: readonly number[] }) {
  if (values.length === 0) return null;
  const max = Math.max(0, ...values);
  const points = values.map((v, i) => ({
    x: values.length === 1 ? plotWidth / 2 : (i * plotWidth) / (values.length - 1),
    y: max > 0 ? ((max - Math.max(0, v)) * plotHeight) / max : plotHeight,
  }));
  return (
    <svg
      className="ncf-chart ncf-chart--line"
      aria-hidden="true"
      viewBox={`-2 -2 ${plotWidth + 4} ${plotHeight + 4}`}
      preserveAspectRatio="none"
      data-plot-height={plotHeight}
    >
      <polyline points={points.map((p) => `${p.x},${p.y}`).join(" ")} vectorEffect="non-scaling-stroke" />
      {points.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r={1.5} vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  );
}
