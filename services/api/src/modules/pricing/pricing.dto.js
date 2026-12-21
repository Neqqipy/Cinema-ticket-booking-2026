export function toPricingRuleDto(row) {
  return {
    id: row.id,
    name: row.name,
    format: row.format,
    seatType: row.seat_type,
    dayType: row.day_type,
    timeSlot: row.time_slot,
    startTime: String(row.start_time),
    endTime: String(row.end_time),
    priceVnd: Number(row.price_vnd),
    priority: Number(row.priority),
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function toConcessionDto(row) {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description ?? '',
    priceVnd: Number(row.price_vnd),
    imageUrl: row.image_url ?? null,
    isAvailable: Boolean(row.is_available),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
