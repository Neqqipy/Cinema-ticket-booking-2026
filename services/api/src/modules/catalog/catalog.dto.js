/**
 * Chuẩn hóa cột kiểu `DATE` từ PostgreSQL (`Date` local 00:00:00 hoặc chuỗi `YYYY-MM-DD`) sang chuỗi `YYYY-MM-DD`,
 * tránh lệch 1 ngày khi `res.json()` chuyển JS `Date` sang UTC.
 */
export function formatDateOnly(value) {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  return String(value).slice(0, 10);
}

export function toGenreDto(row) {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function toMovieDto(row, genres = []) {
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    description: row.description ?? '',
    director: row.director ?? null,
    castMembers: row.cast_members ?? null,
    durationMinutes: Number(row.duration_minutes),
    releaseDate: formatDateOnly(row.release_date),
    ageRating: row.age_rating,
    language: row.language,
    posterUrl: row.poster_url ?? null,
    bannerUrl: row.banner_url ?? null,
    trailerUrl: row.trailer_url ?? null,
    status: row.status,
    genres,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function toMovieAutocompleteDto(row) {
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    posterUrl: row.poster_url ?? null,
    ageRating: row.age_rating,
    status: row.status,
    durationMinutes: Number(row.duration_minutes),
  };
}
