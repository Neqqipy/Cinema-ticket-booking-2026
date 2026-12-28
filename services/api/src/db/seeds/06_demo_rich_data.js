/**
 * Dữ liệu mẫu mở rộng cho môi trường demo/staging (60 ngày lịch chiếu: 15 ngày trước + 45 ngày tới + phim bổ sung + đơn đặt vé/vé/check-in).
 *
 * Nguyên tắc an toàn:
 * - Tự động bỏ qua khi chạy test tự động (`NODE_ENV=test` hoặc `VITEST=true`), trừ khi bật `DB_SEED_RICH=true`,
 *   để giữ nguyên tính cô lập của 17 bộ integration test dựa trên 5 file seed nền (`01`..`05`).
 * - Chạy tự động trên `docker compose up` (`NODE_ENV=development`) và Cloud (`NODE_ENV=production`).
 * - Hoàn toàn idempotent: chạy lặp lại không tạo trùng phim, không trùng suất chiếu, không trùng đơn đặt vé
 *   và không ghi đè dữ liệu người dùng/Admin đã tạo.
 */

const VIETNAM_UTC_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const DEFAULT_CLEANING_MINUTES = 15;
const INSERT_CHUNK_SIZE = 200;

export const RICH_PAST_DAYS = 15;
export const RICH_FUTURE_DAYS = 45;
export const RICH_BOOKING_CODE_PREFIX = 'SEED';

/**
 * 10 phim bổ sung (cộng 8 phim nền từ `03_genres_movies.js` = 18 phim:
 * 12 đang chiếu, 4 sắp chiếu, 2 đã kết thúc) phủ đủ 8 thể loại.
 */
