'use client';

interface BurndownPoint {
  date: string;
  remaining: number;
  ideal: number;
}

export function BurndownChart({
  data,
  ariaLabel,
  emptyLabel = 'No burndown data yet',
}: {
  data: BurndownPoint[];
  ariaLabel: string;
  emptyLabel?: string;
}) {
  if (data.length === 0) {
    return <p className="py-10 text-center text-sm text-muted-foreground">{emptyLabel}</p>;
  }

  const width = 360;
  const height = 180;
  const padding = { top: 16, right: 16, bottom: 34, left: 30 };
  const plotW = width - padding.left - padding.right;
  const plotH = height - padding.top - padding.bottom;
  const max = Math.max(...data.flatMap((d) => [d.remaining, d.ideal]), 1);
  const x = (i: number) =>
    data.length === 1 ? padding.left + plotW / 2 : padding.left + (plotW * i) / (data.length - 1);
  const y = (v: number) => height - padding.bottom - (v / max) * plotH;
  const poly = (key: 'remaining' | 'ideal') => data.map((d, i) => `${x(i)},${y(d[key])}`).join(' ');

  return (
    <div>
      <svg
        role="img"
        aria-label={ariaLabel}
        viewBox={`0 0 ${width} ${height}`}
        className="h-52 w-full"
      >
        <title>{ariaLabel}</title>
        {[0, 0.5, 1].map((f) => {
          const ly = padding.top + plotH * (1 - f);
          return (
            <g key={f}>
              <line
                x1={padding.left}
                x2={width - padding.right}
                y1={ly}
                y2={ly}
                className="stroke-muted"
                strokeDasharray="4 4"
              />
              <text
                x={padding.left - 6}
                y={ly + 3}
                textAnchor="end"
                className="fill-muted-foreground"
                fontSize={9}
              >
                {Math.round(max * f)}
              </text>
            </g>
          );
        })}
        <polyline
          points={poly('ideal')}
          className="stroke-muted-foreground"
          fill="none"
          strokeDasharray="5 4"
          strokeWidth={2}
        />
        <polyline
          points={poly('remaining')}
          className="stroke-primary"
          fill="none"
          strokeWidth={2}
        />
        {data.map((d, i) => (
          <circle
            key={`${d.date}-${i}`}
            cx={x(i)}
            cy={y(d.remaining)}
            r={2.5}
            className="fill-primary"
          >
            <title>{`${d.date}: ${d.remaining} remaining, ${d.ideal.toFixed(1)} ideal`}</title>
          </circle>
        ))}
        <text x={padding.left} y={height - 10} className="fill-muted-foreground" fontSize={9}>
          {data[0]!.date.slice(5, 10)}
        </text>
        <text
          x={width - padding.right}
          y={height - 10}
          textAnchor="end"
          className="fill-muted-foreground"
          fontSize={9}
        >
          {data[data.length - 1]!.date.slice(5, 10)}
        </text>
      </svg>
      <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <span className="h-0.5 w-4 bg-primary" aria-hidden="true" />
          Remaining
        </span>
        <span className="inline-flex items-center gap-1">
          <span
            className="h-0.5 w-4 border-t-2 border-dashed border-muted-foreground"
            aria-hidden="true"
          />
          Ideal
        </span>
      </div>
    </div>
  );
}
