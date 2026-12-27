import { useMemo, useState } from 'react';
import { Check, RefreshCw, ShieldAlert, Users } from 'lucide-react';
import { DataTable, useDataTableUrlState } from '@/components/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast-context';
import { useAuth } from '@/features/auth/auth-context';
import { ROLES } from '@/features/auth/roles';
import { getTodayVnDate } from '@/features/catalog/movie-filters';
import {
  useShowtimeAttendeesQuery,
  useStaffAuditoriumsQuery,
  useStaffCheckInMutation,
  useStaffCinemasQuery,
  useStaffMoviesQuery,
  useStaffShowtimesQuery,
} from '@/features/staff-check-in/api';
import { AttendeeProgressCards } from '@/features/staff-check-in/AttendeeProgressCards';
import {
  CHECK_IN_FEEDBACK_KINDS,
  classifyCheckInError,
  playCheckInTone,
} from '@/features/staff-check-in/check-in-feedback';
import { QrScannerPanel } from '@/features/staff-check-in/QrScannerPanel';
import { formatCurrency, formatDateTime, formatTime } from '@/lib/intl';
import { cn } from '@/lib/utils';

const ATTENDEE_SORTABLE_COLUMNS = ['createdAt', 'checkedInAt', 'bookingCode', 'customerName'];
const ATTENDEE_PAGE_SIZE_OPTIONS = [5, 10, 20, 50];

const ATTENDEE_FILTER_DEFINITIONS = {
  checkedIn: { defaultValue: '', allowedValues: ['true', 'false'] },
  status: { defaultValue: '', allowedValues: ['confirmed', 'pending_payment', 'cancelled', 'expired'] },
};

const SHOWTIME_STATUS_META = {
  on_sale: { label: 'Đang mở bán', variant: 'success' },
  started: { label: 'Đang chiếu', variant: 'accent' },
  completed: { label: 'Đã kết thúc', variant: 'secondary' },
  cancelled: { label: 'Đã hủy', variant: 'destructive' },
  draft: { label: 'Nháp', variant: 'outline' },
};

const BOOKING_STATUS_META = {
  confirmed: { label: 'Đã thanh toán', variant: 'secondary' },
  pending_payment: { label: 'Chờ thanh toán', variant: 'warning' },
  cancelled: { label: 'Đã hủy', variant: 'destructive' },
  expired: { label: 'Hết hạn', variant: 'outline' },
};

const CHECK_IN_ELIGIBLE_SHOWTIME_STATUSES = new Set(['on_sale', 'started']);

function renderAttendeeStatusBadge(row) {
  if (row.checkedInAt) {
    return (
      <div className="space-y-0.5">
        <Badge variant="success">Đã vào rạp</Badge>
        <p className="text-xs text-muted-foreground">{formatDateTime(row.checkedInAt)}</p>
        {row.checkedInByName ? <p className="text-[11px] text-muted-foreground">Bởi {row.checkedInByName}</p> : null}
      </div>
    );
  }
  if (row.status === 'confirmed') {
    return <Badge variant="warning">Chưa vào rạp</Badge>;
  }
  const meta = BOOKING_STATUS_META[row.status] ?? { label: row.status, variant: 'outline' };
  return <Badge variant={meta.variant}>{meta.label}</Badge>;
}

/**
 * Trang Nhân viên rạp (Staff/Manager/Admin) soát vé QR và theo dõi danh sách khán giả theo suất chiếu trong ngày.
 */
