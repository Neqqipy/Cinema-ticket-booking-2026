import { useMemo, useSyncExternalStore } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Inbox, Loader2, SearchX } from 'lucide-react';
import { DataTablePagination } from '@/components/data-table/DataTablePagination';
import {
  DataTableEmptyState,
  DataTableErrorState,
  DataTableSkeletonRows,
} from '@/components/data-table/DataTableStates';
import { DataTableToolbar } from '@/components/data-table/DataTableToolbar';
import { getNextSortState, SORT_DIRECTIONS } from '@/components/data-table/query-state';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';

const COMPACT_MEDIA_QUERY = '(max-width: 1023px)';

function subscribeCompactViewport(callback) {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {};
  }
  const mediaQuery = window.matchMedia(COMPACT_MEDIA_QUERY);
  mediaQuery.addEventListener('change', callback);
  return () => mediaQuery.removeEventListener('change', callback);
}

function getCompactViewportSnapshot() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia(COMPACT_MEDIA_QUERY).matches;
}

function useIsCompactViewport() {
  return useSyncExternalStore(subscribeCompactViewport, getCompactViewportSnapshot, () => false);
}

function isActionColumn(column) {
  const key = String(column?.key ?? '').toLowerCase();
  const header = typeof column?.header === 'string' ? column.header.toLowerCase() : '';
  return key === 'actions' || key === 'controls' || header.includes('thao tác') || header.includes('điều phối');
}

function isBadgeHeaderColumn(column) {
  const key = String(column?.key ?? '').toLowerCase();
  return key === 'status' || key === 'isactive' || key === 'role';
}

function isWideDetailColumn(column) {
  const key = String(column?.key ?? '').toLowerCase();
  return (
    key.includes('address') ||
    key.includes('genre') ||
    key.includes('email') ||
    key.includes('movie') ||
    key.includes('cinema') ||
    key.includes('customer')
  );
}

const ALIGN_CLASS = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
};

const SORT_BUTTON_ALIGN_CLASS = {
  left: 'justify-start',
  center: 'justify-center',
  right: 'justify-end',
};

function resolveRowKey(row, index, rowKey) {
  if (typeof rowKey === 'function') {
    return String(rowKey(row, index));
  }
  if (typeof rowKey === 'string' && row && row[rowKey] !== undefined && row[rowKey] !== null) {
    return String(row[rowKey]);
  }
  return `row-${index}`;
}

function getAriaSortValue(isSorted, direction) {
  if (!isSorted) {
    return 'none';
  }
  return direction === SORT_DIRECTIONS.ASC ? 'ascending' : 'descending';
}

function SortIcon({ isSorted, direction }) {
  if (!isSorted) {
    return <ArrowUpDown aria-hidden="true" className="size-3.5 text-muted-foreground/70" />;
  }
  if (direction === SORT_DIRECTIONS.ASC) {
    return <ArrowUp aria-hidden="true" className="size-3.5 text-primary" />;
  }
  return <ArrowDown aria-hidden="true" className="size-3.5 text-primary" />;
}

/**
 * Reusable server-side DataTable built on shadcn/ui primitives.
 * Supports safe whitelisted column sorting, search/filters, pagination, skeleton, empty, and error states.
 */
