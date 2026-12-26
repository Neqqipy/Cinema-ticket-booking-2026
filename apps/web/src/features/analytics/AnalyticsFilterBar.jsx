import { Building2, Calendar, RefreshCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DATE_RANGE_PRESETS, detectActivePreset, GROUP_BY_OPTIONS } from '@/features/analytics/date-range';
import { cn } from '@/lib/utils';

export function AnalyticsFilterBar({
  from,
  to,
  groupBy,
  cinemaId,
  cinemas,
  canSelectCinema,
  assignedCinemaName,
  dateError,
  isFetching,
  onSelectPreset,
  onFromChange,
  onToChange,
  onGroupByChange,
  onCinemaChange,
  onRefresh,
}) {
  const activePreset = detectActivePreset(from, to);

  return (
    <section aria-label="Bộ lọc thống kê" className="rounded-xl border border-border bg-card p-4 shadow-xs">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Chọn nhanh khoảng thời gian">
            {DATE_RANGE_PRESETS.map((preset) => {
              const isActive = activePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => onSelectPreset(preset.id)}
                  className={cn(
                    'h-8 rounded-lg border px-2.5 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    isActive
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-background text-foreground hover:bg-secondary',
                  )}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {!canSelectCinema ? (
            <Badge variant="outline" className="gap-1.5 py-1 text-xs font-medium">
              <Building2 className="size-3.5 text-primary" aria-hidden="true" />
              <span className="max-w-[14rem] truncate">{assignedCinemaName ?? 'Cụm rạp phụ trách'}</span>
            </Badge>
          ) : null}
        </div>

        <div
          className={cn(
            'grid grid-cols-1 gap-3 sm:grid-cols-2',
            canSelectCinema ? 'xl:grid-cols-[1fr_1fr_9.5rem_1.15fr_auto]' : 'xl:grid-cols-[1fr_1fr_10rem_auto]',
          )}
        >
          <div className="flex flex-col gap-1">
            <label htmlFor="analytics-from-date" className="text-xs font-semibold text-muted-foreground">
              Từ ngày
            </label>
            <div className="relative flex items-center">
              <Calendar
                aria-hidden="true"
                className="pointer-events-none absolute left-3 size-4 text-muted-foreground"
              />
              <Input
                id="analytics-from-date"
                type="date"
                aria-label="Từ ngày"
                value={from}
                onChange={(event) => onFromChange(event.target.value)}
                className="h-10 w-full pl-9 text-sm"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="analytics-to-date" className="text-xs font-semibold text-muted-foreground">
              Đến ngày
            </label>
            <div className="relative flex items-center">
              <Calendar
                aria-hidden="true"
                className="pointer-events-none absolute left-3 size-4 text-muted-foreground"
              />
              <Input
                id="analytics-to-date"
                type="date"
                aria-label="Đến ngày"
                value={to}
                onChange={(event) => onToChange(event.target.value)}
                className="h-10 w-full pl-9 text-sm"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="analytics-group-by" className="text-xs font-semibold text-muted-foreground">
              Nhóm theo
            </label>
            <select
              id="analytics-group-by"
              aria-label="Nhóm theo"
              value={groupBy}
              onChange={(event) => onGroupByChange(event.target.value)}
              className="h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {GROUP_BY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          {canSelectCinema ? (
            <div className="flex flex-col gap-1">
              <label htmlFor="analytics-cinema-select" className="text-xs font-semibold text-muted-foreground">
                Cụm rạp
              </label>
              <select
                id="analytics-cinema-select"
                aria-label="Chọn cụm rạp"
                value={cinemaId}
                onChange={(event) => onCinemaChange(event.target.value)}
                className="h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="">Toàn hệ thống</option>
                {cinemas.map((cinema) => (
                  <option key={cinema.id} value={cinema.id}>
                    {cinema.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <div className={cn('flex items-end', canSelectCinema ? 'sm:col-span-2 xl:col-span-1' : 'sm:col-span-1')}>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={Boolean(dateError) || isFetching}
              onClick={onRefresh}
              className="h-10 w-full xl:w-auto xl:px-3"
              aria-label="Làm mới dữ liệu thống kê"
            >
              <RefreshCw className={cn('size-4', isFetching && 'animate-spin')} aria-hidden="true" />
              <span className={cn(canSelectCinema && 'xl:sr-only')}>Làm mới</span>
            </Button>
          </div>
        </div>

        {dateError ? (
          <p role="alert" className="text-xs font-medium text-destructive">
            {dateError}
          </p>
        ) : null}
      </div>
    </section>
  );
}
