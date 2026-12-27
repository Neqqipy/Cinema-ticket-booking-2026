import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { AlertCircle, AlertTriangle, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { cancelBookingRequest } from '@/features/booking-lookup/cancel-booking-api';
import { formatCurrency, formatDateTime } from '@/lib/intl';

/**
 * Hộp thoại xác nhận trước khi hủy vé (Issue #43), đồng bộ theo mockup `CineVN-UI/popups`.
 * Dùng chung cho cả trang Tra cứu vé (Guest) và trang Vé của tôi (Customer).
 */
export function CancelBookingDialog({ open, onOpenChange, booking, email, onCancelled }) {
  const [reason, setReason] = useState('');

  const cancelMutation = useMutation({
    mutationFn: () =>
      cancelBookingRequest({
        bookingCode: booking.bookingCode,
        email,
        reason,
      }),
    onSuccess: (result) => {
      setReason('');
      onOpenChange(false);
      if (typeof onCancelled === 'function') {
        onCancelled(result);
      }
    },
  });

  if (!booking) return null;

  const movieTitle = booking.showtime?.movie?.title || 'Suất chiếu';
  const seatLabels = (booking.tickets ?? []).map((seat) => seat.seatCode).join(', ');
  const errorMessage = cancelMutation.isError
    ? cancelMutation.error?.message || 'Không thể hủy vé lúc này. Vui lòng thử lại sau.'
    : '';

  function handleOpenChange(nextOpen) {
    if (!nextOpen && cancelMutation.isPending) return;
    if (!nextOpen) {
      cancelMutation.reset();
      setReason('');
    }
    onOpenChange(nextOpen);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-md rounded-2xl" closeLabel="Đóng hộp thoại hủy vé">
        <DialogHeader className="text-left">
          <div className="flex items-start gap-3.5 pr-6">
            <span
              aria-hidden="true"
              className="mt-0.5 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-destructive/15 text-destructive"
            >
              <AlertTriangle className="h-5 w-5" />
            </span>
            <div className="min-w-0 space-y-1.5">
              <DialogTitle className="text-lg leading-snug font-bold">
                Xác nhận hủy vé <span className="font-mono">#{booking.bookingCode}</span>?
              </DialogTitle>
              <DialogDescription className="text-sm leading-relaxed">
                Theo chính sách rạp, hủy vé trước giờ chiếu tối thiểu 2 giờ sẽ giải phóng ghế
                {seatLabels ? ` (${seatLabels})` : ''}, vô hiệu hóa mã QR và hoàn 100% số tiền qua cổng thanh toán.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-3.5 text-sm">
          <div className="space-y-2.5 rounded-xl border border-border bg-secondary/40 p-4">
            <p className="text-xs font-semibold text-foreground">Chính sách hủy vé</p>
            <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
              <li>Trước giờ chiếu từ 2 giờ trở lên: hoàn 100% giá trị đơn vé</li>
              <li>Dưới 2 giờ hoặc đã soát QR tại rạp: không hỗ trợ hủy trực tuyến</li>
            </ul>

            <dl className="space-y-2 border-t border-border/70 pt-3">
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted-foreground">Suất chiếu:</dt>
                <dd className="text-right font-bold text-foreground">
                  <span>{movieTitle}</span>
                  {booking.showtime?.startsAt ? (
                    <span className="block font-mono text-xs font-normal text-muted-foreground">
                      {formatDateTime(booking.showtime.startsAt)}
                    </span>
                  ) : null}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">Giá trị đơn vé:</dt>
                <dd className="shrink-0 whitespace-nowrap font-mono font-semibold text-foreground tabular-nums">
                  {formatCurrency(booking.totalAmountVnd)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="font-medium text-foreground">Số tiền hoàn lại (100%):</dt>
                <dd className="shrink-0 whitespace-nowrap font-mono text-base font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                  {formatCurrency(booking.totalAmountVnd)}
                </dd>
              </div>
            </dl>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="cancel-booking-reason" className="block text-xs font-medium text-foreground">
              Lý do hủy vé (tùy chọn)
            </label>
            <Input
              id="cancel-booking-reason"
              name="reason"
              type="text"
              maxLength={255}
              value={reason}
              disabled={cancelMutation.isPending}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Ví dụ: Thay đổi lịch trình cá nhân"
            />
          </div>

          {errorMessage ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-xs text-destructive dark:text-red-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          ) : null}
        </div>

        <DialogFooter className="grid grid-cols-1 gap-2.5 pt-2 sm:grid-cols-2 sm:gap-3 sm:justify-stretch">
          <Button
            type="button"
            variant="outline"
            className="rounded-xl"
            disabled={cancelMutation.isPending}
            onClick={() => handleOpenChange(false)}
          >
            Giữ lại vé
          </Button>
          <Button
            type="button"
            variant="destructive"
            className="rounded-xl"
            disabled={cancelMutation.isPending}
            onClick={() => cancelMutation.mutate()}
          >
            {cancelMutation.isPending ? (
              <>
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />
                Đang hủy vé...
              </>
            ) : (
              'Xác nhận hủy & Hoàn tiền'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
