import { useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Filter } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  useMoviesSearchQuery,
  usePublicCinemasQuery,
  usePublicGenresQuery,
  usePublicShowtimesQuery,
} from '@/features/catalog/catalog-api';
import { DiscoveryFilterBar } from '@/features/catalog/DiscoveryFilterBar';
import {
  getTodayVnDate,
  getVnMonthDay,
  matchesTimeSlotVn,
  MOVIE_STATUS_TABS,
  parseDiscoveryFilters,
} from '@/features/catalog/movie-filters';
import { MoviePosterCard } from '@/features/catalog/MoviePosterCard';
import { ShowtimeScheduleList } from '@/features/catalog/ShowtimeScheduleList';
import { cn } from '@/lib/utils';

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

export function ShowtimesDiscoveryPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [mountNowMs] = useState(() => Date.now());
  const filters = useMemo(() => parseDiscoveryFilters(searchParams), [searchParams]);
  const quickDates = useMemo(() => buildQuickDates(), []);

  const cinemasQuery = usePublicCinemasQuery();
  const genresQuery = usePublicGenresQuery();
  const moviesQuery = useMoviesSearchQuery({
    q: filters.q,
    status: filters.status,
    genreId: filters.genreId,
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
      const startsAtMs = new Date(st.startsAt).getTime();
      if (!Number.isFinite(startsAtMs) || startsAtMs <= mountNowMs) {
        return false;
      }
      if (!matchesTimeSlotVn(st.startsAt, filters.timeSlot)) {
        return false;
      }
      if (moviesQuery.isSuccess) {
        return movieById.has(st.movieId);
      }
      return true;
    });
  }, [showtimesQuery.data, filters.timeSlot, moviesQuery.isSuccess, movieById, mountNowMs]);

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
    if (!hasShowtimeFilters) {
      return movies;
    }
    if (showtimesQuery.isError) {
      return [];
    }
    if (!showtimesQuery.isSuccess) {
      return movies;
    }
    return movies.filter((movie) => (showtimesByMovieId.get(movie.id)?.length ?? 0) > 0);
  }, [hasShowtimeFilters, movies, showtimesByMovieId, showtimesQuery.isError, showtimesQuery.isSuccess]);

  const hasAnyFilter = Boolean(
    filters.q ||
    filters.cinemaId ||
    filters.date ||
    filters.format !== 'all' ||
    filters.timeSlot !== 'all' ||
    filters.genreId,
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

  const statusTabRefs = useRef([]);

  function handleTabKeyDown(event, currentIndex) {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') {
      return;
    }
    event.preventDefault();
    const delta = event.key === 'ArrowRight' ? 1 : -1;
    const nextIndex = (currentIndex + delta + MOVIE_STATUS_TABS.length) % MOVIE_STATUS_TABS.length;
    updateParam('status', MOVIE_STATUS_TABS[nextIndex].value);
    statusTabRefs.current[nextIndex]?.focus();
  }

  function handleRetryMeta() {
    if (cinemasQuery.isError) cinemasQuery.refetch();
    if (genresQuery.isError) genresQuery.refetch();
  }

  const isLoading = moviesQuery.isLoading || showtimesQuery.isLoading;

  return (
    <div className="space-y-8">
      <section aria-labelledby="discovery-heading" className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-bold tracking-wider text-warning uppercase">CineVN · Lịch chiếu toàn quốc</p>
            <h1
              id="discovery-heading"
              className="text-2xl font-black tracking-tight text-balance text-foreground sm:text-3xl"
            >
              Lịch chiếu theo rạp và ngày
            </h1>
          </div>

          <div
            role="tablist"
            aria-label="Trạng thái chiếu phim"
            className="inline-flex self-start rounded-lg bg-secondary p-1"
          >
            {MOVIE_STATUS_TABS.map((tab, index) => {
              const selected = filters.status === tab.value;
              return (
                <button
                  key={tab.value}
                  ref={(el) => {
                    statusTabRefs.current[index] = el;
                  }}
                  id={`discovery-tab-${tab.value}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls="discovery-tabpanel"
                  tabIndex={selected ? 0 : -1}
                  onClick={() => updateParam('status', tab.value)}
                  onKeyDown={(event) => handleTabKeyDown(event, index)}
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

        <DiscoveryFilterBar
          filters={filters}
          quickDates={quickDates}
          cinemas={cinemas}
          genres={genres}
          hasAnyFilter={hasAnyFilter}
          cinemasError={cinemasQuery.isError}
          genresError={genresQuery.isError}
          onRetryMeta={handleRetryMeta}
          onUpdateParam={updateParam}
          onReset={handleReset}
        />
      </section>

      <div
        id="discovery-tabpanel"
        role="tabpanel"
        aria-labelledby={`discovery-tab-${filters.status}`}
        className="space-y-8"
      >
        <ShowtimeScheduleList
          showtimes={filteredShowtimes}
          movieById={movieById}
          cinemaNameById={cinemaNameById}
          selectedCinemaId={filters.cinemaId}
          isError={showtimesQuery.isError}
          errorMessage={showtimesQuery.error?.message}
          isPlaceholderData={showtimesQuery.isPlaceholderData}
          onRetry={() => showtimesQuery.refetch()}
        />

        {/* Lưới phim khớp bộ lọc */}
        <section
          aria-labelledby="results-heading"
          className={cn('space-y-4', moviesQuery.isPlaceholderData && 'opacity-60 transition-opacity')}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="results-heading" className="flex items-center gap-2 text-lg font-extrabold text-foreground">
              <Filter className="size-4 text-primary" aria-hidden="true" />
              <span>Danh mục phim phù hợp ({displayedMovies.length})</span>
            </h2>
          </div>

          {moviesQuery.isError ? (
            <Card className="border-destructive/30 bg-destructive/5 p-6 text-center">
              <CardTitle className="text-base text-destructive dark:text-red-400">
                Không thể tải danh mục phim
              </CardTitle>
              <CardDescription className="mt-1">{moviesQuery.error?.message}</CardDescription>
              <div className="mt-4">
                <Button type="button" variant="outline" size="sm" onClick={() => moviesQuery.refetch()}>
                  Thử lại
                </Button>
              </div>
            </Card>
          ) : hasShowtimeFilters && showtimesQuery.isError ? (
            <Card className="border-destructive/30 bg-destructive/5 p-6 text-center">
              <CardTitle className="text-base text-destructive dark:text-red-400">
                Không thể lọc phim theo suất chiếu lúc này
              </CardTitle>
              <CardDescription className="mt-1">
                Vui lòng thử tải lại danh sách suất chiếu hoặc đặt lại bộ lọc rạp/ngày/giờ.
              </CardDescription>
            </Card>
          ) : isLoading ? (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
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
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {displayedMovies.map((movie, index) => {
                const movieShowtimes = showtimesByMovieId.get(movie.id) ?? [];
                return (
                  <div key={movie.id} id={`movie-${movie.id}`} className="scroll-mt-24">
                    <MoviePosterCard
                      movie={movie}
                      index={index}
                      priority={index < 2}
                      showtimes={movieShowtimes}
                      actionLabel="Chọn suất chiếu"
                    />
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
