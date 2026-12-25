import { CheckCircle2, Clock3, Ticket, Users } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { formatNumber, formatPercent } from '@/lib/intl';

/**
 * Thẻ thống kê tiến độ check-in theo thời gian thực của suất chiếu đang chọn.
 */
export function AttendeeProgressCards({ summary, isLoading = false }) {
  const totalConfirmed = summary?.totalConfirmed ?? 0;
  const checkedInCount = summary?.checkedInCount ?? 0;
  const pendingCheckInCount = summary?.pendingCheckInCount ?? 0;
  const totalSeatsConfirmed = summary?.totalSeatsConfirmed ?? 0;
  const checkedInSeatsCount = summary?.checkedInSeatsCount ?? 0;
  const totalBookings = summary?.totalBookings ?? 0;

  const bookingProgressPct =
    totalConfirmed > 0 ? Math.min(100, Math.round((checkedInCount / totalConfirmed) * 100)) : 0;
  const seatProgressPct =
    totalSeatsConfirmed > 0 ? Math.min(100, Math.round((checkedInSeatsCount / totalSeatsConfirmed) * 100)) : 0;

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Card>
        <CardContent className="p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-muted-foreground">Đơn đã vào rạp</p>
            <CheckCircle2 className="size-4 text-success" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-2xl font-black tracking-tight text-foreground">
            {isLoading ? '--' : `${formatNumber(checkedInCount)} / ${formatNumber(totalConfirmed)}`}
          </p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-secondary">
            <div
              role="progressbar"
              aria-label="Tỉ lệ đơn đã soát vé"
              aria-valuenow={bookingProgressPct}
              aria-valuemin={0}
              aria-valuemax={100}
              style={{ width: `${bookingProgressPct}%` }}
              className="h-full rounded-full bg-success transition-all"
            />
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Đạt {formatPercent(bookingProgressPct, 0)} đơn đã thanh toán
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-muted-foreground">Đơn chờ soát vé</p>
            <Clock3 className="size-4 text-warning" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-2xl font-black tracking-tight text-foreground">
            {isLoading ? '--' : formatNumber(pendingCheckInCount)}
          </p>
          <p className="mt-2 text-xs text-muted-foreground">Đơn đã xác nhận thanh toán, chưa vào rạp</p>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-muted-foreground">Ghế đã vào rạp</p>
            <Users className="size-4 text-primary" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-2xl font-black tracking-tight text-foreground">
            {isLoading ? '--' : `${formatNumber(checkedInSeatsCount)} / ${formatNumber(totalSeatsConfirmed)}`}
          </p>
          <p className="mt-2 text-xs text-muted-foreground">
            Tỉ lệ khán giả có mặt: {formatPercent(seatProgressPct, 0)}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-muted-foreground">Tổng đơn suất chiếu</p>
            <Ticket className="size-4 text-muted-foreground" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-2xl font-black tracking-tight text-foreground">
            {isLoading ? '--' : formatNumber(totalBookings)}
          </p>
          <p className="mt-2 text-xs text-muted-foreground">Bao gồm đơn đã thanh toán, chờ hoặc hủy</p>
        </CardContent>
      </Card>
    </div>
  );
}
