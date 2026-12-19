'use client';

interface TrendPoint {
  date: string;
  completed: number;
  created: number;
}

interface LineChartProps {
  data: TrendPoint[];
  ariaLabel: string;
  emptyLabel?: string;
}

export function LineChart({ data, ariaLabel, emptyLabel = 'No chart data yet' }: LineChartProps) {
  if (data.length === 0) {
    return <p className="py-10 text-center text-sm text-muted-foreground">{emptyLabel}</p>;
  }

  const chartWidth = 360;
  const chartHeight = 180;
  const padding = { top: 16, right: 16, bottom: 34, left: 28 };
  const plotWidth = chartWidth - padding.left - padding.right;
  const plotHeight = chartHeight - padding.top - padding.bottom;
  const max = Math.max(...data.flatMap((item) => [item.completed, item.created]), 1);
  const x = (index: number) =>
    data.length === 1
      ? padding.left + plotWidth / 2
      : padding.left + (plotWidth * index) / (data.length - 1);
  const y = (value: number) => chartHeight - padding.bottom - (value / max) * plotHeight;
  const points = (key: 'completed' | 'created') =>
    data.map((item, index) => `${x(index)},${y(item[key])}`).join(' ');
  const shortDate = (value: string) => value.slice(5, 10);

  return (
    <div>
      <svg
        role="img"
        aria-label={ariaLabel}
        viewBox={`0 0 ${chartWidth} ${chartHeight}`}
        className="h-52 w-full"
      >
        <title>{ariaLabel}</title>
        {[0, 0.5, 1].map((fraction) => {
          const lineY = padding.top + plotHeight * (1 - fraction);
          return (
            <g key={fraction}>
              <line
                x1={padding.left}
                x2={chartWidth - padding.right}
                y1={lineY}
                y2={lineY}
                className="stroke-muted"
                strokeDasharray="4 4"
              />
              <text
                x={padding.left - 6}
                y={lineY + 3}
                textAnchor="end"
                className="fill-muted-foreground"
                fontSize={9}
              >
                {Math.round(max * fraction)}
              </text>
            </g>
          );
        })}
        <polyline
          points={points('created')}
          className="stroke-muted-foreground"
          fill="none"
          strokeWidth={2}
        />
        <polyline
          points={points('completed')}
          className="stroke-primary"
          fill="none"
          strokeWidth={2}
        />
        {data.map((item, index) => (
          <circle
            key={`${item.date}-${index}`}
            cx={x(index)}
            cy={y(item.completed)}
            r={2.5}
            className="fill-primary"
          >
            <title>{`${item.date}: ${item.completed} completed, ${item.created} created`}</title>
          </circle>
        ))}
        <text x={padding.left} y={chartHeight - 10} className="fill-muted-foreground" fontSize={9}>
          {shortDate(data[0]!.date)}
        </text>
        <text
          x={chartWidth - padding.right}
          y={chartHeight - 10}
          textAnchor="end"
          className="fill-muted-foreground"
          fontSize={9}
        >
          {shortDate(data[data.length - 1]!.date)}
        </text>
      </svg>
      <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <span className="h-0.5 w-4 bg-primary" aria-hidden="true" />
          Completed
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-0.5 w-4 bg-muted-foreground" aria-hidden="true" />
          Created
        </span>
      </div>
    </div>
  );
}
