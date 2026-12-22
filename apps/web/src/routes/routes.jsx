import { createLoginAction, createLoginLoader } from '@/features/auth/login-route';
import { AREA_ROLES } from '@/features/auth/roles';
import { movieFiltersLoader } from '@/features/catalog/movie-filters';
import { RouteErrorBoundary } from '@/pages/RouteErrorBoundary';
import { RouteSkeleton } from '@/pages/RouteSkeleton';
import { redirectTo, requireRoles } from '@/routes/guards';
import { OpsShell } from '@/routes/layouts/OpsShell';
import { PublicShell } from '@/routes/layouts/PublicShell';
import { RootLayout } from '@/routes/layouts/RootLayout';
import { PATHS } from '@/routes/paths';
import { ProtectedRoute } from '@/routes/ProtectedRoute';

function lazyComponent(importer, exportName) {
  return async () => {
    const mod = await importer();
    return { Component: mod[exportName] };
  };
}

function lazyPlaceholder(props) {
  return async () => {
    const { AreaPlaceholderPage } = await import('@/pages/AreaPlaceholderPage');
    return {
      Component: function PlaceholderRoute() {
        return <AreaPlaceholderPage {...props} />;
      },
    };
  };
}

function createProtectedArea({ path, allowedRoles, authStore, defaultChildPath, notFoundRoute, children }) {
  const areaChildren = [{ index: true, loader: redirectTo(defaultChildPath), element: null }, ...children];
  if (notFoundRoute) {
    areaChildren.push(notFoundRoute);
  }
  return {
    path,
    middleware: [requireRoles(authStore, allowedRoles)],
    element: <ProtectedRoute allowedRoles={allowedRoles} />,
    children: areaChildren,
  };
}