export function StaffCheckInPage() {
  const { user } = useAuth();
  const toast = useToast();
  const isAdmin = user?.role === ROLES.ADMIN;

  const [selectedDate, setSelectedDate] = useState(() => getTodayVnDate());
  const [adminCinemaId, setAdminCinemaId] = useState('');
  const [selectedShowtimeId, setSelectedShowtimeId] = useState('');
  const [showAllShowtimes, setShowAllShowtimes] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [feedback, setFeedback] = useState(null);
  const [recentScans, setRecentScans] = useState([]);

  const effectiveCinemaId = isAdmin ? adminCinemaId : (user?.cinemaId ?? '');
  const hasCinemaScope = isAdmin || Boolean(effectiveCinemaId);

  const cinemasQuery = useStaffCinemasQuery();
  const moviesQuery = useStaffMoviesQuery();
  const auditoriumsQuery = useStaffAuditoriumsQuery(effectiveCinemaId);
  const showtimesQuery = useStaffShowtimesQuery({
    cinemaId: effectiveCinemaId,
    date: selectedDate,
    enabled: hasCinemaScope,
  });

  const cinemas = useMemo(() => cinemasQuery.data?.data ?? [], [cinemasQuery.data]);
  const movies = useMemo(() => moviesQuery.data?.data ?? [], [moviesQuery.data]);
  const auditoriums = useMemo(() => auditoriumsQuery.data?.data ?? [], [auditoriumsQuery.data]);

  const cinemaNameById = useMemo(() => new Map(cinemas.map((item) => [item.id, item.name])), [cinemas]);
  const movieTitleById = useMemo(() => new Map(movies.map((item) => [item.id, item.title])), [movies]);
  const auditoriumById = useMemo(() => new Map(auditoriums.map((item) => [item.id, item])), [auditoriums]);

  const assignedCinemaName = useMemo(() => {
    if (!effectiveCinemaId) {
      return isAdmin ? 'Toàn hệ thống' : null;
    }
    return cinemaNameById.get(effectiveCinemaId) ?? null;
  }, [cinemaNameById, effectiveCinemaId, isAdmin]);

  const showtimesOfDay = useMemo(() => {
    const raw = showtimesQuery.data?.data ?? [];
    return raw.filter((item) => item.status !== 'draft');
  }, [showtimesQuery.data]);

  const activeShowtime = useMemo(() => {
    if (showtimesOfDay.length === 0) {
      return null;
    }
    const matched = showtimesOfDay.find((item) => item.id === selectedShowtimeId);
    if (matched) {
      return matched;
    }
    return (
      showtimesOfDay.find((item) => item.status === 'started') ??
      showtimesOfDay.find((item) => item.status === 'on_sale') ??
      showtimesOfDay[0]
    );
  }, [showtimesOfDay, selectedShowtimeId]);

  const activeShowtimeId = activeShowtime?.id ?? '';

  const INITIAL_VISIBLE_SHOWTIMES = 6;
  const hasMoreShowtimes = showtimesOfDay.length > INITIAL_VISIBLE_SHOWTIMES;
  const visibleShowtimes = useMemo(() => {
    if (showAllShowtimes || !hasMoreShowtimes) {
      return showtimesOfDay;
    }
    const initial = showtimesOfDay.slice(0, INITIAL_VISIBLE_SHOWTIMES);
    if (activeShowtimeId && !initial.some((item) => item.id === activeShowtimeId)) {
      const selectedItem = showtimesOfDay.find((item) => item.id === activeShowtimeId);
      if (selectedItem) {
        return [...initial.slice(0, INITIAL_VISIBLE_SHOWTIMES - 1), selectedItem];
      }
    }
    return initial;
  }, [showtimesOfDay, showAllShowtimes, hasMoreShowtimes, activeShowtimeId]);

  const formatShowtimeRoom = (auditoriumName, format) => {
    const baseName = auditoriumName ?? 'Phòng chiếu';
    if (!format || baseName.toUpperCase().includes(format.toUpperCase())) {
      return baseName;
    }
    return `${baseName} · ${format}`;
  };

  const attendeeTableState = useDataTableUrlState({
    defaultPageSize: 5,
    pageSizeOptions: ATTENDEE_PAGE_SIZE_OPTIONS,
    sortableColumns: ATTENDEE_SORTABLE_COLUMNS,
    defaultSort: { key: 'createdAt', direction: 'desc' },
    filterDefinitions: ATTENDEE_FILTER_DEFINITIONS,
  });

  const attendeesQuery = useShowtimeAttendeesQuery(activeShowtimeId, attendeeTableState.queryParams, {
    enabled: hasCinemaScope && Boolean(activeShowtimeId),
  });

  const checkInMutation = useStaffCheckInMutation();

  function appendRecentScan(entry) {
    setRecentScans((prev) => [entry, ...prev].slice(0, 5));
  }

  async function handleCheckIn(builtPayload) {
    try {
      const response = await checkInMutation.mutateAsync(builtPayload.body);
      const ticket = response?.data;
      const timeLabel = formatTime(ticket?.checkedInAt ?? new Date());

      playCheckInTone(CHECK_IN_FEEDBACK_KINDS.SUCCESS, { enabled: soundEnabled });
      setFeedback({
        kind: CHECK_IN_FEEDBACK_KINDS.SUCCESS,
        title: 'Vé hợp lệ - Đã xác nhận vào rạp',
        description: `Khán giả ${ticket.customerName} đã check-in thành công cho ghế ${(ticket.seats ?? []).join(', ')}.`,
        ticket,
        timestampLabel: timeLabel,
      });

      appendRecentScan({
        id: `${ticket.bookingCode}-${Date.now()}`,
        bookingCode: ticket.bookingCode,
        kind: CHECK_IN_FEEDBACK_KINDS.SUCCESS,
        timeLabel,
      });

      toast.success('Soát vé thành công', `${ticket.bookingCode} - ${ticket.customerName}`);

      let scopeChanged = false;
      if (ticket?.showtimeStartsAt) {
        const ticketDate = getTodayVnDate(new Date(ticket.showtimeStartsAt));
        if (ticketDate && ticketDate !== selectedDate) {
          setSelectedDate(ticketDate);
          scopeChanged = true;
        }
      }
      if (isAdmin && adminCinemaId && ticket?.cinemaId && ticket.cinemaId !== adminCinemaId) {
        setAdminCinemaId(ticket.cinemaId);
        scopeChanged = true;
      }
      if (ticket?.showtimeId && ticket.showtimeId !== activeShowtimeId) {
        setSelectedShowtimeId(ticket.showtimeId);
        scopeChanged = true;
      }
      if (scopeChanged) {
        attendeeTableState.setPage(1);
      }

      return { ok: true, ticket };
    } catch (err) {
      const classified = classifyCheckInError(err, {
        assignedCinemaName,
        inputValue: builtPayload.bookingCode,
      });
      const timeLabel = formatTime(new Date());

      playCheckInTone(classified.kind, { enabled: soundEnabled });
      setFeedback({
        ...classified,
        ticket: null,
        timestampLabel: timeLabel,
      });

      appendRecentScan({
        id: `${builtPayload.bookingCode}-${Date.now()}`,
        bookingCode: builtPayload.bookingCode,
        kind: classified.kind,
        timeLabel,
      });

      toast.error(classified.title, classified.description);
      return { ok: false, error: classified };
    }
  }

  const canQuickCheckInRow = CHECK_IN_ELIGIBLE_SHOWTIME_STATUSES.has(activeShowtime?.status);

  const attendeeColumns = useMemo(
    () => [
      {
        key: 'bookingCode',
        header: 'Mã đặt chỗ',
        sortable: true,
        render: (row) => (
          <div className="space-y-0.5">
            <p className="font-mono text-xs font-bold tracking-wide text-foreground sm:text-sm">{row.bookingCode}</p>
            <p className="text-xs text-muted-foreground">{row.seatCount} ghế</p>
          </div>
        ),
      },
      {
        key: 'customerName',
        header: 'Khán giả',
        sortable: true,
        render: (row) => (
          <div className="min-w-0">
            <p className="truncate font-semibold text-foreground">{row.customerName}</p>
            <p className="text-xs text-muted-foreground">Đặt lúc {formatDateTime(row.createdAt)}</p>
          </div>
        ),
      },
      {
        key: 'seats',
        header: 'Ghế',
        render: (row) => (
          <div className="flex flex-wrap gap-1">
            {(row.seats ?? []).length > 0 ? (
              row.seats.map((seat) => (
                <Badge key={seat} variant="outline" className="font-mono text-xs">
                  {seat}
                </Badge>
              ))
            ) : (
              <span className="text-xs text-muted-foreground">--</span>
            )}
          </div>
        ),
      },
      {
        key: 'totalAmountVnd',
        header: 'Tổng tiền',
        align: 'right',
        render: (row) => (
          <span className="font-medium tabular-nums whitespace-nowrap">{formatCurrency(row.totalAmountVnd)}</span>
        ),
      },
      {
        key: 'checkedInAt',
        header: 'Trạng thái vào rạp',
        sortable: true,
        render: (row) => renderAttendeeStatusBadge(row),
      },
      {
        key: 'actions',
        header: 'Thao tác',
        align: 'right',
        render: (row) => {
          const isEligibleBooking = row.status === 'confirmed' && !row.checkedInAt;
          if (row.checkedInAt) {
            return (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-success">
                <Check className="size-3.5" aria-hidden="true" />
                Đã soát
              </span>
            );
          }
          return (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={
                !isEligibleBooking ||
                !canQuickCheckInRow ||
                checkInMutation.isPending ||
                attendeesQuery.isPlaceholderData
              }
              onClick={() =>
                handleCheckIn({
                  ok: true,
                  method: 'manual',
                  bookingCode: row.bookingCode,
                  body: { bookingCode: row.bookingCode },
                })
              }
            >
              Soát vé
            </Button>
          );
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      canQuickCheckInRow,
      checkInMutation.isPending,
      attendeesQuery.isPlaceholderData,
      soundEnabled,
      assignedCinemaName,
      activeShowtimeId,
      selectedDate,
    ],
  );

  const attendees = attendeesQuery.data?.data ?? [];
  const attendeesSummary = attendeesQuery.data?.summary;
  const attendeesMeta = attendeesQuery.data?.meta;

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-balance text-foreground sm:text-3xl">
            Soát vé QR và danh sách khán giả
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {assignedCinemaName
              ? `Phạm vi cụm rạp: ${assignedCinemaName}`
              : 'Quét mã QR hoặc nhập mã đặt chỗ và tra cứu nhanh danh sách khán giả theo suất chiếu.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin ? (
            <div className="w-full sm:w-auto">
              <label htmlFor="staff-cinema-select" className="sr-only">
                Chọn cụm rạp
              </label>
              <select
                id="staff-cinema-select"
                aria-label="Chọn cụm rạp"
                value={adminCinemaId}
                onChange={(event) => {
                  setAdminCinemaId(event.target.value);
                  setSelectedShowtimeId('');
                  attendeeTableState.setPage(1);
                }}
                className="h-11 w-full truncate rounded-lg border border-input bg-card py-2 pr-8 pl-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-56"
              >
                <option value="">Tất cả cụm rạp</option>
                {cinemas.map((cinema) => (
                  <option key={cinema.id} value={cinema.id}>
                    {cinema.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <div className="w-full sm:w-40">
            <label htmlFor="staff-showtime-date" className="sr-only">
              Ngày chiếu
            </label>
            <Input
              id="staff-showtime-date"
              type="date"
              aria-label="Ngày chiếu"
              value={selectedDate}
              onChange={(event) => {
                if (event.target.value) {
                  setSelectedDate(event.target.value);
                  setSelectedShowtimeId('');
                  attendeeTableState.setPage(1);
                }
              }}
              className="h-11 w-full bg-card tabular-nums"
            />
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-11 px-4"
            onClick={() => {
              showtimesQuery.refetch();
              if (activeShowtimeId) {
                attendeesQuery.refetch();
              }
            }}
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            <span>Làm mới</span>
          </Button>
        </div>
      </header>

      {!hasCinemaScope ? (
        <Card className="border-destructive/50 bg-destructive/10">
          <CardContent className="flex items-start gap-3 p-5">
            <ShieldAlert className="mt-0.5 size-5 shrink-0 text-destructive" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-bold text-foreground">Tài khoản chưa được phân công cụm rạp</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Vui lòng liên hệ Quản trị viên để gắn cụm rạp phụ trách trước khi thực hiện soát vé tại quầy.
              </p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <>
          <QrScannerPanel
            onCheckIn={handleCheckIn}
            isPending={checkInMutation.isPending}
            feedback={feedback}
            recentScans={recentScans}
            soundEnabled={soundEnabled}
            onToggleSound={() => setSoundEnabled((prev) => !prev)}
          />

          <Card>
            <CardHeader className="flex flex-col gap-3 border-b border-border bg-secondary/25 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
                  <Users className="size-5 text-primary" aria-hidden="true" />
                  <span>Suất chiếu trong ngày & Danh sách khán giả</span>
                </CardTitle>
                <CardDescription>
                  Chọn suất chiếu để xem tiến độ vào rạp và tra cứu nhanh theo mã đặt chỗ hoặc trạng thái soát vé.
                </CardDescription>
              </div>

              {showtimesOfDay.length > 0 ? (
                <div className="w-full shrink-0 sm:w-[26rem] sm:max-w-full">
                  <label htmlFor="staff-showtime-select" className="sr-only">
                    Chọn suất chiếu
                  </label>
                  <select
                    id="staff-showtime-select"
                    aria-label="Chọn suất chiếu"
                    value={activeShowtimeId}
                    onChange={(event) => {
                      setSelectedShowtimeId(event.target.value);
                      attendeeTableState.setPage(1);
                    }}
                    className="h-10 w-full truncate rounded-lg border border-input bg-card py-2 pr-8 pl-3 text-sm font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {showtimesOfDay.map((st) => {
                      const movieTitle = movieTitleById.get(st.movieId) ?? 'Suất chiếu';
                      const roomLabel = formatShowtimeRoom(auditoriumById.get(st.auditoriumId)?.name, st.format);
                      return (
                        <option key={st.id} value={st.id}>
                          {formatTime(st.startsAt)} · {movieTitle} ({roomLabel})
                        </option>
                      );
                    })}
                  </select>
                </div>
              ) : null}
            </CardHeader>

            <CardContent className="space-y-4 p-4 sm:p-5">
              {showtimesQuery.isLoading ? (
                <p className="text-sm text-muted-foreground">Đang tải danh sách suất chiếu trong ngày...</p>
              ) : showtimesQuery.isError ? (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4"
                >
                  <p className="text-sm text-foreground">Không thể tải danh sách suất chiếu lúc này.</p>
                  <Button type="button" variant="outline" size="sm" onClick={() => showtimesQuery.refetch()}>
                    Thử lại
                  </Button>
                </div>
              ) : showtimesOfDay.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-secondary/25 p-6 text-center">
                  <p className="text-sm font-semibold text-foreground">Không có suất chiếu nào trong ngày đã chọn</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Thử chọn ngày khác hoặc kiểm tra lịch chiếu của cụm rạp.
                  </p>
                </div>
              ) : (
                <>
                  <div
                    role="group"
                    aria-label="Chọn nhanh suất chiếu trong ngày"
                    className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3"
                  >
                    {visibleShowtimes.map((st) => {
                      const isSelected = st.id === activeShowtimeId;
                      const movieTitle = movieTitleById.get(st.movieId) ?? 'Phim đang chiếu';
                      const auditorium = auditoriumById.get(st.auditoriumId);
                      const cinemaName = cinemaNameById.get(st.cinemaId);
                      const statusMeta = SHOWTIME_STATUS_META[st.status] ?? { label: st.status, variant: 'outline' };

                      return (
                        <button
                          key={st.id}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => {
                            setSelectedShowtimeId(st.id);
                            attendeeTableState.setPage(1);
                          }}
                          className={cn(
                            'flex flex-col gap-1.5 rounded-xl border p-3 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            isSelected
                              ? 'border-primary bg-accent/60 shadow-xs'
                              : 'border-border bg-card hover:bg-secondary/50',
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-sm font-extrabold text-foreground">
                              {formatTime(st.startsAt)} - {formatTime(st.endsAt)}
                            </span>
                            <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                          </div>
                          <p className="truncate text-sm font-bold text-foreground">{movieTitle}</p>
                          <p className="truncate text-xs text-muted-foreground">
                            {formatShowtimeRoom(auditorium?.name, st.format)}
                            {isAdmin && cinemaName ? ` · ${cinemaName}` : ''}
                          </p>
                        </button>
                      );
                    })}
                  </div>

                  {hasMoreShowtimes ? (
                    <div className="flex justify-center pt-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setShowAllShowtimes((prev) => !prev)}
                      >
                        {showAllShowtimes
                          ? 'Thu gọn danh sách suất'
                          : `Xem thêm (${showtimesOfDay.length - visibleShowtimes.length} suất)`}
                      </Button>
                    </div>
                  ) : null}

                  <AttendeeProgressCards summary={attendeesSummary} isLoading={attendeesQuery.isLoading} />

                  <DataTable
                    caption="Danh sách khán giả và tình trạng check-in"
                    columns={attendeeColumns}
                    data={attendees}
                    rowKey="bookingId"
                    isLoading={attendeesQuery.isLoading}
                    isFetching={attendeesQuery.isFetching}
                    error={attendeesQuery.error}
                    onRetry={() => attendeesQuery.refetch()}
                    sort={attendeeTableState.state.sort}
                    sortableColumns={ATTENDEE_SORTABLE_COLUMNS}
                    onSortChange={attendeeTableState.setSort}
                    hasActiveFilters={attendeeTableState.hasActiveFilters}
                    onResetFilters={attendeeTableState.resetFilters}
                    search={{
                      value: attendeeTableState.state.search,
                      onChange: attendeeTableState.setSearch,
                      placeholder: 'Tìm theo tiền tố mã đặt chỗ (CVN-...)',
                      label: 'Tìm theo mã đặt chỗ',
                      debounceMs: 250,
                    }}
                    filters={[
                      {
                        key: 'checkedIn',
                        label: 'Tình trạng vào rạp',
                        value: attendeeTableState.state.filters.checkedIn ?? '',
                        onChange: (value) => attendeeTableState.setFilter('checkedIn', value),
                        options: [
                          { value: '', label: 'Tất cả tình trạng soát' },
                          { value: 'false', label: 'Chưa vào rạp' },
                          { value: 'true', label: 'Đã vào rạp' },
                        ],
                      },
                      {
                        key: 'status',
                        label: 'Trạng thái đơn',
                        value: attendeeTableState.state.filters.status ?? '',
                        onChange: (value) => attendeeTableState.setFilter('status', value),
                        options: [
                          { value: '', label: 'Tất cả trạng thái đơn' },
                          { value: 'confirmed', label: 'Đã thanh toán' },
                          { value: 'pending_payment', label: 'Chờ thanh toán' },
                          { value: 'cancelled', label: 'Đã hủy' },
                          { value: 'expired', label: 'Hết hạn' },
                        ],
                      },
                    ]}
                    pagination={
                      attendeesMeta
                        ? {
                            page: attendeesMeta.page,
                            pageSize: attendeesMeta.pageSize,
                            pageSizeOptions: ATTENDEE_PAGE_SIZE_OPTIONS,
                            totalItems: attendeesMeta.total,
                            onPageChange: attendeeTableState.setPage,
                            onPageSizeChange: attendeeTableState.setPageSize,
                          }
                        : undefined
                    }
                    emptyState={{
                      title: 'Chưa có khán giả nào trong suất chiếu này',
                      description: 'Khi có đơn đặt vé hoặc khớp bộ lọc, danh sách ghế khán giả sẽ hiển thị tại đây.',
                    }}
                  />
                </>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
