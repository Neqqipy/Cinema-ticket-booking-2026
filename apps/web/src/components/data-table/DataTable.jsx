import { useMemo } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Loader2 } from 'lucide-react';
import { DataTablePagination } from '@/components/data-table/DataTablePagination';
import {
  DataTableEmptyState,
  DataTableErrorState,
  DataTableSkeletonRows,
} from '@/components/data-table/DataTableStates';
import { DataTableToolbar } from '@/components/data-table/DataTableToolbar';
import { getNextSortState, SORT_DIRECTIONS } from '@/components/data-table/query-state';
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';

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

  const isInteractiveRow = typeof onRowClick === 'function';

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
                          'inline-flex w-full items-center gap-1.5 rounded-md py-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          SORT_BUTTON_ALIGN_CLASS[align],
                          isSorted && 'text-foreground',
                        )}
                        aria-label={`Sắp xếp theo ${typeof column.header === 'string' ? column.header : column.key}`}
                      >
                        <span>{column.header}</span>
                        <SortIcon isSorted={isSorted} direction={sort?.direction} />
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
