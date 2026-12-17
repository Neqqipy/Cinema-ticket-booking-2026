import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { formatCurrency, formatDate, formatNumber, formatPercent, formatTime } from '@/lib/intl';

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

const UPCOMING_SHOWTIMES = [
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

export function AdminDashboardPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">Bảng điều khiển</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Thống kê doanh thu, số vé bán &amp; tỉ lệ lấp đầy phòng chiếu (VND · Asia/Ho_Chi_Minh)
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
          {UPCOMING_SHOWTIMES.map((item) => (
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
