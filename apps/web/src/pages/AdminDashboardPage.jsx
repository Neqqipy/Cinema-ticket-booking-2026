import { AnalyticsDashboardView } from '@/features/analytics/AnalyticsDashboardView';

export function AdminDashboardPage() {
  return (
    <AnalyticsDashboardView
      heading="Bảng điều khiển"
      subtitle="Thống kê doanh thu, số vé bán & tỉ lệ lấp đầy toàn hệ thống (VND · Asia/Ho_Chi_Minh)"
      allowCinemaFilter
    />
  );
}
