import { useState } from 'react';
import { Link } from 'react-router';
import { Clock, Film, MessageSquareText, Play, Star, Tag } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatCurrency, formatNumber } from '@/lib/intl';
import { PATHS } from '@/routes/paths';
import { cn } from '@/lib/utils';

const FALLBACK_GRADIENTS = [
  'from-amber-900/80 via-rose-950/90 to-slate-950',
  'from-rose-900/80 via-fuchsia-950/90 to-slate-950',
  'from-blue-900/80 via-indigo-950/90 to-slate-950',
  'from-emerald-900/80 via-teal-950/90 to-slate-950',
];

function isSafeHttpUrl(url) {
  if (!url || typeof url !== 'string') return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function MoviePosterCard({
  movie,
  index = 0,
  priority = false,
  showtimes = [],
  actionHref,
  actionLabel = 'Đặt vé',
}) {
  const [failedPosterUrl, setFailedPosterUrl] = useState(null);
  const imgFailed = Boolean(movie.posterUrl) && failedPosterUrl === movie.posterUrl;

  const genreLabel =
    Array.isArray(movie.genres) && movie.genres.length > 0
      ? movie.genres.map((g) => g.name).join(', ')
      : movie.genre || 'Điện ảnh';
  const ageRating = movie.ageRating ?? movie.rating ?? 'P';
  const formatLabel = movie.format || (showtimes[0]?.format ?? '2D');
  const languageLabel = movie.language || 'Phụ đề tiếng Việt';
  const gradient = movie.posterGradient || FALLBACK_GRADIENTS[index % FALLBACK_GRADIENTS.length];
  const hasValidPoster = Boolean(movie.posterUrl) && !imgFailed;
  const hasSafeTrailer = isSafeHttpUrl(movie.trailerUrl);
  const targetUrl =
    actionHref ??
    (movie.slug
      ? `/movies/${encodeURIComponent(movie.slug)}`
      : `${PATHS.showtimes}?q=${encodeURIComponent(movie.title)}`);
  const isHashLink = targetUrl.startsWith('#');

  const posterWrapperClasses = cn(
    'relative block aspect-[2/3] w-full cursor-pointer overflow-hidden rounded-2xl border border-primary/40 bg-gradient-to-br text-white shadow-md transition-[border-color,box-shadow] duration-200 group-hover:border-primary/80 group-hover:shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background',
    gradient,
  );
  const PosterLink = isHashLink ? 'a' : Link;
  const posterLinkProps = isHashLink ? { href: targetUrl } : { to: targetUrl };

  return (
    <article className="group flex h-full flex-col gap-2">
      {/* Khung poster tỷ lệ cố định 2:3 chống xô lệch bố cục (CLS), bấm trực tiếp để mở chi tiết phim */}
      <PosterLink {...posterLinkProps} aria-label={`Xem chi tiết phim ${movie.title}`} className={posterWrapperClasses}>
        {hasValidPoster ? (
          <img
            src={movie.posterUrl}
            alt={`Poster phim ${movie.title}`}
            width={400}
            height={600}
            loading={priority ? 'eager' : 'lazy'}
            fetchPriority={priority ? 'high' : undefined}
            decoding="async"
            onError={() => setFailedPosterUrl(movie.posterUrl)}
            className="size-full object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none motion-reduce:transform-none"
          />
        ) : (
          <div className="flex size-full items-center justify-center p-4">
            <Film className="size-10 text-white/40" aria-hidden="true" />
          </div>
        )}

        {/* Badge định dạng & phân loại tuổi ở góc trên */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-2 bg-gradient-to-b from-black/75 via-black/30 to-transparent p-2.5"
        >
          <span className="rounded-md bg-black/75 px-2 py-0.5 text-xs font-bold tracking-wide text-white uppercase backdrop-blur-xs">
            {formatLabel}
          </span>
          <Badge
            variant="default"
            className="rounded-md bg-primary px-2 py-0.5 text-xs font-bold text-primary-foreground"
          >
            {ageRating}
          </Badge>
        </div>

        {/* Lớp phủ thông tin kiểu Cinestar khi hover hoặc focus */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-center gap-3 bg-black/80 p-4 text-white opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-within:opacity-100"
        >
          <h3 className="line-clamp-2 text-base font-extrabold tracking-tight text-white uppercase text-balance">
            {movie.title}
          </h3>
          <ul className="space-y-1.5 text-xs text-white/90">
            <li className="flex items-start gap-2">
              <Tag className="mt-0.5 size-3.5 shrink-0 text-amber-400" aria-hidden="true" />
              <span className="line-clamp-2">{genreLabel}</span>
            </li>
            <li className="flex items-center gap-2">
              <Clock className="size-3.5 shrink-0 text-amber-400" aria-hidden="true" />
              <span className="tabular-nums">{movie.durationMinutes} phút</span>
            </li>
            <li className="flex items-center gap-2">
              <MessageSquareText className="size-3.5 shrink-0 text-amber-400" aria-hidden="true" />
              <span className="line-clamp-1">{languageLabel}</span>
            </li>
          </ul>
          {typeof movie.score === 'number' ? (
            <div className="pt-1">
              <span className="inline-flex items-center gap-1 rounded-md bg-white/15 px-2 py-0.5 text-xs font-bold text-amber-300 tabular-nums">
                <Star className="size-3 fill-amber-300" aria-hidden="true" />
                {formatNumber(movie.score, 1)}
              </span>
            </div>
          ) : null}
        </div>
      </PosterLink>

      {/* Khu vực tên phim & hành động gọn sát, cân đối */}
      <div className="flex flex-1 flex-col gap-1.5 px-0.5">
        <h3 className="line-clamp-2 pt-1 text-center text-sm leading-normal font-extrabold tracking-tight text-balance text-foreground uppercase transition-colors group-hover:text-primary">
          {isHashLink ? (
            <a href={targetUrl} className="focus-visible:outline-none focus-visible:underline">
              {movie.title}
            </a>
          ) : (
            <Link to={targetUrl} className="focus-visible:outline-none focus-visible:underline">
              {movie.title}
            </Link>
          )}
        </h3>

        <div className="mt-0.5 flex items-center justify-between gap-3">
          {hasSafeTrailer ? (
            <a
              href={movie.trailerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-foreground/90 underline-offset-4 transition-colors hover:text-primary hover:underline focus-visible:outline-none focus-visible:underline"
            >
              <span className="inline-flex size-6 items-center justify-center rounded-full border border-border bg-secondary/70">
                <Play className="size-3 fill-primary text-primary" aria-hidden="true" />
              </span>
              <span>Xem Trailer</span>
            </a>
          ) : (
            <div className="min-w-0 flex-1 text-center leading-tight">
              <p className="text-[11px] text-muted-foreground">Giá vé từ</p>
              <p className="font-mono text-sm font-bold text-warning tabular-nums">
                {formatCurrency(movie.priceVnd ?? 85000)}
              </p>
            </div>
          )}
          <Button
            asChild
            className="group/btn relative h-10 w-[54%] min-w-[120px] shrink-0 overflow-hidden rounded-lg bg-primary px-4 font-display text-base font-normal tracking-wider text-primary-foreground uppercase shadow-xs transition-colors duration-300"
          >
            {isHashLink ? (
              <a href={targetUrl} aria-label={`${actionLabel} phim ${movie.title}`}>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover/btn:translate-x-0 group-focus-visible/btn:translate-x-0 motion-reduce:transition-none"
                />
                <span className="relative z-10 inline-flex items-center justify-center transition-colors duration-300 group-hover/btn:text-slate-950 group-focus-visible/btn:text-slate-950">
                  {actionLabel}
                </span>
              </a>
            ) : (
              <Link to={targetUrl} aria-label={`${actionLabel} phim ${movie.title}`}>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover/btn:translate-x-0 group-focus-visible/btn:translate-x-0 motion-reduce:transition-none"
                />
                <span className="relative z-10 inline-flex items-center justify-center transition-colors duration-300 group-hover/btn:text-slate-950 group-focus-visible/btn:text-slate-950">
                  {actionLabel}
                </span>
              </Link>
            )}
          </Button>
        </div>
      </div>
    </article>
  );
}
