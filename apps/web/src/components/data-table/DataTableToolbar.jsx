import { useEffect, useId, useRef, useState } from 'react';
import { RotateCcw, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export function DataTableToolbar({
  search,
  filters = [],
  hasActiveFilters = false,
  onResetFilters,
  toolbar,
  className,
}) {
  const baseId = useId();
  const hasSearch = Boolean(search && typeof search.onChange === 'function');
  const searchId = search?.id ?? `${baseId}-search`;
  const hasFilters = Array.isArray(filters) && filters.length > 0;
  const hasReset = Boolean(hasActiveFilters && typeof onResetFilters === 'function');

  const debounceMs = Number.isFinite(search?.debounceMs) && search.debounceMs > 0 ? search.debounceMs : 0;
  const externalValue = search?.value ?? '';
  const [draftSearch, setDraftSearch] = useState(externalValue);
  const [prevExternalValue, setPrevExternalValue] = useState(externalValue);
  const [isDebouncing, setIsDebouncing] = useState(false);
  const timerRef = useRef(null);

  if (externalValue !== prevExternalValue) {
    setPrevExternalValue(externalValue);
    if (!isDebouncing) {
      setDraftSearch(externalValue);
    }
  }

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  if (!hasSearch && !hasFilters && !hasReset && !toolbar) {
    return null;
  }

  function handleSearchChange(nextValue) {
    setDraftSearch(nextValue);
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    if (debounceMs > 0) {
      setIsDebouncing(true);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        setIsDebouncing(false);
        search.onChange(nextValue);
      }, debounceMs);
    } else {
      setIsDebouncing(false);
      search.onChange(nextValue);
    }
  }

  function handleResetFiltersClick() {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setIsDebouncing(false);
    setDraftSearch('');
    onResetFilters?.();
  }

  function handleClearSearch() {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setIsDebouncing(false);
    setDraftSearch('');
    search.onChange('');
  }

  function handleSearchKeyDown(event) {
    if (event.key === 'Escape' && draftSearch) {
      event.preventDefault();
      handleClearSearch();
    }
  }

  return (
    <div
      data-slot="data-table-toolbar"
      className={cn(
        'flex flex-col gap-3 border-b border-border bg-card/60 p-4 md:flex-row md:flex-wrap md:items-center md:justify-between',
        className,
      )}
    >
      <div className="flex flex-1 flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
        {hasSearch ? (
          <div className="relative w-full sm:max-w-xs">
            <label htmlFor={searchId} className="sr-only">
              {search.label ?? 'Tìm kiếm dữ liệu'}
            </label>
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              id={searchId}
              type="search"
              value={draftSearch}
              onChange={(event) => handleSearchChange(event.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder={search.placeholder ?? 'Tìm kiếm...'}
              className="pr-9 pl-9"
              aria-label={search.label ?? 'Tìm kiếm dữ liệu'}
            />
            {draftSearch ? (
              <button
                type="button"
                onClick={handleClearSearch}
                aria-label="Xóa từ khóa tìm kiếm"
                className="absolute top-1/2 right-2 inline-flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X aria-hidden="true" className="size-3.5" />
              </button>
            ) : null}
          </div>
        ) : null}

        {hasFilters
          ? filters.map((filter) => {
              const selectId = filter.id ?? `${baseId}-filter-${filter.key}`;
              return (
                <div key={filter.key} className="w-full sm:w-auto">
                  <label htmlFor={selectId} className="sr-only">
                    {filter.label}
                  </label>
                  <select
                    id={selectId}
                    aria-label={filter.label}
                    value={filter.value ?? ''}
                    onChange={(event) => filter.onChange?.(event.target.value)}
                    className="h-10 w-full min-w-[9.5rem] rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                  >
                    {(filter.options ?? []).map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
              );
            })
          : null}

        {hasReset ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleResetFiltersClick}
            className="w-full sm:w-auto"
          >
            <RotateCcw aria-hidden="true" className="size-3.5" />
            Xóa bộ lọc
          </Button>
        ) : null}
      </div>

      {toolbar ? <div className="flex shrink-0 flex-wrap items-center gap-2">{toolbar}</div> : null}
    </div>
  );
}
