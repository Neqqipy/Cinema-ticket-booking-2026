#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';

export const DEFAULT_REPO = 'Neqqipy/Cinema-ticket-booking-2026';
export const TZ_OFFSET_MS = 7 * 60 * 60 * 1000;
export const HOUR_MS = 60 * 60 * 1000;
export const NORMAL_CADENCE_HOURS = 4;
export const URGENT_CADENCE_HOURS = 1;
export const URGENT_WINDOW_HOURS = 4;

export const MEMBER_LOGINS = new Map([
  ['acrylite', 'Acrylite'],
  ['ngọc', 'Acrylite'],
  ['tv1', 'Acrylite'],
  ['vyntien', 'vyntien'],
  ['tiến', 'vyntien'],
  ['tv2', 'vyntien'],
  ['tac-sudo', 'Tac-sudo'],
  ['túc', 'Tac-sudo'],
  ['tv3', 'Tac-sudo'],
  ['neqqipy', 'Neqqipy'],
  ['hưng', 'Neqqipy'],
  ['tv4', 'Neqqipy'],
]);

export const LOGIN_DISPLAY = new Map([
  ['Acrylite', 'Ngọc (TV1)'],
  ['vyntien', 'Tiến (TV2)'],
  ['Tac-sudo', 'Túc (TV3)'],
  ['Neqqipy', 'Hưng (TV4)'],
]);

export function resolveToken() {
  const envToken = process.env.GITHUB_TOKEN || process.env.GH_PROJECT_TOKEN;
  if (envToken) return envToken.trim();
  try {
    return execFileSync('gh', ['auth', 'token'], { encoding: 'utf8' }).trim();
  } catch {
    throw new Error('Missing GITHUB_TOKEN environment variable and gh auth token fallback failed.');
  }
}

export function nowVietnam() {
  const utcMs = Date.now();
  const vn = new Date(utcMs + TZ_OFFSET_MS);
  const year = vn.getUTCFullYear();
  const month = String(vn.getUTCMonth() + 1).padStart(2, '0');
  const day = String(vn.getUTCDate()).padStart(2, '0');
  const hour = vn.getUTCHours();
  const minute = vn.getUTCMinutes();
  return {
    utcMs,
    year,
    dateIso: `${year}-${month}-${day}`,
    dateDisplay: `${day}/${month}/${year}`,
    timeDisplay: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    hour,
    minute,
  };
}

/**
 * Parse `DD/MM (HH:mm)` or `DD/MM/YYYY (HH:mm)` in UTC+7 into UTC ms timestamp.
 */
export function parseVnDayTime(dayMonthRaw, timeRaw, defaultYear = 2026) {
  if (!dayMonthRaw) return null;
  const dm = dayMonthRaw.match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?/);
  if (!dm) return null;
  const day = Number(dm[1]);
  const month = Number(dm[2]);
  const year = dm[3] ? Number(dm[3]) : defaultYear;

  const tm = (timeRaw || '').match(/(\d{1,2}):(\d{2})/);
  const hh = tm ? Number(tm[1]) : 23;
  const mm = tm ? Number(tm[2]) : 59;

  const utcMs = Date.UTC(year, month - 1, day, hh, mm, 0) - TZ_OFFSET_MS;
  return {
    utcMs,
    display: `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year} ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`,
  };
}