export const RICH_DEMO_MOVIES = [
  {
    title: 'Mai: Tình Yêu Bên Hè',
    slug: 'mai-tinh-yeu-ben-he',
    description:
      'Câu chuyện tình cảm sâu lắng giữa một người phụ nữ trưởng thành và chàng nhạc sĩ trẻ giữa lòng Sài Gòn.',
    director: 'Trấn Thành',
    cast_members: 'Phương Anh Đào, Tuấn Trần, Hồng Đào',
    duration_minutes: 131,
    release_date: '2026-12-02',
    age_rating: 'T18',
    language: 'Tiếng Việt',
    poster_url: '/images/posters/mai-tinh-yeu-ben-he.jpg',
    status: 'now_showing',
    genreSlugs: ['tam-ly', 'tinh-cam'],
  },
  {
    title: 'Đào, Phở và Piano',
    slug: 'dao-pho-va-piano',
    description:
      'Bức tranh hào hùng và lãng mạn về những ngày đêm bảo vệ Hà Nội mùa đông năm 1946 qua góc nhìn của đôi tình nhân trẻ.',
    director: 'Phi Tiến Sơn',
    cast_members: 'Doãn Quốc Đam, Cao Thị Thùy Linh, NSND Trần Lực',
    duration_minutes: 100,
    release_date: '2026-12-04',
    age_rating: 'T13',
    language: 'Tiếng Việt',
    poster_url: '/images/posters/dao-pho-va-piano.jpg',
    status: 'now_showing',
    genreSlugs: ['tam-ly', 'gia-dinh'],
  },
  {
    title: 'Kung Fu Gấu Trúc 4',
    slug: 'kung-fu-gau-truc-4',
    description:
      'Po bước vào hành trình tìm kiếm Chiến Binh Rồng kế nhiệm trong khi phải đối đầu với Tắc Kè Bông đầy mưu mô.',
    director: 'Mike Mitchell',
    cast_members: 'Jack Black, Awkwafina, Viola Davis',
    duration_minutes: 94,
    release_date: '2026-12-06',
    age_rating: 'P',
    language: 'Lồng tiếng Tiếng Việt',
    poster_url: '/images/posters/kung-fu-gau-truc-4.jpg',
    status: 'now_showing',
    genreSlugs: ['hoat-hinh', 'hai-huoc', 'gia-dinh'],
  },
  {
    title: 'Hành Tinh Cát: Phần Hai',
    slug: 'hanh-tinh-cat-phan-hai',
    description:
      'Paul Atreides hợp lực cùng người Fremen trên sa mạc Arrakis để mở ra cuộc chiến quyết định vận mệnh đế chế.',
    director: 'Denis Villeneuve',
    cast_members: 'Timothée Chalamet, Zendaya, Javier Bardem',
    duration_minutes: 166,
    release_date: '2026-12-08',
    age_rating: 'T16',
    language: 'Tiếng Anh - Phụ đề Tiếng Việt',
    poster_url: '/images/posters/hanh-tinh-cat-phan-hai.jpg',
    status: 'now_showing',
    genreSlugs: ['hanh-dong', 'khoa-hoc-vien-tuong'],
  },
  {
    title: 'Quỷ Cẩu Làng Nghề',
    slug: 'quy-cau-lang-nghe',
    description:
      'Một gia đình làm nghề truyền thống liên tiếp gặp hiện tượng kỳ bí sau đám tang người cha, hé lộ lời nguyền nhiều đời.',
    director: 'Lưu Thành Luân',
    cast_members: 'Quang Tuấn, NSND Kim Xuân, Vân Dung',
    duration_minutes: 109,
    release_date: '2026-12-09',
    age_rating: 'T18',
    language: 'Tiếng Việt',
    poster_url: '/images/posters/quy-cau-lang-nghe.jpg',
    status: 'now_showing',
    genreSlugs: ['kinh-di', 'tam-ly'],
  },
  {
    title: 'Thám Tử Kiên: Kỳ Án Không Đầu',
    slug: 'tham-tu-kien-ky-an-khong-dau',
    description:
      'Vị quan điều tra sắc sảo trở về vùng núi sương mù để phá giải chuỗi vụ mất tích bí ẩn gắn với lời đồn ma da.',
    director: 'Victor Vũ',
    cast_members: 'Quốc Huy, Đinh Ngọc Diệp, Quốc Anh',
    duration_minutes: 124,
    release_date: '2026-12-11',
    age_rating: 'T16',
    language: 'Tiếng Việt',
    poster_url: '/images/posters/tham-tu-kien-ky-an-khong-dau.jpg',
    status: 'now_showing',
    genreSlugs: ['hanh-dong', 'kinh-di', 'tam-ly'],
  },
  {
    title: 'Bộ Tứ Báo Thủ',
    slug: 'bo-tu-bao-thu',
    description:
      'Nhóm bốn người thân lầy lội quyết tâm ra tay hàn gắn mối quan hệ rạn nứt của cặp đôi trẻ nhưng lại gây ra hàng loạt tình huống dở khóc dở cười.',
    director: 'Trấn Thành',
    cast_members: 'Lê Giang, Uyển Ân, Quốc Anh, Tiểu Vy',
    duration_minutes: 118,
    release_date: '2026-12-13',
    age_rating: 'T13',
    language: 'Tiếng Việt',
    poster_url: '/images/posters/bo-tu-bao-thu.jpg',
    status: 'now_showing',
    genreSlugs: ['hai-huoc', 'tinh-cam', 'gia-dinh'],
  },
  {
    title: 'Đường Đua Tốc Độ F1',
    slug: 'duong-dua-toc-do-f1',
    description:
      'Cựu tay đua huyền thoại quay lại đường đua Công thức 1 để dẫn dắt tài năng trẻ vượt qua mùa giải khốc liệt nhất lịch sử.',
    director: 'Joseph Kosinski',
    cast_members: 'Brad Pitt, Damson Idris, Kerry Condon',
    duration_minutes: 138,
    release_date: '2027-01-10',
    age_rating: 'T13',
    language: 'Tiếng Anh - Phụ đề Tiếng Việt',
    poster_url: '/images/posters/duong-dua-toc-do-f1.jpg',
    status: 'coming_soon',
    genreSlugs: ['hanh-dong'],
  },
  {
    title: 'Vương Quốc Ánh Sáng',
    slug: 'vuong-quoc-anh-sang',
    description:
      'Cô bé thợ đèn phát hiện cánh cổng dẫn vào thành phố nổi trên mây và cùng bạn đồng hành khôi phục nguồn năng lượng mặt trời.',
    director: 'Nguyễn Hoàng Nam',
    cast_members: 'Lồng tiếng Tiếng Việt',
    duration_minutes: 104,
    release_date: '2027-01-18',
    age_rating: 'P',
    language: 'Lồng tiếng Tiếng Việt',
    poster_url: '/images/posters/vuong-quoc-anh-sang.jpg',
    status: 'coming_soon',
    genreSlugs: ['hoat-hinh', 'khoa-hoc-vien-tuong', 'gia-dinh'],
  },
  {
    title: 'Nhà Bà Nữ',
    slug: 'nha-ba-nu',
    description:
      'Xung đột thế hệ trong gia đình ba đời bán bánh canh cua khi cô con gái út khao khát tự do theo đuổi ước mơ riêng.',
    director: 'Trấn Thành',
    cast_members: 'Lê Giang, Uyển Ân, Song Luân',
    duration_minutes: 102,
    release_date: '2026-10-01',
    age_rating: 'T16',
    language: 'Tiếng Việt',
    poster_url: '/images/posters/nha-ba-nu.jpg',
    status: 'ended',
    genreSlugs: ['gia-dinh', 'hai-huoc', 'tam-ly'],
  },
];

