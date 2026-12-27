import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import { paymentIdParamSchema } from '@cinema/shared-schemas/payment';
import { validateParams } from '../../http/validate.js';
import { checkoutTokenInvalid } from './checkout-token.js';
import { escapeHtml } from './mock-checkout.routes.js';

const vndFormatter = new Intl.NumberFormat('vi-VN', {
  style: 'currency',
  currency: 'VND',
  maximumFractionDigits: 0,
});

const STATUS_LABELS = {
  pending: 'Đang chờ thanh toán',
  succeeded: 'Thanh toán thành công',
  failed: 'Thanh toán thất bại',
  refunded: 'Đã hoàn tiền',
};

function formatVnd(amount) {
  return vndFormatter.format(Math.round(Number(amount) || 0)).replace(/\u00a0/g, ' ');
}

function buildSpaLookupUrl(webAppUrl, bookingCode) {
  const base = webAppUrl.replace(/\/+$/, '');
  const url = new URL(`${base}/booking-lookup`);
  url.searchParams.set('code', bookingCode);
  return url.toString();
}

/** Trang thanh toán VietQR SePay (hiển thị ảnh QR, thông tin chuyển khoản và tự động kiểm tra trạng thái Webhook). */
export function renderSepayVietQrHtml({ payment, vietQr, cancelUrl, successUrl, nonce = '' }) {
  const safeId = escapeHtml(payment.id);
  const safeBookingCode = escapeHtml(payment.bookingCode);
  const safeAmount = escapeHtml(formatVnd(payment.amountVnd));
  const safeQrUrl = escapeHtml(vietQr.qrUrl);
  const safeBank = escapeHtml(vietQr.bankCode);
  const safeAcc = escapeHtml(vietQr.accountNumber);
  const safeAccName = vietQr.accountName ? `<dt>Chủ tài khoản</dt><dd>${escapeHtml(vietQr.accountName)}</dd>` : '';
  const safeContent = escapeHtml(vietQr.transferContent);
  const safeCancelUrl = escapeHtml(cancelUrl);

  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Thanh toán VietQR SePay - ${safeBookingCode}</title>
<style nonce="${nonce}">
  body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #f8fafc; min-height: 100vh; display: grid; place-items: center; padding: 16px; }
  .card { width: 100%; max-width: 460px; background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 24px; }
  h1 { margin: 0 0 8px; font-size: 20px; }
  .sub { margin: 0 0 16px; color: #94a3b8; font-size: 14px; line-height: 1.5; }
  .qr-box { background: #ffffff; border-radius: 10px; padding: 12px; margin: 0 auto 18px; width: 220px; height: 220px; display: grid; place-items: center; }
  .qr-box img { width: 100%; height: 100%; object-fit: contain; display: block; }
  dl { display: grid; grid-template-columns: auto 1fr; gap: 10px 16px; margin: 0 0 18px; font-size: 14px; }
  dt { color: #94a3b8; }
  dd { margin: 0; text-align: right; font-weight: 600; word-break: break-all; }
  .status-bar { margin: 0 0 16px; padding: 10px 12px; border-radius: 8px; background: #0f172a; color: #93c5fd; font-size: 13px; text-align: center; }
  .actions { display: flex; flex-direction: column; gap: 10px; }
  .btn { display: block; text-align: center; text-decoration: none; border: 0; border-radius: 8px; padding: 11px 16px; font-size: 14px; font-weight: 600; cursor: pointer; color: #ffffff; }
  .btn-secondary { background: #334155; }
</style>
</head>
<body>
  <main class="card">
    <h1>Quét mã VietQR để thanh toán</h1>
    <p class="sub">Chuyển đúng số tiền và nội dung bên dưới (hoặc dùng "Mô phỏng giao dịch" trên SePay Test Mode). Hệ thống sẽ tự cập nhật ngay khi nhận Webhook.</p>
    <div class="qr-box">
      <img src="${safeQrUrl}" alt="Mã VietQR thanh toán đơn ${safeBookingCode}">
    </div>
    <dl>
      <dt>Ngân hàng</dt><dd>${safeBank}</dd>
      <dt>Số tài khoản</dt><dd>${safeAcc}</dd>
      ${safeAccName}
      <dt>Số tiền</dt><dd>${safeAmount}</dd>
      <dt>Nội dung chuyển khoản</dt><dd>${safeContent}</dd>
      <dt>Mã phiên</dt><dd>${safeId}</dd>
    </dl>
    <p id="poll-status" class="status-bar" role="status" aria-live="polite">Đang chờ xác nhận chuyển khoản từ SePay...</p>
    <div class="actions">
      <a class="btn btn-secondary" href="${safeCancelUrl}">Hủy thanh toán</a>
    </div>
  </main>
  <script nonce="${nonce}">
    const statusUrl = '/checkout/${encodeURIComponent(payment.id)}/status' + location.search;
    const successRedirect = ${JSON.stringify(successUrl)};
    const statusEl = document.getElementById('poll-status');
    async function poll() {
      try {
        const res = await fetch(statusUrl, { cache: 'no-store' });
        if (!res.ok) return;
        const body = await res.json();
        const st = body?.data?.status;
        if (st === 'succeeded' || st === 'failed' || st === 'refunded') {
          statusEl.textContent = st === 'succeeded' ? 'Đã nhận thanh toán! Đang chuyển trang...' : 'Giao dịch đã kết thúc.';
          location.href = successRedirect;
          return;
        }
      } catch {
        // Bỏ qua lỗi mạng tạm thời và thử lại chu kỳ sau
      }
      setTimeout(poll, 3000);
    }
    setTimeout(poll, 3000);
  </script>
</body>
</html>`;
}

/**
 * Trang hiển thị kết quả sau khi thanh toán hoặc hủy tại `/checkout/:id/return`.
 * Lưu ý bảo mật: không tự cập nhật trạng thái `succeeded` từ query; chỉ đọc trạng thái thực tế trong CSDL.
 */
export function renderSepayReturnHtml({ payment, returnStatus = '', webAppUrl, nonce = '' }) {
  const safeBookingCode = escapeHtml(payment.bookingCode);
  const safeAmount = escapeHtml(formatVnd(payment.amountVnd));
  const safeStatusLabel = escapeHtml(STATUS_LABELS[payment.status] ?? payment.status);
  const safeProviderRef = escapeHtml(payment.providerRef ?? 'Chưa có');
  const safeLookupUrl = escapeHtml(buildSpaLookupUrl(webAppUrl, payment.bookingCode));
  const safeHomeUrl = escapeHtml(webAppUrl.replace(/\/+$/, ''));

  let heading = 'Trạng thái thanh toán';
  let description = 'Hệ thống đã ghi nhận thông tin giao dịch từ SePay.';
  let tone = 'info';

  if (payment.status === 'succeeded') {
    heading = 'Thanh toán thành công';
    description = 'Vé điện tử của bạn đang được phát hành. Bạn có thể tra cứu vé ngay bằng mã đặt chỗ bên dưới.';
    tone = 'success';
  } else if (payment.status === 'refunded') {
    heading = 'Giao dịch đã được hoàn tiền';
    description = 'Giao dịch này đã được xử lý hoàn tiền trước đó.';
    tone = 'info';
  } else if (returnStatus === 'cancel') {
    heading = 'Bạn đã hủy thanh toán';
    description = 'Bạn đã hủy quá trình thanh toán. Ghế giữ chỗ sẽ tự giải phóng nếu bạn không thanh toán lại.';
    tone = 'warning';
  } else if (returnStatus === 'error' || payment.status === 'failed') {
    heading = 'Thanh toán không thành công';
    description = 'Giao dịch thất bại hoặc đã hết hạn thanh toán. Vui lòng quay lại để đặt vé mới.';
    tone = 'danger';
  } else if (returnStatus === 'success' && payment.status === 'pending') {
    heading = 'Đang chờ xác nhận từ SePay';
    description = 'Webhook xác nhận chuyển khoản từ SePay vẫn đang được xử lý. Vui lòng kiểm tra lại sau vài giây.';
    tone = 'info';
  }

  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(heading)} - ${safeBookingCode}</title>
<style nonce="${nonce}">
  body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #f8fafc; min-height: 100vh; display: grid; place-items: center; padding: 16px; }
  .card { width: 100%; max-width: 460px; background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 24px; }
  h1 { margin: 0 0 8px; font-size: 20px; }
  .tone-success { color: #4ade80; }
  .tone-warning { color: #facc15; }
  .tone-danger { color: #f87171; }
  .tone-info { color: #60a5fa; }
  .sub { margin: 0 0 20px; color: #cbd5e1; font-size: 14px; line-height: 1.5; }
  dl { display: grid; grid-template-columns: auto 1fr; gap: 10px 16px; margin: 0 0 20px; font-size: 14px; }
  dt { color: #94a3b8; }
  dd { margin: 0; text-align: right; font-weight: 600; word-break: break-all; }
  .actions { display: flex; flex-direction: column; gap: 10px; }
  .btn { display: block; text-align: center; text-decoration: none; border: 0; border-radius: 8px; padding: 12px 16px; font-size: 14px; font-weight: 600; cursor: pointer; color: #ffffff; }
  .btn-primary { background: #2563eb; }
  .btn-secondary { background: #334155; }
</style>
</head>
<body>
  <main class="card">
    <h1 class="tone-${tone}">${escapeHtml(heading)}</h1>
    <p class="sub">${escapeHtml(description)}</p>
    <dl>
      <dt>Mã đặt chỗ</dt><dd>${safeBookingCode}</dd>
      <dt>Số tiền</dt><dd>${safeAmount}</dd>
      <dt>Trạng thái hệ thống</dt><dd>${safeStatusLabel}</dd>
      <dt>Mã tham chiếu</dt><dd>${safeProviderRef}</dd>
    </dl>
    <div class="actions">
      <a class="btn btn-primary" href="${safeLookupUrl}">Tra cứu vé điện tử</a>
      <a class="btn btn-secondary" href="${safeHomeUrl}">Quay về trang chủ CinemaVN</a>
    </div>
  </main>
</body>
</html>`;
}

/**
 * Router thanh toán qua SePay Test Mode VietQR (`/checkout/:id`, `/checkout/:id/status`, `/checkout/:id/return`).
 */
export function createSepayCheckoutRouter({ paymentService, checkoutTokens, sepayGateway, webAppUrl }) {
  const router = Router();

  async function requireCheckoutToken(req, res, next) {
    const { id } = req.validatedParams;
    const { bookingCode } = await checkoutTokens.verify(req.query.token, id);
    const payment = await paymentService.getById(id);
    if (payment.bookingCode !== bookingCode) throw checkoutTokenInvalid();
    res.locals.payment = payment;
    next();
  }

  router.use((_req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
    next();
  });

  router.get('/:id', validateParams(paymentIdParamSchema), requireCheckoutToken, (req, res) => {
    const payment = res.locals.payment;
    const nonce = randomBytes(16).toString('base64');

    if (payment.status !== 'pending') {
      res.set(
        'Content-Security-Policy',
        `default-src 'none';style-src 'nonce-${nonce}';base-uri 'none';form-action 'none';frame-ancestors 'none'`,
      );
      return res
        .type('text/html; charset=utf-8')
        .status(200)
        .send(renderSepayReturnHtml({ payment, webAppUrl, nonce }));
    }

    const vietQr = sepayGateway.buildVietQrCheckout({ payment });
    const tokenParam = encodeURIComponent(String(req.query.token ?? ''));
    const cancelUrl = `/checkout/${encodeURIComponent(payment.id)}/return?status=cancel&token=${tokenParam}`;
    const successUrl = `/checkout/${encodeURIComponent(payment.id)}/return?status=success&token=${tokenParam}`;
    res.set(
      'Content-Security-Policy',
      `default-src 'none';img-src ${vietQr.qrOrigin};script-src 'nonce-${nonce}';style-src 'nonce-${nonce}';connect-src 'self';base-uri 'none';form-action 'none';frame-ancestors 'none'`,
    );
    return res
      .type('text/html; charset=utf-8')
      .status(200)
      .send(renderSepayVietQrHtml({ payment, vietQr, cancelUrl, successUrl, nonce }));
  });

  router.get('/:id/status', validateParams(paymentIdParamSchema), requireCheckoutToken, (_req, res) => {
    const { status, providerRef } = res.locals.payment;
    res.status(200).json({ data: { status, providerRef } });
  });

  router.get('/:id/return', validateParams(paymentIdParamSchema), requireCheckoutToken, (req, res) => {
    const payment = res.locals.payment;
    const rawStatus = typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : '';
    const returnStatus = ['success', 'cancel', 'error'].includes(rawStatus) ? rawStatus : '';
    const nonce = randomBytes(16).toString('base64');

    res.set(
      'Content-Security-Policy',
      `default-src 'none';style-src 'nonce-${nonce}';base-uri 'none';form-action 'none';frame-ancestors 'none'`,
    );
    return res
      .type('text/html; charset=utf-8')
      .status(200)
      .send(renderSepayReturnHtml({ payment, returnStatus, webAppUrl, nonce }));
  });

  return router;
}
