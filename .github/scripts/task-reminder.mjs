#!/usr/bin/env node
import {
  DEFAULT_REPO,
  HOUR_MS,
  LOGIN_DISPLAY,
  appendSummary,
  evaluateCadence,
  extractIssueMeta,
  formatRemaining,
  githubGraphql,
  nowVietnam,
  postComment,
  resolveToken,
} from './bot-utils.mjs';

const BOT_MARKER = '<!-- bot:task-reminder -->';

const QUERY = `
  query($owner: String!, $name: String!, $cursor: String) {
    repository(owner: $owner, name: $name) {
      issues(first: 100, after: $cursor, orderBy: { field: CREATED_AT, direction: ASC }) {
        pageInfo { hasNextPage endCursor }
        nodes {
          number
          title
          state
          url
          body
          assignees(first: 5) { nodes { login } }
          comments(last: 25) {
            nodes { body createdAt }
          }
          timelineItems(last: 10, itemTypes: [CONNECTED_EVENT, CROSS_REFERENCED_EVENT]) {
            nodes {
              ... on ConnectedEvent {
                subject {
                  ... on PullRequest { number state isDraft url }
                }
              }
              ... on CrossReferencedEvent {
                source {
                  ... on PullRequest { number state isDraft url }
                }
              }
            }
          }
        }
      }
    }
  }
`;

function parseArgs(argv) {
  const opts = {
    repo: process.env.GITHUB_REPOSITORY || DEFAULT_REPO,
    dryRun: process.env.DRY_RUN === 'true',
    force: process.env.FORCE_REMINDER === 'true',
    includeBlocked: process.env.INCLUDE_BLOCKED === 'true',
    issueFilter: process.env.ISSUE_NUMBER ? Number(process.env.ISSUE_NUMBER) : null,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--force') opts.force = true;
    else if (arg === '--include-blocked') opts.includeBlocked = true;
    else if (arg === '--repo' && argv[i + 1]) {
      opts.repo = argv[i + 1];
      i += 1;
    } else if (arg === '--issue' && argv[i + 1]) {
      opts.issueFilter = Number(argv[i + 1]);
      i += 1;
    }
  }
  return opts;
}

async function fetchAllIssues(token, owner, name) {
  const all = [];
  let cursor = null;
  while (true) {
    const data = await githubGraphql(token, QUERY, { owner, name, cursor });
    const conn = data.repository.issues;
    all.push(...conn.nodes);
    if (!conn.pageInfo.hasNextPage) break;
    cursor = conn.pageInfo.endCursor;
  }
  return all;
}

function getLinkedOpenPrs(issue) {
  const seen = new Map();
  for (const item of issue.timelineItems?.nodes || []) {
    const pr = item.subject || item.source;
    if (pr && pr.number && pr.state === 'OPEN') {
      seen.set(pr.number, pr);
    }
  }
  return [...seen.values()];
}

function getLastBotCommentMs(issue) {
  const comments = issue.comments?.nodes || [];
  for (let i = comments.length - 1; i >= 0; i -= 1) {
    if ((comments[i].body || '').includes(BOT_MARKER)) {
      return Date.parse(comments[i].createdAt);
    }
  }
  return null;
}

