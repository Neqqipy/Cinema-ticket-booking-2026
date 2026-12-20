/**
 * Dữ liệu mẫu đề xuất (demo) cho danh mục thể loại phim (`genres`),
 * phim (`movies`) và bảng nối (`movie_genres`).
 */
export const DEMO_GENRES = [
  { name: 'Hành động', slug: 'hanh-dong' },
  { name: 'Hài hước', slug: 'hai-huoc' },
  { name: 'Kinh dị', slug: 'kinh-di' },
  { name: 'Tình cảm', slug: 'tinh-cam' },
  { name: 'Hoạt hình', slug: 'hoat-hinh' },
  { name: 'Khoa học viễn tưởng', slug: 'khoa-hoc-vien-tuong' },
  { name: 'Tâm lý', slug: 'tam-ly' },
  { name: 'Gia đình', slug: 'gia-dinh' },
];

export const DEMO_MOVIES = [
  {
    title: 'Đất Rừng Phương Nam',
    slug: 'dat-rung-phuong-nam',
    description: 'Hành trình cậu bé An đi tìm cha dọc miền Tây Nam Bộ đầu thế kỷ 20.',
    director: 'Nguyễn Quang Dũng',
    cast_members: 'Hạo Khang, Tuấn Trần, Hồng Ánh',
    duration_minutes: 110,
    release_date: '2026-12-01',
    age_rating: 'K',
    language: 'Tiếng Việt',
    poster_url: '/images/posters/dat-rung-phuong-nam.jpg',
    status: 'now_showing',
    genreSlugs: ['tam-ly', 'gia-dinh'],
  },
  {
    title: 'Lật Mặt: Chuyến Tàu Đêm',
    slug: 'lat-mat-chuyen-tau-dem',
    description: 'Một gia đình lao động đối mặt biến cố bất ngờ trên chuyến tàu xuyên Việt.',
    director: 'Lý Hải',
    cast_members: 'Thanh Hiền, Trương Minh Cường, Đinh Y Nhung',
    duration_minutes: 128,
    release_date: '2026-12-05',
    age_rating: 'T13',
    language: 'Tiếng Việt',
    poster_url: '/images/posters/lat-mat-chuyen-tau-dem.jpg',
    status: 'now_showing',
    genreSlugs: ['gia-dinh', 'tam-ly', 'hai-huoc'],
  },
  {
    title: 'Biệt Đội Không Gian: Chân Trời Mới',
    slug: 'biet-doi-khong-gian-chan-troi-moi',
    description: 'Nhóm phi hành gia tìm kiếm hành tinh mới sau khi Trái Đất cạn kiệt tài nguyên.',
    director: 'Denis Villeneuve',
    cast_members: 'Timothée Chalamet, Zendaya, Rebecca Ferguson',
    duration_minutes: 148,
    release_date: '2026-12-10',
    age_rating: 'T13',
    language: 'Tiếng Anh - Phụ đề Tiếng Việt',
    poster_url: '/images/posters/biet-doi-khong-gian.jpg',
    status: 'now_showing',
    genreSlugs: ['hanh-dong', 'khoa-hoc-vien-tuong'],
  },
  {
    title: 'Ngôi Nhà Trên Đồi Sương',
    slug: 'ngoi-nha-tren-doi-suong',
    description: 'Những bí mật ám ảnh dần lộ diện khi một nhà văn trẻ dọn về vùng cao nguyên.',
    director: 'Trần Hữu Tấn',
    cast_members: 'Quang Tuấn, Hoàng Hà, Lâm Thanh Mỹ',
    duration_minutes: 105,
    release_date: '2026-12-12',
    age_rating: 'T18',
    language: 'Tiếng Việt',
    poster_url: '/images/posters/ngoi-nha-tren-doi-suong.jpg',
    status: 'now_showing',
    genreSlugs: ['kinh-di', 'tam-ly'],
  },
  {
    title: 'Mèo Con Du Ký',
    slug: 'meo-con-du-ky',
    description: 'Cuộc phiêu lưu đầy tiếng cười của chú mèo nhỏ qua những khu chợ đêm rực rỡ.',
    director: 'Phạm Minh Châu',
    cast_members: 'Lồng tiếng Tiếng Việt',
    duration_minutes: 92,
    release_date: '2026-12-14',
    age_rating: 'P',
    language: 'Lồng tiếng Tiếng Việt',
    poster_url: '/images/posters/meo-con-du-ky.jpg',
    status: 'now_showing',
    genreSlugs: ['hoat-hinh', 'gia-dinh', 'hai-huoc'],
  },
  {
    title: 'Sài Gòn Mùa Mưa Ngâu',
    slug: 'sai-gon-mua-mua-ngau',
    description: 'Câu chuyện tình nhẹ nhàng giữa hai người trẻ tình cờ gặp lại sau 5 năm xa cách.',
    director: 'Phan Gia Nhật Linh',
    cast_members: 'Avin Lu, Kaity Nguyễn',
    duration_minutes: 115,
    release_date: '2026-12-26',
    age_rating: 'T13',
    language: 'Tiếng Việt',
    poster_url: '/images/posters/sai-gon-mua-mua-ngau.jpg',
    status: 'coming_soon',
    genreSlugs: ['tinh-cam', 'tam-ly'],
  },
  {
    title: 'Đặc Vụ Bóng Đêm',
    slug: 'dac-vu-bong-dem',
    description: 'Cuộc truy đuổi nghẹt thở xuyên châu Á nhằm ngăn chặn tổ chức tội phạm công nghệ cao.',
    director: 'Christopher McQuarrie',
    cast_members: 'Tom Cruise, Hayley Atwell',
    duration_minutes: 142,
    release_date: '2027-01-01',
    age_rating: 'T16',
    language: 'Tiếng Anh - Phụ đề Tiếng Việt',
    poster_url: '/images/posters/dac-vu-bong-dem.jpg',
    status: 'coming_soon',
    genreSlugs: ['hanh-dong'],
  },
  {
    title: 'Ký Ức Phố Cổ',
    slug: 'ky-uc-pho-co',
    description: 'Bộ phim nghệ thuật tái hiện nhịp sống Hà Nội thập niên 1990.',
    director: 'Bùi Thạc Chuyên',
    cast_members: 'NSND Lan Hương, Quách Ngọc Ngoan',
    duration_minutes: 102,
    release_date: '2026-10-15',
    age_rating: 'P',
    language: 'Tiếng Việt',
    poster_url: '/images/posters/ky-uc-pho-co.jpg',
    status: 'ended',
    genreSlugs: ['tam-ly', 'tinh-cam'],
  },
];

