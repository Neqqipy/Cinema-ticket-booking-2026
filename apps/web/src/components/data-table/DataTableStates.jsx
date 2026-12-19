import { AlertCircle, Inbox, RefreshCw, SearchX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { TableCell, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';

const ALIGN_CLASS = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
};

const SKELETON_WIDTHS = ['w-3/4', 'w-2/3', 'w-1/2', 'w-5/6'];

/**
 * Resolve a safe, user-facing error message without exposing internal rule codes.
 */
function resolveFriendlyErrorMessage(error) {
  const defaultMessage = 'Không thể tải dữ liệu lúc này. Vui lòng thử lại sau.';
  if (!error) {
    return defaultMessage;
  }

  const rawMessage = typeof error === 'string' ? error : error.message;
  if (typeof rawMessage !== 'string' || rawMessage.trim().length === 0) {
    return defaultMessage;
  }

  const sanitized = rawMessage.replace(/\b[A-Z]{2,4}-\d{2,4}\b/g, '').trim();
  return sanitized || defaultMessage;
}

export function DataTableSkeletonRows({ columns, rowCount = 5 }) {
  const safeRowCount = Math.max(1, Math.min(rowCount, 20));

  return Array.from({ length: safeRowCount }, (_, rowIndex) => (
    <TableRow key={`skeleton-row-${rowIndex}`} data-slot="data-table-skeleton-row" className="hover:bg-transparent">
      {columns.map((column, colIndex) => {
        const align = column.align ?? 'left';
        const widthClass = SKELETON_WIDTHS[(rowIndex + colIndex) % SKELETON_WIDTHS.length];
        return (
          <TableCell key={column.key} className={cn(ALIGN_CLASS[align], column.cellClassName)}>
            <Skeleton
              className={cn('h-4', widthClass, align === 'right' && 'ml-auto', align === 'center' && 'mx-auto')}
            />
          </TableCell>
        );
      })}
    </TableRow>
  ));
}

export function DataTableEmptyState({ colSpan, hasActiveFilters = false, emptyState = {}, onResetFilters }) {
  const Icon = hasActiveFilters ? SearchX : Inbox;
  const title = emptyState.title ?? (hasActiveFilters ? 'Không tìm thấy kết quả phù hợp' : 'Chưa có dữ liệu hiển thị');
  const description =
    emptyState.description ??
    (hasActiveFilters
      ? 'Hãy thử thay đổi từ khóa tìm kiếm hoặc xóa bớt bộ lọc đang áp dụng.'
      : 'Dữ liệu mới sẽ xuất hiện tại đây khi hệ thống cập nhật.');

  return (
    <TableRow className="hover:bg-transparent">
      <TableCell colSpan={colSpan} className="py-12 text-center">
        <div data-slot="data-table-empty" className="mx-auto flex max-w-md flex-col items-center gap-2.5">
          <div className="flex size-11 items-center justify-center rounded-full bg-secondary text-muted-foreground">
            <Icon aria-hidden="true" className="size-5" />
          </div>
          <p className="text-sm font-semibold text-foreground">{title}</p>
          <p className="text-xs leading-relaxed text-muted-foreground">{description}</p>
          <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
            {hasActiveFilters && typeof onResetFilters === 'function' ? (
              <Button type="button" variant="outline" size="sm" onClick={onResetFilters}>
                Xóa bộ lọc
              </Button>
            ) : null}
            {emptyState.action ?? null}
          </div>
        </div>
      </TableCell>
    </TableRow>
  );
}

export function DataTableErrorState({ error, onRetry, title = 'Đã xảy ra lỗi khi tải dữ liệu' }) {
  const friendlyMessage = resolveFriendlyErrorMessage(error);

  return (
    <div
      role="alert"
      data-slot="data-table-error"
      className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center"
    >
      <div className="flex size-11 items-center justify-center rounded-full bg-destructive/10 text-destructive">
        <AlertCircle aria-hidden="true" className="size-5" />
      </div>
      <div className="max-w-md space-y-1">
        <p className="text-sm font-semibold text-foreground">{title}</p>
        <p className="text-xs leading-relaxed text-muted-foreground">{friendlyMessage}</p>
      </div>
      {typeof onRetry === 'function' ? (
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          <RefreshCw aria-hidden="true" className="size-3.5" />
          Thử lại
        </Button>
      ) : null}
    </div>
  );
}
