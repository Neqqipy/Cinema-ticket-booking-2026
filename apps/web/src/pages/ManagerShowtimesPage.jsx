import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Pencil, Plus, RefreshCw, ShieldAlert, Ticket, Trash2 } from 'lucide-react';
import { DataTable, SORT_DIRECTIONS, useDataTableUrlState } from '@/components/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast-context';
import { useAuth } from '@/features/auth/auth-context';
import { ROLES } from '@/features/auth/roles';
import {
  useCreateShowtimeMutation,
  useDeleteShowtimeMutation,
  useManagerAuditoriumsQuery,
  useManagerCinemasQuery,
  useManagerMoviesQuery,
  useManagerShowtimesQuery,
  useTransitionShowtimeStatusMutation,
  useUpdateShowtimeMutation,
} from '@/features/manager-ops/api';
import {
  SHOWTIME_ALLOWED_TRANSITIONS,
  SHOWTIME_STATUS_META,
  TRANSITION_ACTION_LABELS,
} from '@/features/manager-ops/datetime-vn';
import { ShowtimeFormDialog } from '@/features/manager-ops/ShowtimeFormDialog';
import { getTodayVnDate } from '@/features/catalog/movie-filters';
import { formatDate, formatNumber, formatTime } from '@/lib/intl';
import { PATHS } from '@/routes/paths';

const SHOWTIME_SORTABLE_COLUMNS = ['startsAt', 'endsAt', 'status', 'createdAt'];
const SHOWTIME_PAGE_SIZE_OPTIONS = [5, 10, 20, 50];

const SHOWTIME_FILTER_DEFINITIONS = {
  status: { defaultValue: '', allowedValues: ['draft', 'on_sale', 'started', 'completed', 'cancelled'] },
  format: { defaultValue: '', allowedValues: ['2D', '3D', 'IMAX'] },
  cinemaId: { defaultValue: '' },
};

