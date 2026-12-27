import { expect } from '@playwright/test';
import { E2E_MAILPIT_URL } from './env.js';

/**
 * Chờ email gửi tới `to` xuất hiện trong hộp thư Mailpit thông qua `expect.poll`
 * (tuyệt đối không dùng `waitForTimeout` cứng) và trả về chi tiết message đầy đủ.
 */
export async function waitForMailpitMessage(
  request,
  { to, subjectIncludes = '', bodyIncludes = '', timeoutMs = 20_000 },
) {
  let matchedDetail = null;

  await expect
    .poll(
      async () => {
        const searchUrl = `${E2E_MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`;
        const response = await request.get(searchUrl);
        if (!response.ok()) {
          return false;
        }
        const body = await response.json();
        const messages = Array.isArray(body?.messages) ? body.messages : [];
        const candidates = messages.filter((item) => {
          if (!subjectIncludes) {
            return true;
          }
          return String(item?.Subject ?? '')
            .toLowerCase()
            .includes(subjectIncludes.toLowerCase());
        });

        for (const candidate of candidates) {
          if (!candidate?.ID) continue;
          const detailResponse = await request.get(
            `${E2E_MAILPIT_URL}/api/v1/message/${encodeURIComponent(candidate.ID)}`,
          );
          if (!detailResponse.ok()) continue;
          const detail = await detailResponse.json();
          if (bodyIncludes) {
            const combined = `${detail?.Text ?? ''}\n${detail?.HTML ?? ''}`;
            if (!combined.includes(bodyIncludes)) {
              continue;
            }
          }
          matchedDetail = detail;
          return true;
        }

        return false;
      },
      {
        timeout: timeoutMs,
        intervals: [300, 500, 1000],
        message: `Không nhận được email tới "${to}"${bodyIncludes ? ` chứa "${bodyIncludes}"` : ''} trong Mailpit sau ${timeoutMs}ms`,
      },
    )
    .toBe(true);

  return matchedDetail;
}

/**
 * Trích xuất mã token xác thực email từ liên kết `/verify-email?token=...` trong nội dung thư.
 */
export function extractVerifyEmailToken(messageDetail) {
  const combinedSource = `${messageDetail?.Text ?? ''}\n${messageDetail?.HTML ?? ''}`;
  const urlMatch = /\/verify-email\?[^\s"'<>]*token=([A-Za-z0-9_-]+)/.exec(combinedSource);
  const token = urlMatch?.[1] ?? '';

  expect(token, 'Không tìm thấy tham số token xác thực email trong nội dung thư Mailpit').toBeTruthy();
  return token;
}
