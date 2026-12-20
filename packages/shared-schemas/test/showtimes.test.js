import { describe, expect, it } from 'vitest';
import {
  OpenAPIRegistry,
  OpenApiGeneratorV31,
  ShowtimeDetailResponseSchema,
  ShowtimeDtoSchema,
  ShowtimeListResponseSchema,
  createShowtimeBodySchema,
  listShowtimesQuerySchema,
  showtimeIdParamsSchema,
  updateShowtimeBodySchema,
} from '../src/index.js';

const MOVIE_ID = '550e8400-e29b-41d4-a716-446655440001';
const AUDITORIUM_ID = '550e8400-e29b-41d4-a716-446655440002';
const CINEMA_ID = '550e8400-e29b-41d4-a716-446655440003';
const SHOWTIME_ID = '550e8400-e29b-41d4-a716-446655440004';

describe('@cinema/shared-schemas showtimes', () => {
  it('createShowtimeBodySchema chấp nhận payload hợp lệ (Z hoặc +07:00) và loại bỏ trường lạ', () => {
    const parsedUtc = createShowtimeBodySchema.parse({
      movieId: MOVIE_ID,
      auditoriumId: AUDITORIUM_ID,
      startsAt: '2026-12-22T12:00:00.000Z',
      status: 'on_sale',
      endsAt: '2026-12-22T15:00:00.000Z',
    });

    expect(parsedUtc).toEqual({
      movieId: MOVIE_ID,
      auditoriumId: AUDITORIUM_ID,
      startsAt: '2026-12-22T12:00:00.000Z',
    });

    const parsedOffset = createShowtimeBodySchema.parse({
      movieId: MOVIE_ID,
      auditoriumId: AUDITORIUM_ID,
      cinemaId: CINEMA_ID,
      startsAt: '2026-12-22T19:00:00+07:00',
      format: 'IMAX',
    });

    expect(parsedOffset.format).toBe('IMAX');
    expect(parsedOffset.cinemaId).toBe(CINEMA_ID);
  });

  it('createShowtimeBodySchema từ chối mốc thời gian thiếu múi giờ, UUID sai và định dạng sai', () => {
    const result = createShowtimeBodySchema.safeParse({
      movieId: 'khong-phai-uuid',
      auditoriumId: '123',
      startsAt: '2026-12-22T19:00:00',
      format: '4DX',
    });

    expect(result.success).toBe(false);
    const fields = result.error.issues.map((issue) => issue.path.join('.'));
    expect(fields).toEqual(expect.arrayContaining(['movieId', 'auditoriumId', 'startsAt', 'format']));
  });

  it('updateShowtimeBodySchema yêu cầu ít nhất một trường hợp lệ', () => {
    expect(updateShowtimeBodySchema.safeParse({}).success).toBe(false);
    expect(
      updateShowtimeBodySchema.parse({
        startsAt: '2026-12-22T14:00:00Z',
      }),
    ).toEqual({ startsAt: '2026-12-22T14:00:00Z' });
  });

  it('listShowtimesQuerySchema áp dụng mặc định, whitelist sortBy và chặn from > to hoặc pageSize > 100', () => {
    expect(listShowtimesQuerySchema.parse({})).toEqual({
      page: 1,
      pageSize: 20,
      sortBy: 'startsAt',
      sortDir: 'asc',
    });

    expect(
      listShowtimesQuerySchema.parse({
        page: '2',
        pageSize: '50',
        cinemaId: CINEMA_ID,
        status: 'on_sale',
        format: '2D',
        from: '2026-12-22T00:00:00Z',
        to: '2026-12-22T23:59:59Z',
        sortBy: 'createdAt',
        sortDir: 'desc',
      }),
    ).toMatchObject({
      page: 2,
      pageSize: 50,
      cinemaId: CINEMA_ID,
      status: 'on_sale',
      format: '2D',
      sortBy: 'createdAt',
      sortDir: 'desc',
    });

    expect(listShowtimesQuerySchema.safeParse({ pageSize: 101 }).success).toBe(false);
    expect(listShowtimesQuerySchema.safeParse({ sortBy: 'starts_at; DROP TABLE showtimes' }).success).toBe(false);
    expect(
      listShowtimesQuerySchema.safeParse({
        from: '2026-12-23T00:00:00Z',
        to: '2026-12-22T00:00:00Z',
      }).success,
    ).toBe(false);
  });

  it('showtimeIdParamsSchema và response schemas kiểm chứng đúng cấu trúc DTO và sinh OpenAPI 3.1', () => {
    expect(showtimeIdParamsSchema.parse({ id: SHOWTIME_ID })).toEqual({ id: SHOWTIME_ID });
    expect(showtimeIdParamsSchema.safeParse({ id: 'invalid' }).success).toBe(false);

    const dto = {
      id: SHOWTIME_ID,
      movieId: MOVIE_ID,
      auditoriumId: AUDITORIUM_ID,
      cinemaId: CINEMA_ID,
      startsAt: '2026-12-22T12:00:00.000Z',
      endsAt: '2026-12-22T14:05:00.000Z',
      format: '2D',
      status: 'draft',
      createdAt: '2026-12-20T10:00:00.000Z',
      updatedAt: '2026-12-20T10:00:00.000Z',
    };

    expect(ShowtimeDetailResponseSchema.parse({ data: dto }).data.id).toBe(SHOWTIME_ID);
    expect(
      ShowtimeListResponseSchema.parse({
        data: [dto],
        meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      }).data,
    ).toHaveLength(1);

    const registry = new OpenAPIRegistry();
    registry.register('Showtime', ShowtimeDtoSchema);
    const doc = new OpenApiGeneratorV31(registry.definitions).generateDocument({
      openapi: '3.1.0',
      info: { title: 'Test', version: '0.1.0' },
    });
    expect(doc.components?.schemas).toHaveProperty('Showtime');
  });
});