export function resolveMemberLogin(raw) {
  if (!raw) return null;
  const cleaned = raw
    .replace(/[*`@()]/g, '')
    .trim()
    .toLowerCase();
  for (const [key, login] of MEMBER_LOGINS.entries()) {
    if (cleaned === key || cleaned.includes(key)) return login;
  }
  return null;
}

/**
 * Extract assignee, reviewer, dependencies, and 3-stage deadlines from issue body.
 */
export function extractIssueMeta(body, defaultYear = 2026) {
  const text = (body || '').replace(/\r\n/g, '\n');

  const ownerMatch = text.match(/Người phụ trách:\*\*\s*([^\n]+)/i);
  const reviewerMatch = text.match(/Người review 1-1:\*\*\s*([^\n]+)/i);
  const blockedMatch = text.match(/Chờ Task #[^:]*:\*\*\s*([^\n]+)/i);

  const prMatch = text.match(/Mở PR:\s*\*\*(\d{1,2}\/\d{1,2})\s*\((\d{1,2}:\d{2})\)\*\*/i);
  const reviewMatch = text.match(/Review xong:\s*\*\*(\d{1,2}\/\d{1,2})\s*\((\d{1,2}:\d{2})\)\*\*/i);
  const mergeMatch = text.match(/Hoàn tất \(Merge\):\s*\*\*(\d{1,2}\/\d{1,2})\s*\((\d{1,2}:\d{2})\)\*\*/i);

  const blockedByNumbers = [];
  if (blockedMatch && !/^—|^-|không/i.test(blockedMatch[1].trim())) {
    for (const m of blockedMatch[1].matchAll(/#(\d+)/g)) {
      blockedByNumbers.push(Number(m[1]));
    }
  }

  return {
    ownerLogin: resolveMemberLogin(ownerMatch?.[1]),
    reviewerLogin: resolveMemberLogin(reviewerMatch?.[1]),
    blockedByNumbers,
    prDeadline: prMatch ? parseVnDayTime(prMatch[1], prMatch[2], defaultYear) : null,
    reviewDeadline: reviewMatch ? parseVnDayTime(reviewMatch[1], reviewMatch[2], defaultYear) : null,
    mergeDeadline: mergeMatch ? parseVnDayTime(mergeMatch[1], mergeMatch[2], defaultYear) : null,
  };
}

/**
 * Determine reminder cadence (4h normal -> 1h when <= 4h before deadline or overdue).
 */
export function evaluateCadence(nowMs, deadlineMs, lastBotCommentAtMs) {
  const diffHours = (deadlineMs - nowMs) / HOUR_MS;
  const isUrgent = diffHours <= URGENT_WINDOW_HOURS;
  const cadenceHours = isUrgent ? URGENT_CADENCE_HOURS : NORMAL_CADENCE_HOURS;

  if (!lastBotCommentAtMs) {
    return { shouldRemind: true, isUrgent, cadenceHours, diffHours };
  }

  // Subtract 5 minutes tolerance so GitHub Actions cron jitter (~2-5m) doesn't skip a slot.
  const elapsedHours = (nowMs - lastBotCommentAtMs) / HOUR_MS;
  const shouldRemind = elapsedHours >= cadenceHours - 5 / 60;
  return { shouldRemind, isUrgent, cadenceHours, diffHours, elapsedHours };
}

export function formatRemaining(diffHours) {
  if (diffHours < 0) {
    const overdueH = Math.abs(diffHours);
    if (overdueH < 1) return `quá hạn ${Math.round(overdueH * 60)} phút`;
    return `quá hạn ${overdueH.toFixed(1)} giờ`;
  }
  if (diffHours < 1) return `còn ${Math.max(1, Math.round(diffHours * 60))} phút`;
  return `còn ${diffHours.toFixed(1)} giờ`;
}

export async function githubGraphql(token, query, variables = {}) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'Cinema-Booking-Bot',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query, variables }),
  });
  const payload = await res.json();
  if (!res.ok || payload.errors?.length) {
    throw new Error(`GitHub GraphQL error: ${JSON.stringify(payload.errors || payload)}`);
  }
  return payload.data;
}

export async function postComment(token, repo, number, body) {
  const res = await fetch(`https://api.github.com/repos/${repo}/issues/${number}/comments`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'Cinema-Booking-Bot',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ body }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Failed to post comment on #${number} (${res.status}): ${text}`);
  }
  return res.json();
}

export function appendSummary(lines) {
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  const text = `${lines.join('\n')}\n`;
  if (summaryPath) {
    appendFileSync(summaryPath, text, 'utf8');
  } else {
    console.log(text);
  }
}