const DEMO_GUEST_PROFILES = [
  { name: 'Nguyễn Minh Khoa', email: 'minhkhoa@cinemavn.demo', phone: '0902111001' },
  { name: 'Trần Ngọc Hân', email: 'ngochan@cinemavn.demo', phone: '0902111002' },
  { name: 'Lê Hoàng Phúc', email: 'hoangphuc@cinemavn.demo', phone: '0902111003' },
  { name: 'Phạm Bảo Trâm', email: 'baotram@cinemavn.demo', phone: '0902111004' },
  { name: 'Võ Gia Huy', email: 'giahuy@cinemavn.demo', phone: '0902111005' },
  { name: 'Đặng Thảo Vy', email: 'thaovy@cinemavn.demo', phone: '0902111006' },
  { name: 'Bùi Quốc Bảo', email: 'quocbao@cinemavn.demo', phone: '0902111007' },
  { name: 'Hoàng Lan Anh', email: 'lananh@cinemavn.demo', phone: '0902111008' },
  { name: 'Đỗ Thanh Tùng', email: 'thanhtung@cinemavn.demo', phone: '0902111009' },
  { name: 'Ngô Khánh Linh', email: 'khanhlinh@cinemavn.demo', phone: '0902111010' },
  { name: 'Dương Tuấn Kiệt', email: 'tuankiet@cinemavn.demo', phone: '0902111011' },
  { name: 'Huỳnh Mỹ Duyên', email: 'myduyen@cinemavn.demo', phone: '0902111012' },
];

/** Khung giờ bắt đầu theo giờ địa phương `Asia/Ho_Chi_Minh` (phút tính từ 00:00). */
const WEEKDAY_START_MINUTES = [10 * 60, 13 * 60 + 30, 17 * 60 + 30, 20 * 60 + 30];
const WEEKEND_START_MINUTES = [9 * 60 + 30, 12 * 60 + 45, 16 * 60, 19 * 60 + 15, 22 * 60 + 15];

/**
 * Quyết định có chạy seed mở rộng hay không.
 * - `DB_SEED_RICH=true` / `false` luôn được ưu tiên.
 * - Mặc định bật trên dev/prod và tự tắt trên môi trường test (`NODE_ENV=test` hoặc `VITEST=true`).
 */
export function shouldRunRichDemoSeed(env = process.env) {
  if (env.DB_SEED_RICH === 'true') return true;
  if (env.DB_SEED_RICH === 'false') return false;
  return env.NODE_ENV !== 'test' && env.VITEST !== 'true';
}

function resolveCleaningMinutes(env = process.env) {
  const parsed = Number(env.SHOWTIME_CLEANING_MINUTES ?? DEFAULT_CLEANING_MINUTES);
  if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 120) {
    return parsed;
  }
  return DEFAULT_CLEANING_MINUTES;
}

