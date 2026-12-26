import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ArrowLeft, CalendarDays, Check, Clock, Film, MapPin, Play, Share2 } from 'lucide-react';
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

  const movieQuery = useMovieDetailQuery(slug);
  const movie = movieQuery.data?.data ?? null;

  const cinemasQuery = usePublicCinemasQuery();
  const showtimesQuery = usePublicShowtimesQuery({
    movieId: movie?.id,
    pageSize: 50,
  });

  const cinemaNameById = useMemo(
    () => new Map((cinemasQuery.data?.data ?? []).map((c) => [c.id, c.name])),
    [cinemasQuery.data],
  );

  const movieShowtimes = useMemo(() => {
    if (!movie?.id) {
      return [];
    }
    return (showtimesQuery.data?.data ?? []).filter((st) => st.movieId === movie.id);
  }, [movie, showtimesQuery.data]);

  const uniqueFormats = useMemo(() => {
    const set = new Set(movieShowtimes.map((st) => st.format).filter(Boolean));
    return set.size > 0 ? Array.from(set) : ['2D'];
  }, [movieShowtimes]);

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
            <CardTitle className="text-lg text-destructive">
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

      {/* Khối thông tin chi tiết phim */}
      <section aria-labelledby="movie-detail-title">
        <Card className="overflow-hidden rounded-2xl border-border bg-card p-5 shadow-sm sm:p-8">
          <div className="grid grid-cols-1 items-start gap-6 md:grid-cols-[220px_1fr] lg:grid-cols-[240px_1fr]">
            {/* Poster cố định tỷ lệ 2:3 chống CLS */}
            <div className="relative mx-auto aspect-[2/3] w-52 overflow-hidden rounded-xl bg-gradient-to-br from-amber-900/80 via-rose-950/90 to-slate-950 text-white shadow-md md:mx-0 md:w-full">
              {hasValidPoster ? (
                <img
                  src={movie.posterUrl}
                  alt={`Poster phim ${movie.title}`}
                  width={400}
                  height={600}
                  loading="eager"
                  fetchPriority="high"
                  decoding="async"
                  onError={() => setFailedPosterUrl(movie.posterUrl)}
                  className="size-full object-cover"
                />
              ) : (
                <div className="flex size-full items-center justify-center p-4">
                  <Film className="size-12 text-white/40" aria-hidden="true" />
                </div>
              )}

              <div className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-black/70 to-transparent p-3">
                <Badge variant="default" className="rounded-md bg-primary text-primary-foreground">
                  {movie.ageRating}
                </Badge>
              </div>
            </div>

            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                {uniqueFormats.map((fmt) => (
                  <Badge key={fmt} variant="warning" className="bg-warning/15 font-mono text-warning">
                    {fmt}
                  </Badge>
                ))}
                <Badge variant="outline" className="gap-1 text-muted-foreground">
                  <Clock className="size-3.5" aria-hidden="true" />
                  <span>{movie.durationMinutes} phút</span>
                </Badge>
                {movie.releaseDate ? (
                  <Badge variant="secondary" className="text-muted-foreground">
                    Khởi chiếu: {movie.releaseDate}
                  </Badge>
                ) : null}
              </div>

              <h1
                id="movie-detail-title"
                className="text-2xl font-black tracking-tight text-foreground uppercase sm:text-3xl lg:text-4xl"
              >
                {movie.title}
              </h1>

              <div className="space-y-1 text-sm text-muted-foreground">
                <p>
                  {movie.director ? (
                    <>
                      Đạo diễn: <span className="font-medium text-foreground">{movie.director}</span>
                    </>
                  ) : null}
                  {movie.director && genreNames ? ' · ' : null}
                  {genreNames ? (
                    <>
                      Thể loại: <span className="font-medium text-foreground">{genreNames}</span>
                    </>
                  ) : null}
                </p>
                {movie.castMembers ? (
                  <p>
                    Diễn viên: <span className="text-foreground">{movie.castMembers}</span>
                  </p>
                ) : null}
                {movie.language ? (
                  <p>
                    Ngôn ngữ: <span className="text-foreground">{movie.language}</span>
                  </p>
                ) : null}
              </div>

              {movie.description ? (
                <p className="max-w-3xl text-sm leading-relaxed text-foreground/90">{movie.description}</p>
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
        </Card>
      </section>

      {/* Khối chọn suất chiếu */}
      <section aria-labelledby="movie-showtimes-heading" className="space-y-4">
        <h2 id="movie-showtimes-heading" className="flex items-center gap-2 text-lg font-extrabold text-foreground">
          <CalendarDays className="size-5 text-warning" aria-hidden="true" />
          <span>Chọn suất chiếu (Asia/Ho_Chi_Minh)</span>
        </h2>

        {showtimesQuery.isError ? (
          <Card className="border-destructive/30 bg-destructive/5 p-6 text-center">
            <CardTitle className="text-base text-destructive">Không thể tải suất chiếu của phim</CardTitle>
            <CardDescription className="mt-1">{showtimesQuery.error?.message}</CardDescription>
            <div className="mt-4">
              <Button type="button" variant="outline" size="sm" onClick={() => showtimesQuery.refetch()}>
                Thử lại
              </Button>
            </div>
          </Card>
        ) : showtimesQuery.isLoading ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {[0, 1].map((idx) => (
              <Skeleton key={idx} className="h-24 w-full rounded-2xl" />
            ))}
          </div>
        ) : movieShowtimes.length === 0 ? (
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
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {movieShowtimes.map((st) => {
              const cinemaName = cinemaNameById.get(st.cinemaId) ?? 'Hệ thống rạp CineVN';
              const basePrice = FORMAT_BASE_PRICE_VND[st.format] ?? 85000;
              return (
                <div
                  key={st.id}
                  className="flex items-center justify-between gap-4 rounded-2xl border border-border bg-card p-4 shadow-xs transition hover:border-primary/45"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="truncate text-sm font-bold text-foreground">{cinemaName}</p>
                    <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                      <MapPin className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                      <span>
                        {st.format} · {formatDate(st.startsAt)}
                      </span>
                    </p>
                    <p className="text-xs font-semibold text-warning">Từ {formatCurrency(basePrice)}</p>
                  </div>
                  <Badge className="shrink-0 rounded-lg bg-primary px-3.5 py-2 font-mono text-sm font-bold text-primary-foreground">
                    {formatTime(st.startsAt)}
                  </Badge>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
