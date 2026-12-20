function toIsoUtc(value) {
  if (value instanceof Date) {
    return value.toISOString();
  }
  return new Date(value).toISOString();
}

/**
 * DTO suất chiếu trả về client theo danh sách cột được phép (whitelist) và chuẩn `camelCase`.
 */
export function toShowtimeDto(row) {
  return {
    id: row.id,
    movieId: row.movie_id,
    auditoriumId: row.auditorium_id,
    cinemaId: row.cinema_id,
    startsAt: toIsoUtc(row.starts_at),
    endsAt: toIsoUtc(row.ends_at),
    format: row.format,
    status: row.status,
    createdAt: toIsoUtc(row.created_at),
    updatedAt: toIsoUtc(row.updated_at),
  };
}
