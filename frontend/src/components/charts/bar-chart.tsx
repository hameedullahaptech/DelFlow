'use client';

interface BarChartProps {
  data: Array<{ label: string; value: number }>;
  ariaLabel: string;
  emptyLabel?: string;
}

export function BarChart({ data, ariaLabel, emptyLabel = 'No chart data yet' }: BarChartProps) {
  if (data.length === 0) {
    return <p className="py-10 text-center text-sm text-muted-foreground">{emptyLabel}</p>;
  }

  const max = Math.max(...data.map((item) => item.value), 1);
  const chartWidth = 340;
  const chartHeight = 180;
  const padding = { top: 16, right: 12, bottom: 32, left: 28 };
  const plotWidth = chartWidth - padding.left - padding.right;
  const plotHeight = chartHeight - padding.top - padding.bottom;
  const slot = plotWidth / data.length;
  const barWidth = Math.max(8, Math.min(36, slot * 0.6));

  return (
    <svg
      role="img"
      aria-label={ariaLabel}
      viewBox={`0 0 ${chartWidth} ${chartHeight}`}
      className="h-52 w-full"
    >
      <title>{ariaLabel}</title>
      <line
        x1={padding.left}
        x2={chartWidth - padding.right}
        y1={chartHeight - padding.bottom}
        y2={chartHeight - padding.bottom}
        className="stroke-border"
      />
      {[0, 0.5, 1].map((fraction) => {
        const y = padding.top + plotHeight * (1 - fraction);
        return (
          <g key={fraction}>
            <line
              x1={padding.left}
              x2={chartWidth - padding.right}
              y1={y}
              y2={y}
              className="stroke-muted"
              strokeDasharray="4 4"
            />
            <text
              x={padding.left - 6}
              y={y + 3}
              textAnchor="end"
              className="fill-muted-foreground"
              fontSize={9}
            >
              {Math.round(max * fraction)}
            </text>
          </g>
        );
      })}
      {data.map((item, index) => {
        const height = (item.value / max) * plotHeight;
        const x = padding.left + slot * index + (slot - barWidth) / 2;
        const y = chartHeight - padding.bottom - height;
        return (
          <g key={`${item.label}-${index}`}>
            <rect
              x={x}
              y={y}
              width={barWidth}
              height={Math.max(height, item.value === 0 ? 1 : 0)}
              rx={3}
              className="fill-primary"
            >
              <title>{`${item.label}: ${item.value}`}</title>
            </rect>
            <text
              x={x + barWidth / 2}
              y={chartHeight - padding.bottom + 12}
              textAnchor="middle"
              className="fill-muted-foreground"
              fontSize={9}
            >
              {item.label.slice(0, 10)}
            </text>
            <text
              x={x + barWidth / 2}
              y={y - 4}
              textAnchor="middle"
              className="fill-foreground"
              fontSize={9}
            >
              {item.value}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