function buildComment(issue, ownerLogin, targetStage, deadlineDisplay, cadenceInfo, now) {
  const mention = ownerLogin ? `@${ownerLogin}` : 'bạn phụ trách';
  const displayName = ownerLogin && LOGIN_DISPLAY.get(ownerLogin) ? ` (${LOGIN_DISPLAY.get(ownerLogin)})` : '';
  const remaining = formatRemaining(cadenceInfo.diffHours);
  const modeBadge = cadenceInfo.isUrgent
    ? '🔴 **CẬN DEADLINE — Nhắc mỗi 1 giờ**'
    : '🟡 **Nhắc định kỳ — 4 giờ/lần**';

  return [
    BOT_MARKER,
    `### ⏰ Nhắc việc Task #${issue.number}`,
    '',
    `${modeBadge} · *${now.dateDisplay} ${now.timeDisplay} (UTC+7)*`,
    '',
    `Chào ${mention}${displayName}, task **${issue.title}** vẫn đang mở và chưa có PR sẵn sàng cho mốc **${targetStage}**:`,
    `- **Mốc cần đạt:** \`${targetStage}\` — **${deadlineDisplay}** (*${remaining}*)`,
    `- **Hành động:** Hoàn thiện nhánh làm việc, mở Pull Request gắn \`Closes #${issue.number}\` và chuyển trạng thái trên Project.`,
    '',
    `> *Ghi chú: Bot tự động nhắc 4h/lần và chuyển sang 1h/lần khi còn ≤ 4h trước deadline hoặc quá hạn.*`,
  ].join('\n');
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const [owner, name] = opts.repo.split('/');
  const token = resolveToken();
  const now = nowVietnam();

  const allIssues = await fetchAllIssues(token, owner, name);
  const openNumberSet = new Set(allIssues.filter((i) => i.state === 'OPEN').map((i) => i.number));

  const results = [];
  for (const issue of allIssues) {
    if (issue.state !== 'OPEN') continue;
    if (opts.issueFilter && issue.number !== opts.issueFilter) continue;

    const meta = extractIssueMeta(issue.body, now.year);
    const ownerLogin = meta.ownerLogin || issue.assignees?.nodes?.[0]?.login || null;

    // Skip issues still blocked by an open dependency unless --include-blocked is set.
    const openBlockers = meta.blockedByNumbers.filter((num) => openNumberSet.has(num));
    if (openBlockers.length > 0 && !opts.includeBlocked) {
      continue;
    }

    // If an open non-draft PR already exists, the separate Review Reminder bot handles it.
    const openPrs = getLinkedOpenPrs(issue).filter((pr) => !pr.isDraft);
    if (openPrs.length > 0) {
      continue;
    }

    const targetDeadline = meta.prDeadline || meta.mergeDeadline;
    if (!targetDeadline) continue;

    const hoursUntil = (targetDeadline.utcMs - now.utcMs) / HOUR_MS;
    // Start reminding from 24h before PR deadline (or if overdue).
    if (hoursUntil > 24 && !opts.force) continue;

    const lastBotMs = getLastBotCommentMs(issue);
    const cadence = evaluateCadence(now.utcMs, targetDeadline.utcMs, lastBotMs);

    if (!cadence.shouldRemind && !opts.force) {
      results.push({ number: issue.number, status: 'SKIP_CADENCE', cadence: `${cadence.cadenceHours}h` });
      continue;
    }

    const stageLabel = meta.prDeadline ? 'Mở PR' : 'Hoàn tất (Merge)';
    const body = buildComment(issue, ownerLogin, stageLabel, targetDeadline.display, cadence, now);

    if (opts.dryRun) {
      results.push({
        number: issue.number,
        owner: ownerLogin || '-',
        status: 'DRY_RUN',
        cadence: `${cadence.cadenceHours}h`,
        remaining: formatRemaining(cadence.diffHours),
      });
    } else {
      await postComment(token, opts.repo, issue.number, body);
      results.push({
        number: issue.number,
        owner: ownerLogin || '-',
        status: 'REMINDED',
        cadence: `${cadence.cadenceHours}h`,
        remaining: formatRemaining(cadence.diffHours),
      });
    }
  }

  const lines = [
    `## ⏰ Task Reminder Summary (${now.dateDisplay} ${now.timeDisplay} UTC+7)`,
    `- Repo: \`${opts.repo}\` | Dry run: \`${opts.dryRun}\` | Force: \`${opts.force}\``,
    '',
    '| Issue | Phụ trách | Trạng thái | Tần suất | Thời hạn |',
    '| :---: | :--- | :--- | :---: | :--- |',
    ...results.map(
      (r) => `| #${r.number} | ${r.owner || '-'} | ${r.status} | ${r.cadence} | ${r.remaining || '-'} |`
    ),
  ];
  if (results.length === 0) {
    lines.push('| — | — | Không có task nào cần nhắc lúc này | — | — |');
  }
  appendSummary(lines);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
