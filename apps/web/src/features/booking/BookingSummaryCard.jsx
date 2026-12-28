import { ArrowRight, Clock, Loader2, ReceiptText, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { formatCountdownSeconds } from '@/features/booking/seat-map-utils';
import { formatCurrency, formatDateTime } from '@/lib/intl';

/**
 * Thẻ tóm tắt đơn đặt vé cập nhật tức thì qua BookingContext + nút gửi thanh toán.
 */
export function BookingSummaryCard({
  formId = 'booking-checkout-contact-form',
  showtime,
  selectedSeats = [],
  concessions = [],
  ticketsTotalVnd = 0,
  concessionsTotalVnd = 0,
  totalAmountVnd = 0,
  isPricingReady = true,
  isPricingUnavailable = false,
  onRetryPricing,
  remainingSeconds = 0,
  isHoldExpired = false,
  isSubmitting = false,
  backToSeatsPath,
}) {
  return (
    <Card className="h-fit lg:sticky lg:top-20">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <ReceiptText className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>Tóm tắt đơn đặt vé</span>
          </CardTitle>
          {!isHoldExpired && remainingSeconds > 0 ? (
            <Badge variant="default" className="gap-1 font-mono text-xs" aria-live="polite">
              <Clock className="h-3 w-3" aria-hidden="true" />
              <span>{formatCountdownSeconds(remainingSeconds)}</span>
            </Badge>
          ) : null}
        </div>
        {showtime?.startsAt ? (
          <CardDescription>
            Suất chiếu {formatDateTime(showtime.startsAt)} · Định dạng {showtime.format}
          </CardDescription>
        ) : null}
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground">Ghế đang giữ ({selectedSeats.length})</p>
          <div className="flex flex-wrap gap-1.5">
            {selectedSeats.map((seat) => (
              <Badge key={seat.id} variant="secondary" className="font-mono">
                {seat.code || seat.id}
              </Badge>
            ))}
          </div>
        </div>

        {concessions.length > 0 ? (
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground">Combo bắp nước</p>
            <ul className="space-y-1 text-sm">
              {concessions.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-2">
                  <span className="truncate text-foreground">
                    {item.name} x{item.quantity}
                  </span>
                  <span className="shrink-0 font-medium text-foreground tabular-nums">
                    {formatCurrency(item.unitPriceVnd * item.quantity)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <Separator />

        <div className="space-y-1.5 text-sm">
          <div className="flex items-center justify-between gap-2 text-muted-foreground">
            <span>Tiền vé ({selectedSeats.length} ghế)</span>
            <span className="text-right tabular-nums">
              {!isPricingReady
                ? 'Đang tính...'
                : isPricingUnavailable
                  ? 'Tạm tính ở bước thanh toán'
                  : formatCurrency(ticketsTotalVnd)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 text-muted-foreground">
            <span>Combo bắp nước</span>
            <span className="tabular-nums">{formatCurrency(concessionsTotalVnd)}</span>
          </div>
          <div className="flex items-center justify-between gap-2 pt-2 text-base font-bold text-foreground">
            <span>Thành tiền:</span>
            <span className="text-right text-lg text-primary tabular-nums dark:text-rose-400">
              {!isPricingReady
                ? 'Đang tính...'
                : isPricingUnavailable
                  ? 'Tạm tính ở bước thanh toán'
                  : formatCurrency(totalAmountVnd)}
            </span>
          </div>
          {isPricingUnavailable && typeof onRetryPricing === 'function' ? (
            <div className="flex justify-end">
              <Button type="button" variant="link" size="sm" className="h-auto p-0 text-xs" onClick={onRetryPricing}>
                Thử tải lại bảng giá
              </Button>
            </div>
          ) : null}
          <p className="flex items-center gap-1.5 pt-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Thanh toán an toàn, xác thực giao dịch tự động</span>
          </p>
        </div>

        <div className="flex flex-col gap-2 pt-1">
          <Button
            type="submit"
            form={formId}
            disabled={isHoldExpired || isSubmitting || selectedSeats.length === 0}
            className="w-full"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Đang tạo đơn thanh toán...</span>
              </>
            ) : (
              <>
                <span>Xác nhận đặt vé</span>
                <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
              </>
            )}
          </Button>

          {backToSeatsPath ? (
            <Button asChild variant="outline" size="sm" className="w-full">
              <Link to={backToSeatsPath}>Quay lại đổi ghế</Link>
            </Button>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
