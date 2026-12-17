/**
 * DTO người dùng trả về client: chỉ liệt kê trường được phép (whitelist), nên `password_hash`
 * hay cột nhạy cảm thêm sau này không bao giờ lọt ra response.
 */
export function toUserDto(row) {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    phone: row.phone ?? null,
    role: row.role,
    cinemaId: row.cinema_id ?? null,
    emailVerified: row.email_verified_at !== null && row.email_verified_at !== undefined,
    emailVerifiedAt: row.email_verified_at ?? null,
    createdAt: row.created_at,
  };
}
