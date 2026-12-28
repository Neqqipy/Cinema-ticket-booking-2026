import { expect } from '@playwright/test';
import { createUniqueId, DEMO_ACCOUNTS, E2E_API_URL, E2E_PAYMENT_ORIGIN } from './env.js';

const cachedSessions = new Map();

export function buildAuthHeaders(accessToken, extra = {}) {
  const headers = {
    'x-request-id': createUniqueId('req'),
    ...extra,
  };
  if (accessToken) {
    headers.authorization = `Bearer ${accessToken}`;
  }
  return headers;
}

function extractCookieValue(setCookieHeader, cookieName) {
  if (!setCookieHeader) {
    return null;
  }
  const list = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader];
  for (const entry of list) {
    const match = new RegExp(`(?:^|\\n)\\s*${cookieName}=([^;\\r\\n]+)`).exec(entry);
    if (match?.[1]) {
      return match[1];
    }
  }
  return null;
}

/**
 * Lưu phiên API vào bộ nhớ đệm của worker để tránh gọi lặp lại `POST /auth/login`
 * vượt ngưỡng rate limit mặc định (`LOGIN_RATE_LIMIT_MAX=10` mỗi phút).
 */
export function cacheApiSession(email, session) {
  if (!email || !session?.accessToken) {
    return;
  }
  cachedSessions.set(email.toLowerCase(), {
    ...session,
    cachedAt: Date.now(),
  });
}

/**
 * Đăng nhập trực tiếp qua API `/api/v1/auth/login` (ưu tiên tái sử dụng token còn hạn trong cùng lượt chạy).
 */
export async function loginViaApi(request, accountKeyOrCredentials, { useCache = true } = {}) {
  const credentials =
    typeof accountKeyOrCredentials === 'string' ? DEMO_ACCOUNTS[accountKeyOrCredentials] : accountKeyOrCredentials;

  expect(credentials?.email, `Không tìm thấy cấu hình tài khoản "${accountKeyOrCredentials}"`).toBeTruthy();

  const cacheKey = credentials.email.toLowerCase();
  if (useCache) {
    const existing = cachedSessions.get(cacheKey);
    if (existing && Date.now() - existing.cachedAt < 10 * 60_000) {
      return existing;
    }
  }

  const response = await request.post(`${E2E_API_URL}/auth/login`, {
    headers: buildAuthHeaders(null),
    data: {
      email: credentials.email,
      password: credentials.password,
    },
  });

  expect(response.status(), `Đăng nhập API thất bại cho ${credentials.email} (HTTP ${response.status()})`).toBe(200);

  const body = await response.json();
  const setCookieHeaders = response
    .headersArray()
    .filter((item) => item.name.toLowerCase() === 'set-cookie')
    .map((item) => item.value);

  const session = {
    accessToken: body?.data?.accessToken,
    user: body?.data?.user,
    refreshToken: extractCookieValue(setCookieHeaders, 'refresh_token'),
  };

  if (useCache) {
    cacheApiSession(credentials.email, session);
  }
  return session;
}

/**
 * Khởi tạo một bộ dữ liệu cô lập hoàn toàn (Cụm rạp hoặc dùng cụm rạp chỉ định + Phòng chiếu có ghế thường/VIP/ghế đôi
 * + Phim + Suất chiếu `on_sale`) cho từng test case. Nhờ vậy kịch bản chạy lặp lại bao nhiêu lần trên cùng Docker volume
 * cũng không bị đụng ghế đã giữ/đặt.
 */
