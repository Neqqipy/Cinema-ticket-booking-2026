import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createDb } from '../src/db/knex.js';
import { createConcessionsService } from '../src/modules/pricing/concessions.service.js';
import { createPricingRulesService } from '../src/modules/pricing/pricing-rules.service.js';

const DB_URL = process.env.TEST_CORE_DATABASE_URL;

describe.skipIf(!DB_URL)('PostgreSQL 17 integration: Pricing Rules & Concessions (Issue #20)', () => {
  /** @type {import('knex').Knex} */
  let db;
  let app;
  let seededShowtimeId;

  const createdRuleIds = [];
  const createdConcessionIds = [];
  const createdBookingIds = [];
  const pausedSeedRuleIds = [];

  const allowAdmin = (req, _res, next) => {
    req.auth = { userId: '00000000-0000-4000-8000-000000000020', role: 'admin', cinemaId: null };
    next();
  };

  beforeAll(async () => {
    db = createDb(DB_URL, { pool: { min: 1, max: 4 } });
    // Đảm bảo schema luôn tồn tại kể cả khi chạy độc lập trên CSDL trống của CI
    await db.migrate.latest();
    let seededShowtime = await db('showtimes').orderBy('starts_at').first('id');
    if (!seededShowtime) {
      await db.seed.run();
      seededShowtime = await db('showtimes').orderBy('starts_at').first('id');
    }
    seededShowtimeId = seededShowtime.id;

    // Tạm tắt is_active trên 3 chiều test riêng để cô lập với dữ liệu seed 24h (00:00:00–24:00:00); sẽ khôi phục trong afterAll
    const paused = await db('pricing_rules')
      .where({ is_active: true })
      .where((qb) => {
        qb.where({ format: '3D', seat_type: 'couple', day_type: 'weekday' })
          .orWhere({ format: '3D', seat_type: 'vip', day_type: 'weekday' })
          .orWhere({ format: 'IMAX', seat_type: 'vip', day_type: 'weekday' });
      })
      .update({ is_active: false })
      .returning(['id']);
    pausedSeedRuleIds.push(...paused.map((r) => r.id));

    const pricingRulesService = createPricingRulesService({ db });
    const concessionsService = createConcessionsService({ db });
    app = createApp({ pricingRulesService, concessionsService, requireAdmin: allowAdmin });
  });

  afterAll(async () => {
    if (createdBookingIds.length > 0) {
      await db('bookings').whereIn('id', createdBookingIds).del();
    }
    if (createdConcessionIds.length > 0) {
      await db('concessions').whereIn('id', createdConcessionIds).del();
    }
    if (createdRuleIds.length > 0) {
      await db('pricing_rules').whereIn('id', createdRuleIds).del();
    }
    if (pausedSeedRuleIds.length > 0) {
      await db('pricing_rules').whereIn('id', pausedSeedRuleIds).update({ is_active: true });
    }
    await db.destroy();
  });

  it('CRUD Concessions đầy đủ, giữ nguyên trường không truyền khi PATCH và chặn xóa khi đang có booking_concessions', async () => {
    const uniqueSuffix = Date.now().toString().slice(-6);
    const code = `IT20_COMBO_${uniqueSuffix}`;

    const createRes = await request(app).post('/api/v1/concessions').send({
      code,
      name: 'Combo Integration Test',
      description: 'Mô tả ban đầu',
      priceVnd: 95000,
      imageUrl: '/images/concessions/it20.jpg',
    });
    expect(createRes.status).toBe(201);
    const concessionId = createRes.body.data.id;
    createdConcessionIds.push(concessionId);
    expect(createRes.body.data.isAvailable).toBe(true);

    // Trùng code -> 409 CONCESSION_CODE_CONFLICT
    const dupRes = await request(app).post('/api/v1/concessions').send({
      code,
      name: 'Combo Trùng Mã',
      priceVnd: 99000,
    });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('CONCESSION_CODE_CONFLICT');

    // PATCH 1 trường không được làm mất description / isAvailable
    const patchRes = await request(app)
      .patch(`/api/v1/concessions/${concessionId}`)
      .send({ priceVnd: 105000, isAvailable: false });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.priceVnd).toBe(105000);
    expect(patchRes.body.data.isAvailable).toBe(false);
    expect(patchRes.body.data.description).toBe('Mô tả ban đầu');

    // PATCH chỉ sửa name phải giữ nguyên isAvailable = false
    const patchNameRes = await request(app)
      .patch(`/api/v1/concessions/${concessionId}`)
      .send({ name: 'Combo Integration Updated' });
    expect(patchNameRes.status).toBe(200);
    expect(patchNameRes.body.data.isAvailable).toBe(false);

    // Gắn vào booking_concessions -> DELETE bị chặn 409 CONCESSION_IN_USE
    const [booking] = await db('bookings')
      .insert({
        booking_code: `IT20-${uniqueSuffix}`,
        showtime_id: seededShowtimeId,
        customer_name: 'Khách Test #20',
        customer_email: `it20_${uniqueSuffix}@example.com`,
        total_amount_vnd: 105000,
        status: 'confirmed',
      })
      .returning(['id']);
    createdBookingIds.push(booking.id);

    await db('booking_concessions').insert({
      booking_id: booking.id,
      concession_id: concessionId,
      quantity: 1,
      unit_price_vnd: 105000,
    });

    const delBlockedRes = await request(app).delete(`/api/v1/concessions/${concessionId}`);
    expect(delBlockedRes.status).toBe(409);
    expect(delBlockedRes.body.error.code).toBe('CONCESSION_IN_USE');

    // Sau khi bỏ tham chiếu booking -> DELETE thành công 204
    await db('bookings').where({ id: booking.id }).del();
    const delOkRes = await request(app).delete(`/api/v1/concessions/${concessionId}`);
    expect(delOkRes.status).toBe(204);
  });

  it('CRUD Pricing Rules hỗ trợ couple & endTime=24:00:00, cho phép khung giờ kề nhau nửa mở và chặn chồng lấp', async () => {
    const tag = `it20_${Date.now().toString().slice(-5)}`;
    // Dùng tổ hợp IMAX / couple / weekend và dọn trước nếu đã tồn tại để test cô lập hoàn toàn
    await db('pricing_rules')
      .where({ format: 'IMAX', seat_type: 'couple', day_type: 'weekend' })
      .where('time_slot', 'like', 'it20_%')
      .del();

    const slot1Res = await request(app)
      .post('/api/v1/pricing-rules')
      .send({
        name: 'IMAX Couple Test Khung 1',
        format: 'IMAX',
        seatType: 'couple',
        dayType: 'weekend',
        timeSlot: `${tag}_a`,
        startTime: '00:00:00',
        endTime: '03:00:00',
        priceVnd: 260000,
        isActive: false,
      });
    expect(slot1Res.status).toBe(201);
    createdRuleIds.push(slot1Res.body.data.id);

    // Tạo 2 rule active kề nhau trên chiều 3D / couple / weekday (seed 00:00:00–24:00:00 đã được tạm tắt ở beforeAll)
    const adj1 = await request(app)
      .post('/api/v1/pricing-rules')
      .send({
        name: 'Test Nửa Mở 00:00-03:00',
        format: '3D',
        seatType: 'couple',
        dayType: 'weekday',
        timeSlot: `${tag}_early1`,
        startTime: '00:00:00',
        endTime: '03:00:00',
        priceVnd: 200000,
      });
    expect(adj1.status).toBe(201);
    createdRuleIds.push(adj1.body.data.id);

    const adj2 = await request(app)
      .post('/api/v1/pricing-rules')
      .send({
        name: 'Test Nửa Mở Kề 03:00-06:00',
        format: '3D',
        seatType: 'couple',
        dayType: 'weekday',
        timeSlot: `${tag}_early2`,
        startTime: '03:00:00',
        endTime: '06:00:00',
        priceVnd: 210000,
      });
    expect(adj2.status).toBe(201);
    createdRuleIds.push(adj2.body.data.id);

    // Chồng lấp với adj1 (02:00 - 04:00) -> 409 PRICING_RULE_OVERLAP
    const overlapRes = await request(app)
      .post('/api/v1/pricing-rules')
      .send({
        name: 'Test Chồng Lấp',
        format: '3D',
        seatType: 'couple',
        dayType: 'weekday',
        timeSlot: `${tag}_overlap`,
        startTime: '02:00:00',
        endTime: '04:00:00',
        priceVnd: 220000,
      });
    expect(overlapRes.status).toBe(409);
    expect(overlapRes.body.error.code).toBe('PRICING_RULE_OVERLAP');

    // Hỗ trợ endTime = '24:00:00' (inactive để không đụng seed nếu seed có late_night)
    const midnightRes = await request(app)
      .post('/api/v1/pricing-rules')
      .send({
        name: 'Test Mốc 24:00:00',
        format: '3D',
        seatType: 'couple',
        dayType: 'weekday',
        timeSlot: `${tag}_midnight`,
        startTime: '22:00:00',
        endTime: '24:00:00',
        priceVnd: 230000,
        isActive: false,
      });
    expect(midnightRes.status).toBe(201);
    createdRuleIds.push(midnightRes.body.data.id);
    expect(midnightRes.body.data.endTime).toBe('24:00:00');
  });

  it('xử lý đồng thời (concurrency): 2 POST chồng lấp cùng lúc qua pg_advisory_xact_lock chỉ cho đúng 1 tạo thành công và 1 trả 409', async () => {
    const tag = `it20c_${Date.now().toString().slice(-5)}`;
    // Khung giờ 01:00–05:00 trên chiều IMAX / vip / weekday (seed 00:00:00–24:00:00 đã được tạm tắt ở beforeAll)
    const [resA, resB] = await Promise.all([
      request(app)
        .post('/api/v1/pricing-rules')
        .send({
          name: 'Concurrent A',
          format: 'IMAX',
          seatType: 'vip',
          dayType: 'weekday',
          timeSlot: `${tag}_a`,
          startTime: '01:00:00',
          endTime: '04:00:00',
          priceVnd: 180000,
        }),
      request(app)
        .post('/api/v1/pricing-rules')
        .send({
          name: 'Concurrent B',
          format: 'IMAX',
          seatType: 'vip',
          dayType: 'weekday',
          timeSlot: `${tag}_b`,
          startTime: '02:00:00',
          endTime: '05:00:00',
          priceVnd: 190000,
        }),
    ]);

    for (const r of [resA, resB]) {
      if (r.status === 201 && r.body?.data?.id) {
        createdRuleIds.push(r.body.data.id);
      }
    }

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const rejected = resA.status === 409 ? resA : resB;
    expect(rejected.body.error.code).toBe('PRICING_RULE_OVERLAP');

    // Xác minh DB không tồn tại 2 rule active chồng lấp nhau trong khung 01:00–05:00
    const activeRows = await db('pricing_rules')
      .where({ format: 'IMAX', seat_type: 'vip', day_type: 'weekday', is_active: true })
      .whereIn('time_slot', [`${tag}_a`, `${tag}_b`]);
    expect(activeRows).toHaveLength(1);
  });

  it('FB-007: xác minh trực tiếp PostgreSQL SQLSTATE và tên constraint trên pricing_rules và concessions', async () => {
    const suffix = Date.now().toString().slice(-6);

    // 1. uq_pricing_rules_slot (23505)
    const [ruleRow] = await db('pricing_rules')
      .insert({
        name: 'FB007 Rule',
        format: '2D',
        seat_type: 'standard',
        day_type: 'weekday',
        time_slot: `fb007_${suffix}`,
        start_time: '00:00:00',
        end_time: '01:00:00',
        price_vnd: 50000,
        is_active: false,
      })
      .returning(['id']);
    createdRuleIds.push(ruleRow.id);

    await expect(
      db('pricing_rules').insert({
        name: 'FB007 Rule Dup',
        format: '2D',
        seat_type: 'standard',
        day_type: 'weekday',
        time_slot: `fb007_${suffix}`,
        start_time: '01:00:00',
        end_time: '02:00:00',
        price_vnd: 50000,
        is_active: false,
      }),
    ).rejects.toMatchObject({
      code: '23505',
      constraint: 'uq_pricing_rules_slot',
    });

    // 2. ck_pricing_rules_time_range (23514)
    await expect(
      db('pricing_rules').insert({
        name: 'FB007 Bad Range',
        format: '2D',
        seat_type: 'standard',
        day_type: 'weekday',
        time_slot: `fb007_bad_${suffix}`,
        start_time: '12:00:00',
        end_time: '12:00:00',
        price_vnd: 50000,
        is_active: false,
      }),
    ).rejects.toMatchObject({
      code: '23514',
      constraint: 'ck_pricing_rules_time_range',
    });

    // 3. ck_pricing_rules_price_vnd (23514)
    await expect(
      db('pricing_rules').insert({
        name: 'FB007 Neg Price',
        format: '2D',
        seat_type: 'standard',
        day_type: 'weekday',
        time_slot: `fb007_neg_${suffix}`,
        start_time: '00:00:00',
        end_time: '01:00:00',
        price_vnd: -1000,
        is_active: false,
      }),
    ).rejects.toMatchObject({
      code: '23514',
      constraint: 'ck_pricing_rules_price_vnd',
    });

    // 4. uq_concessions_code (23505) & fk_booking_concessions_concession_id (23503)
    const [conRow] = await db('concessions')
      .insert({
        code: `FB007_CON_${suffix}`,
        name: 'FB007 Combo',
        price_vnd: 60000,
      })
      .returning(['id']);
    createdConcessionIds.push(conRow.id);

    await expect(
      db('concessions').insert({
        code: `FB007_CON_${suffix}`,
        name: 'FB007 Combo Dup',
        price_vnd: 60000,
      }),
    ).rejects.toMatchObject({
      code: '23505',
      constraint: 'uq_concessions_code',
    });

    const [booking] = await db('bookings')
      .insert({
        booking_code: `FB007-${suffix}`,
        showtime_id: seededShowtimeId,
        customer_name: 'FB007 Customer',
        customer_email: `fb007_${suffix}@example.com`,
        total_amount_vnd: 60000,
        status: 'confirmed',
      })
      .returning(['id']);
    createdBookingIds.push(booking.id);

    await db('booking_concessions').insert({
      booking_id: booking.id,
      concession_id: conRow.id,
      quantity: 1,
      unit_price_vnd: 60000,
    });

    await expect(db('concessions').where({ id: conRow.id }).del()).rejects.toMatchObject({
      code: '23503',
      constraint: 'fk_booking_concessions_concession_id',
    });
  });

  it('PATCH pricing rule: tự loại trừ chính mình (self-exclusion), giữ nguyên field không gửi và từ chối {}', async () => {
    const tag = `it20p1_${Date.now().toString().slice(-5)}`;
    const createRes = await request(app)
      .post('/api/v1/pricing-rules')
      .send({
        name: 'PATCH Self Exclusion Rule',
        format: '3D',
        seatType: 'vip',
        dayType: 'weekday',
        timeSlot: `${tag}_self`,
        startTime: '08:00:00',
        endTime: '11:00:00',
        priceVnd: 150000,
        priority: 5,
      });
    expect(createRes.status).toBe(201);
    const ruleId = createRes.body.data.id;
    createdRuleIds.push(ruleId);

    // PATCH {} phải bị từ chối 422
    const emptyRes = await request(app).patch(`/api/v1/pricing-rules/${ruleId}`).send({});
    expect(emptyRes.status).toBe(422);

    // PATCH chỉ đổi priceVnd -> không tự báo overlap với chính mình, giữ nguyên toàn bộ field khác
    const patchRes = await request(app).patch(`/api/v1/pricing-rules/${ruleId}`).send({ priceVnd: 165000 });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data).toMatchObject({
      id: ruleId,
      name: 'PATCH Self Exclusion Rule',
      format: '3D',
      seatType: 'vip',
      dayType: 'weekday',
      timeSlot: `${tag}_self`,
      startTime: '08:00:00',
      endTime: '11:00:00',
      priceVnd: 165000,
      priority: 5,
      isActive: true,
    });
  });

  it('PATCH pricing rule: từ chối 409 PRICING_RULE_OVERLAP khi sửa khung giờ chồng lấp và rollback nguyên trạng', async () => {
    const tag = `it20p2_${Date.now().toString().slice(-5)}`;
    const r1 = await request(app)
      .post('/api/v1/pricing-rules')
      .send({
        name: 'PATCH Overlap Rule 1',
        format: '3D',
        seatType: 'vip',
        dayType: 'weekday',
        timeSlot: `${tag}_r1`,
        startTime: '12:00:00',
        endTime: '14:00:00',
        priceVnd: 160000,
      });
    expect(r1.status).toBe(201);
    createdRuleIds.push(r1.body.data.id);

    const r2 = await request(app)
      .post('/api/v1/pricing-rules')
      .send({
        name: 'PATCH Overlap Rule 2',
        format: '3D',
        seatType: 'vip',
        dayType: 'weekday',
        timeSlot: `${tag}_r2`,
        startTime: '14:00:00',
        endTime: '16:00:00',
        priceVnd: 170000,
      });
    expect(r2.status).toBe(201);
    const rule2Id = r2.body.data.id;
    createdRuleIds.push(rule2Id);

    // Sửa r2 lấn sang [13:00, 16:00) -> 409 PRICING_RULE_OVERLAP
    const overlapPatch = await request(app)
      .patch(`/api/v1/pricing-rules/${rule2Id}`)
      .send({ startTime: '13:00:00', priceVnd: 175000 });
    expect(overlapPatch.status).toBe(409);
    expect(overlapPatch.body.error.code).toBe('PRICING_RULE_OVERLAP');

    // Xác minh DB giữ nguyên start_time và price_vnd sau rollback
    const rowAfter = await db('pricing_rules').where({ id: rule2Id }).first();
    expect(String(rowAfter.start_time)).toBe('14:00:00');
    expect(Number(rowAfter.price_vnd)).toBe(170000);
  });

  it('PATCH pricing rule: đổi dimension thành công khi không chồng lấp và trả 409 + rollback nếu dimension đích chồng lấp', async () => {
    const tag = `it20p3_${Date.now().toString().slice(-5)}`;
    // Tạo rule đích trên IMAX / vip / weekday khung [17:00, 19:00)
    const blocker = await request(app)
      .post('/api/v1/pricing-rules')
      .send({
        name: 'Dimension Blocker',
        format: 'IMAX',
        seatType: 'vip',
        dayType: 'weekday',
        timeSlot: `${tag}_blk`,
        startTime: '17:00:00',
        endTime: '19:00:00',
        priceVnd: 230000,
      });
    expect(blocker.status).toBe(201);
    createdRuleIds.push(blocker.body.data.id);

    // Tạo rule nguồn trên 3D / vip / weekday khung [17:00, 19:00)
    const movable = await request(app)
      .post('/api/v1/pricing-rules')
      .send({
        name: 'Dimension Movable',
        format: '3D',
        seatType: 'vip',
        dayType: 'weekday',
        timeSlot: `${tag}_mov`,
        startTime: '17:00:00',
        endTime: '19:00:00',
        priceVnd: 180000,
      });
    expect(movable.status).toBe(201);
    const movableId = movable.body.data.id;
    createdRuleIds.push(movableId);

    // Đổi sang IMAX / vip / weekday (trùng [17:00, 19:00)) -> 409 PRICING_RULE_OVERLAP, giữ nguyên 3D
    const blockedMove = await request(app).patch(`/api/v1/pricing-rules/${movableId}`).send({ format: 'IMAX' });
    expect(blockedMove.status).toBe(409);
    expect(blockedMove.body.error.code).toBe('PRICING_RULE_OVERLAP');
    const rowStill3d = await db('pricing_rules').where({ id: movableId }).first();
    expect(rowStill3d.format).toBe('3D');

    // Đổi sang 3D / couple / weekday (khung [17:00, 19:00) trống) -> 200 thành công
    const okMove = await request(app).patch(`/api/v1/pricing-rules/${movableId}`).send({ seatType: 'couple' });
    expect(okMove.status).toBe(200);
    expect(okMove.body.data.seatType).toBe('couple');
    expect(okMove.body.data.format).toBe('3D');
  });

  it('F-01 deterministic concurrent PATCH (2 kết nối độc lập + pg_locks): phát hiện stale-read, rollback và retry an toàn', async () => {
    const tag = `it20p5_${Date.now().toString().slice(-5)}`;
    // Tạo rule gốc tại chiều A = (3D, couple, weekday) khung [20:00, 21:00)
    const created = await request(app)
      .post('/api/v1/pricing-rules')
      .send({
        name: 'Stale Read Target',
        format: '3D',
        seatType: 'couple',
        dayType: 'weekday',
        timeSlot: `${tag}_target`,
        startTime: '20:00:00',
        endTime: '21:00:00',
        priceVnd: 240000,
      });
    expect(created.status).toBe(201);
    const targetId = created.body.data.id;
    createdRuleIds.push(targetId);

    // Tạo rule chặn tại chiều C = (IMAX, vip, weekday) khung [20:00, 21:00) để chứng minh sau retry vẫn kiểm tra overlap trên C
    const blockerC = await request(app)
      .post('/api/v1/pricing-rules')
      .send({
        name: 'Blocker At Dim C',
        format: 'IMAX',
        seatType: 'vip',
        dayType: 'weekday',
        timeSlot: `${tag}_blk_c`,
        startTime: '20:00:00',
        endTime: '21:00:00',
        priceVnd: 260000,
      });
    expect(blockerC.status).toBe(201);
    createdRuleIds.push(blockerC.body.data.id);

    // Kết nối độc lập thứ 2 giữ advisory lock của chiều A (3D:couple:weekday) để chặn Request 2 sau khi đọc pre=A
    const conn1 = createDb(DB_URL, { pool: { min: 1, max: 1 } });
    try {
      const trx1 = await conn1.transaction();
      try {
        await trx1.raw('SELECT pg_advisory_xact_lock(20, hashtext(?))', ['3D:couple:weekday']);

        // Khởi chạy Request 2 ngay lập tức (.then kích hoạt Supertest): PATCH đổi chiều A -> C (IMAX:vip:weekday).
        // Request 2 đọc pre=A rồi bị chặn tại advisory lock chiều A.
        const req2Promise = request(app)
          .patch(`/api/v1/pricing-rules/${targetId}`)
          .send({ format: 'IMAX', seatType: 'vip' })
          .then((res) => res);

        // Đợi deterministically qua pg_locks đến khi Request 2 thực sự đang chờ advisory lock (20, hashtext('3D:couple:weekday'))
        let waitingDetected = false;
        for (let i = 0; i < 40; i += 1) {
          const { rows } = await db.raw(
            `SELECT 1 FROM pg_locks
             WHERE locktype = 'advisory'
               AND classid = 20
               AND objid = ((hashtext(?)::bigint) & 4294967295)::oid
               AND granted = false`,
            ['3D:couple:weekday'],
          );
          if (rows.length > 0) {
            waitingDetected = true;
            break;
          }
          await new Promise((resolve) => setTimeout(resolve, 25));
        }
        expect(waitingDetected).toBe(true);

        // Trong lúc Request 2 đang giữ pre=A và chờ lock A, trx1 đổi rule từ A -> B (3D:vip:weekday) và commit
        await trx1('pricing_rules').where({ id: targetId }).update({ seat_type: 'vip' });
        await trx1.commit();

        // Request 2 nhận lock A, đọc FOR UPDATE thấy existing=B (không thuộc {A, C}), rollback & retry với {B, C},
        // sau đó phát hiện overlap tại C và trả 409 PRICING_RULE_OVERLAP (không ghi đè B)
        const req2Res = await req2Promise;
        expect(req2Res.status).toBe(409);
        expect(req2Res.body.error.code).toBe('PRICING_RULE_OVERLAP');

        const finalRow = await db('pricing_rules').where({ id: targetId }).first();
        expect(finalRow.format).toBe('3D');
        expect(finalRow.seat_type).toBe('vip');
      } catch (err) {
        if (!trx1.isCompleted()) await trx1.rollback();
        throw err;
      }
    } finally {
      await conn1.destroy();
    }
  });
});
