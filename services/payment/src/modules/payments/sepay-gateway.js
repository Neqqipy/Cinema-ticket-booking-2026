import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

/** Origin tạo ảnh mã VietQR động của SePay. */
export const SEPAY_QR_ORIGIN = 'https://qr.sepay.vn';

const INVOICE_WITH_PREFIX_RE = /^(CVN-[A-Z0-9-]+)-([0-9A-F]{8})$/;
const BOOKING_CODE_IN_TEXT_RE = /\b(CVN-[A-Z0-9]{4,16}(?:-[A-Z0-9]{2,12})*)\b/i;
const COMPACT_YEAR_BOOKING_CODE_RE = /\bCVN(\d{4})([A-Z0-9]{4,12})\b/i;
const COMPACT_SHORT_BOOKING_CODE_RE = /\bCVN([A-Z0-9]{6,12})\b/i;

/** Schema kiểm chứng payload Webhook chuyển khoản ngân hàng SePay (Test Mode / VietQR) bằng Zod 4. */
export const sepayBankWebhookPayloadSchema = z
  .object({
    id: z.union([z.number(), z.string()]),
    gateway: z.string().trim().optional(),
    transactionDate: z.string().trim().optional(),
    accountNumber: z.string().trim().optional(),
    code: z.string().trim().nullable().optional(),
    content: z.string().trim().default(''),
    transferType: z.enum(['in', 'out']),
    transferAmount: z
      .union([z.number(), z.string()])
      .transform((val) => Number(val))
      .refine((val) => Number.isFinite(val) && val >= 0, 'Số tiền transferAmount không hợp lệ'),
    referenceCode: z.string().trim().nullable().optional(),
    description: z.string().trim().nullable().optional(),
  })
  .passthrough();

