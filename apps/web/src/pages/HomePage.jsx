import { useMemo, useState } from 'react';
import { Link, useLoaderData, useNavigate, useSearchParams } from 'react-router';
import { CalendarDays, Sparkles, Star, Ticket } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useMoviesSearchQuery, usePublicShowtimesQuery } from '@/features/catalog/catalog-api';
import { filterMovies, FORMAT_OPTIONS, MOVIE_STATUS_TABS } from '@/features/catalog/movie-filters';
import { MovieAutocompleteSearch } from '@/features/catalog/MovieAutocompleteSearch';
import { MoviePosterCard } from '@/features/catalog/MoviePosterCard';
import { formatCurrency, formatDate, formatTime } from '@/lib/intl';
import { PATHS } from '@/routes/paths';

const FALLBACK_SHOWTIMES = [
  {
    id: 'st-1',
    title: 'DUNE: HÀNH TINH CÁT 2',
    cinema: 'CineVN Quận 1 - Vincom Đồng Khởi',
    room: 'Phòng 03 · IMAX',
    startsAt: '2026-12-20T12:30:00Z',
  },
  {
    id: 'st-2',
    title: 'MAI (T18)',
    cinema: 'CineVN Thủ Đức - Gigamall',
    room: 'Phòng 02 · 2D',
    startsAt: '2026-12-20T13:15:00Z',
  },
];

const FALLBACK_MOVIES = [
  {
    id: 'm-1',
    title: 'DUNE: HÀNH TINH CÁT 2',
    genre: 'KHOA HỌC VIỄN TƯỞNG',
    durationMinutes: 166,
    cinema: 'CineVN Quận 1 · Phòng 03 IMAX',
    rating: 'T16',
    score: 9.2,
    format: 'IMAX 3D',
    priceVnd: 95000,
    posterGradient: 'from-amber-900/80 via-rose-950/90 to-slate-950',
  },
  {
    id: 'm-2',
    title: 'MAI (T18)',
    genre: 'TÂM LÝ · TÌNH CẢM',
    durationMinutes: 131,
    cinema: 'CineVN Thủ Đức · Gigamall',
    rating: 'T18',
    score: 8.9,
    format: '2D · IMAX',
    priceVnd: 85000,
    posterGradient: 'from-rose-900/80 via-fuchsia-950/90 to-slate-950',
  },
  {
    id: 'm-3',
    title: 'LẬT MẶT 7: MỘT ĐIỀU ƯỚC',
    genre: 'GIA ĐÌNH · CHÍNH KỊCH',
    durationMinutes: 138,
    cinema: 'CineVN Gò Vấp · Vincom',
    rating: 'K',
    score: 8.7,
    format: '2D',
    priceVnd: 85000,
    posterGradient: 'from-blue-900/80 via-indigo-950/90 to-slate-950',
  },
  {
    id: 'm-4',
    title: 'ĐÀO, PHỞ VÀ PIANO',
    genre: 'LỊCH SỬ · CHIẾN TRANH',
    durationMinutes: 100,
    cinema: 'CineVN Quận 1 · Phòng 02',
    rating: 'T13',
    score: 8.5,
    format: '2D',
    priceVnd: 75000,
    posterGradient: 'from-emerald-900/80 via-teal-950/90 to-slate-950',
  },
];

