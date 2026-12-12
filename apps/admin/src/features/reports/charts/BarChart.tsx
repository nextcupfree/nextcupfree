// Bar chart: one bar per value, scaled to the largest; decorative (the data table carries the numbers).
const plotHeight = 100;
const slot = 10;

/** `labels`: text shown over each bar on hover. */
export function BarChart({ values, labels }: { values: readonly number[]; labels?: readonly string[] }) {
  if (values.length === 0) return null;
  const max = Math.max(0, ...values);
  return (
    <svg
      className="ncf-chart ncf-chart--bar"
      aria-hidden="true"
      viewBox={`0 0 ${values.length * slot} ${plotHeight}`}
      preserveAspectRatio="none"
      data-plot-height={plotHeight}
    >
      {values.map((v, i) => {
        const height = max > 0 ? (Math.max(0, v) * plotHeight) / max : 0;
        return (
          <rect key={i} x={i * slot + 1} y={plotHeight - height} width={slot - 2} height={height}>
            {labels?.[i] ? <title>{labels[i]}</title> : null}
          </rect>
        );
      })}
    </svg>
  );
}
