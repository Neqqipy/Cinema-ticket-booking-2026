import { PaginationMetaSchema, PaginationQuerySchema } from './common.js';
import { z } from './openapi.js';

/** Định dạng chiếu hợp lệ (khớp `ck_showtimes_format` và `ck_auditoriums_format`). */
export const SHOWTIME_FORMATS = ['2D', '3D', 'IMAX'];

/** Vòng đời trạng thái suất chiếu (khớp `ck_showtimes_status`). */
export const SHOWTIME_STATUSES = ['draft', 'on_sale', 'started', 'completed', 'cancelled'];

/** Danh sách cột cho phép sắp xếp (whitelist chống SQL Injection). */
export const SHOWTIME_SORT_FIELDS = ['startsAt', 'endsAt', 'createdAt', 'status'];

/** Chiều sắp xếp hợp lệ. */
export const SHOWTIME_SORT_DIRECTIONS = ['asc', 'desc'];

const uuidField = (label) =>
  z.uuid({ error: `${label} phải là UUID hợp lệ` }).openapi({
    example: '550e8400-e29b-41d4-a716-446655440000',
    description: `Mã UUID của ${label.toLowerCase()}`,
  });

const isoDateTimeField = (label, example = '2026-12-22T12:00:00.000Z') =>
  z.iso
    .datetime({
      offset: true,
      error: `${label} phải đúng chuẩn ISO 8601 kèm múi giờ (ví dụ 2026-12-22T12:00:00Z)`,
    })
    .openapi({
      example,
      description: `${label} theo chuẩn ISO 8601 có múi giờ (lưu UTC timestamptz)`,
    });

export const showtimeFormatSchema = z
  .enum(SHOWTIME_FORMATS, {
    error: `Định dạng chiếu chỉ nhận một trong: ${SHOWTIME_FORMATS.join(', ')}`,
  })
  .openapi({ example: '2D', description: 'Định dạng chiếu của suất chiếu' });

export const showtimeStatusSchema = z
  .enum(SHOWTIME_STATUSES, {
    error: `Trạng thái suất chiếu chỉ nhận một trong: ${SHOWTIME_STATUSES.join(', ')}`,
  })
  .openapi({ example: 'draft', description: 'Trạng thái vận hành của suất chiếu' });

export const showtimeIdParamsSchema = z
  .object({
    id: uuidField('Mã suất chiếu'),
  })
  .openapi('ShowtimeIdParams');

export const createShowtimeBodySchema = z
  .object({
    movieId: uuidField('Phim'),
    auditoriumId: uuidField('Phòng chiếu'),
    cinemaId: uuidField('Cụm rạp').optional(),
    startsAt: isoDateTimeField('Thời gian bắt đầu'),
    format: showtimeFormatSchema.optional(),
  })
  .openapi('CreateShowtimeRequest');

export const updateShowtimeBodySchema = z
  .object({
    movieId: uuidField('Phim').optional(),
    auditoriumId: uuidField('Phòng chiếu').optional(),
    cinemaId: uuidField('Cụm rạp').optional(),
    startsAt: isoDateTimeField('Thời gian bắt đầu').optional(),
    format: showtimeFormatSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Cần cung cấp ít nhất một trường để cập nhật suất chiếu',
  })
  .openapi('UpdateShowtimeRequest');

export const listShowtimesQuerySchema = PaginationQuerySchema.extend({
  cinemaId: uuidField('Cụm rạp').optional(),
  movieId: uuidField('Phim').optional(),
  auditoriumId: uuidField('Phòng chiếu').optional(),
  status: showtimeStatusSchema.optional(),
  format: showtimeFormatSchema.optional(),
  from: isoDateTimeField('Mốc thời gian bắt đầu lọc', '2026-12-22T00:00:00.000Z').optional(),
  to: isoDateTimeField('Mốc thời gian kết thúc lọc', '2026-12-22T23:59:59.000Z').optional(),
  sortBy: z
    .enum(SHOWTIME_SORT_FIELDS, {
      error: `Trường sắp xếp chỉ nhận một trong: ${SHOWTIME_SORT_FIELDS.join(', ')}`,
    })
    .default('startsAt')
    .openapi({ example: 'startsAt', description: 'Cột sắp xếp theo whitelist' }),
  sortDir: z
    .enum(SHOWTIME_SORT_DIRECTIONS, {
      error: `Chiều sắp xếp chỉ nhận một trong: ${SHOWTIME_SORT_DIRECTIONS.join(', ')}`,
    })
    .default('asc')
    .openapi({ example: 'asc', description: 'Chiều sắp xếp tăng dần (asc) hoặc giảm dần (desc)' }),
})
  .refine((query) => !query.from || !query.to || Date.parse(query.from) <= Date.parse(query.to), {
    path: ['to'],
    message: 'Mốc thời gian kết thúc (to) phải lớn hơn hoặc bằng mốc bắt đầu (from)',
  })
  .openapi('ListShowtimesQuery');

export const ShowtimeDtoSchema = z
  .object({
    id: uuidField('Suất chiếu'),
    movieId: uuidField('Phim'),
    auditoriumId: uuidField('Phòng chiếu'),
    cinemaId: uuidField('Cụm rạp'),
    startsAt: isoDateTimeField('Thời gian bắt đầu', '2026-12-22T12:00:00.000Z'),
    endsAt: isoDateTimeField('Thời gian kết thúc (đã gồm dọn phòng)', '2026-12-22T14:05:00.000Z'),
    format: showtimeFormatSchema,
    status: showtimeStatusSchema,
    createdAt: isoDateTimeField('Thời điểm tạo', '2026-12-20T10:00:00.000Z'),
    updatedAt: isoDateTimeField('Thời điểm cập nhật gần nhất', '2026-12-20T10:00:00.000Z'),
  })
  .openapi('Showtime');

export const ShowtimeDetailResponseSchema = z
  .object({
    data: ShowtimeDtoSchema,
  })
  .openapi('ShowtimeDetailResponse');

export const ShowtimeListResponseSchema = z
  .object({
    data: z.array(ShowtimeDtoSchema),
    meta: PaginationMetaSchema,
  })
  .openapi('ShowtimeListResponse');
