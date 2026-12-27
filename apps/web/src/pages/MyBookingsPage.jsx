import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ticket } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast-context';
import { AccountPageHeader } from '@/features/account/AccountPageHeader';
import { BookingCard } from '@/features/account/BookingCard';
import { LoadError } from '@/features/account/LoadError';
import { fetchMyBookings } from '@/features/account/my-bookings-api';
import { formatCurrency } from '@/lib/intl';
import { cn } from '@/lib/utils';
import { PATHS } from '@/routes/paths';

/** Bộ lọc trên giao diện, `status` là giá trị `?status=` trên URL. */
const FILTERS = [
  { status: '', label: 'Tất cả' },
  { status: 'confirmed', label: 'Đã thanh toán' },
  { status: 'checked_in', label: 'Đã soát vé' },
  { status: 'cancelled', label: 'Đã hủy' },
];

/** Đọc `?page=` và `?status=`, bỏ qua giá trị lạ để URL sửa tay không gây lỗi 422. */
function readFilters(searchParams) {
  const page = Number(searchParams.get('page'));
  const status = searchParams.get('status') ?? '';
  return {
    page: Number.isInteger(page) && page >= 1 && page <= 10_000 ? page : 1,
    status: FILTERS.some((filter) => filter.status === status) ? status : '',
  };
}

export function MyBookingsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { page, status } = readFilters(searchParams);
  const query = useQuery({
    queryKey: ['account', 'bookings', { page, status }],
    queryFn: ({ signal }) => fetchMyBookings({ page, status, signal }),
    placeholderData: keepPreviousData,
  });

  function handleBookingCancelled(result) {
    queryClient.invalidateQueries({ queryKey: ['account', 'bookings'] });
    if (result) {
      const detail = result.refunded
        ? `Đã hoàn ${formatCurrency(result.refundAmountVnd)} cho mã ${result.bookingCode}.`
        : result.refundStatus === 'pending_reconciliation'
          ? `Ghế đã được giải phóng. Yêu cầu hoàn ${formatCurrency(result.refundAmountVnd)} đang được đối soát.`
          : `Đơn ${result.bookingCode} đã được hủy.`;
      toast.success('Hủy vé thành công', detail);
    }
  }

  function setFilters(next) {
    const params = new URLSearchParams();
    if (next.status) params.set('status', next.status);
    if (next.page > 1) params.set('page', String(next.page));
    setSearchParams(params);
  }

  const { bookings = [], meta } = query.data ?? {};
  const showError = query.isError;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <AccountPageHeader title="Vé của tôi" description="Xem vé đã đặt và mở mã QR khi vào rạp." />

      <div role="group" aria-label="Lọc vé" className="flex flex-wrap gap-2">
        {FILTERS.map((filter) => (
          <Button
            key={filter.label}
            type="button"
            size="sm"
            variant={status === filter.status ? 'default' : 'outline'}
            aria-pressed={status === filter.status}
            className="rounded-full"
            onClick={() => setFilters({ status: filter.status, page: 1 })}
          >
            {filter.label}
          </Button>
        ))}
      </div>

      {query.isPending ? (
        <div aria-busy="true" aria-label="Đang tải vé" className="space-y-3">
          <Skeleton className="h-48 w-full rounded-2xl" />
          <Skeleton className="h-48 w-full rounded-2xl" />
        </div>
      ) : null}

      {showError ? <LoadError error={query.error} onRetry={() => query.refetch()} /> : null}

      {query.isSuccess && bookings.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
            <Ticket className="size-10 text-muted-foreground" aria-hidden="true" />
            <p className="font-semibold text-foreground">
              {status || page > 1 ? 'Không có vé nào ở mục này' : 'Bạn chưa đặt vé nào'}
            </p>
            {status || page > 1 ? null : (
              <p className="text-sm text-muted-foreground">
                Đặt vé khi chưa đăng nhập?{' '}
                <Link to={PATHS.bookingLookup} className="font-semibold text-primary hover:underline">
                  Tra cứu vé
                </Link>
              </p>
            )}
            {status || page > 1 ? (
              <Button type="button" variant="outline" onClick={() => setFilters({ status: '', page: 1 })}>
                Xem tất cả vé
              </Button>
            ) : (
              <Button asChild>
                <Link to={PATHS.showtimes}>Xem lịch chiếu</Link>
              </Button>
            )}
          </CardContent>
        </Card>
      ) : null}

      {!showError && bookings.length > 0 ? (
        <ul aria-busy={query.isPlaceholderData} className={cn('space-y-4', query.isPlaceholderData && 'opacity-60')}>
          {bookings.map((booking) => (
            <li key={booking.bookingCode}>
              <BookingCard booking={booking} onCancelled={handleBookingCancelled} />
            </li>
          ))}
        </ul>
      ) : null}

      {!showError && meta?.totalPages > 1 ? (
        <nav aria-label="Phân trang" className="flex items-center justify-between gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setFilters({ status, page: page - 1 })}
          >
            Trang trước
          </Button>
          <span className="text-sm text-muted-foreground">
            Trang {page} / {meta.totalPages}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page >= meta.totalPages}
            onClick={() => setFilters({ status, page: page + 1 })}
          >
            Trang sau
          </Button>
        </nav>
      ) : null}
    </div>
  );
}
