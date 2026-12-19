import { useMemo } from 'react';
import { DataTable, SORT_DIRECTIONS, useDataTableUrlState } from '@/components/data-table';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { RevenueTrendChart, SeatOccupancyChart } from '@/features/admin/DashboardCharts';
import { formatCurrency, formatDate, formatNumber, formatPercent, formatTime } from '@/lib/intl';

const ANALYTICS_REVENUE = [
  { day: '14/12', revenue: 42.5, tickets: 390 },
  { day: '15/12', revenue: 38.2, tickets: 350 },
  { day: '16/12', revenue: 55.0, tickets: 510 },
  { day: '17/12', revenue: 64.8, tickets: 590 },
  { day: '18/12', revenue: 92.4, tickets: 840 },
  { day: '19/12', revenue: 130.6, tickets: 1120 },
  { day: '20/12', revenue: 118.2, tickets: 980 },
];

const ANALYTICS_OCCUPANCY = [
  { key: 'booked', name: 'Đã bán (Booked)', shortLabel: 'Đã bán', value: 78, color: '#e11d48' },
  { key: 'held', name: 'Đang giữ (Held)', shortLabel: 'Đang giữ', value: 6, color: '#3b82f6' },
  { key: 'available', name: 'Còn trống (Available)', shortLabel: 'Còn trống', value: 16, color: '#e2e8f0' },
];

const ADMIN_KPIS = [
  {
    id: 'movies',
    label: 'Tổng phim đang chiếu',
    value: formatNumber(12),
    note: '4 định dạng IMAX/3D/2D',
    tone: 'text-rose-600 dark:text-rose-400',
  },
  {
    id: 'showtimes',
    label: 'Suất chiếu hôm nay',
    value: formatNumber(24),
    note: `${formatPercent(92, 0)} đã mở bán (on_sale)`,
    tone: 'text-sky-600 dark:text-sky-400',
  },
  {
    id: 'revenue',
    label: 'Doanh thu 7 ngày',
    value: formatCurrency(541700000),
    note: `+${formatPercent(18.4)} so với tuần trước`,
    tone: 'text-emerald-600 dark:text-emerald-400',
  },
  {
    id: 'checkin',
    label: 'Đơn vé chờ check-in',
    value: formatNumber(142),
    note: 'Suất tối nay tại Q.1',
    tone: 'text-amber-600 dark:text-amber-400',
  },
];

const UPCOMING_SHOWTIMES = [
  {
    id: 'st-1',
    title: 'DUNE: HÀNH TINH CÁT 2',
    cinema: 'CineVN Quận 1 - Vincom Đồng Khởi',
    room: 'Phòng 03',
    format: 'IMAX',
    startsAt: '2026-12-20T12:30:00Z',
    occupancyPercent: 92,
    revenueVnd: 48600000,
    status: 'on_sale',
  },
  {
    id: 'st-2',
    title: 'MAI (T18)',
    cinema: 'CineVN Thủ Đức - Gigamall',
    room: 'Phòng 02',
    format: '2D',
    startsAt: '2026-12-20T13:15:00Z',
    occupancyPercent: 84,
    revenueVnd: 26400000,
    status: 'on_sale',
  },
  {
    id: 'st-3',
    title: 'INTERSTELLAR (RE-RELEASE)',
    cinema: 'CineVN Quận 1 - Vincom Đồng Khởi',
    room: 'Phòng 01',
    format: 'IMAX',
    startsAt: '2026-12-20T14:00:00Z',
    occupancyPercent: 100,
    revenueVnd: 61200000,
    status: 'sold_out',
  },
  {
    id: 'st-4',
    title: 'LẬT MẶT 8: VÒNG TAY NẮNG',
    cinema: 'CineVN Quận 7 - Crescent Mall',
    room: 'Phòng 04',
    format: '2D',
    startsAt: '2026-12-20T14:45:00Z',
    occupancyPercent: 67,
    revenueVnd: 19800000,
    status: 'on_sale',
  },
  {
    id: 'st-5',
    title: 'AVATAR: LỬA VÀ TRO TÀN',
    cinema: 'CineVN Quận 7 - Crescent Mall',
    room: 'Phòng 02',
    format: '3D',
    startsAt: '2026-12-20T15:30:00Z',
    occupancyPercent: 78,
    revenueVnd: 34500000,
    status: 'on_sale',
  },
  {
    id: 'st-6',
    title: 'THÁM TỬ KIÊN: KỲ ÁN KHÔNG ĐẦU',
    cinema: 'CineVN Thủ Đức - Gigamall',
    room: 'Phòng 05',
    format: '2D',
    startsAt: '2026-12-20T16:00:00Z',
    occupancyPercent: 45,
    revenueVnd: 12150000,
    status: 'scheduled',
  },
  {
    id: 'st-7',
    title: 'DUNE: HÀNH TINH CÁT 2',
    cinema: 'CineVN Quận 7 - Crescent Mall',
    room: 'Phòng 01',
    format: 'IMAX',
    startsAt: '2026-12-20T16:45:00Z',
    occupancyPercent: 95,
    revenueVnd: 52300000,
    status: 'on_sale',
  },
  {
    id: 'st-8',
    title: 'KUNG FU PANDA 4',
    cinema: 'CineVN Tân Bình - Hoàng Văn Thụ',
    room: 'Phòng 03',
    format: '3D',
    startsAt: '2026-12-20T11:30:00Z',
    occupancyPercent: 58,
    revenueVnd: 16200000,
    status: 'on_sale',
  },
  {
    id: 'st-9',
    title: 'ĐÀO, PHỞ VÀ PIANO',
    cinema: 'CineVN Quận 1 - Vincom Đồng Khởi',
    room: 'Phòng 06',
    format: '2D',
    startsAt: '2026-12-20T17:15:00Z',
    occupancyPercent: 32,
    revenueVnd: 8900000,
    status: 'scheduled',
  },
  {
    id: 'st-10',
    title: 'AVATAR: LỬA VÀ TRO TÀN',
    cinema: 'CineVN Quận 1 - Vincom Đồng Khởi',
    room: 'Phòng 02',
    format: 'IMAX',
    startsAt: '2026-12-20T18:00:00Z',
    occupancyPercent: 100,
    revenueVnd: 63500000,
    status: 'sold_out',
  },
  {
    id: 'st-11',
    title: 'MAI (T18)',
    cinema: 'CineVN Tân Bình - Hoàng Văn Thụ',
    room: 'Phòng 04',
    format: '2D',
    startsAt: '2026-12-20T18:30:00Z',
    occupancyPercent: 71,
    revenueVnd: 22400000,
    status: 'on_sale',
  },
  {
    id: 'st-12',
    title: 'INTERSTELLAR (RE-RELEASE)',
    cinema: 'CineVN Thủ Đức - Gigamall',
    room: 'Phòng 01',
    format: '3D',
    startsAt: '2026-12-20T19:00:00Z',
    occupancyPercent: 25,
    revenueVnd: 9400000,
    status: 'scheduled',
  },
];

