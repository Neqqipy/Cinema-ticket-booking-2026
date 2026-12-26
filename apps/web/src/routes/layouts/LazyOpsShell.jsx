import { lazy, Suspense } from 'react';
import { RouteSkeleton } from '@/pages/RouteSkeleton';

const OpsShellModule = lazy(() => import('@/routes/layouts/OpsShell').then((mod) => ({ default: mod.OpsShell })));

/**
 * Tách lười giao diện khu vực vận hành (Staff / Manager / Admin) khỏi gói tải ban đầu
 * của khách hàng ở trang chủ `/` bằng `React.lazy` + `Suspense`.
 */
export function LazyOpsShell() {
  return (
    <Suspense fallback={<RouteSkeleton />}>
      <OpsShellModule />
    </Suspense>
  );
}
