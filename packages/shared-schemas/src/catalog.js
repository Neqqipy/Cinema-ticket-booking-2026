import { z } from './openapi.js';
import { PaginationMetaSchema, PaginationQuerySchema } from './common.js';

export const CATALOG_SLUG_REGEX = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const MOVIE_AGE_RATINGS = Object.freeze(['P', 'K', 'T13', 'T16', 'T18']);
export const MOVIE_STATUSES = Object.freeze(['coming_soon', 'now_showing', 'ended']);
export const MOVIE_SEARCH_FORMATS = Object.freeze(['2D', '3D', 'IMAX']);
export const SEARCH_TIME_SLOTS = Object.freeze(['morning', 'afternoon', 'evening', 'late']);

export const GENRE_SORT_FIELDS = Object.freeze(['name', '-name', 'createdAt', '-createdAt']);
export const MOVIE_SORT_FIELDS = Object.freeze([
  'title',
  '-title',
  'releaseDate',
  '-releaseDate',
  'durationMinutes',
  '-durationMinutes',
  'createdAt',
  '-createdAt',
]);

const safeMediaUrlSchema = z
  .string()
  .trim()
  .min(1, 'Đường dẫn URL không được để trống')
  .max(1000, 'Đường dẫn URL tối đa 1000 ký tự')
  .refine(
    (val) => {
      if (val.startsWith('/')) return !val.startsWith('//') && !val.startsWith('/\\') && val.length > 1;
      try {
        const parsed = new URL(val);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
      } catch {
        return false;
      }
    },
    { message: 'URL chỉ chấp nhận http(s):// hợp lệ hoặc đường dẫn nội bộ bắt đầu bằng /' },
  );

export const CatalogIdParamSchema = z
  .object({
    id: z.uuid('ID không đúng định dạng UUID').openapi({
      example: '55555555-5555-4555-8555-555555555501',
      description: 'Định danh UUID của tài nguyên',
    }),
  })
  .openapi('CatalogIdParam');

export const MovieLookupParamSchema = z
  .object({
    id: z.string().trim().min(1, 'Mã hoặc slug phim không được rỗng').max(220).openapi({
      example: '55555555-5555-4555-8555-555555555501',
      description: 'Định danh UUID hoặc slug của phim',
    }),
  })
  .openapi('MovieLookupParam');

export const GenreSchema = z
  .object({
    id: z.uuid().openapi({ example: '44444444-4444-4444-8444-444444444401' }),
    name: z.string().min(1).max(100).openapi({ example: 'Hành động' }),
    slug: z.string().regex(CATALOG_SLUG_REGEX).max(100).openapi({ example: 'hanh-dong' }),
    createdAt: z.iso.datetime().openapi({ example: '2026-12-20T10:00:00.000Z' }),
    updatedAt: z.iso.datetime().openapi({ example: '2026-12-20T10:00:00.000Z' }),
  })
  .openapi('Genre');

export const CreateGenreBodySchema = z
  .object({
    name: z.string().trim().min(2, 'Tên thể loại tối thiểu 2 ký tự').max(100, 'Tên thể loại tối đa 100 ký tự').openapi({
      example: 'Hành động',
    }),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .min(2, 'Slug tối thiểu 2 ký tự')
      .max(100, 'Slug tối đa 100 ký tự')
      .regex(CATALOG_SLUG_REGEX, 'Slug chỉ gồm chữ thường, chữ số và dấu gạch ngang')
      .openapi({ example: 'hanh-dong' }),
  })
  .openapi('CreateGenreBody');

export const UpdateGenreBodySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Tên thể loại tối thiểu 2 ký tự')
      .max(100, 'Tên thể loại tối đa 100 ký tự')
      .optional(),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .min(2, 'Slug tối thiểu 2 ký tự')
      .max(100, 'Slug tối đa 100 ký tự')
      .regex(CATALOG_SLUG_REGEX, 'Slug chỉ gồm chữ thường, chữ số và dấu gạch ngang')
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Cần cung cấp ít nhất một trường để cập nhật thể loại',
  })
  .openapi('UpdateGenreBody');

export const ListGenresQuerySchema = PaginationQuerySchema.extend({
  q: z.string().trim().min(1).max(100).optional(),
  sort: z
    .enum(GENRE_SORT_FIELDS, {
      error: `Trường sắp xếp không hợp lệ. Chỉ chấp nhận: ${GENRE_SORT_FIELDS.join(', ')}`,
    })
    .default('name'),
}).openapi('ListGenresQuery');