/**
 * Idempotent: bỏ qua xung đột trên mọi ràng buộc UNIQUE (`slug` và `name`) của `genres`,
 * tra cứu ID thực tế theo `slug` (fallback theo `name` khi Admin đã đổi `slug`) và không
 * ghi đè dữ liệu Admin đã chỉnh sửa.
 *
 * @param {import('knex').Knex} knex
 */
export async function seed(knex) {
  await knex.transaction(async (trx) => {
    await trx('genres').insert(DEMO_GENRES).onConflict().ignore();

    const genreRows = await trx('genres')
      .whereIn(
        'slug',
        DEMO_GENRES.map((genre) => genre.slug),
      )
      .orWhereIn(
        'name',
        DEMO_GENRES.map((genre) => genre.name),
      )
      .select('id', 'slug', 'name');
    const genreIdBySlug = new Map(genreRows.map((row) => [row.slug, row.id]));
    const genreIdByName = new Map(genreRows.map((row) => [row.name, row.id]));
    const demoGenreNameBySlug = new Map(DEMO_GENRES.map((genre) => [genre.slug, genre.name]));

    const movieRowsPayload = DEMO_MOVIES.map(({ genreSlugs: _genreSlugs, ...movie }) => movie);
    await trx('movies').insert(movieRowsPayload).onConflict('slug').ignore();

    const movieRows = await trx('movies')
      .whereIn(
        'slug',
        DEMO_MOVIES.map((movie) => movie.slug),
      )
      .select('id', 'slug');
    const movieIdBySlug = new Map(movieRows.map((row) => [row.slug, row.id]));

    const movieGenreLinks = [];
    for (const movie of DEMO_MOVIES) {
      const movieId = movieIdBySlug.get(movie.slug);
      if (!movieId) continue;
      for (const genreSlug of movie.genreSlugs) {
        const genreId = genreIdBySlug.get(genreSlug) ?? genreIdByName.get(demoGenreNameBySlug.get(genreSlug));
        if (genreId) {
          movieGenreLinks.push({ movie_id: movieId, genre_id: genreId });
        }
      }
    }

    if (movieGenreLinks.length > 0) {
      await trx('movie_genres').insert(movieGenreLinks).onConflict(['movie_id', 'genre_id']).ignore();
    }
  });
}
