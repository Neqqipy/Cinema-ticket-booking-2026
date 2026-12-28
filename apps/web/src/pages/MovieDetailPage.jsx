import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import {
  ArrowLeft,
  CalendarDays,
  Check,
  Clock,
  Film,
  MapPin,
  MessageSquareText,
  Play,
  Share2,
  ShieldAlert,
  Tag,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useMovieDetailQuery, usePublicCinemasQuery, usePublicShowtimesQuery } from '@/features/catalog/catalog-api';
import { formatCurrency, formatDate, formatTime } from '@/lib/intl';
import { PATHS } from '@/routes/paths';

const FORMAT_BASE_PRICE_VND = {
  '2D': 85000,
  '3D': 105000,
  IMAX: 115000,
};

const INITIAL_SHOWTIME_LIMIT = 6;
const SHOWTIME_LOAD_STEP = 12;

const AGE_RATING_DESCRIPTIONS = {
  P: 'P: Phim được phép phổ biến đến người xem ở mọi độ tuổi.',
  K: 'K: Phim được phổ biến đến người xem dưới 13 tuổi và có người bảo hộ đi kèm.',
  T13: 'T13: Phim dành cho khán giả từ đủ 13 tuổi trở lên (13+).',
  T16: 'T16: Phim dành cho khán giả từ đủ 16 tuổi trở lên (16+).',
  T18: 'T18: Phim dành cho khán giả từ đủ 18 tuổi trở lên (18+).',
};

