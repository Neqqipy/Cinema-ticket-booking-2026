import { Search, X } from 'lucide-react';
import { DataTablePagination } from '@/components/data-table/DataTablePagination';
import { SORT_DIRECTIONS } from '@/components/data-table/query-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { formatCurrency, formatNumber, formatPercent } from '@/lib/intl';

const MOBILE_SORT_OPTIONS = Object.freeze([
  { value: 'revenueVnd:desc', label: 'Sắp xếp: Doanh thu (giảm)' },
  { value: 'revenueVnd:asc', label: 'Sắp xếp: Doanh thu (tăng)' },
  { value: 'ticketsSold:desc', label: 'Sắp xếp: Vé bán (giảm)' },
  { value: 'occupancyRate:desc', label: 'Sắp xếp: Lấp đầy (giảm)' },
  { value: 'showtimeCount:desc', label: 'Sắp xếp: Suất chiếu (giảm)' },
  { value: 'movieTitle:asc', label: 'Sắp xếp: Tên phim (A-Z)' },
]);

function getSortSelectValue(sort) {
  const key = sort?.key || 'revenueVnd';
  const direction = sort?.direction || SORT_DIRECTIONS.DESC;
  const candidate = `${key}:${direction}`;
  return MOBILE_SORT_OPTIONS.some((opt) => opt.value === candidate) ? candidate : 'revenueVnd:desc';
}

function getOccupancyVariant(rate) {
  if (rate >= 70) return 'success';
  if (rate >= 40) return 'warning';
  return 'secondary';
}

/**
 * Danh sách thẻ tối ưu cho màn hình nhỏ (< 768px) với 2 trạng thái trên cùng DOM:
 * - 320px - 479px: xếp dọc 3 tầng (Tên + badge -> Doanh thu -> Suất · Vé · Đơn)
 * - 480px - 767px: 2 vế trái - phải gọn gàng (Tên | Doanh thu + badge, hàng dưới Suất · Vé · Đơn)
 */
export function MovieRevenueMobileList({
  rows,
  searchValue,
  onSearchChange,
  sort,
  onSortChange,
  hasActiveFilters,
  onResetFilters,
  isLoading,
  error,
  onRetry,
  page,
  totalItems,
  onPageChange,
}) {
  function handleSortSelect(event) {
    const [key, direction] = event.target.value.split(':');
    onSortChange({ key, direction });
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
      <div className="flex flex-col gap-2.5 border-b border-border bg-secondary/20 p-3 min-[480px]:flex-row min-[480px]:items-center">
        <div className="relative flex flex-1 items-center">
          <label htmlFor="movie-mobile-search" className="sr-only">
            Tìm theo tên phim
          </label>
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 size-4 text-muted-foreground" />
          <Input
            id="movie-mobile-search"
            type="text"
            value={searchValue}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Tìm theo tên phim..."
            className="h-9 w-full pr-8 pl-9 text-sm"
          />
          {searchValue ? (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Xóa từ khóa tìm kiếm"
              className="absolute right-2 rounded p-1 text-muted-foreground hover:text-foreground"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <div className="min-[480px]:w-52 min-[480px]:shrink-0">
          <label htmlFor="movie-mobile-sort" className="sr-only">
            Sắp xếp danh sách phim
          </label>
          <select
            id="movie-mobile-sort"
            value={getSortSelectValue(sort)}
            onChange={handleSortSelect}
            className="h-9 w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {MOBILE_SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && !isLoading ? (
        <div role="alert" className="space-y-2 p-4 text-center">
          <p className="text-xs font-medium text-destructive dark:text-red-400">
            {error?.message || 'Không thể tải danh sách phim.'}
          </p>
          {onRetry ? (
            <Button type="button" variant="outline" size="sm" onClick={onRetry}>
              Thử lại
            </Button>
          ) : null}
        </div>
      ) : isLoading ? (
        <div className="divide-y divide-border" aria-busy="true">
          {Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="space-y-2 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-5 w-12 rounded-full" />
              </div>
              <Skeleton className="h-5 w-28" />
              <Skeleton className="h-3.5 w-48" />
            </div>
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="space-y-2 p-6 text-center">
          <p className="text-sm font-semibold text-foreground">
            {hasActiveFilters ? 'Không tìm thấy phim phù hợp' : 'Chưa có phim phát sinh doanh thu'}
          </p>
          <p className="text-xs text-muted-foreground">
            {hasActiveFilters
              ? 'Thử xóa từ khóa tìm kiếm để xem đầy đủ danh sách.'
              : 'Thử mở rộng khoảng thời gian hoặc đổi cụm rạp để xem số liệu thống kê.'}
          </p>
          {hasActiveFilters && onResetFilters ? (
            <Button type="button" variant="outline" size="sm" onClick={onResetFilters}>
              Xóa bộ lọc
            </Button>
          ) : null}
        </div>
      ) : (
        <ul className="divide-y divide-border" aria-label="Danh sách chi tiết doanh thu theo phim">
          {rows.map((row) => (
            <li
              key={row.movieId}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-2.5 gap-y-1 px-3.5 py-3 min-[480px]:grid-cols-[minmax(0,1fr)_auto_auto] min-[480px]:items-center"
            >
              <p className="min-w-0 font-bold leading-snug text-foreground">{row.movieTitle}</p>
              <p className="col-span-2 row-start-2 font-mono text-base font-extrabold tabular-nums whitespace-nowrap text-foreground min-[480px]:col-span-1 min-[480px]:col-start-2 min-[480px]:row-start-1 min-[480px]:text-right min-[480px]:text-sm">
                {formatCurrency(row.revenueVnd)}
              </p>
              <Badge
                variant={getOccupancyVariant(row.occupancyRate)}
                className="col-start-2 row-start-1 shrink-0 self-start font-mono tabular-nums whitespace-nowrap min-[480px]:col-start-3 min-[480px]:self-center"
              >
                {formatPercent(row.occupancyRate, 1)}
              </Badge>
              <p className="col-span-2 row-start-3 text-xs text-muted-foreground tabular-nums min-[480px]:col-span-3 min-[480px]:row-start-2">
                {formatNumber(row.showtimeCount)} suất · {formatNumber(row.ticketsSold)} vé ·{' '}
                {formatNumber(row.bookingCount)} đơn
              </p>
            </li>
          ))}
        </ul>
      )}

      {!error && !isLoading ? (
        <DataTablePagination
          pagination={{
            page,
            pageSize: 5,
            totalItems,
            onPageChange,
            showSummary: false,
            showPageSize: false,
            hideWhenSinglePage: true,
          }}
        />
      ) : null}
    </div>
  );
}
