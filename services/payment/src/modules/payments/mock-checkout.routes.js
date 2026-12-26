import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import { confirmPaymentBodySchema, paymentIdParamSchema } from '@cinema/shared-schemas/payment';
import { validateBody, validateParams } from '../../http/validate.js';
import { checkoutTokenInvalid } from './checkout-token.js';

const HTML_ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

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

/** Escape chuỗi trước khi chèn vào HTML để chống XSS. */
export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}

function formatVnd(amount) {
  return vndFormatter.format(Math.round(Number(amount) || 0)).replace(/\u00a0/g, ' ');
}

/** Dựng trang HTML thanh toán giả lập cho một phiên giao dịch (dùng cho demo/kiểm thử trực quan). */
export function renderMockCheckoutHtml(payment, { nonce = '' } = {}) {
  const safeId = escapeHtml(payment.id);
  const safeBookingCode = escapeHtml(payment.bookingCode);
  const safeAmount = escapeHtml(formatVnd(payment.amountVnd));
  const safeStatus = escapeHtml(STATUS_LABELS[payment.status] ?? payment.status);
  const safeProviderRef = escapeHtml(payment.providerRef ?? 'Chưa có');
  const isPending = payment.status === 'pending';

  const actionsHtml = isPending
    ? `<div class="actions">
        <button id="btn-success" type="button" class="btn btn-success" data-outcome="succeeded">Xác nhận thanh toán thành công</button>
        <button id="btn-fail" type="button" class="btn btn-danger" data-outcome="failed">Giả lập thanh toán thất bại</button>
      </div>`
    : `<p class="notice">Phiên giao dịch này đã kết thúc (${safeStatus}).</p>`;

  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Cổng thanh toán giả lập CinemaVN - ${safeBookingCode}</title>
<style nonce="${nonce}">
  body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #f8fafc; min-height: 100vh; display: grid; place-items: center; padding: 16px; }
  .card { width: 100%; max-width: 440px; background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 24px; }
  h1 { margin: 0 0 8px; font-size: 20px; }
  .sub { margin: 0 0 20px; color: #94a3b8; font-size: 14px; }
  dl { display: grid; grid-template-columns: auto 1fr; gap: 10px 16px; margin: 0 0 20px; font-size: 14px; }
  dt { color: #94a3b8; }
  dd { margin: 0; text-align: right; font-weight: 600; word-break: break-all; }
  .actions { display: flex; flex-direction: column; gap: 10px; }
  .btn { border: 0; border-radius: 8px; padding: 12px 16px; font-size: 14px; font-weight: 600; cursor: pointer; color: #ffffff; }
  .btn-success { background: #16a34a; }
  .btn-danger { background: #dc2626; }
  .btn:disabled { opacity: 0.6; cursor: not-allowed; }
  .notice { margin: 0; padding: 12px; border-radius: 8px; background: #0f172a; color: #cbd5e1; font-size: 14px; text-align: center; }
  #result { margin-top: 14px; font-size: 14px; text-align: center; }
</style>
</head>
<body>
  <main class="card">
    <h1>Cổng thanh toán giả lập CinemaVN</h1>
    <p class="sub">Dùng để xác nhận kết quả thanh toán trong môi trường phát triển và demo.</p>
    <dl>
      <dt>Mã đặt chỗ</dt><dd>${safeBookingCode}</dd>
      <dt>Số tiền</dt><dd>${safeAmount}</dd>
      <dt>Trạng thái</dt><dd id="status-text">${safeStatus}</dd>
      <dt>Mã tham chiếu</dt><dd>${safeProviderRef}</dd>
      <dt>Mã phiên</dt><dd>${safeId}</dd>
    </dl>
    ${actionsHtml}
    <p id="result" role="status" aria-live="polite"></p>
  </main>
  <script nonce="${nonce}">
    const buttons = document.querySelectorAll('[data-outcome]');
    const resultEl = document.getElementById('result');
    const statusEl = document.getElementById('status-text');
    buttons.forEach((btn) => {
      btn.addEventListener('click', async () => {
        buttons.forEach((b) => { b.disabled = true; });
        resultEl.textContent = 'Đang xử lý...';
        try {
          const res = await fetch('/checkout/${encodeURIComponent(payment.id)}/confirm' + location.search, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ outcome: btn.dataset.outcome }),
          });
          const body = await res.json();
          if (!res.ok) {
            resultEl.textContent = body?.error?.message || 'Xác nhận thất bại';
            buttons.forEach((b) => { b.disabled = false; });
            return;
          }
          statusEl.textContent = body.data.status === 'succeeded' ? 'Thanh toán thành công' : 'Thanh toán thất bại';
          resultEl.textContent = 'Đã cập nhật trạng thái: ' + statusEl.textContent;
        } catch {
          resultEl.textContent = 'Không thể kết nối máy chủ thanh toán';
          buttons.forEach((b) => { b.disabled = false; });
        }
      });
    });
  </script>
</body>
</html>`;
}

/**
 * Router trang thanh toán giả lập `/checkout/:id?token=...` cho trình duyệt của khách.
 * Xem trang và xác nhận kết quả đều cần checkout token gắn đúng `paymentId` + `bookingCode`.
 *
 * @param {object} deps
 * @param {ReturnType<import('./payment.service.js').createPaymentService>} deps.paymentService
 * @param {ReturnType<import('./checkout-token.js').createCheckoutTokens>} deps.checkoutTokens
 */
export function createMockCheckoutRouter({ paymentService, checkoutTokens }) {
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
    // Token nằm trong URL: không lưu cache và không gửi URL sang trang khác qua Referer.
    res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
    next();
  });

  router.get('/:id', validateParams(paymentIdParamSchema), requireCheckoutToken, (_req, res) => {
    // Chỉ script và style của chính trang này (đúng nonce) được chạy; trang không được nhúng vào iframe.
    const nonce = randomBytes(16).toString('base64');
    res.set(
      'Content-Security-Policy',
      `default-src 'none';script-src 'nonce-${nonce}';style-src 'nonce-${nonce}';connect-src 'self';base-uri 'none';form-action 'none';frame-ancestors 'none'`,
    );
    res.type('text/html; charset=utf-8').status(200).send(renderMockCheckoutHtml(res.locals.payment, { nonce }));
  });

  router.post(
    '/:id/confirm',
    validateParams(paymentIdParamSchema),
    requireCheckoutToken,
    // Chỉ nhận `outcome`: trình duyệt không được tự đặt mã tham chiếu giao dịch.
    validateBody(confirmPaymentBodySchema.pick({ outcome: true })),
    async (req, res) => {
      const { status } = await paymentService.confirm(req.validatedParams.id, req.body);
      res.status(200).json({ data: { status } });
    },
  );

  return router;
}