export function HomePage() {
  const loaderFilters = useLoaderData();
  const filters = useMemo(() => loaderFilters ?? { query: '', format: 'all' }, [loaderFilters]);
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const [activeStatus, setActiveStatus] = useState('now_showing');

  const moviesQuery = useMoviesSearchQuery({
    q: filters.query,
    status: activeStatus,
    format: filters.format,
    page: 1,
    pageSize: 12,
  });

  const showtimesQuery = usePublicShowtimesQuery({ pageSize: 100 });

  const hasLiveMovies = moviesQuery.isSuccess && Array.isArray(moviesQuery.data?.data);
  const visibleMovies = useMemo(() => {
    if (hasLiveMovies) {
      const liveMovies = moviesQuery.data.data;
      const liveShowtimes = showtimesQuery.data?.data ?? [];
      if (filters.format !== 'all' && showtimesQuery.isSuccess && liveShowtimes.length > 0) {
        const targetFormat = filters.format.toLowerCase();
        const matchingMovieIds = new Set(
          liveShowtimes.filter((st) => String(st.format ?? '').toLowerCase() === targetFormat).map((st) => st.movieId),
        );
        return liveMovies.filter((m) => matchingMovieIds.has(m.id));
      }
      return liveMovies;
    }
    if (activeStatus === 'coming_soon') {
      return [];
    }
    return filterMovies(FALLBACK_MOVIES, filters);
  }, [activeStatus, filters, hasLiveMovies, moviesQuery.data, showtimesQuery.data, showtimesQuery.isSuccess]);

  const featuredShowtimes = useMemo(() => {
    const liveShowtimes = showtimesQuery.data?.data ?? [];
    if (liveShowtimes.length === 0) {
      return FALLBACK_SHOWTIMES;
    }
    const movieTitleById = new Map((moviesQuery.data?.data ?? []).map((m) => [m.id, m.title]));
    return liveShowtimes.slice(0, 3).map((st) => ({
      id: st.id,
      title: movieTitleById.get(st.movieId) ?? `Suất chiếu ${st.format}`,
      cinema: `Định dạng ${st.format}`,
      room: 'Đang mở bán',
      startsAt: st.startsAt,
    }));
  }, [showtimesQuery.data, moviesQuery.data]);

  const handleSelectFormat = (nextFormat) => {
    const nextParams = new URLSearchParams(searchParams);
    if (nextFormat === 'all') {
      nextParams.delete('format');
    } else {
      nextParams.set('format', nextFormat);
    }
    setSearchParams(nextParams, { replace: true });
  };

  const handleResetFilters = () => {
    setSearchParams({}, { replace: true });
  };

  const handleAutocompleteSelect = (movie) => {
    navigate(`${PATHS.showtimes}?q=${encodeURIComponent(movie.title)}`);
  };

  const handleAutocompleteSubmit = (query) => {
    if (!query) {
      navigate(PATHS.showtimes);
      return;
    }
    navigate(`${PATHS.showtimes}?q=${encodeURIComponent(query)}`);
  };

  return (
    <div className="space-y-10">
      <section
        aria-label="Suất chiếu nổi bật"
        className="bg-cine-hero relative overflow-hidden rounded-2xl border border-rose-200 p-5 shadow-sm sm:p-8 lg:p-10 dark:border-rose-500/25"
      >
        <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="accent" className="bg-rose-600/15 text-rose-600 dark:bg-rose-600/20 dark:text-rose-400">
                <Sparkles className="size-3.5" aria-hidden="true" />
                <span>Suất chiếu đặc biệt hôm nay</span>
              </Badge>
              <Badge
                variant="warning"
                className="bg-amber-500/15 text-amber-700 dark:bg-amber-500/20 dark:text-amber-400"
              >
                <Star className="size-3.5" aria-hidden="true" />
                <span>IMAX 3D · 166 phút</span>
              </Badge>
            </div>

            <div className="space-y-2">
              <h1 className="text-3xl font-black tracking-tight text-foreground sm:text-4xl lg:text-5xl">
                DUNE: HÀNH TINH CÁT 2
                <span className="mt-1 block bg-gradient-to-r from-rose-500 to-amber-500 bg-clip-text text-xl font-bold text-transparent sm:text-2xl dark:from-rose-400 dark:to-amber-400">
                  Trải nghiệm màn ảnh rộng - Đặt ghế giữ chỗ tức thì
                </span>
              </h1>
              <p className="text-sm font-medium text-muted-foreground">
                KHOA HỌC VIỄN TƯỞNG · T16 · Múi giờ Việt Nam (UTC+7)
              </p>
              <p className="max-w-xl text-sm leading-relaxed text-muted-foreground">
                Chọn ghế trực quan theo thời gian thực, hỗ trợ đặt vé không cần tài khoản (Guest Checkout) và phát hành
                vé QR điện tử chuẩn múi giờ Việt Nam.
              </p>
            </div>

            {/* Thanh tìm kiếm phim gợi ý tự động (Autocomplete) */}
            <div className="max-w-xl pt-1">
              <MovieAutocompleteSearch
                initialValue={filters.query}
                onSelectMovie={handleAutocompleteSelect}
                onSubmitQuery={handleAutocompleteSubmit}
              />
            </div>

            <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:flex-wrap sm:items-center">
              <Button
                asChild
                size="lg"
                className="cta-glow w-full rounded-xl bg-gradient-to-r from-rose-600 to-red-700 px-4 text-sm font-bold whitespace-normal text-white hover:opacity-95 sm:w-auto sm:px-6 sm:text-base"
              >
                <Link to={PATHS.showtimes}>
                  <Ticket className="size-4" aria-hidden="true" />
                  <span>Đặt vé ngay · từ {formatCurrency(95000)}</span>
                </Link>
              </Button>
              <Button
                asChild
                variant="outline"
                size="lg"
                className="w-full rounded-xl px-4 text-sm whitespace-normal sm:w-auto sm:px-6 sm:text-base dark:border-white/15 dark:bg-white/5 dark:hover:bg-white/10"
              >
                <Link to={PATHS.showtimes}>
                  <CalendarDays className="size-4 text-amber-500 dark:text-amber-400" aria-hidden="true" />
                  <span>Xem toàn bộ lịch chiếu</span>
                </Link>
              </Button>
            </div>
          </div>

          <Card className="rounded-2xl border-border/80 bg-white/90 backdrop-blur-md lg:col-span-5 dark:border-white/10 dark:bg-black/35">
            <CardHeader className="flex-row items-center justify-between gap-2 pb-3">
              <CardTitle className="text-xs font-bold tracking-wider text-warning uppercase">
                Suất đang mở bán (On Sale)
              </CardTitle>
              <span className="font-mono text-xs text-muted-foreground">
                {formatDate(featuredShowtimes[0].startsAt)}
              </span>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {featuredShowtimes.map((showtime) => (
                <div
                  key={showtime.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border bg-secondary/40 p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-foreground">{showtime.title}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {showtime.cinema} · {showtime.room}
                    </p>
                  </div>
                  <Badge className="shrink-0 rounded-md px-2.5 py-1 font-mono text-xs">
                    {formatTime(showtime.startsAt)}
                  </Badge>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </section>

      <section id="phim-dang-chieu" aria-labelledby="now-showing-heading" className="space-y-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-2">
            <p className="text-xs font-bold tracking-wider text-warning uppercase">Danh mục phim · CineVN</p>
            <div className="flex flex-wrap items-center gap-3">
              <h2 id="now-showing-heading" className="text-2xl font-extrabold tracking-tight text-foreground">
                {activeStatus === 'now_showing' ? 'PHIM ĐANG CHIẾU' : 'PHIM SẮP CHIẾU'}
              </h2>
              <div
                role="tablist"
                aria-label="Trạng thái chiếu phim"
                className="inline-flex rounded-lg bg-secondary p-1"
              >
                {MOVIE_STATUS_TABS.map((tab) => {
                  const selected = activeStatus === tab.value;
                  return (
                    <button
                      key={tab.value}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => setActiveStatus(tab.value)}
                      className={
                        selected
                          ? 'rounded-md bg-card px-3 py-1 text-xs font-bold text-foreground shadow-xs cursor-pointer'
                          : 'rounded-md px-3 py-1 text-xs font-semibold text-muted-foreground hover:text-foreground cursor-pointer'
                      }
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Lọc theo định dạng chiếu">
            {FORMAT_OPTIONS.map((option) => {
              const active = filters.format === option.value;
              return (
                <Button
                  key={option.value}
                  type="button"
                  size="sm"
                  variant={active ? 'default' : 'outline'}
                  aria-pressed={active}
                  onClick={() => handleSelectFormat(option.value)}
                  className="rounded-full"
                >
                  {option.label}
                </Button>
              );
            })}
          </div>
        </div>

        {moviesQuery.isLoading && !hasLiveMovies && visibleMovies.length === 0 ? (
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
        ) : visibleMovies.length === 0 ? (
          <Card className="p-8 text-center">
            <CardHeader>
              <CardTitle className="text-lg">Không tìm thấy phim phù hợp</CardTitle>
              <CardDescription>
                Thử thay đổi từ khóa tìm kiếm, tab trạng thái hoặc chọn lại định dạng chiếu.
              </CardDescription>
            </CardHeader>
            <CardFooter className="justify-center">
              <Button type="button" variant="outline" size="sm" onClick={handleResetFilters}>
                Xóa bộ lọc
              </Button>
            </CardFooter>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
            {visibleMovies.map((movie, index) => (
              <MoviePosterCard key={movie.id} movie={movie} index={index} priority={index < 2} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