const SHOWTIME_SORTABLE_COLUMNS = ['title', 'startsAt', 'occupancyPercent', 'revenueVnd'];
const SHOWTIME_PAGE_SIZE_OPTIONS = [5, 10, 20];
const SHOWTIME_FILTER_DEFINITIONS = {
  format: { defaultValue: 'all', allowedValues: ['all', 'IMAX', '3D', '2D'] },
  status: { defaultValue: 'all', allowedValues: ['all', 'on_sale', 'scheduled', 'sold_out'] },
};

const STATUS_META = {
  on_sale: { label: 'Đang mở bán', variant: 'success' },
  scheduled: { label: 'Sắp mở bán', variant: 'warning' },
  sold_out: { label: 'Hết vé', variant: 'destructive' },
};

const FORMAT_OPTIONS = [
  { value: 'all', label: 'Tất cả định dạng' },
  { value: 'IMAX', label: 'IMAX' },
  { value: '3D', label: '3D' },
  { value: '2D', label: '2D' },
];

const STATUS_OPTIONS = [
  { value: 'all', label: 'Tất cả trạng thái' },
  { value: 'on_sale', label: 'Đang mở bán' },
  { value: 'scheduled', label: 'Sắp mở bán' },
  { value: 'sold_out', label: 'Hết vé' },
];

const SHOWTIME_COLUMNS = [
  {
    key: 'title',
    header: 'Phim & Rạp',
    sortable: true,
    render: (row) => (
      <div className="min-w-[13rem]">
        <p className="font-bold text-foreground">{row.title}</p>
        <p className="text-xs text-muted-foreground">
          {row.cinema} · {row.room}
        </p>
      </div>
    ),
  },
  {
    key: 'format',
    header: 'Định dạng',
    render: (row) => (
      <Badge variant="outline" className="font-mono">
        {row.format}
      </Badge>
    ),
  },
  {
    key: 'startsAt',
    header: 'Suất chiếu',
    sortable: true,
    render: (row) => (
      <div className="flex items-center gap-1.5 whitespace-nowrap">
        <Badge variant="outline" className="font-mono">
          {formatDate(row.startsAt)}
        </Badge>
        <Badge className="font-mono">{formatTime(row.startsAt)}</Badge>
      </div>
    ),
  },
  {
    key: 'occupancyPercent',
    header: 'Lấp đầy',
    sortable: true,
    align: 'right',
    render: (row) => <span className="font-mono font-semibold">{formatPercent(row.occupancyPercent, 0)}</span>,
  },
  {
    key: 'revenueVnd',
    header: 'Doanh thu',
    sortable: true,
    align: 'right',
    render: (row) => (
      <span className="font-mono font-semibold whitespace-nowrap">{formatCurrency(row.revenueVnd)}</span>
    ),
  },
  {
    key: 'status',
    header: 'Trạng thái',
    align: 'center',
    render: (row) => {
      const meta = STATUS_META[row.status] ?? { label: row.status, variant: 'secondary' };
      return (
        <Badge variant={meta.variant} className="whitespace-nowrap">
          {meta.label}
        </Badge>
      );
    },
  },
];

