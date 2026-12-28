import { useId, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Coffee,
  Loader2,
  QrCode,
  ShieldAlert,
  Ticket,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { QrCameraScanner } from '@/features/staff-check-in/QrCameraScanner';
import { buildCheckInRequestPayload, CHECK_IN_FEEDBACK_KINDS } from '@/features/staff-check-in/check-in-feedback';
import { formatCurrency, formatDate, formatDateTime, formatTime } from '@/lib/intl';
import { cn } from '@/lib/utils';

const FEEDBACK_APPEARANCE = {
  [CHECK_IN_FEEDBACK_KINDS.SUCCESS]: {
    container: 'border-success/50 bg-success/10',
    badgeVariant: 'success',
    badgeLabel: 'Hợp lệ - Đã vào rạp',
    icon: CheckCircle2,
    iconClass: 'text-success',
    ariaRole: 'status',
  },
  [CHECK_IN_FEEDBACK_KINDS.ALREADY_USED]: {
    container: 'border-warning/60 bg-warning/10',
    badgeVariant: 'warning',
    badgeLabel: 'Đã sử dụng',
    icon: AlertTriangle,
    iconClass: 'text-warning',
    ariaRole: 'alert',
  },
  [CHECK_IN_FEEDBACK_KINDS.WRONG_CINEMA]: {
    container: 'border-destructive/60 bg-destructive/10',
    badgeVariant: 'destructive',
    badgeLabel: 'Sai cụm rạp',
    icon: ShieldAlert,
    iconClass: 'text-destructive',
    ariaRole: 'alert',
  },
  [CHECK_IN_FEEDBACK_KINDS.INVALID]: {
    container: 'border-destructive/60 bg-destructive/10',
    badgeVariant: 'destructive',
    badgeLabel: 'Không hợp lệ',
    icon: XCircle,
    iconClass: 'text-destructive',
    ariaRole: 'alert',
  },
};

function FeedbackDetails({ feedback }) {
  if (!feedback) {
    return (
      <div className="flex h-full flex-col justify-between gap-4 rounded-xl border border-border bg-secondary/30 p-5">
        <div className="space-y-2">
          <div className="inline-flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Ticket className="size-5" aria-hidden="true" />
          </div>
          <h2 className="text-base font-bold text-foreground">Sẵn sàng soát vé</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Quét mã QR hoặc nhập mã đặt chỗ để xác nhận khán giả vào rạp. Kết quả màu sắc và âm báo sẽ hiển thị ngay tại
            đây.
          </p>
        </div>

        <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
          <div className="rounded-lg border border-border bg-card px-3 py-2">
            <dt className="font-semibold text-success">Hợp lệ</dt>
            <dd className="mt-0.5 text-muted-foreground">Chuyển ngay sang Đã vào rạp</dd>
          </div>
          <div className="rounded-lg border border-border bg-card px-3 py-2">
            <dt className="font-semibold text-warning">Đã dùng</dt>
            <dd className="mt-0.5 text-muted-foreground">Hiện giờ soát trước đó</dd>
          </div>
          <div className="rounded-lg border border-border bg-card px-3 py-2">
            <dt className="font-semibold text-destructive dark:text-red-400">Sai cụm rạp</dt>
            <dd className="mt-0.5 text-muted-foreground">Vé ngoài phạm vi rạp</dd>
          </div>
          <div className="rounded-lg border border-border bg-card px-3 py-2">
            <dt className="font-semibold text-destructive dark:text-red-400">Không hợp lệ</dt>
            <dd className="mt-0.5 text-muted-foreground">Chưa thanh toán / hủy / sai QR</dd>
          </div>
        </dl>
      </div>
    );
  }

  const appearance = FEEDBACK_APPEARANCE[feedback.kind] ?? FEEDBACK_APPEARANCE[CHECK_IN_FEEDBACK_KINDS.INVALID];
  const Icon = appearance.icon;
  const ticket = feedback.ticket;

  return (
    <div
      role={appearance.ariaRole}
      aria-live={appearance.ariaRole === 'alert' ? 'assertive' : 'polite'}
      data-slot="check-in-feedback"
      data-feedback-kind={feedback.kind}
      className={cn(
        'flex h-full flex-col justify-between gap-4 rounded-xl border-2 p-5 transition-colors',
        appearance.container,
      )}
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Icon className={cn('size-6 shrink-0', appearance.iconClass)} aria-hidden="true" />
            <div>
              <Badge variant={appearance.badgeVariant}>{appearance.badgeLabel}</Badge>
              <h2 className="mt-1 text-lg font-extrabold tracking-tight text-foreground">{feedback.title}</h2>
            </div>
          </div>

          {feedback.timestampLabel ? (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
              <Clock className="size-3.5" aria-hidden="true" />
              {feedback.timestampLabel}
            </span>
          ) : null}
        </div>

        <p className="text-sm leading-relaxed text-foreground/90">{feedback.description}</p>

        {ticket ? (
          <div className="space-y-3 rounded-lg border border-border/80 bg-card/95 p-3.5 text-sm shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
              <div>
                <p className="text-xs text-muted-foreground">Mã đặt chỗ</p>
                <p className="font-mono text-base font-bold tracking-wider text-foreground">{ticket.bookingCode}</p>
              </div>
              <div className="text-right">
                <p className="text-xs text-muted-foreground">Khán giả</p>
                <p className="font-semibold text-foreground">{ticket.customerName}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
              <div>
                <span className="text-muted-foreground">Phim:</span>{' '}
                <span className="font-semibold text-foreground">{ticket.movieTitle}</span>
              </div>
              <div>
                <span className="text-muted-foreground">Phòng chiếu:</span>{' '}
                <span className="font-semibold text-foreground">{ticket.auditoriumName}</span>
              </div>
              <div>
                <span className="text-muted-foreground">Suất chiếu:</span>{' '}
                <span className="font-semibold text-foreground">
                  {formatTime(ticket.showtimeStartsAt)} ({formatDate(ticket.showtimeStartsAt)})
                </span>
              </div>
              <div>
                <span className="text-muted-foreground">Tổng tiền:</span>{' '}
                <span className="font-semibold text-foreground">{formatCurrency(ticket.totalAmountVnd)}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">Ghế ({ticket.seatCount}):</span>
              {(ticket.seats ?? []).map((seat) => (
                <Badge key={seat} variant="accent" className="font-mono text-xs">
                  {seat}
                </Badge>
              ))}
            </div>

            {Array.isArray(ticket.concessions) && ticket.concessions.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5 border-t border-border pt-2 text-xs">
                <Coffee className="size-3.5 text-muted-foreground" aria-hidden="true" />
                <span className="font-medium text-muted-foreground">Bắp nước:</span>
                <span className="font-semibold text-foreground">
                  {ticket.concessions.map((item) => `${item.name} x${item.quantity}`).join(', ')}
                </span>
              </div>
            ) : null}

            <div className="border-t border-border pt-2 text-xs text-muted-foreground">
              Đã soát lúc <strong className="text-foreground">{formatDateTime(ticket.checkedInAt)}</strong>
              {ticket.checkedInByName ? ` bởi ${ticket.checkedInByName}` : ''}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Khu vực nhập mã / quét QR và hiển thị phản hồi tức thì cho nhân viên rạp (tối ưu từ mobile 320px đến tablet 768px+).
 */
export function QrScannerPanel({
  onCheckIn,
  isPending = false,
  feedback = null,
  recentScans = [],
  soundEnabled = true,
  onToggleSound,
}) {
  const inputId = useId();
  const inputRef = useRef(null);
  const [ticketInput, setTicketInput] = useState('');
  const [validationError, setValidationError] = useState('');

  async function processRawValue(rawValue, { clearInputOnSuccess = false } = {}) {
    const built = buildCheckInRequestPayload(rawValue);
    if (!built.ok) {
      setValidationError(built.message);
      return;
    }

    setValidationError('');
    const result = await onCheckIn(built);
    if (result?.ok && clearInputOnSuccess) {
      setTicketInput('');
      inputRef.current?.focus();
    }
  }

  async function handleFormSubmit(event) {
    event.preventDefault();
    if (isPending) {
      return;
    }
    await processRawValue(ticketInput, { clearInputOnSuccess: true });
  }

  function handleClearInput() {
    setTicketInput('');
    setValidationError('');
    inputRef.current?.focus();
  }

  return (
    <Card className="overflow-hidden">
      <CardHeader className="flex flex-col gap-3 border-b border-border bg-secondary/25 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
            <QrCode className="size-5 text-primary" aria-hidden="true" />
            <span>Quầy soát vé QR & Nhập mã đặt chỗ</span>
          </CardTitle>
          <CardDescription>Hỗ trợ quét QR bằng camera, máy quét USB hoặc nhập tay mã đặt chỗ dự phòng.</CardDescription>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-pressed={soundEnabled}
          onClick={onToggleSound}
          className="h-11 shrink-0 self-start px-3.5 sm:self-auto"
        >
          {soundEnabled ? (
            <>
              <Volume2 className="size-4 text-success" aria-hidden="true" />
              <span>Âm báo: Bật</span>
            </>
          ) : (
            <>
              <VolumeX className="size-4 text-muted-foreground" aria-hidden="true" />
              <span>Âm báo: Tắt</span>
            </>
          )}
        </Button>
      </CardHeader>

      <CardContent className="p-4 sm:p-5">
        <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
          <div className="space-y-4 md:col-span-6">
            <form onSubmit={handleFormSubmit} noValidate className="space-y-3">
              <div className="space-y-1.5">
                <label htmlFor={inputId} className="block text-sm font-semibold text-foreground">
                  Mã đặt chỗ hoặc dữ liệu mã QR
                </label>
                <div className="flex flex-col gap-2 sm:flex-row md:flex-col">
                  <div className="relative flex-1">
                    <Input
                      ref={inputRef}
                      id={inputId}
                      name="ticketCode"
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      value={ticketInput}
                      onChange={(event) => {
                        setTicketInput(event.target.value);
                        if (validationError) {
                          setValidationError('');
                        }
                      }}
                      placeholder="Nhập CVN-20261225-XXXX hoặc dán mã QR"
                      aria-invalid={validationError ? 'true' : undefined}
                      aria-describedby={validationError ? `${inputId}-error` : `${inputId}-hint`}
                      className="h-12 pr-10 font-mono text-base tracking-wide"
                    />
                    {ticketInput ? (
                      <button
                        type="button"
                        onClick={handleClearInput}
                        aria-label="Xóa mã vé đang nhập"
                        className="absolute top-1/2 right-2 inline-flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <X className="size-4" aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>

                  <Button
                    type="submit"
                    size="lg"
                    disabled={isPending}
                    className="h-12 w-full shrink-0 px-5 text-base font-bold sm:w-auto md:w-full"
                  >
                    {isPending ? (
                      <>
                        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                        <span>Đang soát...</span>
                      </>
                    ) : (
                      <span>Xác nhận vào rạp</span>
                    )}
                  </Button>
                </div>

                {validationError ? (
                  <p
                    id={`${inputId}-error`}
                    role="alert"
                    className="text-xs font-medium text-destructive dark:text-red-400"
                  >
                    {validationError}
                  </p>
                ) : (
                  <p id={`${inputId}-hint`} className="text-xs text-muted-foreground">
                    Nhấn Enter sau khi nhập mã hoặc quét bằng đầu đọc USB để xác nhận ngay.
                  </p>
                )}
              </div>
            </form>

            <QrCameraScanner
              isBusy={isPending}
              onScan={(rawValue) => {
                setTicketInput(rawValue);
                processRawValue(rawValue, { clearInputOnSuccess: false });
              }}
            />

            {recentScans.length > 0 ? (
              <div className="space-y-2 border-t border-border pt-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Lượt soát gần đây trong phiên
                </p>
                <ul className="flex flex-wrap gap-2">
                  {recentScans.map((item) => (
                    <li key={item.id}>
                      <Badge
                        variant={
                          item.kind === CHECK_IN_FEEDBACK_KINDS.SUCCESS
                            ? 'success'
                            : item.kind === CHECK_IN_FEEDBACK_KINDS.ALREADY_USED
                              ? 'warning'
                              : 'destructive'
                        }
                        className="font-mono text-[11px]"
                      >
                        {item.bookingCode} · {item.timeLabel}
                      </Badge>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>

          <div className="md:col-span-6">
            <FeedbackDetails feedback={feedback} />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
