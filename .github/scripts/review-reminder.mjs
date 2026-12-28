#!/usr/bin/env node
import {
  DEFAULT_REPO,
  HOUR_MS,
  LOGIN_DISPLAY,
  appendSummary,
  evaluateMilestone,
  extractIssueMeta,
  formatRemaining,
  githubGraphql,
  milestoneMarker,
  nowVietnam,
  postComment,
  REMINDER_MILESTONES,
  resolveToken,
} from './bot-utils.mjs';

const REVIEW_MILESTONES = REMINDER_MILESTONES.filter((m) => m.key === 'overdue' || m.key === '1h' || m.key === '4h');

const BOT_MARKER = '<!-- bot:review-reminder -->';

const QUERY = `
  query($owner: String!, $name: String!, $cursor: String) {
    repository(owner: $owner, name: $name) {
      pullRequests(first: 50, states: OPEN, after: $cursor, orderBy: { field: CREATED_AT, direction: ASC }) {
        pageInfo { hasNextPage endCursor }
        nodes {
          number
          title
          url
          body
          isDraft
          createdAt
          reviewDecision
          author { login }
          reviewRequests(first: 5) {
            nodes {
              requestedReviewer {
                ... on User { login }
              }
            }
          }
          closingIssuesReferences(first: 5) {
            nodes { number body }
          }
          comments(last: 100) {
            nodes { body createdAt }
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
    prFilter: process.env.PR_NUMBER ? Number(process.env.PR_NUMBER) : null,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--force') opts.force = true;
    else if (arg === '--repo' && argv[i + 1]) {
      opts.repo = argv[i + 1];
      i += 1;
    } else if (arg === '--pr' && argv[i + 1]) {
      opts.prFilter = Number(argv[i + 1]);
      i += 1;
    }
  }
  return opts;
}

async function fetchAllOpenPrs(token, owner, name) {
  const all = [];
  let cursor = null;
  while (true) {
    const data = await githubGraphql(token, QUERY, { owner, name, cursor });
    const conn = data.repository.pullRequests;
    all.push(...conn.nodes);
    if (!conn.pageInfo.hasNextPage) break;
    cursor = conn.pageInfo.endCursor;
  }
  return all;
}

function buildReviewComment(pr, targetLogin, actionMode, stageLabel, targetDeadline, reminderInfo, now) {
  const mention = targetLogin ? `@${targetLogin}` : 'người phụ trách';
  const displayName = targetLogin && LOGIN_DISPLAY.get(targetLogin) ? ` (${LOGIN_DISPLAY.get(targetLogin)})` : '';
  const remaining = formatRemaining(reminderInfo.diffHours);
  const milestone = reminderInfo.milestone || {
    key: 'manual',
    label: 'Thủ công',
    badge: '**NHẮC REVIEW THỦ CÔNG**',
  };

  const actionText =
    actionMode === 'CHANGES_REQUESTED'
      ? 'PR đang có yêu cầu chỉnh sửa (**Changes Requested**). Vui lòng xử lý feedback và gửi lại review.'
      : actionMode === 'APPROVED'
        ? 'PR đã được **Approve** nhưng chưa merge. Vui lòng kiểm tra CI xanh và merge để đóng Task đúng hạn.'
        : 'PR đang chờ **Review 1-1**. Vui lòng kiểm tra code, test/CI và để lại đánh giá (Approve / Request changes).';

  return [
    BOT_MARKER,
    milestoneMarker(milestone.key, targetDeadline.utcMs),
    `### Nhắc Review PR #${pr.number}`,
    '',
    `${milestone.badge} - *${now.dateDisplay} ${now.timeDisplay} (UTC+7)*`,
    '',
    `Chào ${mention}${displayName}, ${actionText}`,
    `- **Pull Request:** ${pr.title}`,
    `- **Mốc cần đạt:** \`${stageLabel}\` - **${targetDeadline.display}** (*${remaining}*)`,
    '',
    `> *Ghi chú: Bot Review chạy độc lập - chỉ nhắc 1 lần tại mốc còn 4h và 1h trước deadline.*`,
  ].join('\n');
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const [owner, name] = opts.repo.split('/');
  const token = resolveToken();
  const now = nowVietnam();

  const openPrs = await fetchAllOpenPrs(token, owner, name);
  const results = [];

  for (const pr of openPrs) {
    if (pr.isDraft) continue;
    if (opts.prFilter && pr.number !== opts.prFilter) continue;

    const linkedIssue = pr.closingIssuesReferences?.nodes?.[0] || null;
    const meta = linkedIssue ? extractIssueMeta(linkedIssue.body, now.year, now.utcMs) : {};
    const requestedReviewer = pr.reviewRequests?.nodes?.[0]?.requestedReviewer?.login || null;
    const authorLogin = pr.author?.login || meta.ownerLogin || null;
    const reviewerLogin = requestedReviewer || meta.reviewerLogin || null;

    let actionMode = 'NEEDS_REVIEW';
    let targetLogin = reviewerLogin;
    let stageLabel = 'Review xong';
    let targetDeadline = meta.reviewDeadline || meta.mergeDeadline;

    if (pr.reviewDecision === 'CHANGES_REQUESTED') {
      actionMode = 'CHANGES_REQUESTED';
      targetLogin = authorLogin;
      stageLabel = 'Hoàn tất (Merge)';
      targetDeadline = meta.mergeDeadline || meta.reviewDeadline;
    } else if (pr.reviewDecision === 'APPROVED') {
      actionMode = 'APPROVED';
      targetLogin = authorLogin;
      stageLabel = 'Hoàn tất (Merge)';
      targetDeadline = meta.mergeDeadline;
    }

    // Fallback deadline: 48h after PR creation if PR has no linked issue deadline.
    if (!targetDeadline) {
      const fallbackUtcMs = Date.parse(pr.createdAt) + 48 * HOUR_MS;
      targetDeadline = {
        utcMs: fallbackUtcMs,
        display: '48 giờ kể từ lúc mở PR',
      };
    }

    const reminder = evaluateMilestone(
      now.utcMs,
      targetDeadline.utcMs,
      pr.comments?.nodes,
      BOT_MARKER,
      REVIEW_MILESTONES,
    );
    const milestoneLabel = reminder.milestone ? reminder.milestone.label : opts.force ? 'Thủ công' : '> 1 ngày';

    if (!reminder.shouldRemind && !opts.force) {
      results.push({
        number: pr.number,
        mode: actionMode,
        status: 'SKIP_MILESTONE',
        milestone: milestoneLabel,
      });
      continue;
    }

    const body = buildReviewComment(pr, targetLogin, actionMode, stageLabel, targetDeadline, reminder, now);

    if (opts.dryRun) {
      results.push({
        number: pr.number,
        target: targetLogin || '-',
        mode: actionMode,
        status: 'DRY_RUN',
        milestone: milestoneLabel,
        remaining: formatRemaining(reminder.diffHours),
      });
    } else {
      await postComment(token, opts.repo, pr.number, body);
      results.push({
        number: pr.number,
        target: targetLogin || '-',
        mode: actionMode,
        status: 'REMINDED',
        milestone: milestoneLabel,
        remaining: formatRemaining(reminder.diffHours),
      });
    }
  }

  const lines = [
    `## Review Reminder Summary (${now.dateDisplay} ${now.timeDisplay} UTC+7)`,
    `- Repo: \`${opts.repo}\` | Dry run: \`${opts.dryRun}\` | Force: \`${opts.force}\``,
    '',
    '| PR | Người nhận nhắc | Trạng thái PR | Kết quả | Mốc nhắc | Thời hạn |',
    '| :---: | :--- | :--- | :--- | :---: | :--- |',
    ...results.map(
      (r) => `| #${r.number} | ${r.target || '-'} | ${r.mode} | ${r.status} | ${r.milestone} | ${r.remaining || '-'} |`,
    ),
  ];
  if (results.length === 0) {
    lines.push('| - | - | - | Không có PR nào cần nhắc review lúc này | - | - |');
  }
  appendSummary(lines);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