export const GenreListResponseSchema = z
  .object({
    data: z.array(GenreSchema),
    meta: PaginationMetaSchema,
  })
  .openapi('GenreListResponse');

export const GenreSingleResponseSchema = z
  .object({
    data: GenreSchema,
  })
  .openapi('GenreSingleResponse');

export const MovieSchema = z
  .object({
    id: z.uuid().openapi({ example: '55555555-5555-4555-8555-555555555501' }),
    title: z.string().min(1).max(200).openapi({ example: 'Lật Mặt 8: Vòng Tay Nắng' }),
    slug: z.string().regex(CATALOG_SLUG_REGEX).max(220).openapi({ example: 'lat-mat-8-vong-tay-nang' }),
    description: z.string().openapi({ example: 'Bộ phim gia đình cảm động...' }),
    director: z.string().nullable().openapi({ example: 'Lý Hải' }),
    castMembers: z.string().nullable().openapi({ example: 'Đoàn Thế Vinh, Hồng Thu' }),
    durationMinutes: z.number().int().min(1).max(600).openapi({ example: 135 }),
    releaseDate: z.iso.date().nullable().openapi({ example: '2026-12-18' }),
    ageRating: z.enum(MOVIE_AGE_RATINGS).openapi({ example: 'T13' }),
    language: z.string().openapi({ example: 'Tiếng Việt' }),
    posterUrl: z.string().nullable().openapi({ example: '/images/posters/lat-mat-8.jpg' }),
    bannerUrl: z.string().nullable().openapi({ example: null }),
    trailerUrl: z.string().nullable().openapi({ example: null }),
    status: z.enum(MOVIE_STATUSES).openapi({ example: 'now_showing' }),
    genres: z.array(GenreSchema).default([]),
    createdAt: z.iso.datetime().openapi({ example: '2026-12-20T10:00:00.000Z' }),
    updatedAt: z.iso.datetime().openapi({ example: '2026-12-20T10:00:00.000Z' }),
  })
  .openapi('Movie');

export const CreateMovieBodySchema = z
  .object({
    title: z.string().trim().min(1, 'Tên phim không được rỗng').max(200, 'Tên phim tối đa 200 ký tự').openapi({
      example: 'Lật Mặt 8: Vòng Tay Nắng',
    }),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .min(2, 'Slug tối thiểu 2 ký tự')
      .max(220, 'Slug tối đa 220 ký tự')
      .regex(CATALOG_SLUG_REGEX, 'Slug chỉ gồm chữ thường, chữ số và dấu gạch ngang')
      .openapi({ example: 'lat-mat-8-vong-tay-nang' }),
    description: z.string().trim().max(5000).default(''),
    director: z.string().trim().max(150).nullable().optional(),
    castMembers: z.string().trim().max(2000).nullable().optional(),
    durationMinutes: z
      .number()
      .int('Thời lượng phải là số nguyên')
      .min(1, 'Thời lượng phải lớn hơn 0')
      .max(600, 'Thời lượng tối đa 600 phút')
      .openapi({ example: 135 }),
    releaseDate: z.iso.date('Ngày phát hành phải là ngày lịch hợp lệ định dạng YYYY-MM-DD').nullable().optional(),
    ageRating: z.enum(MOVIE_AGE_RATINGS).default('P'),
    language: z.string().trim().min(1).max(100).default('Tiếng Việt'),
    posterUrl: safeMediaUrlSchema.nullable().optional(),
    bannerUrl: safeMediaUrlSchema.nullable().optional(),
    trailerUrl: safeMediaUrlSchema.nullable().optional(),
    status: z.enum(MOVIE_STATUSES).default('coming_soon'),
    genreIds: z
      .array(z.uuid('genreId không đúng định dạng UUID'))
      .max(20, 'Tối đa 20 thể loại cho một phim')
      .default([]),
  })
  .openapi('CreateMovieBody');

/**
 * Schema cập nhật phim (PATCH): khai báo từng trường `.optional()` trực tiếp không dùng `.default()`,
 * tránh lỗi Zod 4 `.partial()` tự chèn giá trị mặc định ghi đè dữ liệu hoặc xóa trắng `movie_genres`.
 */
