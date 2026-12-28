#!/usr/bin/env node
import {
  DEFAULT_REPO,
  LOGIN_DISPLAY,
  appendSummary,
  evaluateMilestone,
  extractIssueMeta,
  formatRemaining,
  githubGraphql,
  milestoneMarker,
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

function buildComment(issue, ownerLogin, targetStage, targetDeadline, reminderInfo, now) {
  const mention = ownerLogin ? `@${ownerLogin}` : 'bạn phụ trách';
  const displayName = ownerLogin && LOGIN_DISPLAY.get(ownerLogin) ? ` (${LOGIN_DISPLAY.get(ownerLogin)})` : '';
  const remaining = formatRemaining(reminderInfo.diffHours);
  const milestone = reminderInfo.milestone || {
    key: 'manual',
    label: 'Thủ công',
    badge: '**NHẮC VIỆC THỦ CÔNG**',
  };

  return [
    BOT_MARKER,
    milestoneMarker(milestone.key, targetDeadline.utcMs),
    `### Nhắc việc Task #${issue.number}`,
    '',
    `${milestone.badge} - *${now.dateDisplay} ${now.timeDisplay} (UTC+7)*`,
    '',
    `Chào ${mention}${displayName}, task **${issue.title}** vẫn đang mở và chưa có PR sẵn sàng cho mốc **${targetStage}**:`,
    `- **Mốc cần đạt:** \`${targetStage}\` - **${targetDeadline.display}** (*${remaining}*)`,
    `- **Hành động:** Hoàn thiện nhánh làm việc, mở Pull Request gắn \`Closes #${issue.number}\` và chuyển trạng thái trên Project.`,
    '',
    `> *Ghi chú: Bot tự động nhắc 1 lần tại các mốc trước deadline: 1 ngày, 12h, 4h, 1h và khi quá hạn.*`,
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

    const meta = extractIssueMeta(issue.body, now.year, now.utcMs);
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

    const reminder = evaluateMilestone(now.utcMs, targetDeadline.utcMs, issue.comments?.nodes, BOT_MARKER);
    const milestoneLabel = reminder.milestone ? reminder.milestone.label : opts.force ? 'Thủ công' : '> 1 ngày';

    if (!reminder.shouldRemind && !opts.force) {
      results.push({ number: issue.number, status: 'SKIP_MILESTONE', milestone: milestoneLabel });
      continue;
    }

    const stageLabel = meta.prDeadline ? 'Mở PR' : 'Hoàn tất (Merge)';
    const body = buildComment(issue, ownerLogin, stageLabel, targetDeadline, reminder, now);

    if (opts.dryRun) {
      results.push({
        number: issue.number,
        owner: ownerLogin || '-',
        status: 'DRY_RUN',
        milestone: milestoneLabel,
        remaining: formatRemaining(reminder.diffHours),
      });
    } else {
      await postComment(token, opts.repo, issue.number, body);
      results.push({
        number: issue.number,
        owner: ownerLogin || '-',
        status: 'REMINDED',
        milestone: milestoneLabel,
        remaining: formatRemaining(reminder.diffHours),
      });
    }
  }

  const lines = [
    `## Task Reminder Summary (${now.dateDisplay} ${now.timeDisplay} UTC+7)`,
    `- Repo: \`${opts.repo}\` | Dry run: \`${opts.dryRun}\` | Force: \`${opts.force}\``,
    '',
    '| Issue | Phụ trách | Trạng thái | Mốc nhắc | Thời hạn |',
    '| :---: | :--- | :--- | :---: | :--- |',
    ...results.map(
      (r) => `| #${r.number} | ${r.owner || '-'} | ${r.status} | ${r.milestone} | ${r.remaining || '-'} |`,
    ),
  ];
  if (results.length === 0) {
    lines.push('| - | - | Không có task nào cần nhắc lúc này | - | - |');
  }
  appendSummary(lines);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
