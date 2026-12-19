import { Link, useLoaderData, useSearchParams } from 'react-router';
import { CalendarDays, Clock, MapPin, Sparkles, Star, Ticket } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { filterMovies, FORMAT_OPTIONS } from '@/features/catalog/movie-filters';
import { formatCurrency, formatDate, formatNumber, formatTime } from '@/lib/intl';
import { PATHS } from '@/routes/paths';

const SAMPLE_SHOWTIMES = [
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

const SAMPLE_MOVIES = [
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
  const filters = useLoaderData();
  const [searchParams, setSearchParams] = useSearchParams();
  const visibleMovies = filterMovies(SAMPLE_MOVIES, filters);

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
                {formatDate(SAMPLE_SHOWTIMES[0].startsAt)}
              </span>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {SAMPLE_SHOWTIMES.map((showtime) => (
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
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-bold tracking-wider text-warning uppercase">Danh mục phim · CineVN</p>
            <h2 id="now-showing-heading" className="text-2xl font-extrabold tracking-tight text-foreground">
              PHIM ĐANG CHIẾU
            </h2>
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

        {visibleMovies.length === 0 ? (
          <Card className="p-8 text-center">
            <CardHeader>
              <CardTitle className="text-lg">Không tìm thấy phim phù hợp</CardTitle>
              <CardDescription>Thử thay đổi từ khóa tìm kiếm hoặc chọn lại định dạng chiếu.</CardDescription>
            </CardHeader>
            <CardFooter className="justify-center">
              <Button type="button" variant="outline" size="sm" onClick={handleResetFilters}>
                Xóa bộ lọc
              </Button>
            </CardFooter>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
            {visibleMovies.map((movie) => (
              <Card
                key={movie.id}
                className="group flex flex-col overflow-hidden rounded-2xl transition duration-200 hover:-translate-y-1 hover:border-rose-300 hover:shadow-md dark:bg-[#141115]/95 dark:hover:border-rose-500/50"
              >
                <div
                  className={`relative flex h-44 flex-col justify-between bg-gradient-to-br p-3.5 text-white ${movie.posterGradient}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-black/55 px-2.5 py-0.5 text-xs font-semibold backdrop-blur-xs">
                      {movie.format}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="default" className="rounded-md bg-rose-600">
                      {movie.rating}
                    </Badge>
                    <span className="inline-flex items-center gap-1 rounded-md bg-black/55 px-2 py-0.5 text-xs font-bold text-amber-300">
                      <Star className="size-3 fill-amber-300" aria-hidden="true" />
                      {formatNumber(movie.score, 1)}
                    </span>
                  </div>
                </div>

                {/* Ticket perforation divider */}
                <div
                  className="relative flex items-center justify-between bg-card px-3 dark:bg-[#141115]"
                  aria-hidden="true"
                >
                  <span className="-ml-5 size-4 rounded-full border border-border bg-background dark:border-white/10 dark:bg-[#09090b]" />
                  <span className="mx-1 w-full border-b border-dashed border-border dark:border-white/15" />
                  <span className="-mr-5 size-4 rounded-full border border-border bg-background dark:border-white/10 dark:bg-[#09090b]" />
                </div>

                <CardHeader className="pt-3 pb-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-bold text-warning">{movie.genre}</span>
                    <span className="inline-flex shrink-0 items-center gap-1 text-muted-foreground">
                      <Clock className="size-3.5" aria-hidden="true" />
                      {movie.durationMinutes}P
                    </span>
                  </div>
                  <CardTitle className="line-clamp-1 transition-colors group-hover:text-rose-500 dark:group-hover:text-rose-400">
                    {movie.title}
                  </CardTitle>
                  <CardDescription className="flex items-center gap-1 text-xs">
                    <MapPin className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                    <span className="truncate">{movie.cinema}</span>
                  </CardDescription>
                </CardHeader>

                <Separator />

                <CardFooter className="mt-auto justify-between gap-2 pt-4">
                  <div>
                    <p className="text-xs text-muted-foreground">Giá vé từ</p>
                    <p className="font-mono text-sm font-bold text-foreground">{formatCurrency(movie.priceVnd)}</p>
                  </div>
                  <Button
                    asChild
                    size="sm"
                    className="rounded-lg bg-gradient-to-r from-rose-600 to-red-700 font-bold text-white shadow-sm transition group-hover:scale-105"
                  >
                    <Link to={PATHS.showtimes}>
                      <Ticket className="size-3.5" aria-hidden="true" />
                      <span>Đặt vé</span>
                    </Link>
                  </Button>
                </CardFooter>
              </Card>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
