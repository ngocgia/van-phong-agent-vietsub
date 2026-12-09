import './ui.css';
import { h } from '../../ui/dom';
import type { BannerText } from './logic';

export interface BannerHooks {
  /** Đến bàn của nhân viên đó. */
  go(id: string): void;
  /** Ẩn cho đến khi người khác cần bạn. */
  hide(): void;
}

/**
 * Dải thông báo dưới thanh trên cùng khi nhân viên cần bạn: ai, yêu cầu gì và đã chờ bao lâu;
 * nhấp chuột (hoặc N) để đến bàn. Viền màn hình chớp đỏ khi có người bắt đầu yêu cầu.
 */
export class Banner {
  private readonly el: HTMLElement;
  private readonly go: HTMLButtonElement;
  private readonly edge: HTMLElement;
  private shown: BannerText | null = null;

  constructor(
    private readonly hud: HTMLElement,
    hooks: BannerHooks,
  ) {
    this.go = h('button.needs-you-go', { type: 'button', onclick: () => this.shown && hooks.go(this.shown.id) });
    const x = h('button.needs-you-x', { type: 'button', 'aria-label': 'Ẩn', title: 'Ẩn cho đến khi nhân viên khác cần bạn', onclick: () => hooks.hide() }, '✕');
    this.el = h('div.needs-you.hidden', { role: 'status', 'aria-live': 'polite' }, this.go, x);
    this.edge = h('div.needs-you-flash', { 'aria-hidden': 'true' });
    this.edge.addEventListener('animationend', () => this.edge.classList.remove('on'));
    hud.append(this.el, this.edge);
    window.addEventListener('resize', () => this.place());
  }

  /** Nội dung hiện tại, hoặc null để ẩn. Chỉ vẽ lại khi nội dung thay đổi để lượt nhấp không rơi vào nút vừa bị thay thế. */
  show(text: BannerText | null) {
    if (text?.key === this.shown?.key) return;
    this.shown = text;
    this.el.classList.toggle('hidden', !text);
    if (!text) return;
    this.go.title = `Đến bàn: ${text.title.replace(/ needs you$/, '')} (N)`;
    this.go.replaceChildren(
      h('span.needs-you-icon', { 'aria-hidden': 'true' }, '🙋'),
      h('span.needs-you-text', {}, h('strong', {}, text.title), text.detail ? h('span.needs-you-ask', {}, text.detail) : null),
      ...(text.more ? [h('span.needs-you-more', {}, text.more)] : []),
      h('span.key', {}, 'N'),
    );
    this.place();
  }

  /** Một nhân viên vừa bắt đầu yêu cầu: viền màn hình nhấp nháy đỏ vài lần. */
  flash() {
    this.edge.classList.remove('on');
    // Đọc lại để việc gỡ rồi thêm lại lớp khởi động lại hiệu ứng.
    void this.edge.offsetWidth;
    this.edge.classList.add('on');
  }

  /** Đặt dưới thanh trên cùng và dưới cả thanh công cụ nếu thanh này xuống dòng vào chỗ dải thông báo. */
  private place() {
    if (!this.shown) return;
    this.el.style.top = '';
    const dock = this.hud.querySelector('.dock')?.getBoundingClientRect();
    const me = this.el.getBoundingClientRect();
    if (dock && dock.left < me.right && dock.bottom > me.top - 8) this.el.style.top = `${Math.round(dock.bottom + 10)}px`;
  }
}