export async function provisionIsolatedShowtime(
  request,
  { cinemaId: existingCinemaId = null, format = '2D', status = 'on_sale', hoursFromNow = 24 } = {},
) {
  const uid = createUniqueId('iso').toLowerCase();
  const adminSession = await loginViaApi(request, 'admin');
  const headers = buildAuthHeaders(adminSession.accessToken);

  let cinema = null;
  let ownsCinema = false;

  if (existingCinemaId) {
    cinema = { id: existingCinemaId };
  } else {
    const cinemaRes = await request.post(`${E2E_API_URL}/cinemas`, {
      headers,
      data: {
        name: `CineVN E2E ${uid}`,
        slug: `cinevn-e2e-${uid}`,
        city: 'TP. Hồ Chí Minh',
        address: `227 Nguyễn Văn Cừ, Quận 5 (${uid})`,
        isActive: true,
      },
    });
    expect(cinemaRes.status(), 'Tạo cụm rạp cô lập cho E2E thất bại').toBe(201);
    cinema = (await cinemaRes.json()).data;
    ownsCinema = true;
  }

  const auditoriumRes = await request.post(`${E2E_API_URL}/auditoriums`, {
    headers,
    data: {
      cinemaId: cinema.id,
      name: `Phòng E2E ${uid}`,
      format,
      rowCount: 6,
      colCount: 8,
      vipRows: ['D'],
      coupleRows: ['F'],
      isActive: true,
      generateSeats: true,
    },
  });
  expect(auditoriumRes.status(), 'Tạo phòng chiếu cô lập cho E2E thất bại').toBe(201);
  const auditorium = (await auditoriumRes.json()).data;

  const movieRes = await request.post(`${E2E_API_URL}/movies`, {
    headers,
    data: {
      title: `Hành Tinh Cát E2E ${uid}`,
      slug: `hanh-tinh-cat-e2e-${uid}`,
      description: 'Phim kiểm thử tự động E2E với dữ liệu cô lập theo từng lượt chạy.',
      durationMinutes: 105,
      releaseDate: '2026-12-20',
      ageRating: 'T13',
      language: 'Tiếng Việt',
      status: 'now_showing',
      genreIds: [],
    },
  });
  expect(movieRes.status(), 'Tạo phim cô lập cho E2E thất bại').toBe(201);
  const movie = (await movieRes.json()).data;

  const startsAt = new Date(Date.now() + hoursFromNow * 60 * 60 * 1000).toISOString();
  const showtimeRes = await request.post(`${E2E_API_URL}/showtimes`, {
    headers,
    data: {
      cinemaId: cinema.id,
      auditoriumId: auditorium.id,
      movieId: movie.id,
      startsAt,
      format,
    },
  });
  expect(showtimeRes.status(), 'Tạo suất chiếu cô lập cho E2E thất bại').toBe(201);
  let showtime = (await showtimeRes.json()).data;

  if (status !== 'draft') {
    const transitionRes = await request.patch(`${E2E_API_URL}/showtimes/${encodeURIComponent(showtime.id)}/status`, {
      headers,
      data: { status },
    });
    expect(transitionRes.status(), `Chuyển trạng thái suất chiếu sang ${status} thất bại`).toBe(200);
    showtime = (await transitionRes.json()).data;
  }

  async function cleanup() {
    const cleanupHeaders = buildAuthHeaders(adminSession.accessToken);
    if (showtime?.id) {
      if (showtime.status === 'draft') {
        await request
          .delete(`${E2E_API_URL}/showtimes/${encodeURIComponent(showtime.id)}`, { headers: cleanupHeaders })
          .catch(() => {});
      } else {
        await request
          .patch(`${E2E_API_URL}/showtimes/${encodeURIComponent(showtime.id)}/status`, {
            headers: cleanupHeaders,
            data: { status: 'cancelled' },
          })
          .catch(() => {});
      }
    }
    if (movie?.id) {
      const delMovie = await request
        .delete(`${E2E_API_URL}/movies/${encodeURIComponent(movie.id)}`, { headers: cleanupHeaders })
        .catch(() => null);
      if (!delMovie || !delMovie.ok()) {
        await request
          .patch(`${E2E_API_URL}/movies/${encodeURIComponent(movie.id)}`, {
            headers: cleanupHeaders,
            data: { status: 'ended' },
          })
          .catch(() => {});
      }
    }
    if (auditorium?.id) {
      const delAud = await request
        .delete(`${E2E_API_URL}/auditoriums/${encodeURIComponent(auditorium.id)}`, { headers: cleanupHeaders })
        .catch(() => null);
      if (!delAud || !delAud.ok()) {
        await request
          .patch(`${E2E_API_URL}/auditoriums/${encodeURIComponent(auditorium.id)}`, {
            headers: cleanupHeaders,
            data: { isActive: false },
          })
          .catch(() => {});
      }
    }
    if (ownsCinema && cinema?.id) {
      const delCinema = await request
        .delete(`${E2E_API_URL}/cinemas/${encodeURIComponent(cinema.id)}`, { headers: cleanupHeaders })
        .catch(() => null);
      if (!delCinema || !delCinema.ok()) {
        await request
          .patch(`${E2E_API_URL}/cinemas/${encodeURIComponent(cinema.id)}`, {
            headers: cleanupHeaders,
            data: { isActive: false },
          })
          .catch(() => {});
      }
    }
  }

  return {
    adminSession,
    cinema,
    auditorium,
    movie,
    showtime,
    cleanup,
  };
}