export function createAppRoutes(authStore) {
  return [
    {
      id: 'root',
      Component: RootLayout,
      ErrorBoundary: RouteErrorBoundary,
      HydrateFallback: RouteSkeleton,
      children: [
        {
          Component: PublicShell,
          children: [
            {
              index: true,
              loader: movieFiltersLoader,
              lazy: lazyComponent(() => import('@/pages/HomePage'), 'HomePage'),
            },
            {
              path: 'showtimes',
              lazy: lazyPlaceholder({
                areaLabel: 'Công khai · Khách',
                title: 'Lịch chiếu theo rạp và ngày',
                description:
                  'Tra cứu suất chiếu đang mở bán theo cụm rạp, ngày chiếu, định dạng 2D/3D/IMAX và khung giờ.',
                allowedSummary: 'Mọi người dùng (Khách vãng lai và tài khoản đã đăng nhập).',
              }),
            },
            {
              path: 'showtimes/:showtimeId/seats',
              lazy: lazyComponent(() => import('@/pages/SeatSelectionPage'), 'SeatSelectionPage'),
            },
            {
              path: 'booking-lookup',
              lazy: lazyPlaceholder({
                areaLabel: 'Công khai · Khách',
                title: 'Tra cứu và hủy vé theo mã đặt chỗ',
                description:
                  'Cho phép khách vãng lai (Guest Checkout) kiểm tra thông tin vé điện tử QR hoặc yêu cầu hủy vé.',
                allowedSummary: 'Mọi người dùng có mã đặt chỗ hợp lệ.',
              }),
            },
            {
              path: 'login',
              loader: createLoginLoader(authStore),
              action: createLoginAction(authStore),
              lazy: lazyComponent(() => import('@/pages/LoginPage'), 'LoginPage'),
            },
            {
              path: 'register',
              lazy: lazyPlaceholder({
                areaLabel: 'Xác thực tài khoản',
                title: 'Đăng ký tài khoản khách hàng',
                description: 'Tạo tài khoản mới và nhận liên kết xác thực email qua hệ thống thông báo.',
                allowedSummary: 'Khách vãng lai chưa đăng nhập.',
              }),
            },
            {
              path: 'verify-email',
              lazy: lazyPlaceholder({
                areaLabel: 'Xác thực tài khoản',
                title: 'Xác thực địa chỉ email',
                description: 'Hoàn tất kích hoạt tài khoản từ mã xác thực được gửi qua email.',
                allowedSummary: 'Người dùng có mã xác thực email.',
              }),
            },
            {
              path: 'forbidden',
              lazy: lazyComponent(() => import('@/pages/ForbiddenPage'), 'ForbiddenPage'),
            },
            createProtectedArea({
              path: 'account',
              allowedRoles: AREA_ROLES.account,
              authStore,
              defaultChildPath: PATHS.accountProfile,
              children: [
                {
                  path: 'profile',
                  lazy: lazyPlaceholder({
                    areaLabel: 'Khách hàng · Customer',
                    title: 'Hồ sơ cá nhân',
                    description: 'Cập nhật thông tin liên hệ để tự động điền sẵn khi đặt vé.',
                    allowedSummary: 'Khách hàng (customer).',
                  }),
                },
                {
                  path: 'bookings',
                  lazy: lazyPlaceholder({
                    areaLabel: 'Khách hàng · Customer',
                    title: 'Lịch sử đặt vé của tôi',
                    description: 'Xem các đơn đặt vé đã thanh toán, mã QR điện tử và trạng thái hủy vé.',
                    allowedSummary: 'Khách hàng (customer).',
                  }),
                },
              ],
            }),
            {
              path: '*',
              lazy: lazyComponent(() => import('@/pages/NotFoundPage'), 'NotFoundPage'),
            },
          ],
        },
        {
          middleware: [requireRoles(authStore, AREA_ROLES.ops)],
          element: (
            <ProtectedRoute allowedRoles={AREA_ROLES.ops}>
              <OpsShell />
            </ProtectedRoute>
          ),
          children: [
            createProtectedArea({
              path: 'staff',
              allowedRoles: AREA_ROLES.staff,
              authStore,
              defaultChildPath: PATHS.staffCheckIn,
              notFoundRoute: {
                path: '*',
                handle: { title: 'Không tìm thấy trang' },
                lazy: lazyComponent(() => import('@/pages/NotFoundPage'), 'NotFoundPage'),
              },
              children: [
                {
                  path: 'check-in',
                  handle: {
                    title: 'Soát vé QR (Staff)',
                    description: 'Quét mã QR hoặc nhập mã đặt chỗ để xác nhận check-in khán giả theo cụm rạp.',
                  },
                  lazy: lazyPlaceholder({
                    areaLabel: 'Nhân viên rạp · Staff',
                    title: 'Soát vé QR và danh sách khán giả',
                    description: 'Xác nhận vào rạp cho các suất chiếu thuộc cụm rạp được phân công.',
                    allowedSummary: 'Nhân viên rạp (staff), Quản lý rạp (manager), Quản trị viên (admin).',
                  }),
                },
              ],
            }),
            createProtectedArea({
              path: 'manager',
              allowedRoles: AREA_ROLES.manager,
              authStore,
              defaultChildPath: PATHS.managerShowtimes,
              notFoundRoute: {
                path: '*',
                handle: { title: 'Không tìm thấy trang' },
                lazy: lazyComponent(() => import('@/pages/NotFoundPage'), 'NotFoundPage'),
              },
              children: [
                {
                  path: 'showtimes',
                  handle: {
                    title: 'Quản lý suất chiếu',
                    description: 'Tạo lịch chiếu, gán phòng chiếu và chuyển trạng thái on_sale, started, completed.',
                  },
                  lazy: lazyPlaceholder({
                    areaLabel: 'Quản lý rạp · Manager',
                    title: 'Vận hành suất chiếu cụm rạp',
                    description: 'Lập lịch và điều phối trạng thái mở bán suất chiếu trong phạm vi cụm rạp phụ trách.',
                    allowedSummary: 'Quản lý rạp (manager), Quản trị viên (admin).',
                  }),
                },
                {
                  path: 'bookings',
                  handle: {
                    title: 'Đặt chỗ cụm rạp',
                    description: 'Theo dõi đơn đặt vé và tình trạng thanh toán của các suất chiếu tại cụm rạp.',
                  },
                  lazy: lazyPlaceholder({
                    areaLabel: 'Quản lý rạp · Manager',
                    title: 'Danh sách đặt chỗ cụm rạp',
                    description: 'Tra cứu đặt chỗ, trạng thái ghế và hỗ trợ xử lý tại quầy.',
                    allowedSummary: 'Quản lý rạp (manager), Quản trị viên (admin).',
                  }),
                },
                {
                  path: 'reports',
                  handle: {
                    title: 'Báo cáo cụm rạp',
                    description: 'Thống kê doanh thu, số vé bán và tỉ lệ lấp đầy phòng chiếu của cụm rạp.',
                  },
                  lazy: lazyPlaceholder({
                    areaLabel: 'Quản lý rạp · Manager',
                    title: 'Thống kê doanh thu và tỉ lệ lấp đầy',
                    description: 'Biểu đồ doanh thu theo phim, khung giờ và tỉ lệ ghế đã bán theo VND.',
                    allowedSummary: 'Quản lý rạp (manager), Quản trị viên (admin).',
                  }),
                },
              ],
            }),
            createProtectedArea({
              path: 'admin',
              allowedRoles: AREA_ROLES.admin,
              authStore,
              defaultChildPath: PATHS.adminDashboard,
              notFoundRoute: {
                path: '*',
                handle: { title: 'Không tìm thấy trang' },
                lazy: lazyComponent(() => import('@/pages/NotFoundPage'), 'NotFoundPage'),
              },
              children: [
                {
                  path: 'dashboard',
                  handle: {
                    title: 'Bảng điều khiển',
                    description: 'Thống kê doanh thu, số vé bán & tỉ lệ lấp đầy toàn hệ thống (VND · Asia/Ho_Chi_Minh)',
                  },
                  lazy: lazyComponent(() => import('@/pages/AdminDashboardPage'), 'AdminDashboardPage'),
                },
                {
                  path: 'cinemas',
                  handle: {
                    title: 'Cụm rạp & phòng chiếu',
                    description: 'Quản lý danh sách cụm rạp, phòng chiếu và cấu hình sơ đồ ghế.',
                  },
                  lazy: lazyPlaceholder({
                    areaLabel: 'Quản trị viên · Admin',
                    title: 'Quản lý cụm rạp và sơ đồ ghế',
                    description: 'Thiết lập cụm rạp, phòng chiếu 2D/3D/IMAX và phân loại ghế thường, VIP, ghế đôi.',
                    allowedSummary: 'Quản trị viên (admin).',
                  }),
                },
                {
                  path: 'movies',
                  handle: {
                    title: 'Phim & thể loại',
                    description: 'Quản lý danh mục phim, thể loại, thời lượng và nhãn phân loại độ tuổi.',
                  },
                  lazy: lazyPlaceholder({
                    areaLabel: 'Quản trị viên · Admin',
                    title: 'Quản lý danh mục phim và thể loại',
                    description: 'Thêm mới, cập nhật thông tin phim, poster và trạng thái phát hành.',
                    allowedSummary: 'Quản trị viên (admin).',
                  }),
                },
                {
                  path: 'pricing',
                  handle: {
                    title: 'Bảng giá & combo',
                    description: 'Cấu hình giá vé theo loại ghế, định dạng chiếu và danh mục bắp nước.',
                  },
                  lazy: lazyPlaceholder({
                    areaLabel: 'Quản trị viên · Admin',
                    title: 'Quản lý bảng giá vé và combo bắp nước',
                    description: 'Thiết lập mức giá VND theo khung giờ, ngày lễ và combo đi kèm.',
                    allowedSummary: 'Quản trị viên (admin).',
                  }),
                },
                {
                  path: 'users',
                  handle: {
                    title: 'Người dùng & phân quyền',
                    description: 'Quản lý tài khoản hệ thống, gán vai trò và phân công cụm rạp cho Staff/Manager.',
                  },
                  lazy: lazyPlaceholder({
                    areaLabel: 'Quản trị viên · Admin',
                    title: 'Quản lý người dùng và vai trò',
                    description: 'Phân quyền customer, staff, manager, admin và khóa/mở khóa tài khoản.',
                    allowedSummary: 'Quản trị viên (admin).',
                  }),
                },
              ],
            }),
          ],
        },
      ],
    },
  ];
}
