import { describe, expect, it } from 'vitest';
import {
  PAYMENT_MAX_AMOUNT_VND,
  PAYMENT_OUTCOMES,
  PAYMENT_STATUSES,
  confirmPaymentBodySchema,
  createPaymentSessionBodySchema,
  listPaymentsQuerySchema,
  paymentIdParamSchema,
  refundPaymentBodySchema,
} from '../src/payment.js';

const fieldsOf = (result) => result.error.issues.map((issue) => issue.path.join('.'));

describe('payment schemas (@cinema/shared-schemas/payment)', () => {
  it('khai báo đủ trạng thái giao dịch và kết quả xác nhận hợp lệ', () => {
    expect(PAYMENT_STATUSES).toEqual(['pending', 'succeeded', 'failed', 'refunded']);
    expect(PAYMENT_OUTCOMES).toEqual(['succeeded', 'failed']);
  });

  it('createPaymentSessionBodySchema chuẩn hóa bookingCode, chấp nhận số nguyên VND và bỏ trường lạ', () => {
    const parsed = createPaymentSessionBodySchema.parse({
      bookingCode: '  cvn-2026-0001 ',
      amountVnd: 190000,
      status: 'succeeded',
    });

    expect(parsed).toEqual({ bookingCode: 'CVN-2026-0001', amountVnd: 190000 });
  });

  it('createPaymentSessionBodySchema từ chối bookingCode sai định dạng hoặc quá ngắn', () => {
    expect(fieldsOf(createPaymentSessionBodySchema.safeParse({ bookingCode: 'ab', amountVnd: 95000 }))).toEqual([
      'bookingCode',
    ]);
    expect(fieldsOf(createPaymentSessionBodySchema.safeParse({ bookingCode: 'CVN 2026!', amountVnd: 95000 }))).toEqual([
      'bookingCode',
    ]);
  });

  it('createPaymentSessionBodySchema từ chối amountVnd âm, không phải số nguyên hoặc vượt giới hạn integer', () => {
    expect(fieldsOf(createPaymentSessionBodySchema.safeParse({ bookingCode: 'CVN-001', amountVnd: -1000 }))).toEqual([
      'amountVnd',
    ]);
    expect(fieldsOf(createPaymentSessionBodySchema.safeParse({ bookingCode: 'CVN-001', amountVnd: 95000.5 }))).toEqual([
      'amountVnd',
    ]);
    expect(
      fieldsOf(
        createPaymentSessionBodySchema.safeParse({ bookingCode: 'CVN-001', amountVnd: PAYMENT_MAX_AMOUNT_VND + 1 }),
      ),
    ).toEqual(['amountVnd']);
  });

  it('confirmPaymentBodySchema chỉ nhận outcome succeeded/failed và trim providerRef', () => {
    expect(confirmPaymentBodySchema.parse({ outcome: 'succeeded', providerRef: '  MOCK-001  ' })).toEqual({
      outcome: 'succeeded',
      providerRef: 'MOCK-001',
    });
    expect(confirmPaymentBodySchema.parse({ outcome: 'failed' })).toEqual({ outcome: 'failed' });
    expect(fieldsOf(confirmPaymentBodySchema.safeParse({ outcome: 'refunded' }))).toEqual(['outcome']);
  });

  it('confirmPaymentBodySchema từ chối providerRef rỗng sau khi trim', () => {
    expect(fieldsOf(confirmPaymentBodySchema.safeParse({ outcome: 'succeeded', providerRef: '   ' }))).toEqual([
      'providerRef',
    ]);
  });

  it('refundPaymentBodySchema chấp nhận body rỗng hoặc lý do hợp lệ, chặn lý do quá 255 ký tự', () => {
    expect(refundPaymentBodySchema.parse({})).toEqual({});
    expect(refundPaymentBodySchema.parse({ reason: '  Khách hủy vé trước 4 giờ chiếu  ' })).toEqual({
      reason: 'Khách hủy vé trước 4 giờ chiếu',
    });
    expect(fieldsOf(refundPaymentBodySchema.safeParse({ reason: 'a'.repeat(256) }))).toEqual(['reason']);
  });

  it('paymentIdParamSchema chỉ chấp nhận UUID hợp lệ', () => {
    const id = '11111111-1111-4111-8111-111111111111';
    expect(paymentIdParamSchema.parse({ id })).toEqual({ id });
    expect(fieldsOf(paymentIdParamSchema.safeParse({ id: 'khong-phai-uuid' }))).toEqual(['id']);
  });

  it('listPaymentsQuerySchema áp dụng phân trang mặc định, chặn pageSize > 100 và chuẩn hóa filter', () => {
    expect(listPaymentsQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
    expect(
      listPaymentsQuerySchema.parse({ page: '2', pageSize: '50', bookingCode: 'cvn-101', status: 'succeeded' }),
    ).toEqual({
      page: 2,
      pageSize: 50,
      bookingCode: 'CVN-101',
      status: 'succeeded',
    });
    expect(fieldsOf(listPaymentsQuerySchema.safeParse({ pageSize: '101' }))).toEqual(['pageSize']);
    expect(fieldsOf(listPaymentsQuerySchema.safeParse({ status: 'unknown' }))).toEqual(['status']);
  });
});