/** PRNG tất định (mulberry32) để seed lặp lại luôn sinh cùng tập dữ liệu và mã đặt chỗ. */
function createSeededRandom(initialSeed) {
  let state = initialSeed >>> 0;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Lấy thời điểm 00:00:00 giờ Việt Nam (biểu diễn ở UTC ms) của ngày chứa `now`. */
export function getVietnamMidnightUtcMs(now = new Date()) {
  const vnTime = new Date(now.getTime() + VIETNAM_UTC_OFFSET_MS);
  return (
    Date.UTC(vnTime.getUTCFullYear(), vnTime.getUTCMonth(), vnTime.getUTCDate(), 0, 0, 0, 0) - VIETNAM_UTC_OFFSET_MS
  );
}

/** Định dạng ngày địa phương Việt Nam `YYYYMMDD` và trả về thứ trong tuần (`0 = Chủ Nhật .. 6 = Thứ Bảy`). */
function getVietnamDayInfo(midnightUtcMs) {
  const vnDate = new Date(midnightUtcMs + VIETNAM_UTC_OFFSET_MS);
  const year = vnDate.getUTCFullYear();
  const month = String(vnDate.getUTCMonth() + 1).padStart(2, '0');
  const day = String(vnDate.getUTCDate()).padStart(2, '0');
  const dayOfWeek = vnDate.getUTCDay();
  return {
    dateKey: `${year}${month}${day}`,
    dayOfWeek,
    isWeekend: dayOfWeek === 0 || dayOfWeek === 6,
  };
}

/** Xác định `time_slot` theo giờ địa phương `Asia/Ho_Chi_Minh` khớp `04_pricing_and_concessions.js`. */
function resolveVietnamTimeSlot(dateUtc) {
  const vnDate = new Date(dateUtc.getTime() + VIETNAM_UTC_OFFSET_MS);
  const hour = vnDate.getUTCHours();
  if (hour < 12) return 'morning';
  if (hour < 17) return 'afternoon';
  if (hour < 22) return 'evening';
  return 'late_night';
}

function resolveVietnamDayType(dateUtc) {
  const vnDate = new Date(dateUtc.getTime() + VIETNAM_UTC_OFFSET_MS);
  const dayOfWeek = vnDate.getUTCDay();
  return dayOfWeek === 0 || dayOfWeek === 6 ? 'weekend' : 'weekday';
}

export function resolveSeatPriceVnd({ pricingMap, format, seatType, startsAt }) {
  const dayType = resolveVietnamDayType(startsAt);
  const timeSlot = resolveVietnamTimeSlot(startsAt);
  const exact = pricingMap.get(`${format}:${seatType}:${dayType}:${timeSlot}`);
  if (typeof exact === 'number') return exact;
  return format === 'IMAX' ? 165000 : format === '3D' ? 115000 : 85000;
}

/**
 * Bản đồ định dạng chiếu thực tế theo từng phim (không phải phim nào cũng có 3D/IMAX).
 * Phim không khai báo trong bảng sẽ mặc định chỉ chiếu `2D`.
 */
export const MOVIE_ALLOWED_FORMATS = {
  'hanh-tinh-cat-phan-hai': ['2D', '3D', 'IMAX'],
  'biet-doi-khong-gian-chan-troi-moi': ['2D', '3D', 'IMAX'],
  'kung-fu-gau-truc-4': ['2D', '3D'],
  'meo-con-du-ky': ['2D', '3D'],
  'tham-tu-kien-ky-an-khong-dau': ['2D', 'IMAX'],
  'lat-mat-chuyen-tau-dem': ['2D', 'IMAX'],
  'dac-vu-bong-dem': ['2D', 'IMAX'],
  'duong-dua-toc-do-f1': ['2D', 'IMAX'],
  'vuong-quoc-anh-sang': ['2D', '3D'],
};

/**
 * Sinh lịch chiếu 60 ngày (`-pastDays .. +futureDays`) trên toàn bộ phòng chiếu,
 * tôn trọng định dạng chiếu thực tế của từng phim và bảo đảm không chồng lấp giờ chiếu.
 */
export function buildRichShowtimeSpecs({
  now = new Date(),
  cleaningMinutes = DEFAULT_CLEANING_MINUTES,
  movies,
  auditoriums,
  pastDays = RICH_PAST_DAYS,
  futureDays = RICH_FUTURE_DAYS,
}) {
  const activeMovies = movies
    .filter((movie) => movie.status === 'now_showing')
    .sort((a, b) => a.slug.localeCompare(b.slug));
  const sortedAuditoriums = [...auditoriums].sort((a, b) =>
    `${a.cinema_id}:${a.name}`.localeCompare(`${b.cinema_id}:${b.name}`),
  );

  if (activeMovies.length === 0 || sortedAuditoriums.length === 0) {
    return [];
  }

  const todayMidnightUtcMs = getVietnamMidnightUtcMs(now);
  const specs = [];

  for (let dayOffset = -pastDays; dayOffset <= futureDays; dayOffset += 1) {
    const dayMidnightUtcMs = todayMidnightUtcMs + dayOffset * DAY_MS;
    const { dateKey, isWeekend } = getVietnamDayInfo(dayMidnightUtcMs);
    const baseSlots = isWeekend ? WEEKEND_START_MINUTES : WEEKDAY_START_MINUTES;

    sortedAuditoriums.forEach((auditorium, audIndex) => {
      const compatibleMovies = activeMovies.filter((movie) => {
        const allowed = MOVIE_ALLOWED_FORMATS[movie.slug] ?? ['2D'];
        return allowed.includes(auditorium.format);
      });
      if (compatibleMovies.length === 0) return;

      // Lệch nhẹ 15 phút giữa các phòng để giờ bắt đầu phim trông tự nhiên như rạp thật.
      const staggerMinutes = (audIndex % 3) * 15;
      let prevEndMs = -Infinity;

      baseSlots.forEach((slotMinutes, slotIndex) => {
        const movieIndex = Math.abs(dayOffset + pastDays + audIndex * 3 + slotIndex * 2) % compatibleMovies.length;
        const movie = compatibleMovies[movieIndex];

        let startMs = dayMidnightUtcMs + (slotMinutes + staggerMinutes) * MINUTE_MS;
        if (startMs < prevEndMs) {
          startMs = prevEndMs + 15 * MINUTE_MS;
        }

        const endMs = startMs + (movie.duration_minutes + cleaningMinutes) * MINUTE_MS;
        // Không đẩy suất chiếu sang quá 01:30 sáng hôm sau
        if (endMs > dayMidnightUtcMs + (25 * 60 + 30) * MINUTE_MS) {
          return;
        }

        const startsAt = new Date(startMs);
        const endsAt = new Date(endMs);
        let status = 'on_sale';
        if (endsAt <= now) {
          status = 'completed';
        } else if (startsAt <= now && endsAt > now) {
          status = 'started';
        } else if (dayOffset === futureDays && slotIndex === baseSlots.length - 1) {
          // Giữ vài suất ở ngày cuối làm `draft` để Manager có thể demo mở bán.
          status = 'draft';
        }

        specs.push({
          cinemaId: auditorium.cinema_id,
          auditoriumId: auditorium.id,
          movieId: movie.id,
          format: auditorium.format,
          startsAt,
          endsAt,
          status,
          dayOffset,
          dateKey,
          isWeekend,
          slotIndex,
        });

        prevEndMs = endMs;
      });
    });
  }

  return specs;
}

/**
 * Gom ghế trong phòng thành các đơn vị chọn hợp lệ:
 * - Ghế `standard`/`vip` -> đơn vị 1 ghế `[seat]`.
 * - Ghế `couple` -> ghép đủ cặp `[seat1, seat2]` theo `couple_group`.
 */
function buildSelectableSeatUnits(seats) {
  const activeSeats = seats
    .filter((seat) => seat.is_active !== false)
    .sort((a, b) => a.row_label.localeCompare(b.row_label) || a.seat_number - b.seat_number);

  const units = [];
  const coupleMap = new Map();

  for (const seat of activeSeats) {
    if (seat.seat_type === 'couple' && seat.couple_group) {
      const pair = coupleMap.get(seat.couple_group) ?? [];
      pair.push(seat);
      coupleMap.set(seat.couple_group, pair);
    } else {
      units.push([seat]);
    }
  }

  for (const pair of coupleMap.values()) {
    if (pair.length === 2) {
      units.push(pair);
    }
  }

  return units;
}

/**
 * Sinh kế hoạch đơn đặt vé, ghế và bắp nước mẫu cho tập suất chiếu đã có trong CSDL.
 * Tập trung mật độ cao hơn vào cuối tuần và khung giờ tối để biểu đồ doanh thu trực quan.
 */
export function buildRichBookingPlans({
  now = new Date(),
  showtimes,
  seatsByAuditorium,
  pricingMap,
  concessions,
  customers,
  staffUserId,
}) {
  const rand = createSeededRandom(20261227);
  const plans = [];
  let sequence = 1;

  const sortedShowtimes = [...showtimes].sort(
    (a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime() || a.id.localeCompare(b.id),
  );

  const todayDateKey = getVietnamDayInfo(getVietnamMidnightUtcMs(now)).dateKey;

  for (const showtime of sortedShowtimes) {
    if (showtime.status === 'cancelled' || showtime.status === 'draft') continue;

    const startsAt = new Date(showtime.starts_at);
    const diffDays = Math.floor((startsAt.getTime() - now.getTime()) / DAY_MS);
    // Tạo đơn cho 15 ngày quá khứ và 3 ngày sắp tới (tránh làm đầy phòng quá xa).
    if (diffDays < -(RICH_PAST_DAYS + 1) || diffDays > 3) continue;

    const units = buildSelectableSeatUnits(seatsByAuditorium.get(showtime.auditorium_id) ?? []);
    if (units.length < 6) continue;

    const timeSlot = resolveVietnamTimeSlot(startsAt);
    const isWeekend = resolveVietnamDayType(startsAt) === 'weekend';
    const isPastOrStarted = showtime.status === 'completed' || showtime.status === 'started';

    const { dateKey } = getVietnamDayInfo(getVietnamMidnightUtcMs(startsAt));
    const isToday = dateKey === todayDateKey;

    // Đảm bảo 100% suất hôm nay và suất đã/đang chiếu có đơn để báo cáo lấp đầy trực quan.
    const sampleThreshold = isToday || isPastOrStarted ? 1 : 0.22;
    if (rand() > sampleThreshold) continue;

    let bookingCount;
    if (isToday) {
      bookingCount = 3 + Math.floor(rand() * 3);
    } else if (isPastOrStarted) {
      if (isWeekend && timeSlot === 'evening') bookingCount = 12 + Math.floor(rand() * 6);
      else if (timeSlot === 'evening' || isWeekend) bookingCount = 9 + Math.floor(rand() * 5);
      else bookingCount = 6 + Math.floor(rand() * 4);
    } else {
      bookingCount = 1 + Math.floor(rand() * 2);
    }

    let unitCursor = isPastOrStarted
      ? Math.floor(rand() * 4)
      : Math.floor(rand() * Math.max(1, Math.floor(units.length / 4)));

    for (let i = 0; i < bookingCount; i += 1) {
      const unitsWanted = isPastOrStarted ? 2 + Math.floor(rand() * 3) : 1 + Math.floor(rand() * 2);
      if (unitCursor + unitsWanted > units.length) break;

      const chosenSeats = [];
      for (let u = 0; u < unitsWanted; u += 1) {
        chosenSeats.push(...units[unitCursor + u]);
      }
      unitCursor += isPastOrStarted ? unitsWanted : unitsWanted + 1;

      // 8% đơn quá khứ ở trạng thái đã hủy (nhả ghế is_active=false) để phản ánh thực tế.
      const isCancelled = isPastOrStarted && rand() < 0.08;
      const status = isCancelled ? 'cancelled' : 'confirmed';

      // Gắn khoảng 35% đơn cho 2 tài khoản customer demo để màn hình Lịch sử đặt vé luôn có dữ liệu.
      let userId = null;
      let customerName;
      let customerEmail;
      let customerPhone;
      if (customers.length > 0 && rand() < 0.35) {
        const cust = customers[sequence % customers.length];
        userId = cust.id;
        customerName = cust.full_name;
        customerEmail = cust.email;
        customerPhone = cust.phone;
      } else {
        const guest = DEMO_GUEST_PROFILES[sequence % DEMO_GUEST_PROFILES.length];
        customerName = guest.name;
        customerEmail = guest.email;
        customerPhone = guest.phone;
      }

      const seatItems = chosenSeats.map((seat) => ({
        seatId: seat.id,
        priceVnd: resolveSeatPriceVnd({
          pricingMap,
          format: showtime.format,
          seatType: seat.seat_type,
          startsAt,
        }),
        isActive: status === 'confirmed',
      }));

      const concessionItems = [];
      if (concessions.length > 0 && rand() < 0.5) {
        const item = concessions[Math.floor(rand() * concessions.length)];
        const quantity = rand() < 0.75 ? 1 : 2;
        concessionItems.push({
          concessionId: item.id,
          quantity,
          unitPriceVnd: item.price_vnd,
        });
      }

      const seatsTotal = seatItems.reduce((sum, item) => sum + item.priceVnd, 0);
      const concessionsTotal = concessionItems.reduce((sum, item) => sum + item.unitPriceVnd * item.quantity, 0);

      // Đặt vé trước giờ chiếu từ 2 đến 36 giờ (không vượt quá `now`).
      const leadMs = (2 + Math.floor(rand() * 34)) * 60 * MINUTE_MS;
      const createdAt = new Date(Math.min(startsAt.getTime() - leadMs, now.getTime() - 5 * MINUTE_MS));

      let checkedInAt = null;
      let checkedInBy = null;
      if (status === 'confirmed' && isPastOrStarted && rand() < 0.85) {
        checkedInAt = new Date(startsAt.getTime() - (10 + Math.floor(rand() * 15)) * MINUTE_MS);
        checkedInBy = staffUserId ?? null;
      } else if (status === 'confirmed' && isToday && i === 0) {
        // Ít nhất 1 đơn đã vào rạp trên mỗi suất hôm nay để tiến độ soát vé luôn trực quan.
        checkedInAt = new Date(now.getTime() - (5 + Math.floor(rand() * 20)) * MINUTE_MS);
        checkedInBy = staffUserId ?? null;
      }

      const bookingCode = `${RICH_BOOKING_CODE_PREFIX}-${dateKey}-${String(sequence).padStart(4, '0')}`;
      sequence += 1;

      plans.push({
        bookingCode,
        userId,
        showtimeId: showtime.id,
        customerName,
        customerEmail,
        customerPhone,
        totalAmountVnd: seatsTotal + concessionsTotal,
        status,
        checkedInAt,
        checkedInBy,
        createdAt,
        seatItems,
        concessionItems,
      });
    }
  }

  return plans;
}

async function insertInChunks(trx, table, rows, conflictColumns) {
  for (let i = 0; i < rows.length; i += INSERT_CHUNK_SIZE) {
    const chunk = rows.slice(i, i + INSERT_CHUNK_SIZE);
    const query = trx(table).insert(chunk);
    if (conflictColumns) {
      await query.onConflict(conflictColumns).ignore();
    } else {
      await query;
    }
  }
}

/**
 * Nạp dữ liệu mẫu mở rộng theo kiểu idempotent.
 *
 * @param {import('knex').Knex} knex
 * @param {{ force?: boolean, now?: Date }} [options]
 */
export async function seed(knex, options = {}) {
  if (!options.force && !shouldRunRichDemoSeed()) {
    return;
  }

  const now = options.now ?? new Date();
  const cleaningMinutes = resolveCleaningMinutes();

  await knex.transaction(async (trx) => {
    // 1. Nạp bổ sung 10 phim + liên kết thể loại (idempotent)
    const genreRows = await trx('genres').select('id', 'slug');
    const genreIdBySlug = new Map(genreRows.map((row) => [row.slug, row.id]));

    const moviePayloads = RICH_DEMO_MOVIES.map(({ genreSlugs: _genreSlugs, ...movie }) => movie);
    await trx('movies').insert(moviePayloads).onConflict('slug').ignore();

    const allMovies = await trx('movies').select('id', 'slug', 'duration_minutes', 'status');
    const movieIdBySlug = new Map(allMovies.map((movie) => [movie.slug, movie.id]));

    const movieGenreLinks = [];
    for (const movie of RICH_DEMO_MOVIES) {
      const movieId = movieIdBySlug.get(movie.slug);
      if (!movieId) continue;
      for (const genreSlug of movie.genreSlugs) {
        const genreId = genreIdBySlug.get(genreSlug);
        if (genreId) {
          movieGenreLinks.push({ movie_id: movieId, genre_id: genreId });
        }
      }
    }
    if (movieGenreLinks.length > 0) {
      await insertInChunks(trx, 'movie_genres', movieGenreLinks, ['movie_id', 'genre_id']);
    }

    // 2. Sinh lịch chiếu 30 ngày (lọc trùng giờ trong bộ nhớ để tránh N+1 query)
    const auditoriums = await trx('auditoriums').where({ is_active: true }).select('id', 'cinema_id', 'name', 'format');

    const candidateShowtimes = buildRichShowtimeSpecs({
      now,
      cleaningMinutes,
      movies: allMovies,
      auditoriums,
    });

    const existingShowtimes = await trx('showtimes')
      .whereNot({ status: 'cancelled' })
      .select('id', 'auditorium_id', 'starts_at', 'ends_at');

    const rangesByAuditorium = new Map();
    for (const st of existingShowtimes) {
      const list = rangesByAuditorium.get(st.auditorium_id) ?? [];
      list.push([new Date(st.starts_at).getTime(), new Date(st.ends_at).getTime()]);
      rangesByAuditorium.set(st.auditorium_id, list);
    }

    const showtimesToInsert = [];
    for (const spec of candidateShowtimes) {
      const startMs = spec.startsAt.getTime();
      const endMs = spec.endsAt.getTime();
      const existingRanges = rangesByAuditorium.get(spec.auditoriumId) ?? [];
      const overlaps = existingRanges.some(([s, e]) => s < endMs && e > startMs);
      if (overlaps) continue;

      existingRanges.push([startMs, endMs]);
      rangesByAuditorium.set(spec.auditoriumId, existingRanges);

      showtimesToInsert.push({
        movie_id: spec.movieId,
        auditorium_id: spec.auditoriumId,
        cinema_id: spec.cinemaId,
        starts_at: spec.startsAt,
        ends_at: spec.endsAt,
        format: spec.format,
        status: spec.status,
      });
    }

    if (showtimesToInsert.length > 0) {
      await insertInChunks(trx, 'showtimes', showtimesToInsert);
    }

    // 3. Nếu đã có đơn mẫu `SEED-%` thì bỏ qua bước nạp booking để đảm bảo idempotent tuyệt đối
    const existingSeedBooking = await trx('bookings')
      .where('booking_code', 'like', `${RICH_BOOKING_CODE_PREFIX}-%`)
      .first('id');
    if (existingSeedBooking) {
      return;
    }

    const [allShowtimes, allSeats, pricingRows, concessions, users] = await Promise.all([
      trx('showtimes').whereNot({ status: 'cancelled' }).select('id', 'auditorium_id', 'format', 'starts_at', 'status'),
      trx('seats')
        .where({ is_active: true })
        .select('id', 'auditorium_id', 'row_label', 'seat_number', 'seat_type', 'couple_group', 'is_active'),
      trx('pricing_rules').select('format', 'seat_type', 'day_type', 'time_slot', 'price_vnd'),
      trx('concessions').where({ is_available: true }).select('id', 'price_vnd'),
      trx('users').select('id', 'email', 'full_name', 'phone', 'role'),
    ]);

    const seatsByAuditorium = new Map();
    for (const seat of allSeats) {
      const list = seatsByAuditorium.get(seat.auditorium_id) ?? [];
      list.push(seat);
      seatsByAuditorium.set(seat.auditorium_id, list);
    }

    const pricingMap = new Map(
      pricingRows.map((row) => [`${row.format}:${row.seat_type}:${row.day_type}:${row.time_slot}`, row.price_vnd]),
    );

    const customers = users.filter((user) => user.role === 'customer');
    const staffUser = users.find((user) => user.role === 'staff') ?? users.find((user) => user.role === 'manager');

    // Tránh đụng ghế đã có đơn hoạt động trước đó trong CSDL
    const occupiedSeats = await trx('booking_seats').where({ is_active: true }).select('showtime_id', 'seat_id');
    const occupiedSet = new Set(occupiedSeats.map((row) => `${row.showtime_id}:${row.seat_id}`));

    const rawPlans = buildRichBookingPlans({
      now,
      showtimes: allShowtimes,
      seatsByAuditorium,
      pricingMap,
      concessions,
      customers,
      staffUserId: staffUser?.id ?? null,
    });

    const bookingRows = [];
    const acceptedPlans = [];
    for (const plan of rawPlans) {
      if (plan.status === 'confirmed') {
        const hasOccupied = plan.seatItems.some((item) => occupiedSet.has(`${plan.showtimeId}:${item.seatId}`));
        if (hasOccupied) continue;
        for (const item of plan.seatItems) {
          occupiedSet.add(`${plan.showtimeId}:${item.seatId}`);
        }
      }

      acceptedPlans.push(plan);
      bookingRows.push({
        booking_code: plan.bookingCode,
        user_id: plan.userId,
        showtime_id: plan.showtimeId,
        customer_name: plan.customerName,
        customer_email: plan.customerEmail,
        customer_phone: plan.customerPhone,
        total_amount_vnd: plan.totalAmountVnd,
        status: plan.status,
        checked_in_at: plan.checkedInAt,
        checked_in_by: plan.checkedInBy,
        created_at: plan.createdAt,
        updated_at: plan.createdAt,
      });
    }

    if (bookingRows.length === 0) return;

    await insertInChunks(trx, 'bookings', bookingRows, ['booking_code']);

    const insertedBookings = await trx('bookings')
      .whereIn(
        'booking_code',
        acceptedPlans.map((plan) => plan.bookingCode),
      )
      .select('id', 'booking_code');
    const bookingIdByCode = new Map(insertedBookings.map((row) => [row.booking_code, row.id]));

    const seatRows = [];
    const concessionRows = [];

    for (const plan of acceptedPlans) {
      const bookingId = bookingIdByCode.get(plan.bookingCode);
      if (!bookingId) continue;

      for (const item of plan.seatItems) {
        seatRows.push({
          booking_id: bookingId,
          showtime_id: plan.showtimeId,
          seat_id: item.seatId,
          price_vnd: item.priceVnd,
          is_active: item.isActive,
          created_at: plan.createdAt,
        });
      }

      for (const item of plan.concessionItems) {
        concessionRows.push({
          booking_id: bookingId,
          concession_id: item.concessionId,
          quantity: item.quantity,
          unit_price_vnd: item.unitPriceVnd,
          created_at: plan.createdAt,
        });
      }
    }

    if (seatRows.length > 0) {
      await insertInChunks(trx, 'booking_seats', seatRows, ['booking_id', 'seat_id']);
    }
    if (concessionRows.length > 0) {
      await insertInChunks(trx, 'booking_concessions', concessionRows, ['booking_id', 'concession_id']);
    }
  });
}
