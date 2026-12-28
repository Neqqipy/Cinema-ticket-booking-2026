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

/** DTO người dùng trong phiên đăng nhập: thêm ảnh đại diện để hiện trên thanh điều hướng. */
export function toSessionUserDto(row) {
  return { ...toUserDto(row), avatarUrl: row.avatar_url ?? null };
}

/**
 * DTO tài khoản của chính người dùng: thêm cách đăng nhập đang có.
 * `row` phải gồm `password_hash` và `google_sub`; hai cột này chỉ dùng để tính cờ, không trả ra ngoài.
 */
export function toAccountDto(row) {
  return {
    ...toSessionUserDto(row),
    hasPassword: Boolean(row.password_hash),
    googleLinked: Boolean(row.google_sub),
  };
}
