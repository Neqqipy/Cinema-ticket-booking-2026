import { useState } from 'react';
import { CalendarDays, Clock, MapPin, Sparkles, Star, Ticket } from 'lucide-react';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { CustomerLayout } from '@/components/layout/CustomerLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { formatCurrency, formatDate, formatNumber, formatPercent, formatTime } from '@/lib/intl';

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

const ADMIN_KPIS = [
  {
    id: 'movies',
    label: 'Tổng phim đang chiếu',
    value: formatNumber(12),
    note: '4 định dạng IMAX/3D/2D',
    tone: 'text-primary',
  },
  {
    id: 'showtimes',
    label: 'Suất chiếu hôm nay',
    value: formatNumber(24),
    note: `${formatPercent(92, 0)} đã mở bán (on_sale)`,
    tone: 'text-foreground',
  },
  {
    id: 'revenue',
    label: 'Doanh thu 7 ngày',
    value: formatCurrency(541700000),
    note: `+${formatPercent(18.4)} so với tuần trước`,
    tone: 'text-success',
  },
  {
    id: 'checkin',
    label: 'Đơn vé chờ check-in',
    value: formatNumber(142),
    note: 'Suất tối nay tại Q.1',
    tone: 'text-warning',
  },
];

const FORMAT_FILTERS = ['Tất cả định dạng', 'IMAX', '2D'];

function CustomerPreview({ searchQuery }) {
  const [selectedFormat, setSelectedFormat] = useState('Tất cả định dạng');

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const visibleMovies = SAMPLE_MOVIES.filter((movie) => {
    const matchesFormat = selectedFormat === 'Tất cả định dạng' || movie.format.toUpperCase().includes(selectedFormat);
    const matchesQuery =
      !normalizedQuery ||
      movie.title.toLowerCase().includes(normalizedQuery) ||
      movie.cinema.toLowerCase().includes(normalizedQuery);
    return matchesFormat && matchesQuery;
  });

  return (
    <div className="space-y-10">
      <section
        aria-label="Suất chiếu nổi bật"
        className="bg-cine-hero rounded-2xl border border-primary/20 p-5 shadow-sm sm:p-8"
      >
        <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="accent">
                <Sparkles className="size-3.5" aria-hidden="true" />
                <span>Suất chiếu đặc biệt hôm nay</span>
              </Badge>
              <Badge variant="warning">
                <Star className="size-3.5" aria-hidden="true" />
                <span>IMAX 3D · {formatNumber(SAMPLE_MOVIES[0].score, 1)}</span>
              </Badge>
            </div>

            <div className="space-y-2">
              <h1 className="text-2xl font-extrabold tracking-tight text-foreground sm:text-4xl">
                DUNE: HÀNH TINH CÁT 2
              </h1>
              <p className="text-base font-semibold text-primary sm:text-lg">
                Trải nghiệm màn ảnh rộng - Đặt ghế giữ chỗ tức thì
              </p>
              <p className="max-w-xl text-sm leading-relaxed text-muted-foreground">
                Chọn ghế trực quan theo thời gian thực, hỗ trợ đặt vé không cần tài khoản (Guest Checkout) và phát hành
                vé QR điện tử chuẩn múi giờ Việt Nam.
              </p>
            </div>

            <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:flex-wrap sm:items-center">
              <Button size="lg" className="w-full px-4 text-sm whitespace-normal sm:w-auto sm:px-6 sm:text-base">
                <Ticket className="size-4" aria-hidden="true" />
                <span>Đặt vé ngay · từ {formatCurrency(95000)}</span>
              </Button>
              <Button
                variant="outline"
                size="lg"
                className="w-full px-4 text-sm whitespace-normal sm:w-auto sm:px-6 sm:text-base"
              >
                <CalendarDays className="size-4" aria-hidden="true" />
                <span>Xem toàn bộ lịch chiếu</span>
              </Button>
            </div>
          </div>

          <Card className="lg:col-span-5">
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
            {FORMAT_FILTERS.map((filter) => {
              const active = selectedFormat === filter;
              return (
                <Button
                  key={filter}
                  type="button"
                  size="sm"
                  variant={active ? 'default' : 'outline'}
                  aria-pressed={active}
                  onClick={() => setSelectedFormat(filter)}
                  className="rounded-full"
                >
                  {filter}
                </Button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
          {visibleMovies.map((movie) => (
            <Card key={movie.id} className="flex flex-col overflow-hidden">
              <div
                className={`relative flex h-44 flex-col justify-between bg-gradient-to-br p-3.5 text-white ${movie.posterGradient}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-black/55 px-2.5 py-0.5 text-xs font-semibold backdrop-blur-xs">
                    {movie.format}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="default" className="rounded-md">
                    {movie.rating}
                  </Badge>
                  <span className="inline-flex items-center gap-1 rounded-md bg-black/55 px-2 py-0.5 text-xs font-bold text-amber-300">
                    <Star className="size-3 fill-amber-300" aria-hidden="true" />
                    {formatNumber(movie.score, 1)}
                  </span>
                </div>
              </div>

              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-bold text-warning">{movie.genre}</span>
                  <span className="inline-flex shrink-0 items-center gap-1 text-muted-foreground">
                    <Clock className="size-3.5" aria-hidden="true" />
                    {movie.durationMinutes}P
                  </span>
                </div>
                <CardTitle className="line-clamp-1">{movie.title}</CardTitle>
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
                <Button size="sm">
                  <Ticket className="size-3.5" aria-hidden="true" />
                  <span>Đặt vé</span>
                </Button>
              </CardFooter>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}

function AdminPreview() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">Bảng điều khiển</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Thống kê doanh thu, số vé bán & tỉ lệ lấp đầy phòng chiếu (VND · Asia/Ho_Chi_Minh)
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {ADMIN_KPIS.map((kpi) => (
          <Card key={kpi.id}>
            <CardHeader className="pb-2">
              <CardDescription className="text-xs font-semibold">{kpi.label}</CardDescription>
              <CardTitle className="font-mono text-2xl font-extrabold">{kpi.value}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className={`text-xs font-semibold ${kpi.tone}`}>{kpi.note}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Lịch chiếu sắp mở bán trong ngày</CardTitle>
          <CardDescription>Dữ liệu chuẩn hóa theo múi giờ Asia/Ho_Chi_Minh và đơn vị tiền tệ VND.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {SAMPLE_SHOWTIMES.map((item) => (
            <div
              key={item.id}
              className="flex flex-col justify-between gap-2 rounded-lg border border-border bg-secondary/40 p-3.5 sm:flex-row sm:items-center"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-foreground">{item.title}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {item.cinema} · {item.room}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Badge variant="outline" className="font-mono">
                  {formatDate(item.startsAt)}
                </Badge>
                <Badge className="font-mono">{formatTime(item.startsAt)}</Badge>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

export default function App() {
  const [area, setArea] = useState('customer');
  const [customerNav, setCustomerNav] = useState('now-showing');
  const [adminNav, setAdminNav] = useState('dashboard');
  const [searchQuery, setSearchQuery] = useState('');

  if (area === 'admin') {
    return (
      <AdminLayout activeNavId={adminNav} onSelectNav={setAdminNav} onBackToCustomer={() => setArea('customer')}>
        <AdminPreview />
      </AdminLayout>
    );
  }

  return (
    <CustomerLayout
      activeNavId={customerNav}
      onSelectNav={setCustomerNav}
      onOpenAdmin={() => setArea('admin')}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      userName="Minh Anh"
    >
      <CustomerPreview searchQuery={searchQuery} />
    </CustomerLayout>
  );
}
