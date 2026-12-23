import { AlertCircle, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { DISCOVERY_FORMAT_OPTIONS, TIME_SLOT_OPTIONS } from '@/features/catalog/movie-filters';
import { MovieAutocompleteSearch } from '@/features/catalog/MovieAutocompleteSearch';

export function DiscoveryFilterBar({
  filters,
  quickDates,
  cinemas,
  genres,
  hasAnyFilter,
  cinemasError = false,
  genresError = false,
  onRetryMeta,
  onUpdateParam,
  onReset,
}) {
  return (
    <Card className="rounded-2xl">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-sm font-bold">
            <SlidersHorizontal className="size-4 text-primary" aria-hidden="true" />
            <span>Bộ lọc đa tiêu chí (Cụm rạp · Ngày · Định dạng · Khung giờ)</span>
          </CardTitle>
          {hasAnyFilter ? (
            <Button type="button" variant="ghost" size="sm" onClick={onReset}>
              <RotateCcw className="size-3.5" aria-hidden="true" />
              Đặt lại bộ lọc
            </Button>
          ) : null}
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <MovieAutocompleteSearch
          initialValue={filters.q}
          onSelectMovie={(movie) => onUpdateParam('q', movie.title)}
          onSubmitQuery={(q) => onUpdateParam('q', q)}
        />

        {/* Chọn nhanh ngày chiếu theo múi giờ Việt Nam */}
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Chọn nhanh ngày chiếu">
          {quickDates.map((item) => {
            const active = filters.date === item.value;
            return (
              <Button
                key={item.value || 'all-dates'}
                type="button"
                size="sm"
                variant={active ? 'default' : 'outline'}
                aria-pressed={active}
                onClick={() => onUpdateParam('date', item.value)}
                className="h-8 rounded-full px-3 text-xs"
              >
                {item.label}
              </Button>
            );
          })}
        </div>

        {cinemasError || genresError ? (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-foreground"
          >
            <span className="flex items-center gap-1.5">
              <AlertCircle className="size-3.5 shrink-0 text-warning" aria-hidden="true" />
              Không tải được đầy đủ danh sách{' '}
              {cinemasError && genresError ? 'cụm rạp và thể loại' : cinemasError ? 'cụm rạp' : 'thể loại'}.
            </span>
            {typeof onRetryMeta === 'function' ? (
              <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={onRetryMeta}>
                Tải lại
              </Button>
            ) : null}
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3 lg:grid-cols-6">
          <div className="flex flex-col gap-1.5 md:col-span-2 lg:col-span-2">
            <label htmlFor="filter-cinema" className="text-xs font-semibold text-muted-foreground">
              Cụm rạp
            </label>
            <select
              id="filter-cinema"
              value={filters.cinemaId}
              onChange={(e) => onUpdateParam('cinemaId', e.target.value)}
              className="flex h-10 w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">Tất cả cụm rạp</option>
              {cinemas.map((cinema) => (
                <option key={cinema.id} value={cinema.id}>
                  {cinema.name} ({cinema.city})
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="filter-date" className="text-xs font-semibold text-muted-foreground">
              Ngày chiếu (UTC+7)
            </label>
            <Input
              id="filter-date"
              type="date"
              value={filters.date}
              onChange={(e) => onUpdateParam('date', e.target.value)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="filter-format" className="text-xs font-semibold text-muted-foreground">
              Định dạng chiếu
            </label>
            <select
              id="filter-format"
              value={filters.format}
              onChange={(e) => onUpdateParam('format', e.target.value)}
              className="flex h-10 w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {DISCOVERY_FORMAT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="filter-timeslot" className="text-xs font-semibold text-muted-foreground">
              Khung giờ
            </label>
            <select
              id="filter-timeslot"
              value={filters.timeSlot}
              onChange={(e) => onUpdateParam('timeSlot', e.target.value)}
              className="flex h-10 w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {TIME_SLOT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="filter-genre" className="text-xs font-semibold text-muted-foreground">
              Thể loại
            </label>
            <select
              id="filter-genre"
              value={filters.genreId}
              onChange={(e) => onUpdateParam('genreId', e.target.value)}
              className="flex h-10 w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">Tất cả thể loại</option>
              {genres.map((genre) => (
                <option key={genre.id} value={genre.id}>
                  {genre.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
