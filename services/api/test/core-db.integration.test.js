import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDb } from '../src/db/knex.js';
import { DEMO_AUDITORIUMS, DEMO_CINEMAS, NGUYEN_VAN_CU_SLUG } from '../src/db/seeds/02_cinemas_auditoriums_seats.js';
import { DEMO_GENRES, DEMO_MOVIES } from '../src/db/seeds/03_genres_movies.js';
import { buildPricingRules, DEMO_CONCESSIONS } from '../src/db/seeds/04_pricing_and_concessions.js';

/**
 * Kiểm thử tích hợp migrations & seeds trên PostgreSQL 17 thật (CI cấp `TEST_CORE_DATABASE_URL`).
 * Local không cấu hình biến này sẽ tự động skip để `npm test` không phụ thuộc DB.
 */
const DB_URL = process.env.TEST_CORE_DATABASE_URL;

describe.skipIf(!DB_URL)('Core DB migrations & seeds (PostgreSQL 17)', () => {
  let db;

  beforeAll(() => {
    db = createDb(DB_URL, { pool: { max: 2 } });
    vi.stubEnv('BCRYPT_ROUNDS', '4');
  });

  // Cô lập hoàn toàn từng test case (không phụ thuộc thứ tự chạy `it`).
  beforeEach(async () => {
    await db.migrate.rollback(undefined, true);
    await db.migrate.latest();
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await db?.destroy();
  });

  it('chạy seed lần đầu nạp đủ dữ liệu mẫu, gắn cinema_id cho manager/staff và mọi couple_group có đúng 2 ghế', async () => {
    await db.seed.run();

    const [{ count: cinemaCount }] = await db('cinemas').count('*');
    const [{ count: auditoriumCount }] = await db('auditoriums').count('*');
    const [{ count: genreCount }] = await db('genres').count('*');
    const [{ count: movieCount }] = await db('movies').count('*');
    const [{ count: pricingCount }] = await db('pricing_rules').count('*');
    const [{ count: concessionCount }] = await db('concessions').count('*');

    expect(Number(cinemaCount)).toBe(DEMO_CINEMAS.length);
    expect(Number(auditoriumCount)).toBe(DEMO_AUDITORIUMS.length);
    expect(Number(genreCount)).toBe(DEMO_GENRES.length);
    expect(Number(movieCount)).toBe(DEMO_MOVIES.length);
    expect(Number(pricingCount)).toBe(buildPricingRules().length);
    expect(Number(concessionCount)).toBe(DEMO_CONCESSIONS.length);

    const nvcCinema = await db('cinemas').where({ slug: NGUYEN_VAN_CU_SLUG }).first('id');
    const scopedUsers = await db('users')
      .whereIn('email', ['manager.nvc@cinemavn.demo', 'staff.nvc@cinemavn.demo'])
      .select('email', 'cinema_id');
    expect(scopedUsers).toHaveLength(2);
    for (const user of scopedUsers) {
      expect(user.cinema_id).toBe(nvcCinema.id);
    }

    const badCoupleGroups = await db('seats')
      .whereNotNull('couple_group')
      .groupBy('auditorium_id', 'couple_group')
      .havingRaw('count(*) <> 2')
      .select('auditorium_id', 'couple_group');
    expect(badCoupleGroups).toHaveLength(0);
  });

  it('chạy seed lần hai idempotent: bảo toàn chỉnh sửa Admin, không tái sinh ghế đã xóa và không lỗi khi đổi slug genre', async () => {
    await db.seed.run();

    // Admin tắt 1 ghế và tùy chỉnh xóa 1 ghế đôi + đổi ghế còn lại sang standard (chứng minh R-002)
    const firstSeat = await db('seats').where({ seat_type: 'standard' }).orderBy('id').first('id');
    await db('seats').where({ id: firstSeat.id }).update({ is_active: false });

    const sampleCoupleSeat = await db('seats').whereNotNull('couple_group').orderBy('id').first();
    const couplePair = await db('seats')
      .where({ auditorium_id: sampleCoupleSeat.auditorium_id, couple_group: sampleCoupleSeat.couple_group })
      .orderBy('seat_number');
    expect(couplePair).toHaveLength(2);
    await db('seats').where({ id: couplePair[0].id }).update({ seat_type: 'standard', couple_group: null });
    await db('seats').where({ id: couplePair[1].id }).del();

    // Admin đổi giá combo và đổi slug của 1 thể loại nhưng giữ nguyên name (chứng minh R-001)
    await db('concessions').where({ code: 'COMBO_SOLO' }).update({ price_vnd: 99000 });
    await db('genres').where({ slug: 'hanh-dong' }).update({ slug: 'action' });

    const beforeCounts = {
      seats: Number((await db('seats').count('*').first()).count),
      genres: Number((await db('genres').count('*').first()).count),
      pricing: Number((await db('pricing_rules').count('*').first()).count),
      concessions: Number((await db('concessions').count('*').first()).count),
    };

    await db.seed.run();

    expect(Number((await db('seats').count('*').first()).count)).toBe(beforeCounts.seats);
    expect(Number((await db('genres').count('*').first()).count)).toBe(beforeCounts.genres);
    expect(Number((await db('pricing_rules').count('*').first()).count)).toBe(beforeCounts.pricing);
    expect(Number((await db('concessions').count('*').first()).count)).toBe(beforeCounts.concessions);

    const deletedSeatAfter = await db('seats').where({ id: couplePair[1].id }).first();
    expect(deletedSeatAfter).toBeUndefined();

    const orphanCoupleGroups = await db('seats')
      .whereNotNull('couple_group')
      .groupBy('auditorium_id', 'couple_group')
      .havingRaw('count(*) <> 2')
      .select('auditorium_id', 'couple_group');
    expect(orphanCoupleGroups).toHaveLength(0);

    const seatAfter = await db('seats').where({ id: firstSeat.id }).first('is_active');
    const comboAfter = await db('concessions').where({ code: 'COMBO_SOLO' }).first('price_vnd');
    expect(seatAfter.is_active).toBe(false);
    expect(comboAfter.price_vnd).toBe(99000);
  });

  it('trigger updated_at hoạt động đúng với baseline INSERT cũ và các ràng buộc FK/UNIQUE/CHECK chặn dữ liệu sai', async () => {
    await db.seed.run();

    // Chứng minh R-003: INSERT trực tiếp mốc cũ 2020 (BEFORE UPDATE không chạy khi INSERT), rồi UPDATE name
    const baseline = new Date('2020-01-01T00:00:00Z');
    const [tempCinema] = await db('cinemas')
      .insert({
        name: 'Rạp Kiểm Thử Trigger',
        slug: 'rap-kiem-thu-trigger',
        address: '1 Đường Test',
        city: 'TP. Hồ Chí Minh',
        created_at: baseline,
        updated_at: baseline,
      })
      .returning(['id', 'updated_at']);
    expect(new Date(tempCinema.updated_at).toISOString()).toBe('2020-01-01T00:00:00.000Z');

    await db('cinemas').where({ id: tempCinema.id }).update({ name: 'Rạp Kiểm Thử Trigger (Đã Sửa)' });
    const afterUpdate = await db('cinemas').where({ id: tempCinema.id }).first('updated_at');
    expect(new Date(afterUpdate.updated_at).getTime()).toBeGreaterThan(baseline.getTime());

    // Chứng minh ON DELETE SET NULL trên fk_users_cinema_id khi xóa rạp trống không có phòng chiếu
    const [tempUser] = await db('users')
      .insert({
        email: 'staff.temp@cinemavn.demo',
        password_hash: 'hash-placeholder',
        full_name: 'Nhân Viên Tạm',
        role: 'staff',
        cinema_id: tempCinema.id,
      })
      .returning(['id']);
    await db('cinemas').where({ id: tempCinema.id }).del();
    const userAfterCinemaDelete = await db('users').where({ id: tempUser.id }).first('cinema_id');
    expect(userAfterCinemaDelete.cinema_id).toBeNull();

    // Không cho phép xóa rạp còn phòng chiếu (ON DELETE RESTRICT)
    const nvcCinema = await db('cinemas').where({ slug: NGUYEN_VAN_CU_SLUG }).first('id');
    await expect(db('cinemas').where({ id: nvcCinema.id }).del()).rejects.toThrow();

    // Vi phạm UNIQUE trên cinemas.slug
    await expect(
      db('cinemas').insert({
        name: 'Trùng Slug',
        slug: NGUYEN_VAN_CU_SLUG,
        address: '2 Đường Test',
        city: 'TP. Hồ Chí Minh',
      }),
    ).rejects.toThrow();

    // Không cho phép ghế standard có couple_group
    const aud = await db('auditoriums').first('id');
    await expect(
      db('seats').insert({
        auditorium_id: aud.id,
        row_label: 'Z',
        seat_number: 40,
        seat_type: 'standard',
        couple_group: 'Z-01',
      }),
    ).rejects.toThrow();

    // Không cho phép pricing_rules có start_time >= end_time hoặc price_vnd < 0
    await expect(
      db('pricing_rules').insert({
        name: 'Invalid range',
        format: '2D',
        seat_type: 'standard',
        day_type: 'weekday',
        time_slot: 'custom_invalid_range',
        start_time: '18:00:00',
        end_time: '17:00:00',
        price_vnd: 80000,
      }),
    ).rejects.toThrow();

    await expect(
      db('pricing_rules').insert({
        name: 'Negative price',
        format: '2D',
        seat_type: 'standard',
        day_type: 'weekday',
        time_slot: 'custom_negative_price',
        start_time: '08:00:00',
        end_time: '10:00:00',
        price_vnd: -1000,
      }),
    ).rejects.toThrow();

    // Không cho phép concessions có price_vnd < 0
    await expect(
      db('concessions').insert({
        code: 'INVALID_PRICE',
        name: 'Combo Giá Âm',
        price_vnd: -500,
      }),
    ).rejects.toThrow();
  });

  it('migration đổi tên thương hiệu cập nhật dữ liệu mẫu cũ, giữ tên Admin đã sửa và hoàn tác được', async () => {
    const migration = '20261228110000_rename_brand_to_cinevn.js';
    await db.migrate.down({ name: migration });
    await db('cinemas').insert([
      { name: 'CinemaVN Bà Triệu', slug: 'cinemavn-ba-trieu', address: '191 Bà Triệu', city: 'Hà Nội' },
      { name: 'Rạp Admin đã đổi tên', slug: 'cinemavn-thao-dien', address: '12 Quốc Hương', city: 'TP. Hồ Chí Minh' },
    ]);
    const namesBySlug = () => db('cinemas').orderBy('slug').pluck('name');

    await db.migrate.up({ name: migration });
    expect(await namesBySlug()).toEqual(['CineVN Bà Triệu', 'Rạp Admin đã đổi tên']);

    await db.migrate.down({ name: migration });
    expect(await namesBySlug()).toEqual(['CinemaVN Bà Triệu', 'Rạp Admin đã đổi tên']);
  });

  it('hoàn tác toàn bộ migration xóa sạch bảng lẫn function trigger rồi migrate:latest lại thành công', async () => {
    await db.migrate.rollback(undefined, true);

    const remainingTables = await db('pg_tables')
      .where({ schemaname: 'public' })
      .whereNot('tablename', 'like', 'knex_%');
    expect(remainingTables).toHaveLength(0);

    const remainingFn = await db('pg_proc').where({ proname: 'cinema_core_set_updated_at' });
    expect(remainingFn).toHaveLength(0);

    await db.migrate.latest();
    const tables = await db('pg_tables').where({ schemaname: 'public' }).pluck('tablename');
    expect(tables).toEqual(
      expect.arrayContaining([
        'users',
        'cinemas',
        'auditoriums',
        'seats',
        'genres',
        'movies',
        'movie_genres',
        'pricing_rules',
        'concessions',
      ]),
    );
  });
});
