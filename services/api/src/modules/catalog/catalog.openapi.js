import {
  AutocompleteMoviesQuerySchema,
  CatalogIdParamSchema,
  CreateGenreBodySchema,
  CreateMovieBodySchema,
  ErrorResponseSchema,
  GenreListResponseSchema,
  GenreSingleResponseSchema,
  ListGenresQuerySchema,
  ListMoviesQuerySchema,
  MovieAutocompleteResponseSchema,
  MovieListResponseSchema,
  MovieLookupParamSchema,
  MovieSearchQuerySchema,
  MovieSingleResponseSchema,
  UpdateGenreBodySchema,
  UpdateMovieBodySchema,
} from '@cinema/shared-schemas';

const jsonContent = (schema) => ({ 'application/json': { schema } });

/**
 * Đăng ký đặc tả OpenAPI 3.1 cho Thể loại, Phim, Autocomplete và Tìm kiếm đa tiêu chí (Issue #16).
 *
 * @param {import('@cinema/shared-schemas').OpenAPIRegistry} registry
 */
export function registerCatalogOpenApi(registry) {
  registry.registerPath({
    method: 'get',
    path: '/api/v1/genres',
    operationId: 'listGenres',
    tags: ['Genres'],
    security: [],
    summary: 'Lấy danh sách thể loại phim',
    request: { query: ListGenresQuerySchema },
    responses: {
      200: { description: 'Danh sách thể loại', content: jsonContent(GenreListResponseSchema) },
      422: { description: 'Tham số truy vấn không hợp lệ', content: jsonContent(ErrorResponseSchema) },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/genres/{id}',
    operationId: 'getGenreById',
    tags: ['Genres'],
    security: [],
    summary: 'Lấy chi tiết thể loại phim',
    request: { params: CatalogIdParamSchema },
    responses: {
      200: { description: 'Chi tiết thể loại', content: jsonContent(GenreSingleResponseSchema) },
      404: { description: 'Không tìm thấy thể loại', content: jsonContent(ErrorResponseSchema) },
      422: { description: 'UUID không hợp lệ', content: jsonContent(ErrorResponseSchema) },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/genres',
    operationId: 'createGenre',
    tags: ['Genres'],
    summary: 'Tạo thể loại phim mới (Admin)',
    request: { body: { content: jsonContent(CreateGenreBodySchema) } },
    responses: {
      201: { description: 'Tạo thể loại thành công', content: jsonContent(GenreSingleResponseSchema) },
      401: { description: 'Chưa đăng nhập', content: jsonContent(ErrorResponseSchema) },
      403: { description: 'Không có quyền quản trị', content: jsonContent(ErrorResponseSchema) },
      409: { description: 'Trùng tên hoặc slug thể loại', content: jsonContent(ErrorResponseSchema) },
      422: { description: 'Dữ liệu đầu vào không hợp lệ', content: jsonContent(ErrorResponseSchema) },
    },
  });

  registry.registerPath({
    method: 'patch',
    path: '/api/v1/genres/{id}',
    operationId: 'updateGenre',
    tags: ['Genres'],
    summary: 'Cập nhật thể loại phim (Admin)',
    request: {
      params: CatalogIdParamSchema,
      body: { content: jsonContent(UpdateGenreBodySchema) },
    },
    responses: {
      200: { description: 'Cập nhật thể loại thành công', content: jsonContent(GenreSingleResponseSchema) },
      401: { description: 'Chưa đăng nhập', content: jsonContent(ErrorResponseSchema) },
      403: { description: 'Không có quyền quản trị', content: jsonContent(ErrorResponseSchema) },
      404: { description: 'Không tìm thấy thể loại', content: jsonContent(ErrorResponseSchema) },
      409: { description: 'Trùng tên hoặc slug thể loại', content: jsonContent(ErrorResponseSchema) },
      422: { description: 'Dữ liệu đầu vào không hợp lệ', content: jsonContent(ErrorResponseSchema) },
    },
  });

  registry.registerPath({
    method: 'delete',
    path: '/api/v1/genres/{id}',
    operationId: 'deleteGenre',
    tags: ['Genres'],
    summary: 'Xóa thể loại phim (Admin)',
    request: { params: CatalogIdParamSchema },
    responses: {
      204: { description: 'Xóa thể loại thành công' },
      401: { description: 'Chưa đăng nhập', content: jsonContent(ErrorResponseSchema) },
      403: { description: 'Không có quyền quản trị', content: jsonContent(ErrorResponseSchema) },
      404: { description: 'Không tìm thấy thể loại', content: jsonContent(ErrorResponseSchema) },
      409: { description: 'Thể loại đang được gán cho phim', content: jsonContent(ErrorResponseSchema) },
      422: { description: 'UUID không hợp lệ', content: jsonContent(ErrorResponseSchema) },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/movies',
    operationId: 'listMovies',
    tags: ['Movies'],
    security: [],
    summary: 'Lấy danh sách phim kèm thể loại',
    request: { query: ListMoviesQuerySchema },
    responses: {
      200: { description: 'Danh sách phim', content: jsonContent(MovieListResponseSchema) },
      422: { description: 'Tham số truy vấn không hợp lệ', content: jsonContent(ErrorResponseSchema) },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/movies/autocomplete',
    operationId: 'autocompleteMovies',
    tags: ['Movies'],
    security: [],
    summary: 'Gợi ý tên phim tự động (Autocomplete)',
    request: { query: AutocompleteMoviesQuerySchema },
    responses: {
      200: { description: 'Danh sách phim gợi ý', content: jsonContent(MovieAutocompleteResponseSchema) },
      422: { description: 'Tham số truy vấn không hợp lệ', content: jsonContent(ErrorResponseSchema) },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/movies/search',
    operationId: 'searchMovies',
    tags: ['Movies'],
    security: [],
    summary: 'Tìm kiếm phim đa tiêu chí (múi giờ Asia/Ho_Chi_Minh)',
    request: { query: MovieSearchQuerySchema },
    responses: {
      200: { description: 'Kết quả tìm kiếm phim', content: jsonContent(MovieListResponseSchema) },
      422: { description: 'Tham số truy vấn không hợp lệ', content: jsonContent(ErrorResponseSchema) },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/movies/{id}',
    operationId: 'getMovieByIdOrSlug',
    tags: ['Movies'],
    security: [],
    summary: 'Lấy chi tiết phim theo UUID hoặc slug',
    request: { params: MovieLookupParamSchema },
    responses: {
      200: { description: 'Chi tiết phim', content: jsonContent(MovieSingleResponseSchema) },
      404: { description: 'Không tìm thấy phim', content: jsonContent(ErrorResponseSchema) },
      422: { description: 'Tham số không hợp lệ', content: jsonContent(ErrorResponseSchema) },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/movies',
    operationId: 'createMovie',
    tags: ['Movies'],
    summary: 'Tạo phim mới kèm danh sách thể loại (Admin)',
    request: { body: { content: jsonContent(CreateMovieBodySchema) } },
    responses: {
      201: { description: 'Tạo phim thành công', content: jsonContent(MovieSingleResponseSchema) },
      401: { description: 'Chưa đăng nhập', content: jsonContent(ErrorResponseSchema) },
      403: { description: 'Không có quyền quản trị', content: jsonContent(ErrorResponseSchema) },
      404: { description: 'Thể loại phim không tồn tại', content: jsonContent(ErrorResponseSchema) },
      409: { description: 'Trùng slug phim', content: jsonContent(ErrorResponseSchema) },
      422: { description: 'Dữ liệu đầu vào không hợp lệ', content: jsonContent(ErrorResponseSchema) },
    },
  });

  registry.registerPath({
    method: 'patch',
    path: '/api/v1/movies/{id}',
    operationId: 'updateMovie',
    tags: ['Movies'],
    summary: 'Cập nhật thông tin phim và tùy chọn cập nhật thể loại (Admin)',
    request: {
      params: CatalogIdParamSchema,
      body: { content: jsonContent(UpdateMovieBodySchema) },
    },
    responses: {
      200: { description: 'Cập nhật phim thành công', content: jsonContent(MovieSingleResponseSchema) },
      401: { description: 'Chưa đăng nhập', content: jsonContent(ErrorResponseSchema) },
      403: { description: 'Không có quyền quản trị', content: jsonContent(ErrorResponseSchema) },
      404: { description: 'Không tìm thấy phim hoặc thể loại', content: jsonContent(ErrorResponseSchema) },
      409: { description: 'Trùng slug phim', content: jsonContent(ErrorResponseSchema) },
      422: { description: 'Dữ liệu đầu vào không hợp lệ', content: jsonContent(ErrorResponseSchema) },
    },
  });

  registry.registerPath({
    method: 'delete',
    path: '/api/v1/movies/{id}',
    operationId: 'deleteMovie',
    tags: ['Movies'],
    summary: 'Xóa phim (Admin)',
    request: { params: CatalogIdParamSchema },
    responses: {
      204: { description: 'Xóa phim thành công' },
      401: { description: 'Chưa đăng nhập', content: jsonContent(ErrorResponseSchema) },
      403: { description: 'Không có quyền quản trị', content: jsonContent(ErrorResponseSchema) },
      404: { description: 'Không tìm thấy phim', content: jsonContent(ErrorResponseSchema) },
      409: { description: 'Phim đang có suất chiếu liên kết', content: jsonContent(ErrorResponseSchema) },
      422: { description: 'UUID không hợp lệ', content: jsonContent(ErrorResponseSchema) },
    },
  });
}
