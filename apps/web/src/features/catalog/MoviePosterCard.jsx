import { useState } from 'react';
import { Link } from 'react-router';
import { Clock, Film, MapPin, Star, Ticket } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { formatCurrency, formatNumber, formatTime } from '@/lib/intl';
import { PATHS } from '@/routes/paths';
import { cn } from '@/lib/utils';

const FALLBACK_GRADIENTS = [
  'from-amber-900/80 via-rose-950/90 to-slate-950',
  'from-rose-900/80 via-fuchsia-950/90 to-slate-950',
  'from-blue-900/80 via-indigo-950/90 to-slate-950',
  'from-emerald-900/80 via-teal-950/90 to-slate-950',
];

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
      ? movie.genres.map((g) => g.name).join(' · ')
      : movie.genre || 'ĐIỆN ẢNH';
  const ageRating = movie.ageRating ?? movie.rating ?? 'P';
  const formatLabel = movie.format || (showtimes[0]?.format ?? '2D');
  const subtitle = movie.cinema || (movie.language ? `Ngôn ngữ: ${movie.language}` : 'Hệ thống rạp CineVN');
  const gradient = movie.posterGradient || FALLBACK_GRADIENTS[index % FALLBACK_GRADIENTS.length];
  const hasValidPoster = Boolean(movie.posterUrl) && !imgFailed;
  const targetUrl =
    actionHref ??
    (movie.slug
      ? `/movies/${encodeURIComponent(movie.slug)}`
      : `${PATHS.showtimes}?q=${encodeURIComponent(movie.title)}`);
  const isHashLink = targetUrl.startsWith('#');

  return (
    <Card className="group flex flex-col overflow-hidden rounded-2xl bg-card transition duration-200 hover:-translate-y-1 hover:border-primary/45 hover:shadow-md">
      {/* Khung poster tỷ lệ cố định 2:3 chống xô lệch bố cục (CLS) */}
      <div className={cn('relative aspect-[2/3] w-full overflow-hidden bg-gradient-to-br text-white', gradient)}>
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
            className="size-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex size-full items-center justify-center p-4">
            <Film className="size-10 text-white/40" aria-hidden="true" />
          </div>
        )}

        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between gap-2 bg-gradient-to-b from-black/70 to-transparent p-3">
          <span className="rounded-full bg-black/70 px-2.5 py-0.5 text-xs font-semibold text-white backdrop-blur-xs">
            {formatLabel}
          </span>
          <Badge variant="default" className="rounded-md bg-primary text-primary-foreground">
            {ageRating}
          </Badge>
        </div>

        {typeof movie.score === 'number' ? (
          <div className="pointer-events-none absolute right-3 bottom-3">
            <span className="inline-flex items-center gap-1 rounded-md bg-black/65 px-2 py-0.5 text-xs font-bold text-amber-300">
              <Star className="size-3 fill-amber-300" aria-hidden="true" />
              {formatNumber(movie.score, 1)}
            </span>
          </div>
        ) : null}
      </div>

      {/* Đường răng cưa vé rạp */}
      <div className="relative flex items-center justify-between bg-card px-3" aria-hidden="true">
        <span className="-ml-5 size-4 rounded-full border border-border bg-background" />
        <span className="mx-1 w-full border-b border-dashed border-border" />
        <span className="-mr-5 size-4 rounded-full border border-border bg-background" />
      </div>

      <CardHeader className="pt-3 pb-3">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="truncate font-bold text-warning uppercase">{genreLabel}</span>
          <span className="inline-flex shrink-0 items-center gap-1 text-muted-foreground">
            <Clock className="size-3.5" aria-hidden="true" />
            {movie.durationMinutes}P
          </span>
        </div>
        <CardTitle className="line-clamp-1 transition-colors group-hover:text-primary">{movie.title}</CardTitle>
        <CardDescription className="flex items-center gap-1 text-xs">
          <MapPin className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
          <span className="truncate">{subtitle}</span>
        </CardDescription>

        {showtimes.length > 0 ? (
          <div className="flex flex-wrap gap-1.5 pt-2" aria-label={`Suất chiếu của ${movie.title}`}>
            {showtimes.slice(0, 4).map((st) => (
              <Badge key={st.id} variant="outline" className="font-mono text-[11px]">
                {formatTime(st.startsAt)} · {st.format}
              </Badge>
            ))}
            {showtimes.length > 4 ? (
              <Badge variant="secondary" className="text-[11px]">
                +{showtimes.length - 4} suất
              </Badge>
            ) : null}
          </div>
        ) : null}
      </CardHeader>

      <Separator />

      <CardFooter className="mt-auto justify-between gap-2 pt-4">
        <div>
          <p className="text-xs text-muted-foreground">Giá vé từ</p>
          <p className="font-mono text-sm font-bold text-foreground">{formatCurrency(movie.priceVnd ?? 85000)}</p>
        </div>
        <Button
          asChild
          size="sm"
          className="rounded-lg bg-primary font-bold text-primary-foreground shadow-sm transition group-hover:scale-105 hover:bg-primary/90"
        >
          {isHashLink ? (
            <a href={targetUrl}>
              <Ticket className="size-3.5" aria-hidden="true" />
              <span>{actionLabel}</span>
            </a>
          ) : (
            <Link to={targetUrl}>
              <Ticket className="size-3.5" aria-hidden="true" />
              <span>{actionLabel}</span>
            </Link>
          )}
        </Button>
      </CardFooter>
    </Card>
  );
}
