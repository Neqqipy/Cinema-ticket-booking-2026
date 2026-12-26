import { useState } from 'react';
import { CalendarDays, ChevronRight, Film, MapPin } from 'lucide-react';
import { Link } from 'react-router';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle } from '@/components/ui/card';
import { getVnMonthDay } from '@/features/catalog/movie-filters';
import { formatCurrency, formatTime } from '@/lib/intl';
import { cn } from '@/lib/utils';
import { buildShowtimeSeatsPath } from '@/routes/paths';

const INITIAL_VISIBLE_COUNT = 12;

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

function ScheduleThumbnail({ posterUrl, title, gradient }) {
  const [failedPosterUrl, setFailedPosterUrl] = useState(null);
  const imgFailed = Boolean(posterUrl) && failedPosterUrl === posterUrl;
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
          onError={() => setFailedPosterUrl(posterUrl)}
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

export function ShowtimeScheduleList({
  showtimes,
  movieById,
  cinemaNameById,
  selectedCinemaId,
  isError = false,
  errorMessage = '',
  isPlaceholderData = false,
  onRetry,
}) {
  const [expanded, setExpanded] = useState(false);

  if (isError) {
    return (
      <section aria-labelledby="matching-showtimes-heading" className="space-y-3">
        <h2 id="matching-showtimes-heading" className="flex items-center gap-2 text-lg font-extrabold text-foreground">
          <CalendarDays className="size-4 text-primary" aria-hidden="true" />
          <span>Suất chiếu đang mở bán</span>
        </h2>
        <Card className="border-destructive/30 bg-destructive/5 p-6 text-center">
          <CardTitle className="text-base text-destructive">Không thể tải danh sách suất chiếu</CardTitle>
          <CardDescription className="mt-1">
            {errorMessage || 'Đã xảy ra lỗi khi tải suất chiếu. Vui lòng thử lại.'}
          </CardDescription>
          {typeof onRetry === 'function' ? (
            <div className="mt-4">
              <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                Thử lại
              </Button>
            </div>
          ) : null}
        </Card>
      </section>
    );
  }

  if (showtimes.length === 0) {
    return null;
  }

  const hasMore = showtimes.length > INITIAL_VISIBLE_COUNT;
  const visibleShowtimes = expanded ? showtimes : showtimes.slice(0, INITIAL_VISIBLE_COUNT);

  return (
    <section
      aria-labelledby="matching-showtimes-heading"
      className={cn('space-y-3', isPlaceholderData && 'opacity-60 transition-opacity')}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2
            id="matching-showtimes-heading"
            className="flex items-center gap-2 text-lg font-extrabold text-foreground"
          >
            <CalendarDays className="size-4 text-primary" aria-hidden="true" />
            <span>Suất chiếu đang mở bán ({showtimes.length})</span>
          </h2>
          {hasMore && !expanded ? (
            <span className="text-xs text-muted-foreground">
              Hiển thị {visibleShowtimes.length}/{showtimes.length} suất
            </span>
          ) : null}
        </div>
        {selectedCinemaId && cinemaNameById.has(selectedCinemaId) ? (
          <Badge variant="accent">
            <MapPin className="size-3" aria-hidden="true" />
            {cinemaNameById.get(selectedCinemaId)}
          </Badge>
        ) : null}
      </div>

      <div className="flex flex-col gap-3">
        {visibleShowtimes.map((st, index) => {
          const matchedMovie = movieById.get(st.movieId);
          const cinemaName = cinemaNameById.get(st.cinemaId) ?? 'Hệ thống rạp CineVN';
          const { monthLabel, dayLabel } = getVnMonthDay(st.startsAt);
          const basePrice = FORMAT_BASE_PRICE_VND[st.format] ?? 85000;
          const gradient = ROW_THUMB_GRADIENTS[index % ROW_THUMB_GRADIENTS.length];
          const movieTitle = matchedMovie?.title ?? 'Suất chiếu mở bán';

          return (
            <Link
              key={st.id}
              to={buildShowtimeSeatsPath(st.id)}
              className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 shadow-xs transition hover:border-primary/45 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex min-w-0 items-center gap-3.5">
                {/* Ô ngày chiếu (TH12 / 20) */}
                <div className="flex size-14 shrink-0 flex-col items-center justify-center rounded-xl border border-border bg-secondary/50 text-center">
                  <span className="text-[10px] font-bold tracking-wider text-warning uppercase">{monthLabel}</span>
                  <span className="text-lg font-black leading-none text-foreground">{dayLabel}</span>
                </div>

                {/* Ảnh thu nhỏ tỷ lệ cố định có fallback khi lỗi ảnh */}
                <ScheduleThumbnail posterUrl={matchedMovie?.posterUrl} title={movieTitle} gradient={gradient} />

                {/* Tên phim, định dạng & rạp */}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-extrabold tracking-tight text-foreground uppercase sm:text-base">
                      {movieTitle}
                    </p>
                    <Badge
                      variant="accent"
                      className="rounded-md bg-primary/15 px-2 py-0.5 text-[11px] font-bold text-primary"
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
                  <p className="font-mono text-lg font-black leading-tight text-warning">{formatTime(st.startsAt)}</p>
                  <p className="text-xs font-medium text-muted-foreground">Từ {formatCurrency(basePrice)}</p>
                </div>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </div>
            </Link>
          );
        })}
      </div>

      {hasMore ? (
        <div className="flex justify-center pt-1">
          <Button type="button" variant="outline" size="sm" onClick={() => setExpanded((prev) => !prev)}>
            {expanded
              ? 'Thu gọn danh sách suất chiếu'
              : `Xem thêm ${showtimes.length - INITIAL_VISIBLE_COUNT} suất chiếu`}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
