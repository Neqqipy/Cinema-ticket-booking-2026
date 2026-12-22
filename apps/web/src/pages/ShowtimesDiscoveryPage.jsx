import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { CalendarDays, ChevronRight, Film, Filter, MapPin, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  useMoviesSearchQuery,
  usePublicCinemasQuery,
  usePublicGenresQuery,
  usePublicShowtimesQuery,
} from '@/features/catalog/catalog-api';
import {
  DISCOVERY_FORMAT_OPTIONS,
  getTodayVnDate,
  matchesTimeSlotVn,
  MOVIE_STATUS_TABS,
  parseDiscoveryFilters,
  TIME_SLOT_OPTIONS,
} from '@/features/catalog/movie-filters';
import { MovieAutocompleteSearch } from '@/features/catalog/MovieAutocompleteSearch';
import { MoviePosterCard } from '@/features/catalog/MoviePosterCard';
import { formatCurrency, formatTime } from '@/lib/intl';
import { cn } from '@/lib/utils';

const FORMAT_BASE_PRICE_VND = {
  '2D': 85000,
  '3D': 105000,
  IMAX: 115000,
};

const ROW_THUMB_GRADIENTS = [
  'from-amber-900/85 via-rose-950/90 to-slate-950',
  'from-rose-900/85 via-fuchsia-950/90 to-slate-950',
  'from-blue-900/85 via-indigo-950/90 to-slate-950',
  'from-emerald-900/85 via-teal-950/90 to-slate-950',
];

function getVnMonthDay(isoDateTime) {
  const date = new Date(isoDateTime);
  if (Number.isNaN(date.getTime())) {
    return { monthLabel: 'TH--', dayLabel: '--' };
  }
  const parts = new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    month: 'numeric',
    day: '2-digit',
  }).formatToParts(date);
  const month = parts.find((p) => p.type === 'month')?.value ?? '--';
  const day = parts.find((p) => p.type === 'day')?.value ?? '--';
  return { monthLabel: `TH${month}`, dayLabel: day };
}

function buildQuickDates() {
  const today = getTodayVnDate();
  const base = new Date(`${today}T12:00:00+07:00`);
  const items = [{ value: '', label: 'Tất cả ngày' }];
  for (let offset = 0; offset < 4; offset += 1) {
    const d = new Date(base.getTime() + offset * 24 * 60 * 60 * 1000);
    const iso = getTodayVnDate(d);
    const { monthLabel, dayLabel } = getVnMonthDay(d.toISOString());
    const label =
      offset === 0
        ? `Hôm nay (${dayLabel}/${monthLabel.replace('TH', '')})`
        : offset === 1
          ? `Ngày mai (${dayLabel}/${monthLabel.replace('TH', '')})`
          : `${dayLabel}/${monthLabel.replace('TH', '')}`;
    items.push({ value: iso, label });
  }
  return items;
}

function ScheduleThumbnail({ posterUrl, title, gradient }) {
  const [imgFailed, setImgFailed] = useState(false);
  const showImage = Boolean(posterUrl) && !imgFailed;

  return (
    <div className={cn('relative h-13 w-20 shrink-0 overflow-hidden rounded-lg bg-gradient-to-br', gradient)}>
      {showImage ? (
        <img
          src={posterUrl}
          alt={`Ảnh thu nhỏ phim ${title}`}
          width={80}
          height={52}
          loading="lazy"
          decoding="async"
          onError={() => setImgFailed(true)}
          className="size-full object-cover"
        />
      ) : (
        <div className="flex size-full items-center justify-center">
          <Film className="size-4 text-white/40" aria-hidden="true" />
        </div>
      )}
    </div>
  );
}

export function ShowtimesDiscoveryPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => parseDiscoveryFilters(searchParams), [searchParams]);
  const quickDates = useMemo(() => buildQuickDates(), []);

  const cinemasQuery = usePublicCinemasQuery();
  const genresQuery = usePublicGenresQuery();
  const moviesQuery = useMoviesSearchQuery({
    q: filters.q,
    status: filters.status,
    genre: filters.genre,
    format: filters.format,
    page: 1,
    pageSize: 24,
  });
  const showtimesQuery = usePublicShowtimesQuery({
    cinemaId: filters.cinemaId,
    format: filters.format,
    date: filters.date,
    timeSlot: filters.timeSlot,
    pageSize: 100,
  });

  const cinemas = useMemo(() => cinemasQuery.data?.data ?? [], [cinemasQuery.data]);
  const genres = useMemo(() => genresQuery.data?.data ?? [], [genresQuery.data]);
  const movies = useMemo(() => moviesQuery.data?.data ?? [], [moviesQuery.data]);

  const cinemaNameById = useMemo(() => new Map(cinemas.map((c) => [c.id, c.name])), [cinemas]);
  const movieById = useMemo(() => new Map(movies.map((m) => [m.id, m])), [movies]);

  const filteredShowtimes = useMemo(() => {
    const raw = showtimesQuery.data?.data ?? [];
    return raw.filter((st) => {
      if (!matchesTimeSlotVn(st.startsAt, filters.timeSlot)) {
        return false;
      }
      if (moviesQuery.isSuccess) {
        return movieById.has(st.movieId);
      }
      return true;
    });
  }, [showtimesQuery.data, filters.timeSlot, moviesQuery.isSuccess, movieById]);

  const showtimesByMovieId = useMemo(() => {
    const map = new Map();
    for (const st of filteredShowtimes) {
      const list = map.get(st.movieId) ?? [];
      list.push(st);
      map.set(st.movieId, list);
    }
    return map;
  }, [filteredShowtimes]);

  const hasShowtimeFilters = Boolean(
    filters.cinemaId || filters.date || filters.format !== 'all' || filters.timeSlot !== 'all',
  );

  const displayedMovies = useMemo(() => {
    if (!hasShowtimeFilters || !showtimesQuery.isSuccess) {
      return movies;
    }
    return movies.filter((movie) => (showtimesByMovieId.get(movie.id)?.length ?? 0) > 0);
  }, [hasShowtimeFilters, movies, showtimesByMovieId, showtimesQuery.isSuccess]);

  const hasAnyFilter = Boolean(
    filters.q ||
    filters.cinemaId ||
    filters.date ||
    filters.format !== 'all' ||
    filters.timeSlot !== 'all' ||
    filters.genre,
  );

  function updateParam(key, value) {
    const next = new URLSearchParams(searchParams);
    if (!value || value === 'all') {
      next.delete(key);
    } else {
      next.set(key, value);
    }
    setSearchParams(next, { replace: true });
  }

  function handleReset() {
    setSearchParams({}, { replace: true });
  }

  const isLoading = moviesQuery.isLoading || showtimesQuery.isLoading;

  return (
    <div className="space-y-8">
      <section aria-labelledby="discovery-heading" className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-bold tracking-wider text-warning uppercase">CineVN · Lịch chiếu toàn quốc</p>
            <h1 id="discovery-heading" className="text-2xl font-black tracking-tight text-foreground sm:text-3xl">
              Lịch chiếu theo rạp và ngày
            </h1>
          </div>

          <div
            role="tablist"
            aria-label="Trạng thái chiếu phim"
            className="inline-flex self-start rounded-lg bg-secondary p-1"
          >
            {MOVIE_STATUS_TABS.map((tab) => {
              const selected = filters.status === tab.value;
              return (
                <button
                  key={tab.value}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => updateParam('status', tab.value)}
                  className={
                    selected
                      ? 'rounded-md bg-card px-3 py-1.5 text-xs font-bold text-foreground shadow-xs cursor-pointer'
                      : 'rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground cursor-pointer'
                  }
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Bộ lọc đa tiêu chí + Autocomplete */}
        <Card className="rounded-2xl">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-sm font-bold">
                <SlidersHorizontal className="size-4 text-primary" aria-hidden="true" />
                <span>Bộ lọc đa tiêu chí (Cụm rạp · Ngày · Định dạng · Khung giờ)</span>
              </CardTitle>
              {hasAnyFilter ? (
                <Button type="button" variant="ghost" size="sm" onClick={handleReset}>
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  Đặt lại bộ lọc
                </Button>
              ) : null}
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            <MovieAutocompleteSearch
              key={filters.q}
              initialValue={filters.q}
              onSelectMovie={(movie) => updateParam('q', movie.title)}
              onSubmitQuery={(q) => updateParam('q', q)}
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
                    onClick={() => updateParam('date', item.value)}
                    className="h-8 rounded-full px-3 text-xs"
                  >
                    {item.label}
                  </Button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-5">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="filter-cinema" className="text-xs font-semibold text-muted-foreground">
                  Cụm rạp
                </label>
                <select
                  id="filter-cinema"
                  value={filters.cinemaId}
                  onChange={(e) => updateParam('cinemaId', e.target.value)}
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
                  onChange={(e) => updateParam('date', e.target.value)}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="filter-format" className="text-xs font-semibold text-muted-foreground">
                  Định dạng chiếu
                </label>
                <select
                  id="filter-format"
                  value={filters.format}
                  onChange={(e) => updateParam('format', e.target.value)}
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
                  onChange={(e) => updateParam('timeSlot', e.target.value)}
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
                  value={filters.genre}
                  onChange={(e) => updateParam('genre', e.target.value)}
                  className="flex h-10 w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">Tất cả thể loại</option>
                  {genres.map((genre) => (
                    <option key={genre.id} value={genre.slug}>
                      {genre.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Danh sách suất chiếu đang mở bán dạng hàng ngang (theo mockup 03-schedule) */}
      {filteredShowtimes.length > 0 ? (
        <section aria-labelledby="matching-showtimes-heading" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              id="matching-showtimes-heading"
              className="flex items-center gap-2 text-lg font-extrabold text-foreground"
            >
              <CalendarDays className="size-4 text-primary" aria-hidden="true" />
              <span>Suất chiếu đang mở bán ({filteredShowtimes.length})</span>
            </h2>
            {filters.cinemaId && cinemaNameById.has(filters.cinemaId) ? (
              <Badge variant="accent">
                <MapPin className="size-3" aria-hidden="true" />
                {cinemaNameById.get(filters.cinemaId)}
              </Badge>
            ) : null}
          </div>

          <div className="flex flex-col gap-3">
            {filteredShowtimes.slice(0, 12).map((st, index) => {
              const matchedMovie = movieById.get(st.movieId);
              const cinemaName = cinemaNameById.get(st.cinemaId) ?? 'Hệ thống rạp CineVN';
              const { monthLabel, dayLabel } = getVnMonthDay(st.startsAt);
              const basePrice = FORMAT_BASE_PRICE_VND[st.format] ?? 85000;
              const gradient = ROW_THUMB_GRADIENTS[index % ROW_THUMB_GRADIENTS.length];

              return (
                <div
                  key={st.id}
                  className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 shadow-xs transition hover:border-rose-300 hover:shadow-sm sm:flex-row sm:items-center sm:justify-between dark:hover:border-rose-500/45"
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    {/* Ô ngày chiếu (TH12 / 20) */}
                    <div className="flex size-14 shrink-0 flex-col items-center justify-center rounded-xl border border-border bg-secondary/50 text-center">
                      <span className="text-[10px] font-bold tracking-wider text-warning uppercase">{monthLabel}</span>
                      <span className="text-lg font-black leading-none text-foreground">{dayLabel}</span>
                    </div>

                    {/* Ảnh thu nhỏ tỷ lệ cố định có fallback khi lỗi ảnh */}
                    <ScheduleThumbnail
                      posterUrl={matchedMovie?.posterUrl}
                      title={matchedMovie?.title ?? 'Suất chiếu mở bán'}
                      gradient={gradient}
                    />

                    {/* Tên phim, định dạng & rạp */}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-extrabold tracking-tight text-foreground uppercase sm:text-base">
                          {matchedMovie?.title ?? 'Suất chiếu mở bán'}
                        </p>
                        <Badge
                          variant="accent"
                          className="rounded-md bg-rose-500/15 px-2 py-0.5 text-[11px] font-bold text-rose-600 dark:text-rose-400"
                        >
                          {st.format}
                        </Badge>
                      </div>
                      <p className="mt-1 flex items-center gap-1 truncate text-xs text-muted-foreground">
                        <MapPin className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                        <span className="truncate">
                          {cinemaName} · {st.format}
                        </span>
                      </p>
                    </div>
                  </div>

                  {/* Giờ chiếu nổi bật & giá vé */}
                  <div className="flex items-center justify-between gap-3 border-t border-border/60 pt-2.5 sm:justify-end sm:border-t-0 sm:pt-0">
                    <div className="text-left sm:text-right">
                      <p className="font-mono text-lg font-black leading-tight text-amber-500 dark:text-amber-400">
                        {formatTime(st.startsAt)}
                      </p>
                      <p className="text-xs font-medium text-muted-foreground">Từ {formatCurrency(basePrice)}</p>
                    </div>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* Lưới phim khớp bộ lọc */}
      <section aria-labelledby="results-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="results-heading" className="flex items-center gap-2 text-lg font-extrabold text-foreground">
            <Filter className="size-4 text-primary" aria-hidden="true" />
            <span>Danh mục phim phù hợp ({displayedMovies.length})</span>
          </h2>
        </div>

        {moviesQuery.isError ? (
          <Card className="border-destructive/30 bg-destructive/5 p-6 text-center">
            <CardTitle className="text-base text-destructive">Không thể tải danh mục phim</CardTitle>
            <CardDescription className="mt-1">{moviesQuery.error?.message}</CardDescription>
            <div className="mt-4">
              <Button type="button" variant="outline" size="sm" onClick={() => moviesQuery.refetch()}>
                Thử lại
              </Button>
            </div>
          </Card>
        ) : isLoading ? (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-4">
            {[0, 1, 2, 3].map((idx) => (
              <Card key={idx} className="overflow-hidden rounded-2xl">
                <Skeleton className="aspect-[2/3] w-full rounded-none" />
                <div className="space-y-2 p-4">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </Card>
            ))}
          </div>
        ) : displayedMovies.length === 0 ? (
          <Card className="p-8 text-center">
            <CardHeader>
              <CardTitle className="text-lg">Không tìm thấy phim hoặc suất chiếu khớp bộ lọc</CardTitle>
              <CardDescription>
                Thử mở rộng ngày chiếu, đổi cụm rạp hoặc xóa bớt điều kiện lọc để xem thêm suất chiếu.
              </CardDescription>
            </CardHeader>
            {hasAnyFilter ? (
              <div className="mt-2">
                <Button type="button" variant="outline" size="sm" onClick={handleReset}>
                  Xóa toàn bộ bộ lọc
                </Button>
              </div>
            ) : null}
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-4">
            {displayedMovies.map((movie, index) => (
              <MoviePosterCard
                key={movie.id}
                movie={movie}
                index={index}
                priority={index < 2}
                showtimes={showtimesByMovieId.get(movie.id) ?? []}
                actionLabel="Chọn suất chiếu"
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