export const UpdateMovieBodySchema = z
  .object({
    title: z.string().trim().min(1, 'Tên phim không được rỗng').max(200, 'Tên phim tối đa 200 ký tự').optional(),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .min(2, 'Slug tối thiểu 2 ký tự')
      .max(220, 'Slug tối đa 220 ký tự')
      .regex(CATALOG_SLUG_REGEX, 'Slug chỉ gồm chữ thường, chữ số và dấu gạch ngang')
      .optional(),
    description: z.string().trim().max(5000).optional(),
    director: z.string().trim().max(150).nullable().optional(),
    castMembers: z.string().trim().max(2000).nullable().optional(),
    durationMinutes: z
      .number()
      .int('Thời lượng phải là số nguyên')
      .min(1, 'Thời lượng phải lớn hơn 0')
      .max(600, 'Thời lượng tối đa 600 phút')
      .optional(),
    releaseDate: z.iso.date('Ngày phát hành phải là ngày lịch hợp lệ định dạng YYYY-MM-DD').nullable().optional(),
    ageRating: z.enum(MOVIE_AGE_RATINGS).optional(),
    language: z.string().trim().min(1).max(100).optional(),
    posterUrl: safeMediaUrlSchema.nullable().optional(),
    bannerUrl: safeMediaUrlSchema.nullable().optional(),
    trailerUrl: safeMediaUrlSchema.nullable().optional(),
    status: z.enum(MOVIE_STATUSES).optional(),
    genreIds: z
      .array(z.uuid('genreId không đúng định dạng UUID'))
      .max(20, 'Tối đa 20 thể loại cho một phim')
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Cần cung cấp ít nhất một trường để cập nhật phim',
  })
  .openapi('UpdateMovieBody');

export const ListMoviesQuerySchema = PaginationQuerySchema.extend({
  status: z.enum(MOVIE_STATUSES).optional(),
  genreId: z.uuid('genreId không đúng định dạng UUID').optional(),
  genreSlug: z.string().trim().toLowerCase().regex(CATALOG_SLUG_REGEX).optional(),
  ageRating: z.enum(MOVIE_AGE_RATINGS).optional(),
  q: z.string().trim().min(1).max(150).optional(),
  sort: z
    .enum(MOVIE_SORT_FIELDS, {
      error: `Trường sắp xếp không hợp lệ. Chỉ chấp nhận: ${MOVIE_SORT_FIELDS.join(', ')}`,
    })
    .default('-releaseDate'),
}).openapi('ListMoviesQuery');

export const AutocompleteMoviesQuerySchema = z
  .object({
    q: z.string().trim().min(1, 'Từ khóa tìm kiếm không được rỗng').max(150).openapi({
      example: 'Lật',
      description: 'Từ khóa gợi ý tên phim',
    }),
    limit: z.coerce.number().int().min(1).max(20).default(8).openapi({
      example: 8,
      description: 'Số gợi ý tối đa (1-20)',
    }),
  })
  .openapi('AutocompleteMoviesQuery');

export const MovieSearchQuerySchema = PaginationQuerySchema.extend({
  q: z.string().trim().min(1).max(150).optional(),
  genreId: z.uuid('genreId không đúng định dạng UUID').optional(),
  status: z.enum(MOVIE_STATUSES).optional(),
  cinemaId: z.uuid('cinemaId không đúng định dạng UUID').optional(),
  date: z.iso.date('Ngày chiếu phải là ngày lịch hợp lệ định dạng YYYY-MM-DD (múi giờ Asia/Ho_Chi_Minh)').optional(),
  format: z.enum(MOVIE_SEARCH_FORMATS).optional(),
  timeSlot: z.enum(SEARCH_TIME_SLOTS).optional(),
  sort: z
    .enum(MOVIE_SORT_FIELDS, {
      error: `Trường sắp xếp không hợp lệ. Chỉ chấp nhận: ${MOVIE_SORT_FIELDS.join(', ')}`,
    })
    .default('-releaseDate'),
}).openapi('MovieSearchQuery');

export const MovieAutocompleteItemSchema = z
  .object({
    id: z.uuid(),
    title: z.string(),
    slug: z.string(),
    posterUrl: z.string().nullable(),
    ageRating: z.enum(MOVIE_AGE_RATINGS),
    status: z.enum(MOVIE_STATUSES),
    durationMinutes: z.number().int(),
  })
  .openapi('MovieAutocompleteItem');

export const MovieAutocompleteResponseSchema = z
  .object({
    data: z.array(MovieAutocompleteItemSchema),
  })
  .openapi('MovieAutocompleteResponse');

export const MovieListResponseSchema = z
  .object({
    data: z.array(MovieSchema),
    meta: PaginationMetaSchema.extend({
      timezone: z.string().optional(),
      showtimeFilterApplied: z.boolean().optional(),
    }),
  })
  .openapi('MovieListResponse');

export const MovieSingleResponseSchema = z
  .object({
    data: MovieSchema,
  })
  .openapi('MovieSingleResponse');
