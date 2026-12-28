#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';

export const DEFAULT_REPO = 'Neqqipy/Cinema-ticket-booking-2026';
export const TZ_OFFSET_MS = 7 * 60 * 60 * 1000;
export const HOUR_MS = 60 * 60 * 1000;
export const CRON_TOLERANCE_HOURS = 5 / 60;

export const REMINDER_MILESTONES = [
  { key: 'overdue', maxHours: 0, label: 'Quá hạn', badge: '**QUÁ HẠN DEADLINE**', urgent: true },
  { key: '1h', maxHours: 1, label: 'Mốc 1 giờ', badge: '**SẮP ĐẾN HẠN - Còn <= 1 giờ**', urgent: true },
  { key: '4h', maxHours: 4, label: 'Mốc 4 giờ', badge: '**CẬN DEADLINE - Còn <= 4 giờ**', urgent: true },
  { key: '12h', maxHours: 12, label: 'Mốc 12 giờ', badge: '**NHẮC DEADLINE - Còn <= 12 giờ**', urgent: false },
  { key: '24h', maxHours: 24, label: 'Mốc 1 ngày', badge: '**NHẮC DEADLINE - Còn <= 1 ngày**', urgent: false },
];

export const MEMBER_LOGINS = new Map([
  ['acrylite', 'Acrylite'],
  ['ngọc', 'Acrylite'],
  ['tv1', 'Acrylite'],
  ['tienshatescodesing', 'Tienshatescodesing'],
  ['vyntien', 'Tienshatescodesing'],
  ['tiến', 'Tienshatescodesing'],
  ['tv2', 'Tienshatescodesing'],
  ['tac-sudo', 'Tac-sudo'],
  ['túc', 'Tac-sudo'],
  ['tv3', 'Tac-sudo'],
  ['neqqipy', 'Neqqipy'],
  ['hưng', 'Neqqipy'],
  ['tv4', 'Neqqipy'],
]);

