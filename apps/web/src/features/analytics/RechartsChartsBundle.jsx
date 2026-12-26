import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, Building2, Film } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useTheme } from '@/contexts/ThemeContext';
import {
  formatCompactVnd,
  formatPeriodAxisLabel,
  formatPeriodFullLabel,
  shouldUseCompactRankLabels,
  wrapLabelToTwoLines,
} from '@/features/analytics/date-range';
import { formatCurrency, formatNumber, formatPercent } from '@/lib/intl';
import { cn } from '@/lib/utils';

function getChartPalette(isDark) {
  return {
    grid: isDark ? 'rgba(255, 255, 255, 0.12)' : '#e2e8f0',
    axisText: isDark ? '#a1a1aa' : '#475569',
    revenueStroke: isDark ? '#fb7185' : '#d90429',
    revenueFill: isDark ? '#fb7185' : '#d90429',
    ticketsFill: isDark ? '#38bdf8' : '#0284c7',
    movieBarPrimary: isDark ? '#fb7185' : '#d90429',
    movieBarSecondary: isDark ? '#38bdf8' : '#0284c7',
    occupancyHigh: isDark ? '#34d399' : '#047857',
    occupancyMid: isDark ? '#fbbf24' : '#b45309',
    occupancyLow: isDark ? '#fb7185' : '#d90429',
    cursorFill: isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(15, 23, 42, 0.04)',
  };
}

function getOccupancyColor(rate, palette) {
  if (rate >= 70) return palette.occupancyHigh;
  if (rate >= 40) return palette.occupancyMid;
  return palette.occupancyLow;
}

function EmptyChartBox({ icon: Icon, title, description }) {
  return (
    <div className="flex h-72 flex-col items-center justify-center rounded-xl border border-dashed border-border bg-secondary/25 px-4 text-center">
      <span
        className="mb-3 inline-flex size-10 items-center justify-center rounded-full bg-secondary text-muted-foreground"
        aria-hidden="true"
      >
        <Icon className="size-5" />
      </span>
      <p className="text-sm font-semibold text-foreground">{title}</p>
      <p className="mt-1 max-w-xs text-xs text-muted-foreground">{description}</p>
    </div>
  );
}

function RevenueTooltip({ active, payload, groupBy }) {
  if (!active || !payload?.length) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div className="rounded-lg border border-border bg-popover px-3 py-2.5 text-xs text-popover-foreground shadow-lg">
      <p className="font-bold text-foreground">{formatPeriodFullLabel(point.period, point.periodStart, groupBy)}</p>
      <dl className="mt-1.5 space-y-1">
        <div className="flex items-center justify-between gap-4">
          <dt className="text-muted-foreground">Doanh thu</dt>
          <dd className="font-mono font-bold text-primary">{formatCurrency(point.revenueVnd)}</dd>
        </div>
        <div className="flex items-center justify-between gap-4">
          <dt className="text-muted-foreground">Số vé bán</dt>
          <dd className="font-mono font-semibold text-foreground">{formatNumber(point.ticketsSold)} vé</dd>
        </div>
        <div className="flex items-center justify-between gap-4">
          <dt className="text-muted-foreground">Đơn xác nhận</dt>
          <dd className="font-mono font-semibold text-foreground">{formatNumber(point.bookingCount)} đơn</dd>
        </div>
        <div className="flex items-center justify-between gap-4">
          <dt className="text-muted-foreground">Tỉ lệ lấp đầy</dt>
          <dd className="font-mono font-semibold text-foreground">{formatPercent(point.occupancyRate, 1)}</dd>
        </div>
      </dl>
    </div>
  );
}

function MovieTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const movie = payload[0]?.payload;
  if (!movie) return null;

  return (
    <div className="max-w-xs rounded-lg border border-border bg-popover px-3 py-2.5 text-xs text-popover-foreground shadow-lg">
      <p className="font-bold text-foreground">{movie.movieTitle}</p>
      <dl className="mt-1.5 space-y-1">
        <div className="flex items-center justify-between gap-4">
          <dt className="text-muted-foreground">Doanh thu</dt>
          <dd className="font-mono font-bold text-primary">{formatCurrency(movie.revenueVnd)}</dd>
        </div>
        <div className="flex items-center justify-between gap-4">
          <dt className="text-muted-foreground">Số vé bán</dt>
          <dd className="font-mono font-semibold text-foreground">{formatNumber(movie.ticketsSold)} vé</dd>
        </div>
        <div className="flex items-center justify-between gap-4">
          <dt className="text-muted-foreground">Suất chiếu</dt>
          <dd className="font-mono font-semibold text-foreground">{formatNumber(movie.showtimeCount)}</dd>
        </div>
        <div className="flex items-center justify-between gap-4">
          <dt className="text-muted-foreground">Lấp đầy</dt>
          <dd className="font-mono font-semibold text-foreground">{formatPercent(movie.occupancyRate, 1)}</dd>
        </div>
      </dl>
    </div>
  );
}

function CinemaTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const cinema = payload[0]?.payload;
  if (!cinema) return null;

  return (
    <div className="max-w-xs rounded-lg border border-border bg-popover px-3 py-2.5 text-xs text-popover-foreground shadow-lg">
      <p className="font-bold text-foreground">{cinema.cinemaName}</p>
      {cinema.city ? <p className="text-[11px] text-muted-foreground">{cinema.city}</p> : null}
      <dl className="mt-1.5 space-y-1">
        <div className="flex items-center justify-between gap-4">
          <dt className="text-muted-foreground">Tỉ lệ lấp đầy</dt>
          <dd className="font-mono font-bold text-primary">{formatPercent(cinema.occupancyRate, 1)}</dd>
        </div>
        <div className="flex items-center justify-between gap-4">
          <dt className="text-muted-foreground">Vé / Sức chứa</dt>
          <dd className="font-mono font-semibold text-foreground">
            {formatNumber(cinema.ticketsSold)} / {formatNumber(cinema.seatCapacity)}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-4">
          <dt className="text-muted-foreground">Doanh thu</dt>
          <dd className="font-mono font-semibold text-foreground">{formatCurrency(cinema.revenueVnd)}</dd>
        </div>
      </dl>
    </div>
  );
}

function useContainerWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;

    const updateWidth = () => {
      setWidth(node.getBoundingClientRect().width);
    };

    updateWidth();
    if (typeof ResizeObserver === 'undefined') {
      return undefined;
    }

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) {
        setWidth(entry.contentRect.width);
      }
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return [ref, width];
}

function WrappedXAxisTick({ x, y, payload, fill, maxLineChars = 10 }) {
  const lines = wrapLabelToTwoLines(payload?.value, maxLineChars);
  return (
    <g transform={`translate(${x},${y})`}>
      <text x={0} y={10} textAnchor="middle" fill={fill} fontSize={10.5} fontWeight={500}>
        {lines.map((line, index) => (
          <tspan key={index} x={0} dy={index === 0 ? 0 : 13}>
            {line}
          </tspan>
        ))}
      </text>
    </g>
  );
}

