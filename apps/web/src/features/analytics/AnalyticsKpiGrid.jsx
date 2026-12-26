import { Banknote, Percent, Ticket, TrendingUp } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatCurrency, formatNumber, formatPercent } from '@/lib/intl';

export function AnalyticsKpiGrid({ summary, isLoading }) {
  if (isLoading) {
    return (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-busy="true">
        {Array.from({ length: 4 }).map((_, index) => (
          <Card key={index}>
            <CardHeader className="pb-2">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="mt-2 h-7 w-36" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-3.5 w-32" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  const revenueVnd = summary?.revenueVnd ?? 0;
  const ticketsSold = summary?.ticketsSold ?? 0;
  const bookingCount = summary?.bookingCount ?? 0;
  const showtimeCount = summary?.showtimeCount ?? 0;
  const seatCapacity = summary?.seatCapacity ?? 0;
  const occupancyRate = summary?.occupancyRate ?? 0;
  const avgRevenuePerShowtime = showtimeCount > 0 ? Math.round(revenueVnd / showtimeCount) : 0;

  const cards = [
    {
      id: 'revenue',
      label: 'Tổng doanh thu',
      value: formatCurrency(revenueVnd),
      note: `${formatNumber(bookingCount)} đơn đã xác nhận`,
      icon: Banknote,
      tone: 'text-emerald-700 dark:text-emerald-400',
      iconBg: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
    },
    {
      id: 'tickets',
      label: 'Tổng vé đã bán',
      value: formatNumber(ticketsSold),
      note: `Trên ${formatNumber(seatCapacity)} ghế mở bán`,
      icon: Ticket,
      tone: 'text-sky-700 dark:text-sky-400',
      iconBg: 'bg-sky-500/10 text-sky-700 dark:text-sky-400',
    },
    {
      id: 'occupancy',
      label: 'Tỉ lệ lấp đầy ghế',
      value: formatPercent(occupancyRate, 1),
      note: `${formatNumber(showtimeCount)} suất chiếu hoạt động`,
      icon: Percent,
      tone: 'text-rose-700 dark:text-rose-400',
      iconBg: 'bg-rose-500/10 text-rose-700 dark:text-rose-400',
      progress: Math.min(100, Math.max(0, occupancyRate)),
    },
    {
      id: 'avg-showtime',
      label: 'Doanh thu / suất chiếu',
      value: formatCurrency(avgRevenuePerShowtime),
      note: showtimeCount > 0 ? 'Trung bình mỗi suất chiếu' : 'Chưa phát sinh suất chiếu',
      icon: TrendingUp,
      tone: 'text-amber-700 dark:text-amber-400',
      iconBg: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map((kpi) => {
        const Icon = kpi.icon;
        return (
          <Card key={kpi.id} className="min-w-0">
            <CardHeader className="space-y-1.5 pb-2">
              <div className="flex items-center justify-between gap-2">
                <CardDescription className="truncate text-xs font-semibold">{kpi.label}</CardDescription>
                <span
                  className={`inline-flex size-7 shrink-0 items-center justify-center rounded-md ${kpi.iconBg}`}
                  aria-hidden="true"
                >
                  <Icon className="size-3.5" />
                </span>
              </div>
              <CardTitle className="font-sans text-xl font-black tabular-nums tracking-tight whitespace-nowrap xl:text-[1.25rem]">
                {kpi.value}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <p className={`text-xs font-semibold ${kpi.tone}`}>{kpi.note}</p>
              {kpi.progress !== undefined ? (
                <div
                  className="h-1.5 w-full overflow-hidden rounded-full bg-secondary"
                  role="progressbar"
                  aria-label="Tỉ lệ lấp đầy ghế"
                  aria-valuenow={Math.round(kpi.progress)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className="h-full rounded-full bg-primary transition-all"
                    style={{ width: `${kpi.progress}%` }}
                  />
                </div>
              ) : null}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
