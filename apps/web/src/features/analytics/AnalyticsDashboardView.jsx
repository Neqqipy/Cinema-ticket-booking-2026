import { lazy, Suspense, useMemo, useState } from 'react';
import { AlertCircle, ShieldAlert } from 'lucide-react';
import { DataTable, SORT_DIRECTIONS, useDataTableUrlState } from '@/components/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { AnalyticsFilterBar } from '@/features/analytics/AnalyticsFilterBar';
import { AnalyticsKpiGrid } from '@/features/analytics/AnalyticsKpiGrid';
import { useAnalyticsCinemasQuery, useAnalyticsOverviewQuery } from '@/features/analytics/api';
import { getPresetDateRange, validateAnalyticsDateRange } from '@/features/analytics/date-range';
import { MovieRevenueMobileList } from '@/features/analytics/MovieRevenueMobileList';
import { useAuth } from '@/features/auth/auth-context';
import { ROLES } from '@/features/auth/roles';
import { formatCurrency, formatNumber, formatPercent } from '@/lib/intl';

const LazyRechartsChartsBundle = lazy(() => import('@/features/analytics/RechartsChartsBundle'));

const MOVIE_SORTABLE_COLUMNS = ['movieTitle', 'ticketsSold', 'showtimeCount', 'occupancyRate', 'revenueVnd'];
const MOVIE_PAGE_SIZE_OPTIONS = [5, 10, 20];

const MOVIE_COLUMNS = [
  {
    key: 'movieTitle',
    header: 'Phim',
    sortable: true,
    render: (row) => (
      <div className="lg:min-w-[9.5rem]">
        <p className="font-bold text-foreground">{row.movieTitle}</p>
        <p className="text-xs text-muted-foreground">{formatNumber(row.bookingCount)} đơn xác nhận</p>
      </div>
    ),
  },
  {
    key: 'showtimeCount',
    header: 'Suất chiếu',
    sortable: true,
    align: 'right',
    render: (row) => <span className="font-mono tabular-nums">{formatNumber(row.showtimeCount)}</span>,
  },
  {
    key: 'ticketsSold',
    header: 'Vé bán',
    sortable: true,
    align: 'right',
    render: (row) => <span className="font-mono font-semibold tabular-nums">{formatNumber(row.ticketsSold)}</span>,
  },
  {
    key: 'occupancyRate',
    header: 'Tỉ lệ lấp đầy',
    sortable: true,
    align: 'center',
    render: (row) => {
      const variant = row.occupancyRate >= 70 ? 'success' : row.occupancyRate >= 40 ? 'warning' : 'secondary';
      return (
        <Badge variant={variant} className="font-mono tabular-nums whitespace-nowrap">
          {formatPercent(row.occupancyRate, 1)}
        </Badge>
      );
    },
  },
  {
    key: 'revenueVnd',
    header: 'Doanh thu',
    sortable: true,
    align: 'right',
    render: (row) => (
      <span className="font-mono font-bold tabular-nums whitespace-nowrap">{formatCurrency(row.revenueVnd)}</span>
    ),
  },
];

function ChartsSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Đang tải biểu đồ thống kê">
      <Card>
        <CardHeader className="pb-2">
          <Skeleton className="h-5 w-56" />
          <Skeleton className="mt-1 h-3.5 w-72" />
        </CardHeader>
        <CardContent>
          <Skeleton className="h-72 w-full rounded-xl" />
        </CardContent>
      </Card>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {Array.from({ length: 2 }).map((_, index) => (
          <Card key={index}>
            <CardHeader className="pb-2">
              <Skeleton className="h-5 w-44" />
              <Skeleton className="mt-1 h-3.5 w-60" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-72 w-full rounded-xl" />
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

function applyMovieTableQuery(items, state) {
  const query = state.search.trim().toLowerCase();
  const filtered = query ? items.filter((item) => item.movieTitle.toLowerCase().includes(query)) : [...items];

  if (state.sort.key && state.sort.direction) {
    const multiplier = state.sort.direction === SORT_DIRECTIONS.ASC ? 1 : -1;
    filtered.sort((a, b) => {
      const left = a[state.sort.key];
      const right = b[state.sort.key];
      if (typeof left === 'number' && typeof right === 'number') {
        return (left - right) * multiplier;
      }
      return String(left ?? '').localeCompare(String(right ?? ''), 'vi') * multiplier;
    });
  }

  const totalItems = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / state.pageSize));
  const safePage = Math.min(state.page, totalPages);
  const start = (safePage - 1) * state.pageSize;

  return {
    rows: filtered.slice(start, start + state.pageSize),
    totalItems,
    page: safePage,
  };
}

/**
 * Dashboard Thống kê trực quan dùng chung cho Admin (`/admin/dashboard`) và Manager (`/manager/reports`).
 * Admin lọc được toàn chuỗi hoặc từng cụm rạp; Manager cố định trong cụm rạp được phân công.
 */
export function AnalyticsDashboardView({ heading, subtitle, allowCinemaFilter = true }) {
  const { user } = useAuth();
  const isAdmin = user?.role === ROLES.ADMIN;
  const canSelectCinema = allowCinemaFilter && isAdmin;

  const initialRange = useMemo(() => getPresetDateRange('7d'), []);
  const [from, setFrom] = useState(initialRange.from);
  const [to, setTo] = useState(initialRange.to);
  const [groupBy, setGroupBy] = useState('day');
  const [selectedCinemaId, setSelectedCinemaId] = useState('');

  const effectiveCinemaId = canSelectCinema ? selectedCinemaId : (user?.cinemaId ?? '');
  const hasCinemaScope = isAdmin || Boolean(effectiveCinemaId);
  const dateError = useMemo(() => validateAnalyticsDateRange(from, to), [from, to]);

  const cinemasQuery = useAnalyticsCinemasQuery({ enabled: hasCinemaScope });
  const cinemas = useMemo(() => cinemasQuery.data?.data ?? [], [cinemasQuery.data]);

  const assignedCinemaName = useMemo(() => {
    if (!effectiveCinemaId) return null;
    return cinemas.find((item) => item.id === effectiveCinemaId)?.name ?? null;
  }, [cinemas, effectiveCinemaId]);

  const overviewQuery = useAnalyticsOverviewQuery(
    {
      from,
      to,
      groupBy,
      cinemaId: effectiveCinemaId || undefined,
      topMoviesLimit: 20,
    },
    { enabled: hasCinemaScope && !dateError },
  );

  const overview = overviewQuery.data?.data;
  const summary = overview?.summary;
  const byTime = overview?.byTime ?? [];
  const byMovie = useMemo(() => overview?.byMovie ?? [], [overview?.byMovie]);
  const byCinema = overview?.byCinema ?? [];

  const movieTableState = useDataTableUrlState({
    defaultPageSize: 5,
    pageSizeOptions: MOVIE_PAGE_SIZE_OPTIONS,
    sortableColumns: MOVIE_SORTABLE_COLUMNS,
    defaultSort: { key: 'revenueVnd', direction: SORT_DIRECTIONS.DESC },
  });

  const {
    rows: movieRows,
    totalItems: totalMovies,
    page: moviePage,
  } = useMemo(() => applyMovieTableQuery(byMovie, movieTableState.state), [byMovie, movieTableState.state]);

  function handleSelectPreset(presetId) {
    const nextRange = getPresetDateRange(presetId);
    setFrom(nextRange.from);
    setTo(nextRange.to);
  }

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">{heading}</h1>
        <p className="text-sm text-muted-foreground">
          {!isAdmin && assignedCinemaName ? `${assignedCinemaName} · ${subtitle}` : subtitle}
        </p>
      </header>

      {!hasCinemaScope ? (
        <Card className="border-destructive/50 bg-destructive/10">
          <CardContent className="flex items-start gap-3 p-5">
            <ShieldAlert className="mt-0.5 size-5 shrink-0 text-destructive" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-bold text-foreground">Tài khoản chưa được phân công cụm rạp</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Vui lòng liên hệ Quản trị viên để gắn cụm rạp phụ trách trước khi xem báo cáo thống kê.
              </p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <>
          <AnalyticsFilterBar
            from={from}
            to={to}
            groupBy={groupBy}
            cinemaId={selectedCinemaId}
            cinemas={cinemas}
            canSelectCinema={canSelectCinema}
            assignedCinemaName={assignedCinemaName}
            dateError={dateError}
            isFetching={overviewQuery.isFetching}
            onSelectPreset={handleSelectPreset}
            onFromChange={setFrom}
            onToChange={setTo}
            onGroupByChange={setGroupBy}
            onCinemaChange={setSelectedCinemaId}
            onRefresh={() => overviewQuery.refetch()}
          />

          {overviewQuery.isError ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 size-5 shrink-0 text-destructive" aria-hidden="true" />
                <div>
                  <p className="text-sm font-bold text-foreground">Không thể tải dữ liệu thống kê</p>
                  <p className="text-xs text-muted-foreground">
                    {overviewQuery.error?.message || 'Vui lòng kiểm tra kết nối tới máy chủ API và thử lại.'}
                  </p>
                </div>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={() => overviewQuery.refetch()}>
                Thử lại
              </Button>
            </div>
          ) : null}

          <AnalyticsKpiGrid summary={summary} isLoading={overviewQuery.isLoading} />

          {overviewQuery.isLoading ? (
            <ChartsSkeleton />
          ) : overviewQuery.isError ? null : (
            <Suspense fallback={<ChartsSkeleton />}>
              <LazyRechartsChartsBundle byTime={byTime} byMovie={byMovie} byCinema={byCinema} groupBy={groupBy} />
            </Suspense>
          )}

          <section aria-labelledby="movie-revenue-table-heading" className="space-y-3">
            <div>
              <h2 id="movie-revenue-table-heading" className="text-lg font-bold tracking-tight text-foreground">
                Chi tiết doanh thu theo phim
              </h2>
              <p className="text-xs text-muted-foreground">
                Số liệu tổng hợp từ các đơn đặt vé đã xác nhận trong khoảng ngày đã chọn.
              </p>
            </div>

            <div className="md:hidden">
              <MovieRevenueMobileList
                rows={movieRows}
                searchValue={movieTableState.state.search}
                onSearchChange={movieTableState.setSearch}
                sort={movieTableState.state.sort}
                onSortChange={movieTableState.setSort}
                hasActiveFilters={movieTableState.hasActiveFilters}
                onResetFilters={movieTableState.resetFilters}
                isLoading={overviewQuery.isLoading}
                error={overviewQuery.error}
                onRetry={() => overviewQuery.refetch()}
                page={moviePage}
                totalItems={totalMovies}
                onPageChange={movieTableState.setPage}
              />
            </div>

            <div className="hidden md:block">
              <DataTable
                caption="Bảng chi tiết doanh thu và tỉ lệ lấp đầy theo phim"
                columns={MOVIE_COLUMNS}
                data={movieRows}
                rowKey="movieId"
                isLoading={overviewQuery.isLoading}
                isFetching={overviewQuery.isFetching}
                error={overviewQuery.error}
                onRetry={() => overviewQuery.refetch()}
                sort={movieTableState.state.sort}
                sortableColumns={MOVIE_SORTABLE_COLUMNS}
                onSortChange={movieTableState.setSort}
                hasActiveFilters={movieTableState.hasActiveFilters}
                onResetFilters={movieTableState.resetFilters}
                search={{
                  value: movieTableState.state.search,
                  onChange: movieTableState.setSearch,
                  placeholder: 'Tìm theo tên phim...',
                  label: 'Tìm kiếm phim trong bảng thống kê',
                  debounceMs: 200,
                }}
                pagination={{
                  page: moviePage,
                  pageSize: movieTableState.state.pageSize,
                  pageSizeOptions: MOVIE_PAGE_SIZE_OPTIONS,
                  totalItems: totalMovies,
                  onPageChange: movieTableState.setPage,
                  onPageSizeChange: movieTableState.setPageSize,
                  showSummary: false,
                  showPageSize: false,
                  hideWhenSinglePage: true,
                }}
                emptyState={{
                  title: 'Chưa có phim phát sinh doanh thu',
                  description: 'Thử mở rộng khoảng thời gian hoặc đổi cụm rạp để xem số liệu thống kê.',
                }}
              />
            </div>
          </section>
        </>
      )}
    </div>
  );
}