export const LOGIN_DISPLAY = new Map([
  ['Acrylite', 'Ngọc (TV1)'],
  ['Tienshatescodesing', 'Tiến (TV2)'],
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
 * Khi không ghi năm cụ thể, nếu tháng mục tiêu là tháng 1-2 trong khi thời điểm tham chiếu là tháng 11-12,
 * tự động cộng năm sang năm kế tiếp để tránh lỗi lùi năm.
 */
export function parseVnDayTime(dayMonthRaw, timeRaw, defaultYear = 2026, referenceUtcMs = null) {
  if (!dayMonthRaw) return null;
  const dm = dayMonthRaw.match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?/);
  if (!dm) return null;
  const day = Number(dm[1]);
  const month = Number(dm[2]);
  let year = dm[3] ? Number(dm[3]) : defaultYear;

  if (!dm[3] && typeof referenceUtcMs === 'number' && Number.isFinite(referenceUtcMs)) {
    const refVn = new Date(referenceUtcMs + TZ_OFFSET_MS);
    const refMonth = refVn.getUTCMonth() + 1;
    if (refMonth >= 11 && month <= 2) {
      year = refVn.getUTCFullYear() + 1;
    }
  }

  const tm = (timeRaw || '').match(/(\d{1,2}):(\d{2})/);
  const hh = tm ? Number(tm[1]) : 23;
  const mm = tm ? Number(tm[2]) : 59;

  const utcMs = Date.UTC(year, month - 1, day, hh, mm, 0) - TZ_OFFSET_MS;
  return {
    utcMs,
    display: `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year} ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`,
  };
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function resolveMemberLogin(raw) {
  if (!raw) return null;
  const cleaned = raw
    .replace(/[*`@()]/g, '')
    .trim()
    .toLowerCase();
  for (const [key, login] of MEMBER_LOGINS.entries()) {
    if (cleaned === key) return login;
    const boundaryRe = new RegExp(`(?:^|[^a-z0-9_-])${escapeRegExp(key)}(?:$|[^a-z0-9_-])`, 'i');
    if (boundaryRe.test(cleaned)) return login;
  }
  return null;
}

/**
 * Extract assignee, reviewer, dependencies, and 3-stage deadlines from issue body.
 */
export function extractIssueMeta(body, defaultYear = 2026, referenceUtcMs = null) {
  const text = (body || '').replace(/\r\n/g, '\n');

  const ownerMatch = text.match(/Người phụ trách:\*\*\s*([^\n]+)/i) || text.match(/([@a-zA-Z0-9_-]+)\)?\s+làm\b/i);
  const reviewerMatch =
    text.match(/Người review 1-1:\*\*\s*([^\n]+)/i) || text.match(/,\s*[^(\n]*\(?(@?[a-zA-Z0-9_-]+)\)?\s+review\b/i);
  const blockedMatch = text.match(/Chờ Task #[^:]*:\*\*\s*([^\n]+)/i);

  const prMatch =
    text.match(/Mở PR:\s*\*\*(\d{1,2}\/\d{1,2}(?:\/\d{4})?)\s*\((\d{1,2}:\d{2})\)\*\*/i) ||
    text.match(/Mở PR\s+trước\s+(\d{1,2}\/\d{1,2}(?:\/\d{4})?)\s+(\d{1,2}:\d{2})/i);
  const reviewMatch =
    text.match(/Review xong:\s*\*\*(\d{1,2}\/\d{1,2}(?:\/\d{4})?)\s*\((\d{1,2}:\d{2})\)\*\*/i) ||
    text.match(/(?:phản hồi|review)\s+trước\s+(\d{1,2}\/\d{1,2}(?:\/\d{4})?)\s+(\d{1,2}:\d{2})/i);
  const mergeMatch =
    text.match(/Hoàn tất \(Merge\):\s*\*\*(\d{1,2}\/\d{1,2}(?:\/\d{4})?)\s*\((\d{1,2}:\d{2})\)\*\*/i) ||
    text.match(/(?:merge\s+trước|Hạn\s+Done)\s+(\d{1,2}\/\d{1,2}(?:\/\d{4})?)\s+(\d{1,2}:\d{2})/i);

  const blockedByNumbers = [];
  if (blockedMatch && !/^(?:—|-|không\b)/i.test(blockedMatch[1].trim())) {
    for (const m of blockedMatch[1].matchAll(/#(\d+)/g)) {
      blockedByNumbers.push(Number(m[1]));
    }
  }

  return {
    ownerLogin: resolveMemberLogin(ownerMatch?.[1]),
    reviewerLogin: resolveMemberLogin(reviewerMatch?.[1]),
    blockedByNumbers,
    prDeadline: prMatch ? parseVnDayTime(prMatch[1], prMatch[2], defaultYear, referenceUtcMs) : null,
    reviewDeadline: reviewMatch ? parseVnDayTime(reviewMatch[1], reviewMatch[2], defaultYear, referenceUtcMs) : null,
    mergeDeadline: mergeMatch ? parseVnDayTime(mergeMatch[1], mergeMatch[2], defaultYear, referenceUtcMs) : null,
  };
}

export function milestoneMarker(key, deadlineMs) {
  return `<!-- milestone:${key}@${deadlineMs} -->`;
}

/**
 * Determine whether to send a reminder for the current deadline milestone (24h, 12h, 4h, 1h, overdue).
 * Each milestone is reminded at most once per deadline timestamp.
 */
export function evaluateMilestone(nowMs, deadlineMs, comments, botMarker, milestones = REMINDER_MILESTONES) {
  const diffHours = (deadlineMs - nowMs) / HOUR_MS;
  const milestone = milestones.find((m) => diffHours <= m.maxHours + CRON_TOLERANCE_HOURS) || null;

  if (!milestone) {
    return { shouldRemind: false, milestone: null, diffHours };
  }

  const marker = milestoneMarker(milestone.key, deadlineMs);
  const alreadyReminded = (comments || []).some((c) => {
    const body = c.body || '';
    return body.includes(botMarker) && body.includes(marker);
  });

  return {
    shouldRemind: !alreadyReminded,
    milestone,
    diffHours,
  };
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
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`GitHub GraphQL HTTP ${res.status}: ${text}`);
  }
  const payload = await res.json();
  if (payload.errors?.length) {
    throw new Error(`GitHub GraphQL error: ${JSON.stringify(payload.errors)}`);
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