function isSafeHttpUrl(url) {
  if (!url || typeof url !== 'string') {
    return false;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function MovieDetailPage() {
  const { slug = '' } = useParams();
  const [failedPosterUrl, setFailedPosterUrl] = useState(null);
  const [copied, setCopied] = useState(false);
  const [selectedCinemaId, setSelectedCinemaId] = useState('all');
  const [selectedDate, setSelectedDate] = useState('all');
  const [selectedFormat, setSelectedFormat] = useState('all');
  const [visibleShowtimeCount, setVisibleShowtimeCount] = useState(INITIAL_SHOWTIME_LIMIT);
  const [mountNowMs] = useState(() => Date.now());

  const movieQuery = useMovieDetailQuery(slug);
  const movie = movieQuery.data?.data ?? null;

  const cinemasQuery = usePublicCinemasQuery();
  const unfilteredShowtimesQuery = usePublicShowtimesQuery({
    movieId: movie?.id,
    pageSize: 100,
    enabled: Boolean(movie?.id),
  });
  const showtimesQuery = usePublicShowtimesQuery({
    movieId: movie?.id,
    cinemaId: selectedCinemaId !== 'all' ? selectedCinemaId : undefined,
    format: selectedFormat !== 'all' ? selectedFormat : undefined,
    pageSize: 100,
    enabled: Boolean(movie?.id),
  });
  const totalShowtimesAvailable = showtimesQuery.data?.meta?.total ?? 0;

  const cinemaNameById = useMemo(
    () => new Map((cinemasQuery.data?.data ?? []).map((c) => [c.id, c.name])),
    [cinemasQuery.data],
  );

  const movieShowtimes = useMemo(() => {
    if (!movie?.id) {
      return [];
    }
    return (showtimesQuery.data?.data ?? []).filter((st) => {
      const startsAtMs = new Date(st.startsAt).getTime();
      return st.movieId === movie.id && Number.isFinite(startsAtMs) && startsAtMs > mountNowMs;
    });
  }, [movie, showtimesQuery.data, mountNowMs]);

  const availableCinemas = useMemo(() => {
    const allCinemas = cinemasQuery.data?.data ?? [];
    if (allCinemas.length > 0) {
      return allCinemas.map((c) => ({ id: c.id, name: c.name }));
    }
    const ids = Array.from(new Set(movieShowtimes.map((st) => st.cinemaId).filter(Boolean)));
    return ids.map((id) => ({ id, name: cinemaNameById.get(id) ?? 'Hệ thống rạp CineVN' }));
  }, [cinemasQuery.data, movieShowtimes, cinemaNameById]);

  const availableDates = useMemo(() => {
    const seen = new Set();
    const list = [];
    for (const st of movieShowtimes) {
      const label = formatDate(st.startsAt);
      if (!seen.has(label)) {
        seen.add(label);
        list.push(label);
      }
    }
    return list;
  }, [movieShowtimes]);

  const filteredShowtimes = useMemo(() => {
    return movieShowtimes.filter((st) => {
      if (selectedCinemaId !== 'all' && st.cinemaId !== selectedCinemaId) return false;
      if (selectedDate !== 'all' && formatDate(st.startsAt) !== selectedDate) return false;
      if (selectedFormat !== 'all' && st.format !== selectedFormat) return false;
      return true;
    });
  }, [movieShowtimes, selectedCinemaId, selectedDate, selectedFormat]);

  const hasActiveShowtimeFilter = selectedCinemaId !== 'all' || selectedDate !== 'all' || selectedFormat !== 'all';
  const visibleShowtimes = useMemo(
    () => filteredShowtimes.slice(0, visibleShowtimeCount),
    [filteredShowtimes, visibleShowtimeCount],
  );
  const remainingShowtimeCount = Math.max(0, filteredShowtimes.length - visibleShowtimes.length);

  const uniqueFormats = useMemo(() => {
    const baseList = (unfilteredShowtimesQuery.data?.data ?? []).filter((st) => {
      const startsAtMs = new Date(st.startsAt).getTime();
      return st.movieId === movie?.id && Number.isFinite(startsAtMs) && startsAtMs > mountNowMs;
    });
    const source = baseList.length > 0 ? baseList : movieShowtimes;
    const set = new Set(source.map((st) => st.format).filter(Boolean));
    return set.size > 0 ? Array.from(set) : ['2D'];
  }, [unfilteredShowtimesQuery.data, movie?.id, movieShowtimes, mountNowMs]);

  const imgFailed = Boolean(movie?.posterUrl) && failedPosterUrl === movie?.posterUrl;
  const hasValidPoster = Boolean(movie?.posterUrl) && !imgFailed;
  const genreNames =
    Array.isArray(movie?.genres) && movie.genres.length > 0 ? movie.genres.map((g) => g.name).join(', ') : '';
  const hasSafeTrailer = isSafeHttpUrl(movie?.trailerUrl);

  async function handleCopyShareLink() {
    const shareUrl = `${window.location.origin}/movies/${encodeURIComponent(movie?.slug ?? slug)}`;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  if (movieQuery.isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-5 w-44" />
        <Card className="rounded-2xl p-6">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-[220px_1fr]">
            <Skeleton className="aspect-[2/3] w-full rounded-xl" />
            <div className="space-y-3">
              <Skeleton className="h-6 w-48" />
              <Skeleton className="h-10 w-3/4" />
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-20 w-full" />
            </div>
          </div>
        </Card>
      </div>
    );
  }

  if (movieQuery.isError || !movie) {
    const isNotFound = movieQuery.error?.status === 404;
    return (
      <div className="space-y-6">
        <Link
          to={PATHS.home}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          <span>Quay lại danh sách phim</span>
        </Link>
        <Card className="border-destructive/30 bg-destructive/5 p-8 text-center">
          <CardHeader>
            <CardTitle className="text-lg text-destructive dark:text-red-400">
              {isNotFound ? 'Không tìm thấy phim yêu cầu' : 'Không thể tải thông tin chi tiết phim'}
            </CardTitle>
            <CardDescription>
              {movieQuery.error?.message || 'Vui lòng kiểm tra lại đường dẫn hoặc thử lại.'}
            </CardDescription>
          </CardHeader>
          <div className="mt-4 flex justify-center gap-2">
            {!isNotFound ? (
              <Button type="button" variant="outline" size="sm" onClick={() => movieQuery.refetch()}>
                Thử lại
              </Button>
            ) : null}
            <Button asChild size="sm">
              <Link to={PATHS.home}>Về trang chủ</Link>
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <Link
          to={PATHS.home}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          <span>Quay lại danh sách phim</span>
        </Link>
      </div>

      {/* Khối thông tin chi tiết phim kiểu Cinestar */}
      <section aria-labelledby="movie-detail-title">
        <div className="grid grid-cols-1 items-start gap-6 md:grid-cols-[240px_1fr] lg:grid-cols-[280px_1fr] lg:gap-10">
          {/* Poster cố định tỷ lệ 2:3 chống CLS */}
          <div className="relative mx-auto aspect-[2/3] w-56 overflow-hidden rounded-xl border border-primary/40 bg-gradient-to-br from-amber-900/80 via-rose-950/90 to-slate-950 text-white shadow-md md:mx-0 md:w-full">
            {hasValidPoster ? (
              <img
                src={movie.posterUrl}
                alt={`Poster phim ${movie.title}`}
                width={400}
                height={600}
                loading="eager"
                decoding="async"
                onError={() => setFailedPosterUrl(movie.posterUrl)}
                className="size-full object-cover"
              />
            ) : (
              <div className="flex size-full items-center justify-center p-4">
                <Film className="size-12 text-white/40" aria-hidden="true" />
              </div>
            )}

            <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between gap-2 bg-gradient-to-b from-black/75 via-black/30 to-transparent p-3">
              <span className="rounded-md bg-black/75 px-2.5 py-0.5 text-xs font-bold tracking-wide text-white uppercase backdrop-blur-xs">
                {uniqueFormats[0]}
              </span>
              <Badge
                variant="default"
                className="rounded-md bg-primary px-2.5 py-0.5 text-xs font-bold text-primary-foreground"
              >
                {movie.ageRating}
              </Badge>
            </div>
          </div>

          <div className="space-y-5">
            <h1
              id="movie-detail-title"
              className="font-display text-3xl font-normal tracking-wide text-balance text-foreground uppercase sm:text-4xl lg:text-5xl"
            >
              {movie.title} ({movie.ageRating})
            </h1>

            <ul className="space-y-2 text-sm text-foreground/90">
              {genreNames ? (
                <li className="flex items-start gap-2.5">
                  <Tag className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
                  <span>{genreNames}</span>
                </li>
              ) : null}
              <li className="flex items-center gap-2.5">
                <Clock className="size-4 shrink-0 text-warning" aria-hidden="true" />
                <span className="tabular-nums">{movie.durationMinutes} phút</span>
              </li>
              {movie.language ? (
                <li className="flex items-center gap-2.5">
                  <MessageSquareText className="size-4 shrink-0 text-warning" aria-hidden="true" />
                  <span>{movie.language}</span>
                </li>
              ) : null}
              <li className="flex items-start gap-2.5">
                <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
                <span className="rounded-md bg-warning/15 px-2.5 py-0.5 text-xs font-semibold text-amber-800 sm:text-sm dark:text-warning">
                  {AGE_RATING_DESCRIPTIONS[movie.ageRating] ?? `Phân loại độ tuổi: ${movie.ageRating}`}
                </span>
              </li>
            </ul>

            <div className="space-y-1.5 border-t border-border pt-4">
              <h2 className="font-display text-lg font-normal tracking-wider text-foreground uppercase">Mô tả</h2>
              <div className="space-y-1 text-sm text-muted-foreground">
                {movie.director ? (
                  <p>
                    Đạo diễn: <span className="font-medium text-foreground">{movie.director}</span>
                  </p>
                ) : null}
                {movie.castMembers ? (
                  <p>
                    Diễn viên: <span className="text-foreground">{movie.castMembers}</span>
                  </p>
                ) : null}
                {movie.releaseDate ? (
                  <p>
                    Khởi chiếu:{' '}
                    <span className="font-medium text-foreground tabular-nums">
                      {formatDate(`${movie.releaseDate}T12:00:00+07:00`)}
                    </span>
                  </p>
                ) : null}
              </div>
            </div>

            {movie.description ? (
              <div className="space-y-1.5">
                <h2 className="font-display text-lg font-normal tracking-wider text-foreground uppercase">
                  Nội dung phim
                </h2>
                <p className="max-w-3xl text-sm leading-relaxed text-pretty text-foreground/90">{movie.description}</p>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              {hasSafeTrailer ? (
                <Button asChild className="bg-primary font-bold text-primary-foreground hover:bg-primary/90">
                  <a href={movie.trailerUrl} target="_blank" rel="noopener noreferrer">
                    <Play className="size-4 fill-current" aria-hidden="true" />
                    <span>Xem Trailer</span>
                  </a>
                </Button>
              ) : (
                <Button asChild className="bg-primary font-bold text-primary-foreground hover:bg-primary/90">
                  <Link to={`${PATHS.showtimes}?q=${encodeURIComponent(movie.title)}`}>
                    <CalendarDays className="size-4" aria-hidden="true" />
                    <span>Xem toàn bộ lịch chiếu</span>
                  </Link>
                </Button>
              )}

              <Button type="button" variant="outline" onClick={handleCopyShareLink}>
                {copied ? (
                  <>
                    <Check className="size-4 text-success" aria-hidden="true" />
                    <span>Đã sao chép link chia sẻ</span>
                  </>
                ) : (
                  <>
                    <Share2 className="size-4" aria-hidden="true" />
                    <span>Sao chép link chia sẻ</span>
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* Khối chọn suất chiếu */}
      <section aria-labelledby="movie-showtimes-heading" className="space-y-4">
        <h2 id="movie-showtimes-heading" className="flex items-center gap-2 text-lg font-extrabold text-foreground">
          <CalendarDays className="size-5 text-warning" aria-hidden="true" />
          <span>Chọn suất chiếu</span>
        </h2>

        {showtimesQuery.isError ? (
          <Card className="border-destructive/30 bg-destructive/5 p-6 text-center">
            <CardTitle className="text-base text-destructive dark:text-red-400">
              Không thể tải suất chiếu của phim
            </CardTitle>
            <CardDescription className="mt-1">{showtimesQuery.error?.message}</CardDescription>
            <div className="mt-4">
              <Button type="button" variant="outline" size="sm" onClick={() => showtimesQuery.refetch()}>
                Thử lại
              </Button>
            </div>
          </Card>
        ) : showtimesQuery.isLoading && !hasActiveShowtimeFilter ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {[0, 1].map((idx) => (
              <Skeleton key={idx} className="h-24 w-full rounded-2xl" />
            ))}
          </div>
        ) : movieShowtimes.length === 0 && !hasActiveShowtimeFilter ? (
          <Card className="p-6 text-center">
            <CardHeader>
              <CardTitle className="text-base">Chưa có suất chiếu đang mở bán cho phim này</CardTitle>
              <CardDescription>Bạn có thể xem thêm các suất chiếu khác tại trang Lịch chiếu.</CardDescription>
            </CardHeader>
            <div className="mt-2">
              <Button asChild variant="outline" size="sm">
                <Link to={PATHS.showtimes}>Khám phá lịch chiếu</Link>
              </Button>
            </div>
          </Card>
        ) : (
          <div className="space-y-4">
            {/* Bộ lọc suất chiếu theo ngày, cụm rạp và định dạng */}
            <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 shadow-xs">
              {availableDates.length > 1 ? (
                <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Lọc theo ngày chiếu">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDate('all');
                      setVisibleShowtimeCount(INITIAL_SHOWTIME_LIMIT);
                    }}
                    className={
                      selectedDate === 'all'
                        ? 'cursor-pointer rounded-full bg-primary px-3 py-1 text-xs font-bold text-primary-foreground'
                        : 'cursor-pointer rounded-full border border-border bg-background px-3 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground'
                    }
                  >
                    Tất cả ngày
                  </button>
                  {availableDates.slice(0, 7).map((dateLabel) => (
                    <button
                      key={dateLabel}
                      type="button"
                      onClick={() => {
                        setSelectedDate(dateLabel);
                        setVisibleShowtimeCount(INITIAL_SHOWTIME_LIMIT);
                      }}
                      className={
                        selectedDate === dateLabel
                          ? 'cursor-pointer rounded-full bg-primary px-3 py-1 font-mono text-xs font-bold text-primary-foreground tabular-nums'
                          : 'cursor-pointer rounded-full border border-border bg-background px-3 py-1 font-mono text-xs font-medium text-muted-foreground tabular-nums transition-colors hover:border-primary/50 hover:text-foreground'
                      }
                    >
                      {dateLabel.slice(0, 5)}
                    </button>
                  ))}
                </div>
              ) : null}

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Lọc theo cụm rạp"
                  value={selectedCinemaId}
                  onChange={(e) => {
                    setSelectedCinemaId(e.target.value);
                    setVisibleShowtimeCount(INITIAL_SHOWTIME_LIMIT);
                  }}
                  className="h-9 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground focus-visible:border-primary focus-visible:outline-none"
                >
                  <option value="all">Tất cả cụm rạp</option>
                  {availableCinemas.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Lọc theo định dạng chiếu"
                  value={selectedFormat}
                  onChange={(e) => {
                    setSelectedFormat(e.target.value);
                    setVisibleShowtimeCount(INITIAL_SHOWTIME_LIMIT);
                  }}
                  className="h-9 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground focus-visible:border-primary focus-visible:outline-none"
                >
                  <option value="all">Tất cả định dạng</option>
                  {uniqueFormats.map((fmt) => (
                    <option key={fmt} value={fmt}>
                      {fmt}
                    </option>
                  ))}
                </select>

                {hasActiveShowtimeFilter ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setSelectedCinemaId('all');
                      setSelectedDate('all');
                      setSelectedFormat('all');
                      setVisibleShowtimeCount(INITIAL_SHOWTIME_LIMIT);
                    }}
                    className="h-9 text-xs text-muted-foreground hover:text-foreground"
                  >
                    Xóa bộ lọc
                  </Button>
                ) : null}

                <span className="ml-auto text-xs text-muted-foreground tabular-nums">
                  {filteredShowtimes.length} suất chiếu
                </span>
              </div>
            </div>

            {filteredShowtimes.length === 0 ? (
              <Card className="p-6 text-center">
                <CardHeader>
                  <CardTitle className="text-base">Không có suất chiếu khớp bộ lọc</CardTitle>
                  <CardDescription>Thử đổi ngày, cụm rạp hoặc định dạng chiếu khác.</CardDescription>
                </CardHeader>
              </Card>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {visibleShowtimes.map((st) => {
                    const cinemaName = cinemaNameById.get(st.cinemaId) ?? 'Hệ thống rạp CineVN';
                    const basePrice = FORMAT_BASE_PRICE_VND[st.format] ?? 85000;
                    return (
                      <Link
                        key={st.id}
                        to={`/showtimes/${encodeURIComponent(st.id)}/seats`}
                        className="group flex items-center justify-between gap-4 rounded-2xl border border-border bg-card p-4 shadow-xs transition hover:border-primary/50 hover:shadow-sm focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
                      >
                        <div className="min-w-0 space-y-1">
                          <p className="truncate text-sm font-bold text-foreground transition-colors group-hover:text-primary">
                            {cinemaName}
                          </p>
                          <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                            <MapPin className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                            <span>
                              {st.format} · {formatDate(st.startsAt)}
                            </span>
                          </p>
                          <p className="text-xs font-semibold text-warning tabular-nums">
                            Từ {formatCurrency(basePrice)}
                          </p>
                        </div>
                        <Badge className="shrink-0 rounded-lg bg-primary px-3.5 py-2 font-mono text-sm font-bold text-primary-foreground tabular-nums transition-transform group-hover:scale-105 motion-reduce:transition-none motion-reduce:transform-none">
                          {formatTime(st.startsAt)}
                        </Badge>
                      </Link>
                    );
                  })}
                </div>

                {remainingShowtimeCount > 0 || filteredShowtimes.length > INITIAL_SHOWTIME_LIMIT ? (
                  <div className="flex justify-center gap-2 pt-2">
                    {remainingShowtimeCount > 0 ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setVisibleShowtimeCount((prev) => prev + SHOWTIME_LOAD_STEP)}
                        className="rounded-full px-5 font-semibold"
                      >
                        Xem thêm ({remainingShowtimeCount} suất)
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setVisibleShowtimeCount(INITIAL_SHOWTIME_LIMIT)}
                        className="rounded-full px-5 text-muted-foreground hover:text-foreground"
                      >
                        Thu gọn
                      </Button>
                    )}
                  </div>
                ) : null}
                {totalShowtimesAvailable > movieShowtimes.length ? (
                  <p className="pt-2 text-center text-xs text-muted-foreground">
                    Đang hiển thị {movieShowtimes.length} / {totalShowtimesAvailable} suất chiếu gần nhất.{' '}
                    <Link
                      to={PATHS.showtimes}
                      className="font-semibold text-primary hover:underline dark:text-rose-400"
                    >
                      Xem toàn bộ lịch chiếu →
                    </Link>
                  </p>
                ) : null}
              </>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
