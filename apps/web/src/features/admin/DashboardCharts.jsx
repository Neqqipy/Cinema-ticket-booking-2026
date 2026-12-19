import { useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatNumber } from '@/lib/intl';

const CHART_WIDTH = 560;
const CHART_HEIGHT = 270;
const PAD = { top: 20, right: 20, bottom: 34, left: 42 };
const Y_MAX = 140;
const Y_TICKS = [0, 35, 70, 105, 140];

function buildSmoothPath(points) {
  if (points.length === 0) {
    return '';
  }
  if (points.length === 1) {
    return `M ${points[0].x} ${points[0].y}`;
  }

  let path = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const prev = points[i - 1] ?? points[i];
    const curr = points[i];
    const next = points[i + 1];
    const after = points[i + 2] ?? next;

    const cp1x = curr.x + (next.x - prev.x) / 6;
    const cp1y = curr.y + (next.y - prev.y) / 6;
    const cp2x = next.x - (after.x - curr.x) / 6;
    const cp2y = next.y - (after.y - curr.y) / 6;

    path += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${next.x.toFixed(2)} ${next.y.toFixed(2)}`;
  }

  return path;
}

export function RevenueTrendChart({ data }) {
  const [activeIndex, setActiveIndex] = useState(null);

  const innerWidth = CHART_WIDTH - PAD.left - PAD.right;
  const innerHeight = CHART_HEIGHT - PAD.top - PAD.bottom;

  const points = useMemo(() => {
    const step = data.length > 1 ? innerWidth / (data.length - 1) : 0;
    return data.map((item, index) => {
      const x = PAD.left + index * step;
      const y = PAD.top + innerHeight - (Math.min(Y_MAX, Math.max(0, item.revenue)) / Y_MAX) * innerHeight;
      return { ...item, x, y };
    });
  }, [data, innerHeight, innerWidth]);

  const linePath = useMemo(() => buildSmoothPath(points), [points]);
  const activePoint = activeIndex !== null ? points[activeIndex] : null;

  return (
    <Card className="lg:col-span-2">
      <CardHeader className="pb-2">
        <CardTitle className="text-base font-bold">Xu hướng doanh thu 7 ngày (triệu VND)</CardTitle>
      </CardHeader>
      <CardContent className="relative pt-2">
        <svg
          viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
          role="img"
          aria-label="Biểu đồ xu hướng doanh thu 7 ngày tính theo triệu đồng"
          className="h-72 w-full overflow-visible select-none"
          onMouseLeave={() => setActiveIndex(null)}
        >
          {/* Y Axis line and ticks */}
          <line
            x1={PAD.left}
            y1={PAD.top}
            x2={PAD.left}
            y2={PAD.top + innerHeight}
            className="stroke-muted-foreground/50"
            strokeWidth="1"
          />
          {Y_TICKS.map((tick) => {
            const y = PAD.top + innerHeight - (tick / Y_MAX) * innerHeight;
            return (
              <g key={tick}>
                <line
                  x1={PAD.left - 5}
                  y1={y}
                  x2={PAD.left}
                  y2={y}
                  className="stroke-muted-foreground/50"
                  strokeWidth="1"
                />
                <text
                  x={PAD.left - 10}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-muted-foreground font-mono text-[11px]"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {/* X Axis line and ticks */}
          <line
            x1={PAD.left}
            y1={PAD.top + innerHeight}
            x2={PAD.left + innerWidth}
            y2={PAD.top + innerHeight}
            className="stroke-muted-foreground/50"
            strokeWidth="1"
          />
          {points.map((point) => (
            <g key={point.day}>
              <line
                x1={point.x}
                y1={PAD.top + innerHeight}
                x2={point.x}
                y2={PAD.top + innerHeight + 5}
                className="stroke-muted-foreground/50"
                strokeWidth="1"
              />
              <text
                x={point.x}
                y={PAD.top + innerHeight + 20}
                textAnchor="middle"
                className="fill-muted-foreground text-[11px]"
              >
                {point.day}
              </text>
            </g>
          ))}

          {/* Active vertical hover guideline */}
          {activePoint ? (
            <line
              x1={activePoint.x}
              y1={PAD.top}
              x2={activePoint.x}
              y2={PAD.top + innerHeight}
              className="stroke-border"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
          ) : null}

          {/* Smooth curve */}
          <path
            d={linePath}
            fill="none"
            stroke="#e11d48"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Data points & hit targets */}
          {points.map((point, index) => {
            const isActive = activeIndex === index;
            return (
              <g
                key={point.day}
                tabIndex={0}
                role="button"
                aria-label={`${point.day}: ${formatNumber(point.revenue, 1)} triệu đồng`}
                onMouseEnter={() => setActiveIndex(index)}
                onFocus={() => setActiveIndex(index)}
                onBlur={() => setActiveIndex(null)}
                className="cursor-pointer outline-none"
              >
                <circle cx={point.x} cy={point.y} r="14" fill="transparent" />
                <circle
                  cx={point.x}
                  cy={point.y}
                  r={isActive ? 6 : 4.5}
                  fill="#e11d48"
                  stroke="#ffffff"
                  strokeWidth="2"
                />
              </g>
            );
          })}
        </svg>

        {activePoint ? (
          <div
            role="tooltip"
            className="pointer-events-none absolute z-10 rounded-lg border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg"
            style={{
              left: `${Math.min(Math.max((activePoint.x / CHART_WIDTH) * 100, 16), 78)}%`,
              top: `${Math.max((activePoint.y / CHART_HEIGHT) * 100 - 18, 6)}%`,
              transform: 'translate(-50%, -100%)',
            }}
          >
            <p className="font-bold text-foreground">{activePoint.day}</p>
            <p className="mt-0.5 font-medium text-rose-500">
              Doanh thu (tr ₫) : <span className="font-mono">{formatNumber(activePoint.revenue, 1)}</span>
            </p>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function SeatOccupancyChart({ data }) {
  const [activeIndex, setActiveIndex] = useState(null);

  const size = 200;
  const center = size / 2;
  const radius = 74;
  const strokeWidth = 26;
  const circumference = 2 * Math.PI * radius;
  const gapPx = 3;

  const total = data.reduce((sum, item) => sum + item.value, 0) || 1;
  const segments = useMemo(() => {
    return data.reduce((acc, item) => {
      const length = (item.value / total) * circumference;
      const startOffset = acc.length === 0 ? 0 : acc[acc.length - 1].endOffset;
      acc.push({
        ...item,
        dashArray: `${Math.max(0, length - gapPx)} ${circumference}`,
        dashOffset: -startOffset,
        endOffset: startOffset + length,
      });
      return acc;
    }, []);
  }, [circumference, data, total]);

  const activeSegment = activeIndex !== null ? segments[activeIndex] : null;

  return (
    <Card className="flex flex-col">
      <CardHeader className="pb-2">
        <CardTitle className="text-base font-bold">Trạng thái ghế toàn chuỗi</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col items-center justify-center gap-5 pt-2">
        <div className="relative flex items-center justify-center" onMouseLeave={() => setActiveIndex(null)}>
          <svg
            viewBox={`0 0 ${size} ${size}`}
            role="img"
            aria-label="Biểu đồ tròn phân bố trạng thái ghế toàn chuỗi"
            className="size-48 -rotate-90"
          >
            {segments.map((segment, index) => {
              const isAvailable = segment.key === 'available';
              const isActive = activeIndex === index;
              return (
                <circle
                  key={segment.name}
                  cx={center}
                  cy={center}
                  r={radius}
                  fill="none"
                  stroke={isAvailable ? undefined : segment.color}
                  strokeWidth={isActive ? strokeWidth + 3 : strokeWidth}
                  strokeDasharray={segment.dashArray}
                  strokeDashoffset={segment.dashOffset}
                  tabIndex={0}
                  role="button"
                  aria-label={`${segment.name}: ${segment.value}%`}
                  onMouseEnter={() => setActiveIndex(index)}
                  onFocus={() => setActiveIndex(index)}
                  onBlur={() => setActiveIndex(null)}
                  className={
                    isAvailable
                      ? 'cursor-pointer stroke-slate-200 transition-all outline-none dark:stroke-zinc-700'
                      : 'cursor-pointer transition-all outline-none'
                  }
                />
              );
            })}
          </svg>

          {activeSegment ? (
            <div className="pointer-events-none absolute rounded-lg border border-border bg-popover px-2.5 py-1.5 text-center text-xs shadow-lg">
              <p className="font-mono font-bold text-foreground">{activeSegment.value}%</p>
              <p className="text-[11px] text-muted-foreground">{activeSegment.shortLabel}</p>
            </div>
          ) : null}
        </div>

        <ul className="flex flex-col items-center gap-1.5 text-xs">
          {data.map((item) => (
            <li key={item.name} className="flex items-center gap-2 font-medium text-foreground">
              <span
                aria-hidden="true"
                className={
                  item.key === 'available'
                    ? 'inline-block size-2.5 bg-slate-200 dark:bg-zinc-700'
                    : 'inline-block size-2.5'
                }
                style={item.key === 'available' ? undefined : { backgroundColor: item.color }}
              />
              <span>{item.name}</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