export function ManagerShowtimesPage() {
  const { user } = useAuth();
  const toast = useToast();
  const isAdmin = user?.role === ROLES.ADMIN;

  const [fromDate, setFromDate] = useState(() => getTodayVnDate());
  const [toDate, setToDate] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingShowtime, setEditingShowtime] = useState(null);
  const [confirmAction, setConfirmAction] = useState(null);

  const tableState = useDataTableUrlState({
    defaultPageSize: 5,
    pageSizeOptions: SHOWTIME_PAGE_SIZE_OPTIONS,
    sortableColumns: SHOWTIME_SORTABLE_COLUMNS,
    defaultSort: { key: 'startsAt', direction: SORT_DIRECTIONS.ASC },
    filterDefinitions: SHOWTIME_FILTER_DEFINITIONS,
  });

  const effectiveCinemaId = isAdmin ? tableState.state.filters.cinemaId || '' : (user?.cinemaId ?? '');
  const hasCinemaScope = isAdmin || Boolean(effectiveCinemaId);
  const dateRangeError =
    fromDate && toDate && fromDate > toDate ? 'Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu.' : null;

  const cinemasQuery = useManagerCinemasQuery({ enabled: hasCinemaScope });
  const auditoriumsQuery = useManagerAuditoriumsQuery(effectiveCinemaId, { enabled: hasCinemaScope });
  const moviesQuery = useManagerMoviesQuery({ enabled: hasCinemaScope });

  const showtimesQuery = useManagerShowtimesQuery(
    {
      page: tableState.state.page,
      pageSize: tableState.state.pageSize,
      cinemaId: effectiveCinemaId || undefined,
      status: tableState.state.filters.status || undefined,
      format: tableState.state.filters.format || undefined,
      fromDate: fromDate || undefined,
      toDate: toDate || undefined,
      sortBy: tableState.state.sort.key || 'startsAt',
      sortDir: tableState.state.sort.direction || 'asc',
    },
    { enabled: hasCinemaScope && !dateRangeError },
  );

  // 3 truy vấn đếm tổng gọn nhẹ (pageSize: 1) để KPI hiển thị tổng thật trên toàn bộ dữ liệu khớp lọc
  const commonCountFilter = {
    page: 1,
    pageSize: 1,
    cinemaId: effectiveCinemaId || undefined,
    format: tableState.state.filters.format || undefined,
    fromDate: fromDate || undefined,
    toDate: toDate || undefined,
  };
  const countQueryEnabled = { enabled: hasCinemaScope && !dateRangeError };
  const onSaleCountQuery = useManagerShowtimesQuery({ ...commonCountFilter, status: 'on_sale' }, countQueryEnabled);
  const draftCountQuery = useManagerShowtimesQuery({ ...commonCountFilter, status: 'draft' }, countQueryEnabled);
  const startedCountQuery = useManagerShowtimesQuery({ ...commonCountFilter, status: 'started' }, countQueryEnabled);

  const createMutation = useCreateShowtimeMutation();
  const updateMutation = useUpdateShowtimeMutation();
  const transitionMutation = useTransitionShowtimeStatusMutation();
  const deleteMutation = useDeleteShowtimeMutation();

  const cinemas = useMemo(() => cinemasQuery.data?.data ?? [], [cinemasQuery.data]);
  const auditoriums = useMemo(() => auditoriumsQuery.data?.data ?? [], [auditoriumsQuery.data]);
  const movies = useMemo(() => moviesQuery.data?.data ?? [], [moviesQuery.data]);

  const cinemaNameById = useMemo(() => new Map(cinemas.map((item) => [item.id, item.name])), [cinemas]);
  const auditoriumById = useMemo(() => new Map(auditoriums.map((item) => [item.id, item])), [auditoriums]);
  const movieById = useMemo(() => new Map(movies.map((item) => [item.id, item])), [movies]);

  const assignedCinemaName = useMemo(() => {
    if (!effectiveCinemaId) {
      return isAdmin ? 'Toàn hệ thống' : null;
    }
    return cinemaNameById.get(effectiveCinemaId) ?? null;
  }, [cinemaNameById, effectiveCinemaId, isAdmin]);

  const showtimes = useMemo(() => showtimesQuery.data?.data ?? [], [showtimesQuery.data]);
  const meta = showtimesQuery.data?.meta;

  const statusCounts = {
    on_sale: onSaleCountQuery.data?.meta?.total ?? 0,
    draft: draftCountQuery.data?.meta?.total ?? 0,
    started: startedCountQuery.data?.meta?.total ?? 0,
  };

  function openCreateDialog() {
    setEditingShowtime(null);
    setDialogOpen(true);
  }

  function openEditDialog(row) {
    setEditingShowtime(row);
    setDialogOpen(true);
  }

  async function handleSaveShowtime(payload) {
    if (editingShowtime) {
      await updateMutation.mutateAsync({ id: editingShowtime.id, payload });
      toast.success('Đã cập nhật suất chiếu', 'Lịch chiếu nháp đã được lưu theo giờ Việt Nam.');
    } else {
      await createMutation.mutateAsync(payload);
      toast.success('Đã tạo suất chiếu mới', 'Suất chiếu được tạo ở trạng thái Nháp.');
    }
  }

  async function executeTransition(row, targetStatus) {
    try {
      await transitionMutation.mutateAsync({ id: row.id, status: targetStatus });
      const label = SHOWTIME_STATUS_META[targetStatus]?.label ?? targetStatus;
      toast.success('Đã chuyển trạng thái', `Suất chiếu đã chuyển sang "${label}".`);
      setConfirmAction(null);
    } catch (err) {
      toast.error('Không thể chuyển trạng thái', err?.message || 'Vui lòng thử lại.');
    }
  }

  async function executeDelete(row) {
    try {
      await deleteMutation.mutateAsync(row.id);
      toast.success('Đã xóa suất chiếu', 'Suất chiếu nháp đã được xóa khỏi lịch.');
      setConfirmAction(null);
    } catch (err) {
      toast.error('Không thể xóa suất chiếu', err?.message || 'Vui lòng thử lại.');
    }
  }

  function handleTransitionClick(row, targetStatus) {
    if (targetStatus === 'cancelled' || targetStatus === 'started') {
      setConfirmAction({ type: 'transition', row, targetStatus });
      return;
    }
    executeTransition(row, targetStatus);
  }

  const columns = useMemo(
    () => [
      {
        key: 'movieId',
        header: 'Phim & Phòng chiếu',
        render: (row) => {
          const movie = movieById.get(row.movieId);
          const auditorium = auditoriumById.get(row.auditoriumId);
          const cinemaName = cinemaNameById.get(row.cinemaId);
          return (
            <div className="space-y-0.5 lg:min-w-[12rem]">
              <p className="font-bold text-foreground">{movie?.title ?? 'Phim đang cập nhật'}</p>
              <p className="text-xs text-muted-foreground">
                {auditorium?.name ?? 'Phòng chiếu'}
                {isAdmin && cinemaName ? ` · ${cinemaName}` : ''}
              </p>
            </div>
          );
        },
      },
      {
        key: 'format',
        header: 'Định dạng',
        render: (row) => (
          <Badge variant="outline" className="font-mono">
            {row.format}
          </Badge>
        ),
      },
      {
        key: 'startsAt',
        header: 'Khung giờ',
        sortable: true,
        render: (row) => (
          <div className="space-y-0.5 whitespace-nowrap">
            <p className="font-mono text-xs font-bold text-foreground">
              {formatTime(row.startsAt)} - {formatTime(row.endsAt)}
            </p>
            <p className="font-mono text-[11px] text-muted-foreground">{formatDate(row.startsAt)}</p>
          </div>
        ),
      },
      {
        key: 'status',
        header: 'Trạng thái',
        sortable: true,
        render: (row) => {
          const statusMeta = SHOWTIME_STATUS_META[row.status] ?? { label: row.status, variant: 'outline' };
          return (
            <Badge variant={statusMeta.variant} className="whitespace-nowrap">
              {statusMeta.label}
            </Badge>
          );
        },
      },
      {
        key: 'actions',
        header: 'Điều phối',
        align: 'right',
        render: (row) => {
          const nextStatuses = SHOWTIME_ALLOWED_TRANSITIONS[row.status] ?? [];
          const isBusy = transitionMutation.isPending || deleteMutation.isPending;

          return (
            <div className="flex flex-wrap items-center justify-end gap-1.5">
              {nextStatuses.map((targetStatus) => (
                <Button
                  key={targetStatus}
                  type="button"
                  size="sm"
                  variant={
                    targetStatus === 'cancelled' ? 'destructive' : targetStatus === 'on_sale' ? 'default' : 'outline'
                  }
                  disabled={isBusy}
                  onClick={() => handleTransitionClick(row, targetStatus)}
                  className="h-8 px-2.5 text-xs"
                >
                  {TRANSITION_ACTION_LABELS[targetStatus] ?? targetStatus}
                </Button>
              ))}

              {row.status === 'draft' ? (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isBusy}
                    onClick={() => openEditDialog(row)}
                    aria-label="Chỉnh sửa suất chiếu nháp"
                    className="h-8 px-2"
                  >
                    <Pencil className="size-3.5" aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isBusy}
                    onClick={() => setConfirmAction({ type: 'delete', row })}
                    aria-label="Xóa suất chiếu nháp"
                    className="h-8 px-2 text-destructive hover:text-destructive"
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                  </Button>
                </>
              ) : null}

              <Button asChild size="sm" variant="ghost" className="h-8 px-2 text-xs">
                <Link to={`${PATHS.managerBookings}?showtimeId=${encodeURIComponent(row.id)}`}>
                  <Ticket className="size-3.5" aria-hidden="true" />
                  <span className="sr-only sm:not-sr-only">Đặt chỗ</span>
                </Link>
              </Button>
            </div>
          );
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [movieById, auditoriumById, cinemaNameById, isAdmin, transitionMutation.isPending, deleteMutation.isPending],
  );

  const filterList = useMemo(() => {
    const list = [
      {
        key: 'status',
        label: 'Lọc theo trạng thái',
        value: tableState.state.filters.status ?? '',
        onChange: (value) => tableState.setFilter('status', value),
        options: [
          { value: '', label: 'Tất cả trạng thái' },
          { value: 'draft', label: 'Nháp' },
          { value: 'on_sale', label: 'Đang mở bán' },
          { value: 'started', label: 'Đang chiếu' },
          { value: 'completed', label: 'Đã kết thúc' },
          { value: 'cancelled', label: 'Đã hủy' },
        ],
      },
      {
        key: 'format',
        label: 'Lọc theo định dạng',
        value: tableState.state.filters.format ?? '',
        onChange: (value) => tableState.setFilter('format', value),
        options: [
          { value: '', label: 'Tất cả định dạng' },
          { value: '2D', label: '2D' },
          { value: '3D', label: '3D' },
          { value: 'IMAX', label: 'IMAX' },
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
          <h1 className="text-2xl font-extrabold tracking-tight text-balance text-foreground sm:text-3xl">
            Vận hành suất chiếu cụm rạp
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {assignedCinemaName
              ? `Phạm vi: ${assignedCinemaName} · Lập lịch, mở bán và điều phối vòng đời suất chiếu.`
              : 'Lập lịch và điều phối trạng thái mở bán suất chiếu trong phạm vi cụm rạp phụ trách.'}
          </p>
        </div>

        {hasCinemaScope ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" className="h-10" onClick={() => showtimesQuery.refetch()}>
              <RefreshCw className="size-4" aria-hidden="true" />
              <span>Làm mới</span>
            </Button>
            <Button type="button" size="sm" className="h-10" onClick={openCreateDialog}>
              <Plus className="size-4" aria-hidden="true" />
              <span>Tạo suất chiếu</span>
            </Button>
          </div>
        ) : null}
      </header>

      {!hasCinemaScope ? (
        <Card className="border-destructive/50 bg-destructive/10">
          <CardContent className="flex items-start gap-3 p-5">
            <ShieldAlert className="mt-0.5 size-5 shrink-0 text-destructive" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-bold text-foreground">Tài khoản chưa được phân công cụm rạp</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Vui lòng liên hệ Quản trị viên để gắn cụm rạp phụ trách trước khi vận hành suất chiếu.
              </p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card>
              <CardHeader className="pb-1.5">
                <CardDescription className="text-xs font-semibold">Tổng suất khớp lọc</CardDescription>
                <CardTitle className="font-mono text-2xl font-black tabular-nums">
                  {formatNumber(meta?.total ?? 0)}
                </CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-1.5">
                <CardDescription className="text-xs font-semibold">Đang mở bán</CardDescription>
                <CardTitle className="font-mono text-2xl font-black text-emerald-700 tabular-nums dark:text-emerald-400">
                  {formatNumber(statusCounts.on_sale)}
                </CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-1.5">
                <CardDescription className="text-xs font-semibold">Bản nháp</CardDescription>
                <CardTitle className="font-mono text-2xl font-black text-amber-700 tabular-nums dark:text-amber-400">
                  {formatNumber(statusCounts.draft)}
                </CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-1.5">
                <CardDescription className="text-xs font-semibold">Đang chiếu</CardDescription>
                <CardTitle className="font-mono text-2xl font-black text-primary tabular-nums">
                  {formatNumber(statusCounts.started)}
                </CardTitle>
              </CardHeader>
            </Card>
          </div>

          <div className="space-y-2 rounded-xl border border-border bg-card p-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
              <div className="flex w-full flex-col gap-1 sm:w-44">
                <label htmlFor="showtime-filter-from" className="text-xs font-semibold text-muted-foreground">
                  Từ ngày chiếu
                </label>
                <Input
                  id="showtime-filter-from"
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
                <label htmlFor="showtime-filter-to" className="text-xs font-semibold text-muted-foreground">
                  Đến ngày chiếu
                </label>
                <Input
                  id="showtime-filter-to"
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
            caption="Danh sách suất chiếu vận hành"
            columns={columns}
            data={showtimes}
            rowKey="id"
            isLoading={showtimesQuery.isLoading}
            isFetching={showtimesQuery.isFetching}
            error={showtimesQuery.error}
            onRetry={() => showtimesQuery.refetch()}
            sort={tableState.state.sort}
            sortableColumns={SHOWTIME_SORTABLE_COLUMNS}
            onSortChange={tableState.setSort}
            filters={filterList}
            hasActiveFilters={tableState.hasActiveFilters || hasDateFilters}
            onResetFilters={() => {
              tableState.resetFilters();
              setFromDate('');
              setToDate('');
            }}
            pagination={
              meta
                ? {
                    page: meta.page,
                    pageSize: meta.pageSize,
                    totalItems: meta.total,
                    pageSizeOptions: SHOWTIME_PAGE_SIZE_OPTIONS,
                    onPageChange: tableState.setPage,
                    onPageSizeChange: tableState.setPageSize,
                  }
                : undefined
            }
            emptyState={{
              title: 'Chưa có suất chiếu nào',
              description: 'Nhấn "Tạo suất chiếu" để xếp lịch mới cho cụm rạp.',
            }}
          />

          <ShowtimeFormDialog
            open={dialogOpen}
            onOpenChange={setDialogOpen}
            showtime={editingShowtime}
            cinemas={cinemas}
            auditoriums={auditoriums}
            movies={movies}
            lockedCinemaId={isAdmin ? '' : effectiveCinemaId}
            isPending={createMutation.isPending || updateMutation.isPending}
            onSubmit={handleSaveShowtime}
          />

          <Dialog open={Boolean(confirmAction)} onOpenChange={(nextOpen) => !nextOpen && setConfirmAction(null)}>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle>
                  {confirmAction?.type === 'delete'
                    ? 'Xác nhận xóa suất chiếu nháp'
                    : confirmAction?.targetStatus === 'cancelled'
                      ? 'Xác nhận hủy suất chiếu'
                      : 'Xác nhận bắt đầu chiếu'}
                </DialogTitle>
                <DialogDescription>
                  {confirmAction?.type === 'delete'
                    ? 'Suất chiếu nháp sẽ bị xóa vĩnh viễn khỏi lịch chiếu.'
                    : confirmAction?.targetStatus === 'cancelled'
                      ? 'Hủy suất chiếu sẽ giải phóng toàn bộ ghế đang giữ tạm và không thể khôi phục.'
                      : 'Chuyển sang Đang chiếu sẽ khóa đặt vé mới và giải phóng toàn bộ ghế đang giữ tạm.'}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter className="gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setConfirmAction(null)}>
                  Hủy bỏ
                </Button>
                <Button
                  type="button"
                  variant={
                    confirmAction?.type === 'delete' || confirmAction?.targetStatus === 'cancelled'
                      ? 'destructive'
                      : 'default'
                  }
                  disabled={transitionMutation.isPending || deleteMutation.isPending}
                  onClick={() => {
                    if (!confirmAction) return;
                    if (confirmAction.type === 'delete') {
                      executeDelete(confirmAction.row);
                    } else {
                      executeTransition(confirmAction.row, confirmAction.targetStatus);
                    }
                  }}
                >
                  Xác nhận
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      )}
    </div>
  );
}
