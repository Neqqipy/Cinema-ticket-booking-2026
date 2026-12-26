import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createDb } from '../src/db/knex.js';
import { createPaymentService } from '../src/modules/payments/payment.service.js';
import { checkoutTokens, internalClient, serviceAuth } from './helpers.js';

/**
 * Kiểm thử tích hợp Payment Service trên PostgreSQL 17 thật (`TEST_PAYMENT_DATABASE_URL`).
 * Local không cấu hình biến này sẽ tự động skip.
 */
const DB_URL = process.env.TEST_PAYMENT_DATABASE_URL;

describe.skipIf(!DB_URL)('Payment Service API (PostgreSQL 17)', () => {
  let db;
  let clock;

  const buildApp = () =>
    createApp({
      serviceAuth,
      checkoutTokens,
      paymentService: createPaymentService({
        db,
        now: () => clock,
      }),
    });

  beforeAll(() => {
    db = createDb(DB_URL, { pool: { max: 2 } });
  });

  beforeEach(async () => {
    await db.migrate.rollback(undefined, true);
    await db.migrate.latest();
    clock = new Date('2026-12-21T12:00:00Z');
  });

  afterAll(async () => {
    await db?.destroy();
  });

  it('vòng đời đầy đủ: tạo phiên -> thất bại -> tạo lại -> thành công -> hoàn tiền', async () => {
    const app = buildApp();
    const api = await internalClient(app);

    // 1. Tạo phiên thanh toán đầu tiên
    const created1 = await api
      .post('/api/v1/payments/sessions')
      .send({ bookingCode: 'cvn-2026-9001', amountVnd: 190000 });
    expect(created1.status).toBe(201);
    expect(created1.body.data).toMatchObject({
      bookingCode: 'CVN-2026-9001',
      amountVnd: 190000,
      status: 'pending',
      paidAt: null,
      refundedAt: null,
    });
    const id1 = created1.body.data.id;

    // 2. Xác nhận thất bại
    const failed = await api.post(`/api/v1/payments/${id1}/confirm`).send({ outcome: 'failed' });
    expect(failed.status).toBe(200);
    expect(failed.body.data.status).toBe('failed');
    expect(failed.body.data.paidAt).toBeNull();

    // Không thể hoàn tiền giao dịch failed
    const badRefund = await api.post(`/api/v1/payments/${id1}/refund`).send({});
    expect(badRefund.status).toBe(409);
    expect(badRefund.body.error.code).toBe('PAYMENT_INVALID_STATE');

    // 3. Tạo phiên thanh toán thứ 2 cho cùng bookingCode và xác nhận thành công
    const created2 = await api
      .post('/api/v1/payments/sessions')
      .send({ bookingCode: 'CVN-2026-9001', amountVnd: 190000 });
    expect(created2.status).toBe(201);
    const id2 = created2.body.data.id;

    const succeeded = await api
      .post(`/api/v1/payments/${id2}/confirm`)
      .send({ outcome: 'succeeded', providerRef: 'MOCK-OK-9001' });
    expect(succeeded.status).toBe(200);
    expect(succeeded.body.data).toMatchObject({
      status: 'succeeded',
      providerRef: 'MOCK-OK-9001',
      paidAt: clock.toISOString(),
    });

    // Không thể confirm lần 2
    const reconfirm = await api.post(`/api/v1/payments/${id2}/confirm`).send({ outcome: 'succeeded' });
    expect(reconfirm.status).toBe(409);
    expect(reconfirm.body.error.code).toBe('PAYMENT_INVALID_STATE');

    // 4. Hoàn tiền khi hủy vé
    clock = new Date('2026-12-21T13:00:00Z');
    const refunded = await api.post(`/api/v1/payments/${id2}/refund`).send({ reason: 'Khách hủy vé trước giờ chiếu' });
    expect(refunded.status).toBe(200);
    expect(refunded.body.data).toMatchObject({
      status: 'refunded',
      refundedAt: clock.toISOString(),
    });

    // Không thể hoàn tiền lần 2
    const duplicateRefund = await api.post(`/api/v1/payments/${id2}/refund`).send({});
    expect(duplicateRefund.status).toBe(409);
    expect(duplicateRefund.body.error.code).toBe('PAYMENT_ALREADY_REFUNDED');
  });

  it('chặn 2 phiên pending cùng bookingCode cùng xác nhận succeeded và chặn trùng providerRef', async () => {
    const app = buildApp();
    const api = await internalClient(app);

    const s1 = await api
      .post('/api/v1/payments/sessions')
      .send({ bookingCode: 'CVN-2026-9002', amountVnd: 95000 })
      .expect(201);
    const s2 = await api
      .post('/api/v1/payments/sessions')
      .send({ bookingCode: 'CVN-2026-9002', amountVnd: 95000 })
      .expect(201);

    await api
      .post(`/api/v1/payments/${s1.body.data.id}/confirm`)
      .send({ outcome: 'succeeded', providerRef: 'MOCK-UNIQUE-REF' })
      .expect(200);

    // Phiên pending thứ 2 cùng bookingCode bị Partial Unique Index chặn 409
    const dupSucceeded = await api
      .post(`/api/v1/payments/${s2.body.data.id}/confirm`)
      .send({ outcome: 'succeeded', providerRef: 'MOCK-OTHER-REF' });
    expect(dupSucceeded.status).toBe(409);
    expect(dupSucceeded.body.error.code).toBe('PAYMENT_ALREADY_SUCCEEDED');

    // Tạo phiên mới sau khi đã succeeded cũng bị chặn 409
    const dupSession = await api
      .post('/api/v1/payments/sessions')
      .send({ bookingCode: 'CVN-2026-9002', amountVnd: 95000 });
    expect(dupSession.status).toBe(409);
    expect(dupSession.body.error.code).toBe('PAYMENT_ALREADY_SUCCEEDED');

    // Trùng providerRef cho bookingCode khác trả 409 PAYMENT_PROVIDER_REF_CONFLICT
    const s3 = await api
      .post('/api/v1/payments/sessions')
      .send({ bookingCode: 'CVN-2026-9003', amountVnd: 95000 })
      .expect(201);
    const dupRef = await api
      .post(`/api/v1/payments/${s3.body.data.id}/confirm`)
      .send({ outcome: 'succeeded', providerRef: 'MOCK-UNIQUE-REF' });
    expect(dupRef.status).toBe(409);
    expect(dupRef.body.error.code).toBe('PAYMENT_PROVIDER_REF_CONFLICT');
  });

  it('lọc danh sách giao dịch, xem chi tiết, 404 và trang /checkout/:id', async () => {
    const app = buildApp();
    const api = await internalClient(app);

    const created = await api
      .post('/api/v1/payments/sessions')
      .send({ bookingCode: 'CVN-2026-9004', amountVnd: 240000 })
      .expect(201);
    const id = created.body.data.id;

    const detail = await api.get(`/api/v1/payments/${id}`).expect(200);
    expect(detail.body.data.bookingCode).toBe('CVN-2026-9004');

    const list = await api.get('/api/v1/payments?bookingCode=CVN-2026-9004&status=pending').expect(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.meta).toEqual({ page: 1, pageSize: 20, total: 1, totalPages: 1 });

    const missing = await api.get('/api/v1/payments/99999999-9999-4999-8999-999999999999');
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('PAYMENT_NOT_FOUND');

    const checkout = await request(app).get(detail.body.data.checkoutUrl).expect(200);
    expect(checkout.text).toContain('CVN-2026-9004');
    expect(checkout.text).toContain('240.000 ₫');
  });
});
