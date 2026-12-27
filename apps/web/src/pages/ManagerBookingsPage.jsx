import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { CheckCircle2, RefreshCw, ShieldAlert, X } from 'lucide-react';
import { DataTable, SORT_DIRECTIONS, useDataTableUrlState } from '@/components/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { getPresetDateRange } from '@/features/analytics/date-range';
import { getTodayVnDate } from '@/features/catalog/movie-filters';
import { useAuth } from '@/features/auth/auth-context';
import { ROLES } from '@/features/auth/roles';
import { useManagerBookingsQuery, useManagerCinemasQuery } from '@/features/manager-ops/api';
import { BOOKING_STATUS_META } from '@/features/manager-ops/datetime-vn';
import { formatCurrency, formatDateTime, formatNumber } from '@/lib/intl';

const BOOKING_SORTABLE_COLUMNS = ['createdAt', 'totalAmountVnd', 'status'];
const BOOKING_PAGE_SIZE_OPTIONS = [5, 10, 20, 50];
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const BOOKING_DATE_PRESETS = [
  { id: 'all', label: 'Tất cả' },
  { id: 'today', label: 'Hôm nay' },
  { id: '7d', label: '7 ngày' },
  { id: 'month', label: 'Tháng này' },
];

const BOOKING_FILTER_DEFINITIONS = {
  status: { defaultValue: '', allowedValues: ['confirmed', 'pending_payment', 'cancelled', 'expired'] },
  cinemaId: { defaultValue: '' },
};

