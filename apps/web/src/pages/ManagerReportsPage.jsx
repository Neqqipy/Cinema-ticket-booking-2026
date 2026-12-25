import { AnalyticsDashboardView } from '@/features/analytics/AnalyticsDashboardView';

export function ManagerReportsPage() {
  return (
    <AnalyticsDashboardView
      heading="Thống kê doanh thu và tỉ lệ lấp đầy"
      subtitle="Báo cáo doanh thu, top phim bán chạy và tỉ lệ lấp đầy phòng chiếu theo ngày (VND · Asia/Ho_Chi_Minh)"
      allowCinemaFilter
    />
  );
}
