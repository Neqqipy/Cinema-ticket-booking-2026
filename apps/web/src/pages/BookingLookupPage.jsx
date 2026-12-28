import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, Loader2, Mail, Search, ShieldCheck, Ticket } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { lookupBookingByCode } from '@/features/booking-lookup/booking-lookup-api';
import { normalizeBookingCodeInput, validateLookupFormInput } from '@/features/booking-lookup/booking-lookup-utils';
import { BookingTicketCard } from '@/features/booking-lookup/BookingTicketCard';
import { formatCurrency } from '@/lib/intl';

/**
 * Trang Tra cứu vé bằng mã đặt chỗ kèm email xác minh cho khách vãng lai (Issue #40).
 * - Chỉ điền sẵn mã đặt chỗ từ `?code=...` nếu có; tuyệt đối không đưa email lên URL hay Web Storage.
 * - Gửi `POST /api/v1/bookings/lookup` qua JSON body và hiển thị thông tin vé đã che PII + mã QR.
 */
export function BookingLookupPage() {
  const [searchParams] = useSearchParams();
  const initialUrlCode = normalizeBookingCodeInput(searchParams.get('code') ?? '');

  const [inputCode, setInputCode] = useState(initialUrlCode);
  const [inputEmail, setInputEmail] = useState('');
  const [verifiedEmail, setVerifiedEmail] = useState('');
  const [bookingOverride, setBookingOverride] = useState(null);
  const [cancelSuccess, setCancelSuccess] = useState(null);
  const [formError, setFormError] = useState({ field: '', message: '' });

  const lookupMutation = useMutation({
    mutationFn: ({ bookingCode, email }) => lookupBookingByCode({ bookingCode, email }),
    onSuccess: (_data, variables) => {
      setVerifiedEmail(variables.email);
      setBookingOverride(null);
      setCancelSuccess(null);
    },
  });

  const isLoading = lookupMutation.isPending;
  const booking = bookingOverride ?? (lookupMutation.isSuccess ? lookupMutation.data : null);
  const apiError = lookupMutation.isError
    ? lookupMutation.error?.message || 'Không thể tra cứu thông tin vé lúc này. Vui lòng thử lại.'
    : '';

  function handleSubmit(event) {
    event.preventDefault();
    const check = validateLookupFormInput({ bookingCode: inputCode, email: inputEmail });
    if (!check.valid) {
      setFormError({ field: check.field, message: check.message });
      return;
    }

    setFormError({ field: '', message: '' });
    setBookingOverride(null);
    setCancelSuccess(null);
    setInputCode(check.bookingCode);
    setInputEmail(check.email);
    lookupMutation.mutate({ bookingCode: check.bookingCode, email: check.email });
  }

  function handleReset() {
    setInputCode('');
    setInputEmail('');
    setVerifiedEmail('');
    setBookingOverride(null);
    setCancelSuccess(null);
    setFormError({ field: '', message: '' });
    lookupMutation.reset();
  }

  function handleCancelled(result) {
    if (booking) {
      setBookingOverride({ ...booking, status: 'cancelled', qrPayload: null });
    }
    setCancelSuccess(result);
  }

  return (
    <div className="cinema-ambient min-h-[calc(100vh-8rem)]">
      <section className="bg-cine-hero border-b border-border/70">
        <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
          <div className="space-y-3 text-center">
            <Badge variant="accent">
              <Ticket className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Tra cứu vé điện tử · Không cần đăng nhập
            </Badge>
            <h1 className="text-2xl font-bold tracking-tight text-balance text-foreground sm:text-3xl">
              Tra cứu vé theo mã đặt chỗ
            </h1>
            <p className="mx-auto max-w-2xl text-sm text-pretty text-muted-foreground sm:text-base">
              Nhập mã đặt chỗ kèm email đã dùng khi đặt vé để xác minh và xem thông tin suất chiếu, ghế ngồi cùng mã QR
              vào rạp.
            </p>
          </div>

          <Card className="mx-auto mt-6 max-w-2xl border-border/80 bg-card/95 shadow-sm">
            <CardContent className="p-4 sm:p-5">
              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label htmlFor="booking-code-input" className="block text-sm font-medium text-foreground">
                      Mã đặt chỗ
                    </label>
                    <div className="relative">
                      <Search
                        className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <Input
                        id="booking-code-input"
                        name="bookingCode"
                        type="text"
                        value={inputCode}
                        onChange={(e) => {
                          setInputCode(e.target.value);
                          if (formError.message) setFormError({ field: '', message: '' });
                        }}
                        placeholder="Ví dụ: CVN-ABCD2345"
                        autoComplete="off"
                        spellCheck="false"
                        aria-invalid={formError.field === 'bookingCode'}
                        aria-describedby={formError.field === 'bookingCode' ? 'booking-lookup-error' : undefined}
                        className="pl-9 font-mono uppercase"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="booking-email-input" className="block text-sm font-medium text-foreground">
                      Email đặt vé
                    </label>
                    <div className="relative">
                      <Mail
                        className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <Input
                        id="booking-email-input"
                        name="email"
                        type="email"
                        value={inputEmail}
                        onChange={(e) => {
                          setInputEmail(e.target.value);
                          if (formError.message) setFormError({ field: '', message: '' });
                        }}
                        placeholder="khach@example.com"
                        autoComplete="email"
                        aria-invalid={formError.field === 'email'}
                        aria-describedby={formError.field === 'email' ? 'booking-lookup-error' : undefined}
                        className="pl-9"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-col items-stretch justify-between gap-3 sm:flex-row sm:items-center">
                  <p id="booking-code-hint" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                    <ShieldCheck
                      className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                    Email chỉ dùng để đối chiếu bảo mật, không hiển thị trên địa chỉ trình duyệt và không lưu trên thiết
                    bị.
                  </p>

                  <Button type="submit" disabled={isLoading} className="cta-glow w-full shrink-0 sm:w-auto">
                    {isLoading ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                        Đang tra cứu...
                      </>
                    ) : (
                      <>
                        <Search className="mr-2 h-4 w-4" aria-hidden="true" />
                        Tra cứu vé
                      </>
                    )}
                  </Button>
                </div>

                {formError.message ? (
                  <p
                    id="booking-lookup-error"
                    role="alert"
                    className="text-sm font-medium text-destructive dark:text-red-400"
                  >
                    {formError.message}
                  </p>
                ) : null}
              </form>
            </CardContent>
          </Card>
        </div>
      </section>

      <section className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        {isLoading ? (
          <Card className="border-border/80 bg-card">
            <CardContent className="space-y-4 p-6" aria-busy="true" aria-label="Đang tải thông tin vé">
              <div className="flex items-center justify-between gap-4">
                <Skeleton className="h-6 w-48" />
                <Skeleton className="h-6 w-28" />
              </div>
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <Skeleton className="h-64 w-full rounded-xl lg:col-span-5" />
                <div className="space-y-3 lg:col-span-7">
                  <Skeleton className="h-5 w-40" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-5/6" />
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-10 w-full" />
                </div>
              </div>
            </CardContent>
          </Card>
        ) : null}

        {!isLoading && apiError ? (
          <Card role="alert" className="border-destructive/40 bg-destructive/5">
            <CardContent className="flex flex-col items-start justify-between gap-4 p-5 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden="true" />
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold text-destructive dark:text-red-400">
                    Không thể hiển thị thông tin vé
                  </h2>
                  <p className="text-sm text-foreground">{apiError}</p>
                </div>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={handleReset}>
                Nhập lại thông tin
              </Button>
            </CardContent>
          </Card>
        ) : null}

        {!isLoading && !apiError && cancelSuccess ? (
          <Card role="status" className="mb-5 border-emerald-600/40 bg-emerald-600/10">
            <CardContent className="flex items-start gap-3 p-4 text-sm">
              <CheckCircle2
                className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400"
                aria-hidden="true"
              />
              <div className="space-y-0.5">
                <p className="font-semibold text-foreground">
                  Đã hủy vé <span className="font-mono">{cancelSuccess.bookingCode}</span> thành công
                </p>
                <p className="text-muted-foreground">
                  {cancelSuccess.refunded
                    ? `Khoản tiền ${formatCurrency(cancelSuccess.refundAmountVnd)} đã được hoàn lại và thông báo xác nhận hủy sẽ được gửi tới email của bạn.`
                    : cancelSuccess.refundStatus === 'pending_reconciliation'
                      ? `Ghế đã được giải phóng. Yêu cầu hoàn ${formatCurrency(cancelSuccess.refundAmountVnd)} đang được hệ thống đối soát xử lý.`
                      : 'Ghế đã được giải phóng và thông báo xác nhận hủy sẽ được gửi tới email của bạn.'}
                </p>
              </div>
            </CardContent>
          </Card>
        ) : null}

        {!isLoading && !apiError && booking ? (
          <BookingTicketCard booking={booking} verifiedEmail={verifiedEmail} onCancelled={handleCancelled} />
        ) : null}

        {!isLoading && !apiError && !booking ? (
          <Card className="border-dashed border-border bg-card/70">
            <CardContent className="flex flex-col items-center justify-center gap-2 py-10 text-center">
              <Ticket className="h-10 w-10 text-muted-foreground/70" aria-hidden="true" />
              <h2 className="text-base font-semibold text-foreground">Chưa có thông tin vé được hiển thị</h2>
              <p className="max-w-md text-sm text-muted-foreground">
                Hãy nhập mã đặt chỗ (ví dụ <span className="font-mono font-medium text-foreground">CVN-ABCD2345</span>)
                và email đã đặt vé ở khung phía trên để xem vé điện tử của bạn.
              </p>
            </CardContent>
          </Card>
        ) : null}
      </section>
    </div>
  );
}
