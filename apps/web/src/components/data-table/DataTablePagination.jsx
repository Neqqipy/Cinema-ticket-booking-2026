import { useId } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  DEFAULT_PAGE_SIZE_OPTIONS,
  getPaginationMeta,
  normalizePageSizeOptions,
} from '@/components/data-table/query-state';
import { Button } from '@/components/ui/button';
import { formatNumber } from '@/lib/intl';
import { cn } from '@/lib/utils';

export function DataTablePagination({ pagination, disabled = false, className }) {
  const baseId = useId();

  if (!pagination) {
    return null;
  }

  const {
    page = 1,
    pageSize = 10,
    totalItems = 0,
    pageSizeOptions = DEFAULT_PAGE_SIZE_OPTIONS,
    onPageChange,
    onPageSizeChange,
    showSummary = false,
    showPageSize = false,
    hideWhenSinglePage = false,
  } = pagination;

  const safePageSizeOptions = normalizePageSizeOptions(pageSizeOptions);
  const pageSizeSelectId = `${baseId}-page-size`;
  const meta = getPaginationMeta({ page, pageSize, totalItems });

  const canChangePage = typeof onPageChange === 'function';
  const canChangePageSize = showPageSize && typeof onPageSizeChange === 'function' && safePageSizeOptions.length > 0;
  const hasLeftContent = showSummary || canChangePageSize;
  const shouldShowNav = canChangePage && (!hideWhenSinglePage || meta.totalPages > 1);

  if (!hasLeftContent && !shouldShowNav) {
    return null;
  }

  return (
    <div
      data-slot="data-table-pagination"
      className={cn(
        'flex flex-col gap-3 border-t border-border bg-card/60 px-4 py-3 text-sm sm:flex-row sm:items-center',
        hasLeftContent ? 'sm:justify-between' : 'sm:justify-end',
        className,
      )}
    >
      {hasLeftContent ? (
        <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-start">
          {showSummary ? (
            <p className="text-xs text-muted-foreground" aria-live="polite">
              {meta.totalItems > 0 ? (
                <>
                  Hiển thị{' '}
                  <span className="font-mono font-semibold text-foreground">
                    {formatNumber(meta.startItem)} - {formatNumber(meta.endItem)}
                  </span>{' '}
                  trên <span className="font-mono font-semibold text-foreground">{formatNumber(meta.totalItems)}</span>{' '}
                  mục
                </>
              ) : (
                'Không có mục nào'
              )}
            </p>
          ) : null}

          {canChangePageSize ? (
            <div className="flex items-center gap-2">
              <label htmlFor={pageSizeSelectId} className="text-xs text-muted-foreground whitespace-nowrap">
                Số dòng
              </label>
              <select
                id={pageSizeSelectId}
                aria-label="Số dòng mỗi trang"
                value={String(meta.pageSize)}
                disabled={disabled}
                onChange={(event) => onPageSizeChange(Number(event.target.value))}
                className="h-8 rounded-md border border-input bg-card px-2 text-xs font-medium text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50"
              >
                {safePageSizeOptions.map((option) => (
                  <option key={option} value={String(option)}>
                    {option} / trang
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </div>
      ) : null}

      {shouldShowNav ? (
        <nav aria-label="Phân trang bảng dữ liệu" className="flex items-center justify-between gap-1.5 sm:justify-end">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled || !meta.hasPrev}
            onClick={() => onPageChange(meta.page - 1)}
            aria-label="Trang trước"
          >
            <ChevronLeft aria-hidden="true" className="size-4" />
            <span className="hidden sm:inline">Trước</span>
          </Button>

          <div className="hidden items-center gap-1 sm:flex">
            {meta.pages.map((item) => {
              if (typeof item === 'string') {
                return (
                  <span key={item} aria-hidden="true" className="px-2 text-xs text-muted-foreground">
                    ...
                  </span>
                );
              }

              const isCurrent = item === meta.page;
              return (
                <Button
                  key={item}
                  type="button"
                  variant={isCurrent ? 'default' : 'outline'}
                  size="sm"
                  disabled={disabled}
                  onClick={() => onPageChange(item)}
                  aria-label={`Trang ${item}`}
                  aria-current={isCurrent ? 'page' : undefined}
                  className="min-w-8 px-2.5 font-mono"
                >
                  {item}
                </Button>
              );
            })}
          </div>

          <span className="font-mono text-xs font-semibold text-muted-foreground sm:hidden">
            Trang {meta.page} / {meta.totalPages}
          </span>

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled || !meta.hasNext}
            onClick={() => onPageChange(meta.page + 1)}
            aria-label="Trang sau"
          >
            <span className="hidden sm:inline">Sau</span>
            <ChevronRight aria-hidden="true" className="size-4" />
          </Button>
        </nav>
      ) : null}
    </div>
  );
}