export function DataTable({
  columns = [],
  data = [],
  rowKey = 'id',
  caption,
  toolbar,
  search,
  filters = [],
  hasActiveFilters = false,
  onResetFilters,
  sort,
  sortableColumns,
  onSortChange,
  pagination,
  isLoading = false,
  isFetching = false,
  skeletonRows = 5,
  error = null,
  onRetry,
  emptyState,
  onRowClick,
  compactCardLayout = 'rows',
  className,
  tableClassName,
}) {
  const safeColumns = useMemo(() => (Array.isArray(columns) ? columns : []), [columns]);
  const safeData = Array.isArray(data) ? data : [];

  const allowedSortColumns = useMemo(() => {
    if (Array.isArray(sortableColumns)) {
      return sortableColumns;
    }
    return safeColumns.filter((column) => Boolean(column.sortable)).map((column) => column.sortKey ?? column.key);
  }, [safeColumns, sortableColumns]);

  const allowedSortSet = useMemo(() => new Set(allowedSortColumns), [allowedSortColumns]);
  const isCompactViewport = useIsCompactViewport();

  const isInteractiveRow = typeof onRowClick === 'function';

  const sortableColumnDefs = useMemo(
    () =>
      safeColumns.filter((column) => {
        const sortKey = column.sortKey ?? column.key;
        return Boolean(column.sortable && allowedSortSet.has(sortKey) && typeof onSortChange === 'function');
      }),
    [safeColumns, allowedSortSet, onSortChange],
  );

  function handleSortClick(sortKey) {
    if (typeof onSortChange !== 'function' || !allowedSortSet.has(sortKey)) {
      return;
    }
    const nextSort = getNextSortState(sort, sortKey, allowedSortColumns);
    onSortChange(nextSort);
  }

  function handleRowKeyDown(event, row) {
    if (!isInteractiveRow) {
      return;
    }
    const target = event.target;
    if (
      target instanceof Element &&
      target !== event.currentTarget &&
      target.closest('button, a, input, select, textarea, [role="button"], [role="link"]')
    ) {
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onRowClick(row);
    }
  }

  return (
    <div
      data-slot="data-table"
      aria-busy={isLoading || isFetching ? 'true' : undefined}
      className={cn('overflow-hidden rounded-xl border border-border bg-card shadow-sm', className)}
    >
      <DataTableToolbar
        search={search}
        filters={filters}
        hasActiveFilters={hasActiveFilters}
        onResetFilters={onResetFilters}
        toolbar={toolbar}
      />

      {isFetching && !isLoading ? (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 border-b border-border bg-secondary/50 px-4 py-1.5 text-xs font-medium text-muted-foreground"
        >
          <Loader2 aria-hidden="true" className="size-3.5 animate-spin text-primary" />
          Đang cập nhật dữ liệu...
        </div>
      ) : null}

      {error && !isLoading ? (
        <DataTableErrorState error={error} onRetry={onRetry} />
      ) : isCompactViewport ? (
        <div data-slot="data-table-cards" className="divide-y divide-border/70">
          {sortableColumnDefs.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5 bg-secondary/30 px-3 py-2">
              <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Sắp xếp:</span>
              {sortableColumnDefs.map((column) => {
                const sortKey = column.sortKey ?? column.key;
                const isSorted = sort?.key === sortKey && Boolean(sort?.direction);
                return (
                  <button
                    key={column.key}
                    type="button"
                    onClick={() => handleSortClick(sortKey)}
                    className={cn(
                      'inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      isSorted
                        ? 'border-primary/50 bg-primary/10 text-foreground'
                        : 'border-border bg-background text-muted-foreground hover:text-foreground',
                    )}
                  >
                    <span>{column.header}</span>
                    <SortIcon isSorted={isSorted} direction={sort?.direction} />
                  </button>
                );
              })}
            </div>
          ) : null}

          {isLoading ? (
            <div className="grid grid-cols-1 gap-3 p-3 sm:grid-cols-2">
              {Array.from({ length: Math.max(1, Math.min(skeletonRows, 10)) }, (_, idx) => (
                <div
                  key={`card-skeleton-${idx}`}
                  className="space-y-3 rounded-xl border border-border bg-background/60 p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Skeleton className="h-5 w-1/2" />
                    <Skeleton className="h-5 w-16 rounded-full" />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 border-t border-border/60 pt-2.5">
                    <Skeleton className="h-8 w-full" />
                    <Skeleton className="h-8 w-full" />
                    <Skeleton className="h-8 w-3/4" />
                    <Skeleton className="h-8 w-2/3" />
                  </div>
                </div>
              ))}
            </div>
          ) : safeData.length === 0 ? (
            <div
              data-slot="data-table-empty"
              className="mx-auto flex max-w-md flex-col items-center gap-2.5 px-4 py-10 text-center"
            >
              <div className="flex size-11 items-center justify-center rounded-full bg-secondary text-muted-foreground">
                {hasActiveFilters ? (
                  <SearchX aria-hidden="true" className="size-5" />
                ) : (
                  <Inbox aria-hidden="true" className="size-5" />
                )}
              </div>
              <p className="text-sm font-semibold text-foreground">
                {emptyState?.title ??
                  (hasActiveFilters ? 'Không tìm thấy kết quả phù hợp' : 'Chưa có dữ liệu hiển thị')}
              </p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {emptyState?.description ??
                  (hasActiveFilters
                    ? 'Hãy thử thay đổi từ khóa tìm kiếm hoặc xóa bớt bộ lọc đang áp dụng.'
                    : 'Dữ liệu mới sẽ xuất hiện tại đây khi hệ thống cập nhật.')}
              </p>
              <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
                {hasActiveFilters && typeof onResetFilters === 'function' ? (
                  <Button type="button" variant="outline" size="sm" onClick={onResetFilters}>
                    Xóa bộ lọc
                  </Button>
                ) : null}
                {emptyState?.action ?? null}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 p-3 sm:grid-cols-2">
              {safeData.map((row, rowIndex) => {
                const useGridOnMobile = compactCardLayout === 'grid';
                const primaryColumn = safeColumns[0];
                const restColumns = safeColumns.slice(1);
                const statusColumn = restColumns.find((col) => !isActionColumn(col) && isBadgeHeaderColumn(col));
                const actionColumns = restColumns.filter(isActionColumn);
                const detailColumns = restColumns.filter((col) => !isActionColumn(col) && col !== statusColumn);
                const mobileDetailColumns = useGridOnMobile
                  ? detailColumns
                  : restColumns.filter((col) => !isActionColumn(col));
                const renderCell = (col) =>
                  typeof col.render === 'function' ? col.render(row, rowIndex) : (row?.[col.key] ?? '');

                return (
                  <div
                    key={resolveRowKey(row, rowIndex, rowKey)}
                    tabIndex={isInteractiveRow ? 0 : undefined}
                    onClick={isInteractiveRow ? () => onRowClick(row) : undefined}
                    onKeyDown={isInteractiveRow ? (event) => handleRowKeyDown(event, row) : undefined}
                    className={cn(
                      'flex flex-col justify-between gap-2.5 rounded-xl border border-border bg-background/50 p-3.5 text-sm shadow-xs',
                      isInteractiveRow &&
                        'cursor-pointer transition-colors hover:bg-secondary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    )}
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2.5">
                        {primaryColumn ? (
                          <div className="min-w-0 flex-1 break-words [&_*]:max-w-full [&>div]:min-w-0">
                            {renderCell(primaryColumn)}
                          </div>
                        ) : null}
                        {statusColumn ? (
                          <div className={cn('shrink-0', !useGridOnMobile && 'hidden sm:block')}>
                            {renderCell(statusColumn)}
                          </div>
                        ) : null}
                      </div>

                      {mobileDetailColumns.length > 0 ? (
                        <dl
                          className={cn(
                            'border-t border-border/60',
                            useGridOnMobile
                              ? 'grid grid-cols-2 gap-x-3 gap-y-2 pt-2.5'
                              : 'divide-y divide-border/50 pt-1 sm:grid sm:grid-cols-2 sm:gap-x-3 sm:gap-y-2 sm:divide-y-0 sm:pt-2.5',
                          )}
                        >
                          {mobileDetailColumns.map((column) => {
                            const isStatusHiddenOnTablet = !useGridOnMobile && column === statusColumn;
                            return (
                              <div
                                key={column.key}
                                className={cn(
                                  useGridOnMobile
                                    ? cn('min-w-0 space-y-0.5', isWideDetailColumn(column) && 'col-span-2')
                                    : cn(
                                        'flex items-start justify-between gap-3 py-1.5 sm:block sm:min-w-0 sm:space-y-0.5 sm:py-0',
                                        isWideDetailColumn(column) && 'sm:col-span-2',
                                        isStatusHiddenOnTablet && 'sm:hidden',
                                      ),
                                )}
                              >
                                <dt
                                  className={cn(
                                    'font-semibold tracking-wide text-muted-foreground uppercase',
                                    useGridOnMobile
                                      ? 'text-[10px]'
                                      : 'shrink-0 pt-0.5 text-[11px] sm:pt-0 sm:text-[10px]',
                                  )}
                                >
                                  {column.header}
                                </dt>
                                <dd
                                  className={cn(
                                    'min-w-0 text-xs text-foreground break-words [&_*]:max-w-full [&>div]:min-w-0',
                                    !useGridOnMobile &&
                                      'flex-1 text-right sm:text-left [&_div]:justify-end sm:[&_div]:justify-start',
                                  )}
                                >
                                  {renderCell(column)}
                                </dd>
                              </div>
                            );
                          })}
                        </dl>
                      ) : null}
                    </div>

                    {actionColumns.length > 0 ? (
                      <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-border/50 pt-2">
                        {actionColumns.map((column) => (
                          <div key={column.key} className="flex flex-wrap items-center justify-end gap-1.5">
                            {renderCell(column)}
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <Table className={tableClassName}>
          {caption ? <TableCaption className="sr-only">{caption}</TableCaption> : null}

          <TableHeader className="bg-secondary/40">
            <TableRow className="hover:bg-transparent">
              {safeColumns.map((column) => {
                const align = column.align ?? 'left';
                const sortKey = column.sortKey ?? column.key;
                const canSort = Boolean(
                  column.sortable && allowedSortSet.has(sortKey) && typeof onSortChange === 'function',
                );
                const isSorted = canSort && sort?.key === sortKey && Boolean(sort?.direction);

                return (
                  <TableHead
                    key={column.key}
                    scope="col"
                    aria-sort={canSort ? getAriaSortValue(isSorted, sort?.direction) : undefined}
                    className={cn(ALIGN_CLASS[align], column.headerClassName)}
                  >
                    {canSort ? (
                      <button
                        type="button"
                        onClick={() => handleSortClick(sortKey)}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-md py-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          SORT_BUTTON_ALIGN_CLASS[align],
                          isSorted && 'text-foreground',
                        )}
                        aria-label={`Sắp xếp theo ${typeof column.header === 'string' ? column.header : column.key}`}
                      >
                        <span>
                          {align === 'right' ? (
                            <span className="inline-flex items-center gap-1.5">
                              <SortIcon isSorted={isSorted} direction={sort?.direction} />
                              <span>{column.header}</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5">
                              <span>{column.header}</span>
                              <SortIcon isSorted={isSorted} direction={sort?.direction} />
                            </span>
                          )}
                        </span>
                      </button>
                    ) : (
                      column.header
                    )}
                  </TableHead>
                );
              })}
            </TableRow>
          </TableHeader>

          <TableBody>
            {isLoading ? (
              <DataTableSkeletonRows columns={safeColumns} rowCount={skeletonRows} />
            ) : safeData.length === 0 ? (
              <DataTableEmptyState
                colSpan={Math.max(1, safeColumns.length)}
                hasActiveFilters={hasActiveFilters}
                emptyState={emptyState}
                onResetFilters={onResetFilters}
              />
            ) : (
              safeData.map((row, rowIndex) => (
                <TableRow
                  key={resolveRowKey(row, rowIndex, rowKey)}
                  tabIndex={isInteractiveRow ? 0 : undefined}
                  onClick={isInteractiveRow ? () => onRowClick(row) : undefined}
                  onKeyDown={isInteractiveRow ? (event) => handleRowKeyDown(event, row) : undefined}
                  className={cn(
                    isInteractiveRow &&
                      'cursor-pointer focus-visible:bg-secondary/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                  )}
                >
                  {safeColumns.map((column) => {
                    const align = column.align ?? 'left';
                    const content =
                      typeof column.render === 'function' ? column.render(row, rowIndex) : (row?.[column.key] ?? '');

                    return (
                      <TableCell key={column.key} className={cn(ALIGN_CLASS[align], column.cellClassName)}>
                        {content}
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      )}

      {!error ? <DataTablePagination pagination={pagination} disabled={isLoading || isFetching} /> : null}
    </div>
  );
}
