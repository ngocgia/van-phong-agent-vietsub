import { DRINKS, type Drink } from '../../../shared/rooftop';
import { h, openModal } from '../../ui/dom';

export interface BarOptions {
  /** Đã uống đủ: chỉ dùng nước hoặc cocktail không cồn. */
  cutOff: boolean;
  order(d: Drink): void;
}

/** Mức độ gây say của đồ uống, dùng cho thực đơn. */
function kick(d: Drink): string {
  if (d.strength < 0) return '💧 giúp bạn tỉnh rượu đôi chút';
  if (d.strength === 0) return 'không cồn';
  return d.strength >= 0.55 ? '🌀🌀🌀 mạnh' : d.strength >= 0.4 ? '🌀🌀 dễ ngấm' : '🌀 nhẹ';
}

/** Thực đơn quầy bar sân thượng: chọn đồ uống để người pha chế rót cho bạn. */
export function openBar(opts: BarOptions) {
  const close = h('button.btn.close', { 'aria-label': 'Đóng' }, '✕');
  const list = h(
    'ul.svc-list',
    {},
    ...DRINKS.map((d) => {
      const refused = opts.cutOff && d.strength > 0;
      const li = h(
        'li',
        {
          tabindex: refused ? -1 : 0,
          role: 'button',
          'aria-disabled': String(refused),
          title: refused ? "Người pha chế sẽ không rót thêm cho bạn" : `Gọi ${d.name.toLowerCase()}`,
          style: refused ? 'opacity:.45;cursor:not-allowed' : '',
        },
        h('span.jb-icon', { style: 'font-size:26px' }, d.emoji),
        h('div.svc-main', {}, h('div.svc-title', {}, d.name), h('div.svc-meta', {}, `${d.blurb} · ${kick(d)}`)),
      );
      const pick = () => {
        if (refused) return;
        modal.close();
        opts.order(d);
      };
      li.addEventListener('click', pick);
      li.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          pick();
        }
      });
      return li;
    }),
  );
  const el = h(
    'div.modal.jukebox',
    { role: 'dialog', 'aria-label': 'Quầy bar' },
    h('header', {}, h('h2', {}, '🍸 Bar sân thượng'), close),
    h(
      'div.body',
      {},
      opts.cutOff ? h('p.setting-note', { style: 'margin:0 0 12px;font-weight:800' }, "🙅 Người pha chế nghĩ bạn đã uống đủ. Nước được miễn phí.") : null,
      list,
    ),
    h('footer', {}, h('span.grow', {}, 'Đồ uống khiến bạn say trong khoảng một phút, cảnh vật cũng chao đảo theo. Tất cả đều miễn phí.')),
  );
  const modal = openModal(el);
  close.addEventListener('click', () => modal.close());
  setTimeout(() => (list.querySelector('li[tabindex="0"]') as HTMLElement | null)?.focus(), 30);
}
