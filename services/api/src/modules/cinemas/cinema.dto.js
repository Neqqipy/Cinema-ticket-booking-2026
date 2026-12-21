/**
 * DTO cụm rạp trả về client theo danh sách trường cho phép (camelCase).
 *
 * @param {Record<string, any>} row
 */
export function toCinemaDto(row) {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    address: row.address,
    city: row.city,
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
