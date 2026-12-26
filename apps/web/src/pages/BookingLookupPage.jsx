import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, Loader2, Search, ShieldCheck, Ticket } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { lookupBookingByCode } from '@/features/booking-lookup/booking-lookup-api';
import { normalizeBookingCodeInput, validateBookingCodeInput } from '@/features/booking-lookup/booking-lookup-utils';
import { BookingTicketCard } from '@/features/booking-lookup/BookingTicketCard';

/**
 * Trang Tra cứu vé bằng mã đặt chỗ cho khách vãng lai (Issue #40).
 * - Đồng bộ query `?code=...` trên URL (không lưu mã đặt chỗ hay dữ liệu vé vào Web Storage).
 * - Hiển thị thông tin vé đã che bớt email/SĐT (PII masking) và lỗi 404/422/429 rõ ràng.
 */
export function BookingLookupPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlCode = normalizeBookingCodeInput(searchParams.get('code') ?? '');
  const urlValidation = urlCode ? validateBookingCodeInput(urlCode) : null;
  const activeCode = urlValidation?.valid ? urlValidation.bookingCode : '';

  const [prevUrlCode, setPrevUrlCode] = useState(urlCode);
  const [inputCode, setInputCode] = useState(urlCode);
  const [formError, setFormError] = useState('');

  if (prevUrlCode !== urlCode) {
    setPrevUrlCode(urlCode);
    setInputCode(urlCode);
    setFormError('');
  }

  const lookupQuery = useQuery({
    queryKey: ['booking-lookup', activeCode],
    queryFn: ({ signal }) => lookupBookingByCode({ bookingCode: activeCode, signal }),
    enabled: Boolean(activeCode),
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });

  const validationError = formError || (urlValidation && !urlValidation.valid ? urlValidation.message : '');
  const isLoading = Boolean(activeCode) && lookupQuery.isFetching;
  const booking = activeCode && !lookupQuery.isError ? lookupQuery.data : null;
  const apiError =
    activeCode && lookupQuery.isError
      ? lookupQuery.error?.message || 'Không thể tra cứu thông tin vé lúc này. Vui lòng thử lại.'
      : '';

  function handleSubmit(event) {
    event.preventDefault();
    const check = validateBookingCodeInput(inputCode);
    if (!check.valid) {
      setFormError(check.message);
      return;
    }

    setFormError('');
    setInputCode(check.bookingCode);

    if (check.bookingCode === activeCode) {
      lookupQuery.refetch();
      return;
    }

    setSearchParams({ code: check.bookingCode }, { replace: false });
  }

  function handleReset() {
    setInputCode('');
    setFormError('');
    if (urlCode) {
      setSearchParams({}, { replace: false });
    }
  }

  return (
    <div className="cinema-ambient min-h-[calc(100vh-8rem)]">
      <section className="bg-cine-hero border-b border-border/70">
        <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
          <div className="space-y-3 text-center">
            <Badge variant="outline" className="border-primary/30 bg-primary/10 text-primary">
              <Ticket className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Tra cứu vé điện tử · Không cần đăng nhập
            </Badge>
            <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Tra cứu vé theo mã đặt chỗ
            </h1>
            <p className="mx-auto max-w-2xl text-sm text-muted-foreground sm:text-base">
              Nhập mã đặt chỗ từ màn hình thanh toán hoặc email xác nhận để kiểm tra thông tin suất chiếu, ghế ngồi và
              trạng thái vé.
            </p>
          </div>

          <Card className="mx-auto mt-6 max-w-2xl border-border/80 bg-card/95 shadow-sm">
            <CardContent className="p-4 sm:p-5">
              <form onSubmit={handleSubmit} noValidate className="space-y-3">
                <label htmlFor="booking-code-input" className="block text-sm font-medium text-foreground">
                  Mã đặt chỗ
                </label>
                <div className="flex flex-col gap-2.5 sm:flex-row">
                  <div className="relative flex-1">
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
                        if (formError) setFormError('');
                      }}
                      placeholder="Ví dụ: CVN-ABCD2345"
                      autoComplete="off"
                      spellCheck="false"
                      aria-invalid={Boolean(validationError)}
                      aria-describedby={validationError ? 'booking-code-error' : 'booking-code-hint'}
                      className="pl-9 font-mono uppercase"
                    />
                  </div>
                  <Button type="submit" disabled={isLoading} className="cta-glow w-full sm:w-auto">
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

                {validationError ? (
                  <p id="booking-code-error" role="alert" className="text-sm font-medium text-destructive">
                    {validationError}
                  </p>
                ) : (
                  <p id="booking-code-hint" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                    <ShieldCheck
                      className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                    Email và số điện thoại được che bớt tự động, dữ liệu tra cứu không lưu trên trình duyệt.
                  </p>
                )}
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
                <Skeleton className="h-56 w-full rounded-xl lg:col-span-5" />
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
                  <h2 className="text-sm font-semibold text-destructive">Không thể hiển thị thông tin vé</h2>
                  <p className="text-sm text-foreground">{apiError}</p>
                </div>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={handleReset}>
                Nhập mã khác
              </Button>
            </CardContent>
          </Card>
        ) : null}

        {!isLoading && !apiError && booking ? <BookingTicketCard booking={booking} /> : null}

        {!isLoading && !apiError && !booking ? (
          <Card className="border-dashed border-border bg-card/70">
            <CardContent className="flex flex-col items-center justify-center gap-2 py-10 text-center">
              <Ticket className="h-10 w-10 text-muted-foreground/70" aria-hidden="true" />
              <h2 className="text-base font-semibold text-foreground">Chưa có thông tin vé được hiển thị</h2>
              <p className="max-w-md text-sm text-muted-foreground">
                Hãy nhập mã đặt chỗ (ví dụ <span className="font-mono font-medium text-foreground">CVN-ABCD2345</span>)
                ở khung phía trên để xem chi tiết vé của bạn.
              </p>
            </CardContent>
          </Card>
        ) : null}
      </section>
    </div>
  );
}
