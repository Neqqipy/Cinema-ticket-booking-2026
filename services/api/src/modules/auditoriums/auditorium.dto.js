export function toAuditoriumDto(row) {
  return {
    id: row.id,
    cinemaId: row.cinema_id,
    name: row.name,
    format: row.format,
    rowCount: Number(row.row_count),
    colCount: Number(row.col_count),
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function toSeatDto(row) {
  return {
    id: row.id,
    auditoriumId: row.auditorium_id,
    rowLabel: row.row_label,
    seatNumber: Number(row.seat_number),
    seatType: row.seat_type,
    coupleGroup: row.couple_group ?? null,
    isActive: Boolean(row.is_active),
  };
}