/** So sánh hai chuỗi bằng thời gian hằng để chống timing attack. */
export function safeCompareStrings(actual, expected) {
  if (typeof actual !== 'string' || typeof expected !== 'string') return false;
  const actualBuf = Buffer.from(actual, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (actualBuf.length === 0 || actualBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(actualBuf, expectedBuf);
}

/**
 * Tách mã hóa đơn về `{ bookingCode, idPrefix }`.
 * Hỗ trợ cả định dạng có hậu tố 8 ký tự hex lẫn mã đặt chỗ thuần `CVN-...`.
 */
export function parseInvoiceNumber(invoiceNumber) {
  const normalized = String(invoiceNumber ?? '')
    .trim()
    .toUpperCase();
  const match = INVOICE_WITH_PREFIX_RE.exec(normalized);
  if (match) {
    return { bookingCode: match[1], idPrefix: match[2].toLowerCase() };
  }
  return { bookingCode: normalized, idPrefix: null };
}

/**
 * Trích xuất mã đặt chỗ (`CVN-X9EHYGYJ`, `CVN-2026-0001` hoặc dạng bỏ dấu gạch do ngân hàng chuẩn hóa)
 * từ trường `code` hoặc nội dung chuyển khoản `content` của SePay Webhook.
 */
export function extractInvoiceFromTransfer({ code, content }) {
  const candidates = [code, content].filter(Boolean).map((v) => String(v).trim());
  for (const text of candidates) {
    const dashed = BOOKING_CODE_IN_TEXT_RE.exec(text);
    if (dashed) return dashed[1].toUpperCase();
    const compactYear = COMPACT_YEAR_BOOKING_CODE_RE.exec(text);
    if (compactYear) return `CVN-${compactYear[1]}-${compactYear[2].toUpperCase()}`;
    const compactShort = COMPACT_SHORT_BOOKING_CODE_RE.exec(text);
    if (compactShort) return `CVN-${compactShort[1].toUpperCase()}`;
  }
  return '';
}

function getHeader(headers, name) {
  if (!headers) return '';
  const direct = headers[name] ?? headers[name.toLowerCase()];
  if (Array.isArray(direct)) return String(direct[0] ?? '').trim();
  return typeof direct === 'string' ? direct.trim() : '';
}

/**
 * Adapter tích hợp SePay Test Mode (VietQR + Bank Transfer Webhook).
 *
 * @param {object} config
 * @param {string} [config.bankCode='VCB']
 * @param {string} config.accountNumber
 * @param {string} [config.accountName='']
 * @param {string} config.apiKey Khóa API Key cấu hình trong mục Tích hợp Webhook trên SePay
 */
export function createSepayGateway({ bankCode = 'VCB', accountNumber, accountName = '', apiKey }) {
  return {
    qrOrigin: SEPAY_QR_ORIGIN,

    /** Dựng thông tin thanh toán VietQR (URL ảnh QR + thông tin chuyển khoản ngân hàng). */
    buildVietQrCheckout({ payment }) {
      const amountVnd = Math.round(Number(payment.amountVnd) || 0);
      const transferContent = String(payment.bookingCode ?? '')
        .trim()
        .toUpperCase();
      const qrUrl = new URL(`${SEPAY_QR_ORIGIN}/img`);
      qrUrl.searchParams.set('acc', accountNumber);
      qrUrl.searchParams.set('bank', bankCode);
      qrUrl.searchParams.set('amount', String(amountVnd));
      qrUrl.searchParams.set('des', transferContent);

      return {
        qrUrl: qrUrl.toString(),
        qrOrigin: SEPAY_QR_ORIGIN,
        bankCode,
        accountNumber,
        accountName,
        amountVnd,
        transferContent,
      };
    },

    /**
     * Xác thực Webhook đến từ SePay qua header `Authorization: Apikey <SEPAY_API_KEY>`
     * (so sánh thời gian hằng để chống timing attack).
     */
    verifyIpnRequest({ headers }) {
      if (!apiKey) {
        return { ok: false, reason: 'Chưa cấu hình SEPAY_API_KEY' };
      }

      const authHeader = getHeader(headers, 'authorization');
      if (!authHeader) {
        return { ok: false, reason: 'Thiếu header Authorization Apikey từ SePay' };
      }
      const apiKeyMatch = /^Apikey\s+(.+)$/i.exec(authHeader);
      if (!apiKeyMatch || !safeCompareStrings(apiKeyMatch[1].trim(), apiKey)) {
        return { ok: false, reason: 'Authorization Apikey SePay không hợp lệ' };
      }
      return { ok: true, method: 'apikey' };
    },

    /** Kiểm chứng và chuẩn hóa payload Webhook chuyển khoản ngân hàng SePay. */
    parseIpnPayload(body) {
      const parsed = sepayBankWebhookPayloadSchema.safeParse(body);
      if (!parsed.success) {
        return { ok: false, issues: parsed.error.issues };
      }

      const data = parsed.data;
      if (data.transferType !== 'in') {
        return {
          ok: true,
          event: {
            notificationType: 'BANK_TRANSFER_OUT',
            outcome: null,
            invoiceNumber: '',
            amountVnd: Math.round(data.transferAmount),
            currency: 'VND',
            providerRef: `SEPAY-TX-${data.id}`,
          },
        };
      }

      const invoiceNumber = extractInvoiceFromTransfer({ code: data.code, content: data.content });
      if (!invoiceNumber) {
        return {
          ok: false,
          issues: [
            {
              path: ['content'],
              message: 'Không tìm thấy mã đặt chỗ hợp lệ (CVN-...) trong nội dung chuyển khoản',
            },
          ],
        };
      }

      const refSuffix = data.referenceCode || String(data.id);
      return {
        ok: true,
        event: {
          notificationType: 'BANK_TRANSFER_IN',
          outcome: 'succeeded',
          invoiceNumber,
          amountVnd: Math.round(data.transferAmount),
          currency: 'VND',
          providerRef: `SEPAY-${refSuffix}`,
        },
      };
    },
  };
}
