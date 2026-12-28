const CINEMAS = [
  { slug: 'cinemavn-nguyen-van-cu', oldName: 'CinemaVN Nguyễn Văn Cừ', newName: 'CineVN Nguyễn Văn Cừ' },
  { slug: 'cinemavn-thao-dien', oldName: 'CinemaVN Thảo Điền', newName: 'CineVN Thảo Điền' },
  { slug: 'cinemavn-ba-trieu', oldName: 'CinemaVN Bà Triệu', newName: 'CineVN Bà Triệu' },
];
const ADMIN = {
  email: 'admin@cinemavn.demo',
  oldName: 'Quản trị viên CinemaVN',
  newName: 'Quản trị viên CineVN',
};

/**
 * Đổi tên hiển thị CinemaVN thành CineVN cho dữ liệu mẫu đã nạp trước đó (seed không ghi đè bản ghi cũ).
 * Chỉ đổi khi tên còn nguyên giá trị mẫu để không ghi đè tên Admin đã sửa. Slug và email giữ nguyên.
 */
async function rename(knex, from, to) {
  for (const cinema of CINEMAS) {
    await knex('cinemas').where({ slug: cinema.slug, name: cinema[from] }).update({ name: cinema[to] });
  }
  await knex('users').where({ email: ADMIN.email, full_name: ADMIN[from] }).update({ full_name: ADMIN[to] });
}

/** @param {import('knex').Knex} knex */
export async function up(knex) {
  await rename(knex, 'oldName', 'newName');
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await rename(knex, 'newName', 'oldName');
}