const BOOKING_COLUMNS = [
  {
    key: 'bookingCode',
    header: 'Mã đặt chỗ',
    render: (row) => (
      <div className="space-y-0.5">
        <p className="font-mono text-xs font-bold tracking-wide text-foreground sm:text-sm">{row.bookingCode}</p>
        <p className="text-[11px] text-muted-foreground">{formatDateTime(row.createdAt)}</p>
      </div>
    ),
  },
  {
    key: 'customerName',
    header: 'Khách hàng',
    render: (row) => (
      <div className="space-y-0.5 lg:min-w-[10rem]">
        <p className="font-semibold text-foreground">{row.customerName}</p>
        <p className="truncate text-xs text-muted-foreground">{row.customerEmail}</p>
        {row.customerPhone ? <p className="font-mono text-[11px] text-muted-foreground">{row.customerPhone}</p> : null}
      </div>
    ),
  },
  {
    key: 'movieTitle',
    header: 'Phim & Suất chiếu',
    render: (row) => (
      <div className="space-y-0.5 lg:min-w-[11rem]">
        <p className="font-semibold text-foreground">{row.movieTitle}</p>
        <p className="text-xs text-muted-foreground">
          {row.auditoriumName} · {formatDateTime(row.showtimeStartsAt)}
        </p>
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
    sortable: true,
    align: 'right',
    render: (row) => (
      <span className="font-mono font-semibold tabular-nums whitespace-nowrap">
        {formatCurrency(row.totalAmountVnd)}
      </span>
    ),
  },
  {
    key: 'status',
    header: 'Trạng thái',
    sortable: true,
    render: (row) => {
      const statusMeta = BOOKING_STATUS_META[row.status] ?? { label: row.status, variant: 'outline' };
      return (
        <div className="space-y-1">
          <Badge variant={statusMeta.variant} className="whitespace-nowrap">
            {statusMeta.label}
          </Badge>
          {row.checkedInAt ? (
            <p className="flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="size-3" aria-hidden="true" />
              <span>Đã check-in</span>
            </p>
          ) : null}
        </div>
      );
    },
  },
];

export function ManagerBookingsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === ROLES.ADMIN;
  const [searchParams, setSearchParams] = useSearchParams();
  const rawShowtimeId = (searchParams.get('showtimeId') ?? '').trim();
  const showtimeIdParam = UUID_REGEX.test(rawShowtimeId) ? rawShowtimeId : '';

  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const tableState = useDataTableUrlState({
    defaultPageSize: 5,
    pageSizeOptions: BOOKING_PAGE_SIZE_OPTIONS,
    sortableColumns: BOOKING_SORTABLE_COLUMNS,
    defaultSort: { key: 'createdAt', direction: SORT_DIRECTIONS.DESC },
    filterDefinitions: BOOKING_FILTER_DEFINITIONS,
  });

  const effectiveCinemaId = isAdmin ? tableState.state.filters.cinemaId || '' : (user?.cinemaId ?? '');
  const hasCinemaScope = isAdmin || Boolean(effectiveCinemaId);
  const dateRangeError =
    fromDate && toDate && fromDate > toDate ? 'Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu.' : null;

  const activeDatePreset = useMemo(() => {
    if (!fromDate && !toDate) return 'all';
    const today = getTodayVnDate();
    if (fromDate === today && toDate === today) return 'today';
    const weekRange = getPresetDateRange('7d');
    if (fromDate === weekRange.from && toDate === weekRange.to) return '7d';
    const monthRange = getPresetDateRange('month');
    if (fromDate === monthRange.from && toDate === monthRange.to) return 'month';
    return 'custom';
  }, [fromDate, toDate]);

  function handleSelectDatePreset(presetId) {
    if (presetId === 'all') {
      setFromDate('');
      setToDate('');
    } else if (presetId === 'today') {
      const today = getTodayVnDate();
      setFromDate(today);
      setToDate(today);
    } else {
      const range = getPresetDateRange(presetId);
      setFromDate(range.from);
      setToDate(range.to);
    }
    tableState.setPage(1);
  }

  const cinemasQuery = useManagerCinemasQuery({ enabled: hasCinemaScope });
  const cinemas = useMemo(() => cinemasQuery.data?.data ?? [], [cinemasQuery.data]);
  const assignedCinemaName = useMemo(() => {
    if (!effectiveCinemaId) {
      return isAdmin ? 'Toàn hệ thống' : null;
    }
    return cinemas.find((item) => item.id === effectiveCinemaId)?.name ?? null;
  }, [cinemas, effectiveCinemaId, isAdmin]);

  const bookingsQuery = useManagerBookingsQuery(
    {
      page: tableState.state.page,
      pageSize: tableState.state.pageSize,
      cinemaId: effectiveCinemaId || undefined,
      showtimeId: showtimeIdParam || undefined,
      status: tableState.state.filters.status || undefined,
      bookingCode: tableState.state.search || undefined,
      fromDate: fromDate || undefined,
      toDate: toDate || undefined,
      sortBy: tableState.state.sort.key || 'createdAt',
      sortDir: tableState.state.sort.direction || 'desc',
    },
    { enabled: hasCinemaScope && !dateRangeError },
  );

  const bookings = useMemo(() => bookingsQuery.data?.data ?? [], [bookingsQuery.data]);
  const meta = bookingsQuery.data?.meta;

  const pageSummary = useMemo(() => {
    let confirmedCount = 0;
    let totalAmountVnd = 0;
    let totalSeats = 0;
    for (const item of bookings) {
      if (item.status === 'confirmed') {
        confirmedCount += 1;
        totalAmountVnd += item.totalAmountVnd ?? 0;
      }
      totalSeats += item.seatCount ?? 0;
    }
    return { confirmedCount, totalAmountVnd, totalSeats };
  }, [bookings]);

  const summary = bookingsQuery.data?.summary ?? pageSummary;

  function clearShowtimeFilter() {
    const next = new URLSearchParams(searchParams);
    next.delete('showtimeId');
    setSearchParams(next, { replace: true });
  }

  const filterList = useMemo(() => {
    const list = [
      {
        key: 'status',
        label: 'Lọc theo trạng thái đơn',
        value: tableState.state.filters.status ?? '',
        onChange: (value) => tableState.setFilter('status', value),
        options: [
          { value: '', label: 'Tất cả trạng thái' },
          { value: 'confirmed', label: 'Đã thanh toán' },
          { value: 'pending_payment', label: 'Chờ thanh toán' },
          { value: 'cancelled', label: 'Đã hủy' },
          { value: 'expired', label: 'Hết hạn' },
        ],
      },
    ];
    if (isAdmin) {
      list.unshift({
        key: 'cinemaId',
        label: 'Lọc theo cụm rạp',
        value: tableState.state.filters.cinemaId ?? '',
        onChange: (value) => tableState.setFilter('cinemaId', value),
        options: [
          { value: '', label: 'Tất cả cụm rạp' },
          ...cinemas.map((cinema) => ({ value: cinema.id, label: cinema.name })),
        ],
      });
    }
    return list;
  }, [isAdmin, cinemas, tableState]);

  const hasDateFilters = Boolean(fromDate || toDate);

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">
            Danh sách đặt chỗ cụm rạp
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {assignedCinemaName
              ? `Phạm vi: ${assignedCinemaName} · Tra cứu đặt chỗ, trạng thái thanh toán và ghế đã đặt.`
              : 'Tra cứu đặt chỗ, trạng thái ghế và hỗ trợ xử lý tại quầy.'}
          </p>
        </div>

        {hasCinemaScope ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-10 self-start sm:self-auto"
            onClick={() => bookingsQuery.refetch()}
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            <span>Làm mới</span>
          </Button>
        ) : null}
      </header>

      {!hasCinemaScope ? (
        <Card className="border-destructive/50 bg-destructive/10">
          <CardContent className="flex items-start gap-3 p-5">
            <ShieldAlert className="mt-0.5 size-5 shrink-0 text-destructive" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-bold text-foreground">Tài khoản chưa được phân công cụm rạp</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Vui lòng liên hệ Quản trị viên để gắn cụm rạp phụ trách trước khi tra cứu đơn đặt chỗ.
              </p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Card>
              <CardHeader className="pb-1.5">
                <CardDescription className="text-xs font-semibold">Tổng đơn khớp bộ lọc</CardDescription>
                <CardTitle className="font-mono text-2xl font-black">{formatNumber(meta?.total ?? 0)}</CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-1.5">
                <CardDescription className="text-xs font-semibold">Đơn đã thanh toán</CardDescription>
                <CardTitle className="font-mono text-2xl font-black text-emerald-700 dark:text-emerald-400">
                  {formatNumber(summary.confirmedCount)} · {formatNumber(summary.totalSeats)} ghế
                </CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-1.5">
                <CardDescription className="text-xs font-semibold">Giá trị đã xác nhận</CardDescription>
                <CardTitle className="font-mono text-xl font-black text-warning sm:text-2xl">
                  {formatCurrency(summary.totalAmountVnd)}
                </CardTitle>
              </CardHeader>
            </Card>
          </div>

          {showtimeIdParam ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/30 bg-accent/50 px-3.5 py-2.5 text-xs">
              <span className="font-medium text-foreground">
                Đang lọc theo mã suất chiếu: <strong className="font-mono">{showtimeIdParam}</strong>
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={clearShowtimeFilter}
              >
                <X className="size-3.5" aria-hidden="true" />
                <span>Xem mọi suất</span>
              </Button>
            </div>
          ) : null}

          <div className="space-y-3 rounded-xl border border-border bg-card p-3">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc nhanh theo thời gian">
              {BOOKING_DATE_PRESETS.map((preset) => {
                const isActive = activeDatePreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => handleSelectDatePreset(preset.id)}
                    className={`h-8 cursor-pointer rounded-lg border px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      isActive
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-background text-foreground hover:bg-secondary'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
              <div className="flex w-full flex-col gap-1 sm:w-44">
                <label htmlFor="booking-filter-from" className="text-xs font-semibold text-muted-foreground">
                  Ngày tạo đơn từ
                </label>
                <Input
                  id="booking-filter-from"
                  type="date"
                  value={fromDate}
                  onChange={(event) => {
                    setFromDate(event.target.value);
                    tableState.setPage(1);
                  }}
                  className="h-9 text-sm"
                />
              </div>
              <div className="flex w-full flex-col gap-1 sm:w-44">
                <label htmlFor="booking-filter-to" className="text-xs font-semibold text-muted-foreground">
                  Đến ngày
                </label>
                <Input
                  id="booking-filter-to"
                  type="date"
                  value={toDate}
                  onChange={(event) => {
                    setToDate(event.target.value);
                    tableState.setPage(1);
                  }}
                  className="h-9 text-sm"
                />
              </div>
              {hasDateFilters ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-9"
                  onClick={() => {
                    setFromDate('');
                    setToDate('');
                    tableState.setPage(1);
                  }}
                >
                  Xóa lọc ngày
                </Button>
              ) : null}
            </div>
            {dateRangeError ? (
              <p role="alert" className="text-xs font-medium text-destructive dark:text-red-400">
                {dateRangeError}
              </p>
            ) : null}
          </div>

          <DataTable
            caption="Danh sách đơn đặt chỗ cụm rạp"
            columns={BOOKING_COLUMNS}
            data={bookings}
            rowKey="id"
            isLoading={bookingsQuery.isLoading}
            isFetching={bookingsQuery.isFetching}
            error={bookingsQuery.error}
            onRetry={() => bookingsQuery.refetch()}
            sort={tableState.state.sort}
            sortableColumns={BOOKING_SORTABLE_COLUMNS}
            onSortChange={tableState.setSort}
            search={{
              value: tableState.state.search,
              onChange: tableState.setSearch,
              placeholder: 'Tìm tiền tố mã đặt chỗ (CNM-...)',
              label: 'Tìm theo mã đặt chỗ',
              debounceMs: 250,
            }}
            filters={filterList}
            hasActiveFilters={tableState.hasActiveFilters || hasDateFilters || Boolean(showtimeIdParam)}
            onResetFilters={() => {
              tableState.resetFilters();
              setFromDate('');
              setToDate('');
              if (showtimeIdParam) {
                clearShowtimeFilter();
              }
            }}
            pagination={
              meta
                ? {
                    page: meta.page,
                    pageSize: meta.pageSize,
                    totalItems: meta.total,
                    pageSizeOptions: BOOKING_PAGE_SIZE_OPTIONS,
                    onPageChange: tableState.setPage,
                    onPageSizeChange: tableState.setPageSize,
                  }
                : undefined
            }
            emptyState={{
              title: 'Chưa có đơn đặt chỗ nào',
              description:
                'Khi khách hàng đặt vé hoặc khớp bộ lọc, thông tin đơn và danh sách ghế sẽ hiển thị tại đây.',
            }}
          />
        </>
      )}
    </div>
  );
}
