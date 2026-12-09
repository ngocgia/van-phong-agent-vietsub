// Các bảng GitHub của tầng: làm mới, hợp nhất, bình luận, đóng và gắn nhãn
// issue và yêu cầu kéo, dưới danh tính người yêu cầu (xem withGitHub).
import type { GitHubClientMsg } from '../../../shared/protocol.js';
import { GH_COMMENT_MAX, GH_LABEL_MAX } from '../../../shared/protocol.js';
import { num, str } from '../../office/input.js';
import { here } from './common.js';
import type { HandlerMap, ViewPieces } from './types.js';

export const issuesView: ViewPieces['issues'] = (_ctx, floor) => floor?.github.issues ?? { items: [], fetchedAt: 0, loading: false };
export const pullsView: ViewPieces['pulls'] = (_ctx, floor) => floor?.github.pulls ?? { items: [], fetchedAt: 0, loading: false };

export const githubHandlers = {
  'gh.refresh'(ctx, c) {
    void ctx.floorOf(c)?.github.refresh();
  },
  'gh.merge'(ctx, c, msg) {
    const who = c.peer.name;
    const floor = here(ctx, c);
    const n = num(msg.number);
    const method = (['squash', 'merge', 'rebase'] as const).find((m) => m === msg.method);
    if (!floor || !Number.isSafeInteger(n) || n <= 0 || !method) return;
    ctx.withGitHub(
      c,
      (as) =>
        void floor.github.merge(n, method, msg.deleteBranch === true, msg.auto === true, as).then((error) => {
          ctx.sendTo(c, { t: 'gh.merged', number: n, error });
          if (error) return;
          ctx.toastFloor(floor, msg.auto ? `${who} đã đặt PR #${n} tự hợp nhất khi vượt qua các kiểm tra` : `🎉 ${who} đã hợp nhất PR #${n}`);
          // Tự động hợp nhất sẽ rung chuông khi GitHub xử lý xong và các bảng ghi nhận đã hợp nhất.
          if (!msg.auto) floor.merged(n, who);
        }),
      (error) => ctx.sendTo(c, { t: 'gh.merged', number: n, error }),
    );
  },
  'gh.comment'(ctx, c, msg) {
    const who = c.peer.name;
    const floor = here(ctx, c);
    const n = num(msg.number);
    const kind = msg.kind === 'pull' ? 'pull' : 'issue';
    if (!floor || !Number.isSafeInteger(n) || n <= 0) return;
    const body = typeof msg.body === 'string' ? msg.body : '';
    // Từ chối thay vì cắt ngắn: bình luận bị mất phần cuối mà không báo sẽ trông như đã hoàn chỉnh.
    const invalid = !body.trim() ? 'Bình luận trống' : body.length > GH_COMMENT_MAX ? `GitHub cho phép bình luận tối đa ${GH_COMMENT_MAX} ký tự` : '';
    if (invalid) {
      ctx.sendTo(c, { t: 'gh.commented', kind, number: n, error: invalid });
      return;
    }
    ctx.withGitHub(
      c,
      (as) =>
        void floor.github.comment(kind, n, body, as).then((r) => {
          ctx.sendTo(c, { t: 'gh.commented', kind, number: n, ...r });
          if (r.comment) ctx.toastFloor(floor, `💬 ${who} đã bình luận trên ${kind === 'pull' ? 'PR' : 'issue'} #${n}`);
        }),
      (error) => ctx.sendTo(c, { t: 'gh.commented', kind, number: n, error }),
    );
  },
  'gh.close'(ctx, c, msg) {
    const who = c.peer.name;
    const floor = here(ctx, c);
    const n = num(msg.number);
    const kind = msg.kind === 'issue' || msg.kind === 'pull' ? msg.kind : undefined;
    if (!floor || !Number.isSafeInteger(n) || n <= 0 || !kind) return;
    const reason = msg.reason === 'not planned' ? 'not planned' : 'completed';
    ctx.withGitHub(
      c,
      (as) =>
        void floor.github.close(kind, n, { comment: str(msg.comment, 20000).trim() || undefined, reason, deleteBranch: msg.deleteBranch === true }, as).then((error) => {
          ctx.sendTo(c, { t: 'gh.closed', kind, number: n, error });
          if (error) return;
          if (kind === 'pull') return ctx.toastFloor(floor, `${who} đã đóng PR #${n} mà không hợp nhất`);
          // Không ai nên ngồi làm một issue đã đóng.
          const dropped = floor.queue.dropIssue(n);
          ctx.toastFloor(floor, `${who} đã đóng issue #${n}${reason === 'not planned' ? ' vì không nằm trong kế hoạch' : ''}${dropped ? ' và đã xóa khỏi hàng đợi' : ''}`);
        }),
      (error) => ctx.sendTo(c, { t: 'gh.closed', kind, number: n, error }),
    );
  },
  'gh.labels'(ctx, c, msg) {
    const who = c.peer.name;
    const floor = here(ctx, c);
    const n = num(msg.number);
    const kind = msg.kind === 'issue' || msg.kind === 'pull' ? msg.kind : undefined;
    if (!floor || !Number.isSafeInteger(n) || n <= 0 || !kind) return;
    const names = (v: unknown) => [...new Set((Array.isArray(v) ? v : []).map((l) => str(l, GH_LABEL_MAX + 1)).filter((l) => l && l.length <= GH_LABEL_MAX))].slice(0, 100);
    const add = names(msg.add);
    const remove = names(msg.remove).filter((l) => !add.includes(l));
    if (!add.length && !remove.length) {
      ctx.sendTo(c, { t: 'gh.labeled', kind, number: n, error: 'Không có nhãn nào cần thay đổi' });
      return;
    }
    ctx.withGitHub(
      c,
      (as) =>
        void floor.github.setLabels(kind, n, add, remove, as).then((r) => {
          ctx.sendTo(c, { t: 'gh.labeled', kind, number: n, ...r });
          if (r.labels) ctx.toastFloor(floor, `🏷️ ${who} đã gắn nhãn cho ${kind === 'pull' ? 'PR' : 'issue'} #${n}: ${[...add.map((l) => `+${l}`), ...remove.map((l) => `−${l}`)].join(' ')}`);
        }),
      (error) => ctx.sendTo(c, { t: 'gh.labeled', kind, number: n, error }),
    );
  },
} satisfies HandlerMap<GitHubClientMsg>;
