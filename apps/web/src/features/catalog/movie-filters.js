export const FORMAT_OPTIONS = Object.freeze([
  { value: 'all', label: 'Tất cả định dạng' },
  { value: 'imax', label: 'IMAX' },
  { value: '2d', label: '2D' },
]);

const FORMAT_VALUES = new Set(FORMAT_OPTIONS.map((option) => option.value));
const MAX_QUERY_LENGTH = 100;

/**
 * Bộ lọc danh sách phim đặt trên URL (`?q=&format=`) để chia sẻ, tải lại hay Back/Forward
 * đều giữ nguyên kết quả. Giá trị lạ trên URL được đưa về mặc định thay vì làm vỡ trang.
 */
export function parseMovieFilters(searchParams) {
  const query = (searchParams.get('q') ?? '').slice(0, MAX_QUERY_LENGTH);
  const rawFormat = (searchParams.get('format') ?? 'all').toLowerCase();
  const format = FORMAT_VALUES.has(rawFormat) ? rawFormat : 'all';
  return { query, format };
}

export function movieFiltersLoader({ request }) {
  return parseMovieFilters(new URL(request.url).searchParams);
}

export function filterMovies(movies, { query, format }) {
  const normalizedQuery = query.trim().toLowerCase();
  return movies.filter((movie) => {
    const matchesFormat = format === 'all' || movie.format.toLowerCase().includes(format);
    const matchesQuery =
      !normalizedQuery ||
      movie.title.toLowerCase().includes(normalizedQuery) ||
      movie.cinema.toLowerCase().includes(normalizedQuery);
    return matchesFormat && matchesQuery;
  });
}