/**
 * Tạo và xác nhận thanh toán trọn luồng qua API + Payment Service cho một đơn vé Guest
 * để phục vụ kịch bản Staff soát vé QR (Luồng 5) hoàn toàn độc lập, không phụ thuộc dữ liệu seed.
 */
export async function createConfirmedBookingViaApi(
  request,
  { showtimeId, seatCodes = ['A1', 'A2'], customerName, customerEmail, customerPhone = '0909123456' },
) {
  const seatsRes = await request.get(`${E2E_API_URL}/showtimes/${encodeURIComponent(showtimeId)}/seats`, {
    headers: buildAuthHeaders(null),
  });
  expect(seatsRes.status(), 'Không thể tải danh sách ghế của suất chiếu cô lập').toBe(200);
  const seats = (await seatsRes.json())?.data?.seats ?? [];

  const seatIds = seatCodes.map((code) => {
    const found = seats.find((item) => `${item.rowLabel}${item.seatNumber}` === code);
    expect(found?.id, `Không tìm thấy ghế ${code} trong suất chiếu ${showtimeId}`).toBeTruthy();
    return found.id;
  });

  const holdRes = await request.post(`${E2E_API_URL}/holds`, {
    headers: buildAuthHeaders(null),
    data: { showtimeId, seatIds },
  });
  expect(holdRes.status(), 'Giữ ghế qua API cho vé kiểm thử Staff check-in thất bại').toBe(201);
  const holdToken = (await holdRes.json())?.data?.holdToken;
  expect(holdToken).toBeTruthy();

  const bookingRes = await request.post(`${E2E_API_URL}/bookings`, {
    headers: buildAuthHeaders(null, { 'x-hold-token': holdToken }),
    data: {
      showtimeId,
      concessions: [],
      customer: {
        name: customerName,
        email: customerEmail,
        phone: customerPhone,
      },
    },
  });
  expect(bookingRes.status(), 'Tạo đơn đặt vé qua API thất bại').toBe(201);
  const createdBooking = (await bookingRes.json())?.data;
  const checkoutUrl = createdBooking?.payment?.checkoutUrl;
  expect(checkoutUrl, 'Đơn đặt vé thiếu checkoutUrl từ Payment Service').toBeTruthy();

  const parsedCheckout = new URL(checkoutUrl, `${E2E_PAYMENT_ORIGIN}/`);
  const confirmUrl = `${parsedCheckout.origin}${parsedCheckout.pathname}/confirm${parsedCheckout.search}`;
  const confirmRes = await request.post(confirmUrl, {
    data: { outcome: 'succeeded' },
  });
  expect(confirmRes.status(), 'Xác nhận thanh toán giả lập trên Payment Service thất bại').toBe(200);

  let confirmedBooking = null;
  await expect
    .poll(
      async () => {
        const lookupRes = await request.post(`${E2E_API_URL}/bookings/lookup`, {
          headers: buildAuthHeaders(null),
          data: { bookingCode: createdBooking.bookingCode, email: customerEmail },
        });
        if (!lookupRes.ok()) return '';
        const payload = (await lookupRes.json())?.data;
        if (payload?.status === 'confirmed') {
          confirmedBooking = payload;
          return payload.status;
        }
        return payload?.status ?? '';
      },
      {
        timeout: 15_000,
        intervals: [250, 500, 1000],
        message: `Đơn ${createdBooking.bookingCode} chưa chuyển sang trạng thái confirmed sau webhook thanh toán`,
      },
    )
    .toBe('confirmed');

  return confirmedBooking;
}
