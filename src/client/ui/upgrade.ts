import './upgrade.css';
import type { UpgradeState, VersionInfo } from '../../shared/protocol';
import type { Net } from '../net';
import { isAsleep } from '../../shared/status';
import { store } from '../state';
import { closeAllModals, h, openModal, timeAgo, type Modal } from './dom';

const version = (v: VersionInfo) => h('span.version', {}, h('code', {}, v.sha), ' ', v.subject, h('small', {}, ` · ${timeAgo(v.date)}`));

/** The ⬆️ panel: what's running, what's new upstream, and the button to upgrade. */
export function openUpgrade(net: Net) {
  const body = h('div.body.upgrade');
  const close = h('button.btn.close', { 'aria-label': 'Đóng' }, '✕');
  const recheck = h('button.btn', { type: 'button', onclick: () => net.send({ t: 'upgrade.check' }) }, '🔄 Kiểm tra lại');
  const go = h('button.btn.primary', { type: 'button', onclick: () => net.send({ t: 'upgrade.start' }) }, '⬆️ Nâng cấp ngay');
  const el = h(
    'div.modal',
    { role: 'dialog', 'aria-label': 'Nâng cấp văn phòng', style: 'width:min(620px,100%)' },
    h('header', {}, h('h2', {}, '⬆️ Nâng cấp văn phòng'), close),
    body,
    h('footer', {}, h('span.grow', {}), recheck, go),
  );

  const render = () => {
    const u = store.upgrade;
    body.replaceChildren();
    if (u.current) body.append(h('label', {}, 'Đang chạy'), version(u.current));
    const busy = u.phase === 'building' || u.phase === 'restarting';
    recheck.disabled = !!u.checking || busy;
    go.disabled = !u.latest || !!u.checking || busy;

    if (u.phase === 'building') {
      body.append(h('p.upgrade-status.busy', {}, h('span.spinner'), `Đang dựng ${u.latest?.sha ?? 'phiên bản mới'}${u.by ? ` (do ${u.by} bắt đầu)` : ''}. Văn phòng vẫn hoạt động cho đến khi khởi động lại, thường sau một hoặc hai phút.`));
    } else if (u.phase === 'failed' && u.error) {
      body.append(h('pre.upgrade-error', {}, u.error));
    }
    if (u.checking) body.append(h('p.upgrade-status.busy', {}, h('span.spinner'), 'Đang kiểm tra thay đổi trên GitHub…'));
    else if (u.error && u.phase !== 'failed') body.append(h('p.upgrade-status.error', {}, u.error));
    else if (!u.latest && u.checkedAt) body.append(h('p.upgrade-status.ok', {}, `✅ Đã cập nhật (kiểm tra ${timeAgo(u.checkedAt)})`));

    if (u.latest) {
      const n = u.behind ?? u.changes?.length ?? 0;
      const shown = u.changes?.length ?? 0;
      body.append(
        h('label', { style: 'margin-top:14px' }, `Mới: ${n >= 50 ? '50+' : n} thay đổi${n === 1 ? '' : ''}`),
        h('ul.changes', {}, ...(u.changes ?? []).map((c) => h('li', {}, h('code', {}, c.sha), ' ', c.subject))),
      );
      if (n > shown) body.append(h('p.note', {}, `…và ${n >= 50 ? 'các thay đổi khác' : `${n - shown} thay đổi khác`}`));
      if (!busy) {
        const awake = [...store.workers.values()].some((w) => !isAsleep(w.status));
        body.append(
          h(
            'p.note',
            {},
            'Quá trình nâng cấp dựng phiên bản mới trong khi văn phòng vẫn hoạt động, sau đó khởi động lại. Mọi người sẽ tự động kết nối lại với phiên bản mới. ',
            awake ? 'Nhân viên tiếp tục làm việc trong suốt quá trình khởi động lại, và công việc đang dở vẫn tiếp diễn.' : '',
          ),
        );
      }
    }
  };

  const unsub = store.on('upgrade', render);
  const unsubWorkers = store.on('workers', render);
  const modal = openModal(el, {
    onClose: () => {
      unsub();
      unsubWorkers();
    },
  });
  close.addEventListener('click', () => modal.close());
  render();
  net.send({ t: 'upgrade.check' });
}

// --- Restart: a modal saying so, then a reload onto the new version ------------------------------

let restartModal: Modal | null = null;
/** The office said it's restarting: this page reloads when it's back, whether or not the window is still up. */
let restartPending = false;

export const restarting = () => restartPending;
let restartBody: HTMLElement | null = null;
let slowTimer: ReturnType<typeof setTimeout> | undefined;

function restartDialog(title: string, ...content: (Node | string)[]) {
  if (!restartModal) {
    closeAllModals();
    restartBody = h('div.body');
    const el = h('div.modal.restart', { role: 'alertdialog', 'aria-label': 'Văn phòng đang nâng cấp' }, h('header', {}, h('h2', {})), restartBody);
    // Closing it only hides it: the reload still comes once the office is back.
    restartModal = openModal(el, {
      backdropCloses: false,
      onClose: () => {
        restartModal = null;
        restartBody = null;
      },
    });
  }
  restartModal.el.querySelector('h2')!.textContent = title;
  restartBody!.replaceChildren(...content);
}

/** The server said it's about to restart into a new version. */
export function showRestarting(u: UpgradeState, net: Net) {
  net.expectRestart();
  restartPending = true;
  restartDialog(
    '🛠️ Đang nâng cấp văn phòng',
    h('div.restart-art', {}, '🏗️'),
    h('p', {}, `${u.by ? `${u.by} đang nâng cấp` : 'Đang nâng cấp'} văn phòng${u.latest ? ` lên ${u.latest.sha}: “${u.latest.subject}”` : ''}.`),
    h('p.upgrade-status.busy', {}, h('span.spinner'), 'Đang khởi động lại… bạn sẽ quay lại sau vài giây. Bạn không cần làm gì cả.'),
  );
  clearTimeout(slowTimer);
  slowTimer = setTimeout(
    () =>
      restartBody?.append(
        h('p.note', {}, 'Quá trình này đang lâu hơn bình thường. ', h('button.btn', { type: 'button', onclick: () => location.reload() }, 'Thử tải lại')),
      ),
    3 * 60_000,
  );
}

/** Reconnected to a different version than this page was loaded from: load the new client. */
export function showUpgraded(u: UpgradeState) {
  clearTimeout(slowTimer);
  const v = u.current;
  restartDialog(
    '✨ Văn phòng đã được nâng cấp',
    h('div.restart-art', {}, '🎉'),
    v ? h('p', {}, 'Hiện đang chạy ', h('code', {}, v.sha), `: “${v.subject}”`) : h('p', {}, 'Phiên bản mới đang chạy.'),
    h('p.upgrade-status.ok', {}, h('span.spinner'), 'Đang tải phiên bản mới…'),
  );
  setTimeout(() => location.reload(), 2500);
}