export default function RechartsChartsBundle({ byTime = [], byMovie = [], byCinema = [], groupBy = 'day' }) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';
  const palette = useMemo(() => getChartPalette(isDark), [isDark]);

  const [revenueMetric, setRevenueMetric] = useState('revenueVnd');
  const [movieMetric, setMovieMetric] = useState('revenueVnd');
  const [movieChartRef, movieChartWidth] = useContainerWidth();
  const [cinemaChartRef, cinemaChartWidth] = useContainerWidth();

  const timeSeriesData = useMemo(
    () =>
      byTime.map((item) => ({
        ...item,
        axisLabel: formatPeriodAxisLabel(item.period, groupBy),
      })),
    [byTime, groupBy],
  );

  const hasTimeActivity = timeSeriesData.some((item) => item.revenueVnd > 0 || item.ticketsSold > 0);

  const topMoviesData = useMemo(() => {
    return [...byMovie].sort((a, b) => (b[movieMetric] ?? 0) - (a[movieMetric] ?? 0)).slice(0, 7);
  }, [byMovie, movieMetric]);

  const cinemaOccupancyData = useMemo(
    () =>
      byCinema.map((cinema) => ({
        ...cinema,
        displayName: cinema.cinemaName.replace(/^CineVN\s*/i, '').trim(),
      })),
    [byCinema],
  );

  const useCompactMovieLabels = useMemo(
    () =>
      shouldUseCompactRankLabels({
        containerWidth: movieChartWidth,
        itemCount: topMoviesData.length,
        labels: topMoviesData.map((movie) => movie.movieTitle),
        yAxisWidth: 54,
        horizontalMargin: 10,
        maxLineChars: 10,
      }),
    [movieChartWidth, topMoviesData],
  );

  const useCompactCinemaLabels = useMemo(
    () =>
      shouldUseCompactRankLabels({
        containerWidth: cinemaChartWidth,
        itemCount: cinemaOccupancyData.length,
        labels: cinemaOccupancyData.map((cinema) => cinema.displayName),
        yAxisWidth: 40,
        horizontalMargin: 10,
        maxLineChars: 10,
      }),
    [cinemaChartWidth, cinemaOccupancyData],
  );

  return (
    <div className="space-y-6">
      <Card className="min-w-0">
        <CardHeader className="flex flex-col gap-3 pb-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base font-bold">
              {revenueMetric === 'revenueVnd' ? 'Xu hướng doanh thu theo thời gian' : 'Số vé bán ra theo thời gian'}
            </CardTitle>
            <CardDescription className="text-xs">
              Chuẩn hóa theo múi giờ Việt Nam (Asia/Ho_Chi_Minh) và đơn vị tiền tệ VND
            </CardDescription>
          </div>
          <div className="inline-flex self-start rounded-lg border border-border bg-secondary/40 p-0.5 sm:self-auto">
            <button
              type="button"
              aria-pressed={revenueMetric === 'revenueVnd'}
              onClick={() => setRevenueMetric('revenueVnd')}
              className={cn(
                'rounded-md px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer',
                revenueMetric === 'revenueVnd'
                  ? 'bg-card text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              Doanh thu
            </button>
            <button
              type="button"
              aria-pressed={revenueMetric === 'ticketsSold'}
              onClick={() => setRevenueMetric('ticketsSold')}
              className={cn(
                'rounded-md px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer',
                revenueMetric === 'ticketsSold'
                  ? 'bg-card text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              Số vé
            </button>
          </div>
        </CardHeader>
        <CardContent className="min-w-0 pt-2">
          {timeSeriesData.length === 0 ? (
            <EmptyChartBox
              icon={BarChart3}
              title="Chưa có dữ liệu chuỗi thời gian"
              description="Chọn khoảng ngày khác hoặc kiểm tra lịch chiếu đã phát sinh đơn xác nhận."
            />
          ) : (
            <div className="space-y-2">
              {!hasTimeActivity ? (
                <p className="rounded-lg border border-border bg-secondary/35 px-3 py-2 text-xs text-muted-foreground">
                  Chưa phát sinh doanh thu ({formatCurrency(0)}) trong khoảng thời gian đã chọn. Biểu đồ hiển thị đường
                  cơ sở 0 cho từng kỳ.
                </p>
              ) : null}
              <div
                className="h-72 w-full min-w-0"
                role="img"
                aria-label="Biểu đồ xu hướng doanh thu và số vé bán theo thời gian"
              >
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <AreaChart data={timeSeriesData} margin={{ top: 10, right: 12, left: 4, bottom: 4 }}>
                    <defs>
                      <linearGradient id="analyticsRevenueGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={palette.revenueFill} stopOpacity={isDark ? 0.35 : 0.22} />
                        <stop offset="95%" stopColor={palette.revenueFill} stopOpacity={0.02} />
                      </linearGradient>
                      <linearGradient id="analyticsTicketsGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={palette.ticketsFill} stopOpacity={isDark ? 0.35 : 0.22} />
                        <stop offset="95%" stopColor={palette.ticketsFill} stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke={palette.grid} vertical={false} />
                    <XAxis
                      dataKey="axisLabel"
                      tick={{ fill: palette.axisText, fontSize: 11 }}
                      tickLine={false}
                      axisLine={{ stroke: palette.grid }}
                      minTickGap={20}
                    />
                    <YAxis
                      tick={{ fill: palette.axisText, fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      width={58}
                      tickFormatter={(val) =>
                        revenueMetric === 'revenueVnd' ? formatCompactVnd(val) : formatNumber(val)
                      }
                    />
                    <Tooltip
                      content={<RevenueTooltip groupBy={groupBy} />}
                      cursor={{ stroke: palette.grid, strokeDasharray: '3 3' }}
                    />
                    <Area
                      type="monotone"
                      dataKey={revenueMetric}
                      name={revenueMetric === 'revenueVnd' ? 'Doanh thu' : 'Số vé'}
                      stroke={revenueMetric === 'revenueVnd' ? palette.revenueStroke : palette.ticketsFill}
                      strokeWidth={2.5}
                      fillOpacity={1}
                      fill={
                        revenueMetric === 'revenueVnd' ? 'url(#analyticsRevenueGrad)' : 'url(#analyticsTicketsGrad)'
                      }
                      activeDot={{ r: 5, strokeWidth: 2 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="min-w-0">
          <CardHeader className="flex flex-col gap-3 pb-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base font-bold">Top phim bán chạy</CardTitle>
              <CardDescription className="text-xs">Xếp hạng tối đa 7 phim dẫn đầu trong kỳ lọc</CardDescription>
            </div>
            <div className="inline-flex self-start rounded-lg border border-border bg-secondary/40 p-0.5 sm:self-auto">
              <button
                type="button"
                aria-pressed={movieMetric === 'revenueVnd'}
                onClick={() => setMovieMetric('revenueVnd')}
                className={cn(
                  'rounded-md px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer',
                  movieMetric === 'revenueVnd'
                    ? 'bg-card text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                Doanh thu
              </button>
              <button
                type="button"
                aria-pressed={movieMetric === 'ticketsSold'}
                onClick={() => setMovieMetric('ticketsSold')}
                className={cn(
                  'rounded-md px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer',
                  movieMetric === 'ticketsSold'
                    ? 'bg-card text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                Số vé
              </button>
            </div>
          </CardHeader>
          <CardContent className="min-w-0 pt-2">
            {topMoviesData.length === 0 ? (
              <EmptyChartBox
                icon={Film}
                title="Chưa có dữ liệu phim trong kỳ"
                description="Không có suất chiếu hoặc vé bán ra nào khớp bộ lọc hiện tại."
              />
            ) : (
              <div ref={movieChartRef} className="w-full min-w-0 space-y-3">
                <div
                  className={cn('w-full min-w-0', useCompactMovieLabels ? 'h-56' : 'h-72')}
                  role="img"
                  aria-label="Biểu đồ top phim bán chạy"
                >
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <BarChart
                      data={topMoviesData}
                      margin={{ top: 10, right: 10, left: 0, bottom: useCompactMovieLabels ? 4 : 10 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke={palette.grid} vertical={false} />
                      <XAxis
                        dataKey="movieTitle"
                        interval={0}
                        height={useCompactMovieLabels ? 28 : 44}
                        tick={
                          useCompactMovieLabels ? (
                            { fill: palette.axisText, fontSize: 11, fontWeight: 600 }
                          ) : (
                            <WrappedXAxisTick fill={palette.axisText} maxLineChars={10} />
                          )
                        }
                        tickFormatter={useCompactMovieLabels ? (_value, index) => `#${index + 1}` : undefined}
                        tickLine={false}
                        axisLine={{ stroke: palette.grid }}
                      />
                      <YAxis
                        tick={{ fill: palette.axisText, fontSize: 11 }}
                        tickLine={false}
                        axisLine={false}
                        width={54}
                        tickFormatter={(val) =>
                          movieMetric === 'revenueVnd' ? formatCompactVnd(val) : formatNumber(val)
                        }
                      />
                      <Tooltip content={<MovieTooltip />} cursor={{ fill: palette.cursorFill }} />
                      <Bar
                        dataKey={movieMetric}
                        radius={[6, 6, 0, 0]}
                        maxBarSize={44}
                        fill={movieMetric === 'revenueVnd' ? palette.movieBarPrimary : palette.movieBarSecondary}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                {useCompactMovieLabels ? (
                  <ul
                    className="space-y-1.5 border-t border-border/70 pt-2.5 text-xs"
                    aria-label="Chú giải top phim bán chạy"
                  >
                    {topMoviesData.map((movie, index) => (
                      <li key={movie.movieId} className="flex items-baseline justify-between gap-2">
                        <span className="flex min-w-0 items-baseline gap-2">
                          <span className="inline-flex shrink-0 items-center justify-center rounded bg-secondary px-1.5 py-0.5 font-mono text-[10px] font-bold text-foreground">
                            #{index + 1}
                          </span>
                          <span className="min-w-0 break-words font-medium text-foreground">{movie.movieTitle}</span>
                        </span>
                        <span className="shrink-0 font-mono font-semibold tabular-nums whitespace-nowrap text-muted-foreground">
                          {movieMetric === 'revenueVnd'
                            ? formatCompactVnd(movie.revenueVnd)
                            : `${formatNumber(movie.ticketsSold)} vé`}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-bold">Tỉ lệ lấp đầy theo cụm rạp (%)</CardTitle>
            <CardDescription className="text-xs">
              So sánh hiệu suất khai thác ghế (Xanh &ge; 70%, Vàng 40-69%, Đỏ &lt; 40%)
            </CardDescription>
          </CardHeader>
          <CardContent className="min-w-0 pt-2">
            {cinemaOccupancyData.length === 0 ? (
              <EmptyChartBox
                icon={Building2}
                title="Chưa có dữ liệu tỉ lệ lấp đầy"
                description="Chưa có suất chiếu hoạt động tại cụm rạp trong khoảng ngày đã chọn."
              />
            ) : (
              <div ref={cinemaChartRef} className="w-full min-w-0 space-y-3">
                <div
                  className={cn('w-full min-w-0', useCompactCinemaLabels ? 'h-56' : 'h-72')}
                  role="img"
                  aria-label="Biểu đồ tỉ lệ lấp đầy theo cụm rạp"
                >
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <BarChart
                      data={cinemaOccupancyData}
                      margin={{ top: 10, right: 10, left: 0, bottom: useCompactCinemaLabels ? 4 : 10 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke={palette.grid} vertical={false} />
                      <XAxis
                        dataKey="displayName"
                        interval={0}
                        height={useCompactCinemaLabels ? 28 : 44}
                        tick={
                          useCompactCinemaLabels ? (
                            { fill: palette.axisText, fontSize: 11, fontWeight: 600 }
                          ) : (
                            <WrappedXAxisTick fill={palette.axisText} maxLineChars={10} />
                          )
                        }
                        tickFormatter={useCompactCinemaLabels ? (_value, index) => `#${index + 1}` : undefined}
                        tickLine={false}
                        axisLine={{ stroke: palette.grid }}
                      />
                      <YAxis
                        domain={[0, 100]}
                        ticks={[0, 25, 50, 75, 100]}
                        tick={{ fill: palette.axisText, fontSize: 11 }}
                        tickLine={false}
                        axisLine={false}
                        width={40}
                        tickFormatter={(val) => `${val}%`}
                      />
                      <Tooltip content={<CinemaTooltip />} cursor={{ fill: palette.cursorFill }} />
                      <Bar dataKey="occupancyRate" radius={[6, 6, 0, 0]} maxBarSize={44}>
                        {cinemaOccupancyData.map((entry) => (
                          <Cell key={entry.cinemaId} fill={getOccupancyColor(entry.occupancyRate, palette)} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                {useCompactCinemaLabels ? (
                  <ul
                    className="space-y-1.5 border-t border-border/70 pt-2.5 text-xs"
                    aria-label="Chú giải tỉ lệ lấp đầy theo cụm rạp"
                  >
                    {cinemaOccupancyData.map((cinema, index) => (
                      <li key={cinema.cinemaId} className="flex items-baseline justify-between gap-2">
                        <span className="flex min-w-0 items-baseline gap-2">
                          <span className="inline-flex shrink-0 items-center justify-center rounded bg-secondary px-1.5 py-0.5 font-mono text-[10px] font-bold text-foreground">
                            #{index + 1}
                          </span>
                          <span className="min-w-0 break-words font-medium text-foreground">{cinema.displayName}</span>
                        </span>
                        <span className="shrink-0 font-mono font-semibold tabular-nums whitespace-nowrap text-muted-foreground">
                          {formatPercent(cinema.occupancyRate, 1)}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