function applyShowtimeQuery(items, state) {
  const normalizedQuery = state.search.toLowerCase();

  const filtered = items.filter((item) => {
    if (state.filters.format !== 'all' && item.format !== state.filters.format) {
      return false;
    }
    if (state.filters.status !== 'all' && item.status !== state.filters.status) {
      return false;
    }
    if (normalizedQuery) {
      const haystack = `${item.title} ${item.cinema} ${item.room}`.toLowerCase();
      if (!haystack.includes(normalizedQuery)) {
        return false;
      }
    }
    return true;
  });

  if (state.sort.key && state.sort.direction) {
    const multiplier = state.sort.direction === SORT_DIRECTIONS.ASC ? 1 : -1;
    filtered.sort((a, b) => {
      const left = a[state.sort.key];
      const right = b[state.sort.key];
      if (typeof left === 'number' && typeof right === 'number') {
        return (left - right) * multiplier;
      }
      return String(left).localeCompare(String(right), 'vi') * multiplier;
    });
  }

  const totalItems = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / state.pageSize));
  const safePage = Math.min(state.page, totalPages);
  const start = (safePage - 1) * state.pageSize;

  return {
    rows: filtered.slice(start, start + state.pageSize),
    totalItems,
    page: safePage,
  };
}

export function AdminDashboardPage() {
  const { state, hasActiveFilters, setPage, setPageSize, setSort, setSearch, setFilter, resetFilters } =
    useDataTableUrlState({
      defaultPageSize: 5,
      pageSizeOptions: SHOWTIME_PAGE_SIZE_OPTIONS,
      sortableColumns: SHOWTIME_SORTABLE_COLUMNS,
      filterDefinitions: SHOWTIME_FILTER_DEFINITIONS,
    });

  const { rows, totalItems, page } = useMemo(() => applyShowtimeQuery(UPCOMING_SHOWTIMES, state), [state]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">Bảng điều khiển</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Thống kê doanh thu, số vé bán &amp; tỉ lệ lấp đầy phòng chiếu (VND · Asia/Ho_Chi_Minh)
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {ADMIN_KPIS.map((kpi) => (
          <Card key={kpi.id}>
            <CardHeader className="pb-2">
              <CardDescription className="text-xs font-semibold">{kpi.label}</CardDescription>
              <CardTitle className="font-sans text-xl font-black tabular-nums whitespace-nowrap tracking-tight xl:text-[1.35rem]">
                {kpi.value}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className={`text-xs font-semibold ${kpi.tone}`}>{kpi.note}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <RevenueTrendChart data={ANALYTICS_REVENUE} />
        <SeatOccupancyChart data={ANALYTICS_OCCUPANCY} />
      </div>

      <section aria-labelledby="upcoming-showtimes-heading" className="space-y-3">
        <div>
          <h2 id="upcoming-showtimes-heading" className="text-lg font-bold tracking-tight text-foreground">
            Lịch chiếu trong ngày
          </h2>
          <p className="text-xs text-muted-foreground">
            Dữ liệu chuẩn hóa theo múi giờ Asia/Ho_Chi_Minh và đơn vị tiền tệ VND, đồng bộ bộ lọc và phân trang qua URL.
          </p>
        </div>

        <DataTable
          caption="Danh sách lịch chiếu trong ngày"
          columns={SHOWTIME_COLUMNS}
          data={rows}
          sort={state.sort}
          sortableColumns={SHOWTIME_SORTABLE_COLUMNS}
          onSortChange={setSort}
          search={{
            value: state.search,
            onChange: setSearch,
            placeholder: 'Tìm phim, rạp hoặc phòng...',
            label: 'Tìm kiếm lịch chiếu',
          }}
          filters={[
            {
              key: 'format',
              label: 'Lọc theo định dạng',
              value: state.filters.format,
              options: FORMAT_OPTIONS,
              onChange: (value) => setFilter('format', value),
            },
            {
              key: 'status',
              label: 'Lọc theo trạng thái',
              value: state.filters.status,
              options: STATUS_OPTIONS,
              onChange: (value) => setFilter('status', value),
            },
          ]}
          hasActiveFilters={hasActiveFilters}
          onResetFilters={resetFilters}
          pagination={{
            page,
            pageSize: state.pageSize,
            totalItems,
            pageSizeOptions: SHOWTIME_PAGE_SIZE_OPTIONS,
            onPageChange: setPage,
            onPageSizeChange: setPageSize,
          }}
        />
      </section>
    </div>
  );
}
