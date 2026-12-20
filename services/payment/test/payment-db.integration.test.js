import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createDb } from '../src/db/knex.js';

/**
 * Kiểm thử tích hợp migration CSDL riêng `cinema_payment` (`payment_transactions`, `webhook_deliveries`)
 * trên PostgreSQL 17 thật (CI cấp `TEST_PAYMENT_DATABASE_URL`).
 */
const DB_URL = process.env.TEST_PAYMENT_DATABASE_URL;

describe.skipIf(!DB_URL)('Payment DB migrations & constraints (PostgreSQL 17)', () => {
  let db;

  beforeAll(() => {
    db = createDb(DB_URL, { pool: { max: 2 } });
  });

  beforeEach(async () => {
    await db.migrate.rollback(undefined, true);
    await db.migrate.latest();
  });

  afterAll(async () => {
    await db?.destroy();
  });

  it('tạo giao dịch thanh toán, nhật ký webhook và cập nhật updated_at qua trigger', async () => {
    const baseline = new Date('2020-01-01T00:00:00Z');
    const [tx] = await db('payment_transactions')
      .insert({
        booking_code: 'CVN-2026-1001',
        amount_vnd: 190000,
        status: 'pending',
        provider_ref: 'MOCK-REF-001',
        created_at: baseline,
        updated_at: baseline,
      })
      .returning(['id', 'updated_at']);

    await db('payment_transactions').where({ id: tx.id }).update({ status: 'succeeded', paid_at: new Date() });
    const updatedTx = await db('payment_transactions').where({ id: tx.id }).first('status', 'updated_at');
    expect(updatedTx.status).toBe('succeeded');
    expect(new Date(updatedTx.updated_at).getTime()).toBeGreaterThan(baseline.getTime());

    await db('webhook_deliveries').insert({
      event_id: 'evt_payment_succeeded_001',
      transaction_id: tx.id,
      event_type: 'payment.succeeded',
      http_status: 200,
      attempts: 1,
      last_attempt_at: new Date(),
      delivered_at: new Date(),
    });

    const deliveries = await db('webhook_deliveries').where({ transaction_id: tx.id });
    expect(deliveries).toHaveLength(1);
    expect(deliveries[0].event_id).toBe('evt_payment_succeeded_001');
  });

  it('chặn dữ liệu vi phạm CHECK/UNIQUE và CASCADE xóa webhook_deliveries khi xóa transaction', async () => {
    const [tx] = await db('payment_transactions')
      .insert({
        booking_code: 'CVN-2026-1002',
        amount_vnd: 95000,
        status: 'pending',
        provider_ref: 'MOCK-REF-002',
      })
      .returning(['id']);

    // Trùng provider_ref
    await expect(
      db('payment_transactions').insert({
        booking_code: 'CVN-2026-1003',
        amount_vnd: 95000,
        status: 'pending',
        provider_ref: 'MOCK-REF-002',
      }),
    ).rejects.toThrow();

    // Số tiền âm hoặc status ngoài danh sách
    await expect(
      db('payment_transactions').insert({
        booking_code: 'CVN-2026-1004',
        amount_vnd: -100,
        status: 'pending',
      }),
    ).rejects.toThrow();

    await expect(
      db('payment_transactions').insert({
        booking_code: 'CVN-2026-1005',
        amount_vnd: 95000,
        status: 'unknown_status',
      }),
    ).rejects.toThrow();

    // Trùng event_id trong webhook_deliveries
    await db('webhook_deliveries').insert({
      event_id: 'evt_dup_001',
      transaction_id: tx.id,
      event_type: 'payment.succeeded',
      attempts: 1,
    });
    await expect(
      db('webhook_deliveries').insert({
        event_id: 'evt_dup_001',
        transaction_id: tx.id,
        event_type: 'payment.succeeded',
        attempts: 1,
      }),
    ).rejects.toThrow();

    // ON DELETE CASCADE trên webhook_deliveries
    await db('payment_transactions').where({ id: tx.id }).del();
    const [{ count }] = await db('webhook_deliveries').count('*');
    expect(Number(count)).toBe(0);
  });

  it('cho phép nhiều lần thử failed cho cùng booking_code nhưng chỉ tối đa 1 giao dịch succeeded', async () => {
    await db('payment_transactions').insert([
      { booking_code: 'CVN-2026-2001', amount_vnd: 120000, status: 'failed' },
      { booking_code: 'CVN-2026-2001', amount_vnd: 120000, status: 'failed' },
      { booking_code: 'CVN-2026-2001', amount_vnd: 120000, status: 'succeeded', paid_at: new Date() },
    ]);

    await expect(
      db('payment_transactions').insert({
        booking_code: 'CVN-2026-2001',
        amount_vnd: 120000,
        status: 'succeeded',
        paid_at: new Date(),
      }),
    ).rejects.toThrow(/uq_payment_transactions_succeeded_booking/);
  });

  it('rollback toàn bộ migration xóa sạch bảng lẫn trigger function rồi migrate:latest lại thành công', async () => {
    await db.migrate.rollback(undefined, true);

    const remainingTables = await db('pg_tables')
      .where({ schemaname: 'public' })
      .whereNot('tablename', 'like', 'knex_%');
    expect(remainingTables).toHaveLength(0);

    const remainingFn = await db('pg_proc').where({ proname: 'cinema_payment_set_updated_at' });
    expect(remainingFn).toHaveLength(0);

    await db.migrate.latest();
    const tables = await db('pg_tables').where({ schemaname: 'public' }).pluck('tablename');
    expect(tables).toEqual(expect.arrayContaining(['payment_transactions', 'webhook_deliveries']));
  });
});
