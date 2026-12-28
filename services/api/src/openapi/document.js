import { OpenApiGeneratorV31 } from '@cinema/shared-schemas';
import { openApiRegistry } from './registry.js';
import '../modules/auth/auth.openapi.js';

/**
 * Sinh đặc tả OpenAPI 3.1.0 tự động từ các schema Zod đã đăng ký trong `openApiRegistry`.
 * Chạy hoàn toàn trong bộ nhớ (không cần file YAML viết tay tách rời mã nguồn).
 */
export function generateOpenApiDocument() {
  const generator = new OpenApiGeneratorV31(openApiRegistry.definitions);

  return generator.generateDocument({
    openapi: '3.1.0',
    info: {
      title: 'Cinema Ticket Booking — Core API',
      version: '0.1.0',
      description:
        'Đặc tả OpenAPI 3.1 cho dịch vụ Core API (`services/api`) được sinh tự động từ schema Zod 4. Các endpoint nghiệp vụ dùng tiền tố `/api/v1/<tài-nguyên-số-nhiều>`.',
      license: {
        name: 'MIT',
        identifier: 'MIT',
      },
    },
    servers: [
      {
        url: '/',
        description: 'Máy chủ hiện tại (same-origin)',
      },
    ],
    security: [{ bearerAuth: [] }],
    tags: [
      {
        name: 'System',
        description: 'Kiểm tra tình trạng và vận hành dịch vụ',
      },
      {
        name: 'Auth',
        description: 'Đăng ký, xác thực email, đăng nhập JWT và xoay vòng refresh token',
      },
      {
        name: 'Auditoriums & Seats',
        description: 'Quản lý phòng chiếu và cấu hình ma trận sơ đồ ghế',
      },
      {
        name: 'Cinemas',
        description: 'Quản lý danh mục cụm rạp chiếu phim',
      },
      {
        name: 'Admin Users',
        description: 'Quản lý tài khoản người dùng dành cho quản trị viên',
      },
      {
        name: 'Genres',
        description: 'Quản lý danh mục thể loại phim',
      },
      {
        name: 'Movies',
        description: 'Quản lý phim, gợi ý autocomplete và tìm kiếm đa tiêu chí',
      },
      {
        name: 'Pricing Rules',
        description: 'Quản lý bảng giá vé theo định dạng phòng chiếu, loại ghế, loại ngày và khung giờ',
      },
      {
        name: 'Concessions',
        description: 'Quản lý danh mục combo bắp nước',
      },
      {
        name: 'Showtimes',
        description: 'Quản lý lịch suất chiếu và kiểm tra trùng giờ phòng chiếu',
      },
      {
        name: 'Seat Holds',
        description: 'Truy vấn trạng thái sơ đồ ghế trực tiếp và giữ ghế tạm thời theo TTL',
      },
      {
        name: 'Bookings',
        description: 'Tạo đơn đặt vé cho Khách hàng đăng nhập và Khách vãng lai (Guest Checkout)',
      },
      {
        name: 'Staff Check-in',
        description:
          'Soát vé vào rạp bằng mã QR đã ký HMAC hoặc mã đặt chỗ nhập tay và danh sách khán giả theo suất chiếu',
      },
      {
        name: 'Analytics',
        description: 'Thống kê doanh thu, số vé bán và tỉ lệ lấp đầy ghế theo phim, cụm rạp và thời gian',
      },
      {
        name: 'Assistant',
        description: 'Trợ lý ảo tư vấn phim, suất chiếu, giá vé và chính sách đặt/hủy vé',
      },
      {
        name: 'Webhooks',
        description: 'Tiếp nhận webhook liên dịch vụ ký HMAC-SHA256 chống phát lại',
      },
    ],
  });
}
