import { describe, expect, it } from 'vitest';
import {
  SEPAY_QR_ORIGIN,
  createSepayGateway,
  extractInvoiceFromTransfer,
  parseInvoiceNumber,
  safeCompareStrings,
} from '../src/modules/payments/sepay-gateway.js';

const API_KEY = 'sepay_test_mode_api_key_for_unit_tests_32bytes';

describe('sepay-gateway (VietQR + Bank Transfer Webhook)', () => {
  it('so sánh chuỗi thời gian hằng chính xác với chuỗi khớp, lệch độ dài và chuỗi rỗng', () => {
    expect(safeCompareStrings('abc123', 'abc123')).toBe(true);
    expect(safeCompareStrings('abc123', 'abc124')).toBe(false);
    expect(safeCompareStrings('abc', 'abcd')).toBe(false);
    expect(safeCompareStrings('', '')).toBe(false);
  });

  it('phân tích mã đặt chỗ có và không có hậu tố hex', () => {
    expect(parseInvoiceNumber('CVN-2026-0001-11111111')).toEqual({
      bookingCode: 'CVN-2026-0001',
      idPrefix: '11111111',
    });
    expect(parseInvoiceNumber('cvn-2026-0009')).toEqual({
      bookingCode: 'CVN-2026-0009',
      idPrefix: null,
    });
  });

  it('trích xuất mã đặt chỗ từ nội dung chuyển khoản kể cả dạng 1 gạch ngang hoặc bỏ dấu gạch', () => {
    expect(extractInvoiceFromTransfer({ content: 'Thanh toan CVN-X9EHYGYJ' })).toBe('CVN-X9EHYGYJ');
    expect(extractInvoiceFromTransfer({ content: 'MBVCB CVNX9EHYGYJ' })).toBe('CVN-X9EHYGYJ');
    expect(extractInvoiceFromTransfer({ content: 'Chuyen tien ve CVN-2026-0001 cam on' })).toBe('CVN-2026-0001');
    expect(extractInvoiceFromTransfer({ content: 'MBVCB CVN20260009' })).toBe('CVN-2026-0009');
    expect(extractInvoiceFromTransfer({ code: 'CVN-2026-0010', content: 'khong co ma' })).toBe('CVN-2026-0010');
    expect(extractInvoiceFromTransfer({ content: 'chuyen tien an trua' })).toBe('');
  });

  it('buildVietQrCheckout sinh URL ảnh VietQR SePay chuẩn và làm tròn số tiền VND', () => {
    const gateway = createSepayGateway({
      bankCode: 'VCB',
      accountNumber: '0123499999',
      accountName: 'CINEMAVN DEMO',
      apiKey: API_KEY,
    });

    const qr = gateway.buildVietQrCheckout({
      payment: {
        id: '11111111-2222-4333-8444-555555555555',
        bookingCode: 'cvn-2026-0001',
        amountVnd: 190000,
      },
    });

    expect(qr.qrOrigin).toBe(SEPAY_QR_ORIGIN);
    expect(qr.qrUrl).toBe('https://qr.sepay.vn/img?acc=0123499999&bank=VCB&amount=190000&des=CVN-2026-0001');
    expect(qr.transferContent).toBe('CVN-2026-0001');
  });

  it('xác thực Authorization Apikey đúng và từ chối khi sai, thiếu hoặc sai tiền tố', () => {
    const gateway = createSepayGateway({ accountNumber: '0123499999', apiKey: API_KEY });

    expect(gateway.verifyIpnRequest({ headers: { authorization: `Apikey ${API_KEY}` } })).toEqual({
      ok: true,
      method: 'apikey',
    });
    expect(gateway.verifyIpnRequest({ headers: { authorization: `apikey ${API_KEY}` } }).ok).toBe(true);
    expect(gateway.verifyIpnRequest({ headers: { authorization: 'Apikey wrong-key' } }).ok).toBe(false);
    expect(gateway.verifyIpnRequest({ headers: { authorization: `Bearer ${API_KEY}` } }).ok).toBe(false);
    expect(gateway.verifyIpnRequest({ headers: {} }).ok).toBe(false);
  });

  it('parseIpnPayload ánh xạ đúng giao dịch tiền vào (in) thành succeeded', () => {
    const gateway = createSepayGateway({ accountNumber: '0123499999', apiKey: API_KEY });
    const parsed = gateway.parseIpnPayload({
      id: 92704,
      gateway: 'Vietcombank',
      transferType: 'in',
      transferAmount: '190000',
      content: 'Thanh toan CVN-2026-0001',
      referenceCode: 'MBVCB.12345',
    });

    expect(parsed.ok).toBe(true);
    expect(parsed.event).toEqual({
      notificationType: 'BANK_TRANSFER_IN',
      outcome: 'succeeded',
      invoiceNumber: 'CVN-2026-0001',
      amountVnd: 190000,
      currency: 'VND',
      providerRef: 'SEPAY-MBVCB.12345',
    });
  });

  it('parseIpnPayload bỏ qua giao dịch tiền ra (out) với outcome = null', () => {
    const gateway = createSepayGateway({ accountNumber: '0123499999', apiKey: API_KEY });
    const parsed = gateway.parseIpnPayload({
      id: 92705,
      transferType: 'out',
      transferAmount: 50000,
      content: 'Rut tien',
    });

    expect(parsed.ok).toBe(true);
    expect(parsed.event.outcome).toBeNull();
  });

  it('parseIpnPayload từ chối khi không có mã đặt chỗ hợp lệ hoặc transferAmount âm', () => {
    const gateway = createSepayGateway({ accountNumber: '0123499999', apiKey: API_KEY });

    const missingCode = gateway.parseIpnPayload({
      id: 92706,
      transferType: 'in',
      transferAmount: 190000,
      content: 'chuyen khoan khong ghi ma',
    });
    expect(missingCode.ok).toBe(false);

    const negativeAmount = gateway.parseIpnPayload({
      id: 92707,
      transferType: 'in',
      transferAmount: -1000,
      content: 'CVN-2026-0001',
    });
    expect(negativeAmount.ok).toBe(false);
  });
});
