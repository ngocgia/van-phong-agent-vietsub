import './floorplan.css';
import { LABEL_IDEAS, MAX_LABEL, SIGN_COLORS, cleanLabel, rowDesks, signColor, signInk } from '../../shared/floorplan';
import { DESK_BY_ID, WING } from '../../shared/layout';
import type { Net } from '../net';
import { store } from '../state';
import { h, openModal } from './dom';

const COLOR_KEY = 'agent-office.signColor';
function lastColor(): string {
  try {
    return signColor(localStorage.getItem(COLOR_KEY));
  } catch {
    return SIGN_COLORS[0].color;
  }
}

/** L at a desk: what the sign over it says (and its color), or take it down. */
export function openDeskLabel(net: Net, deskId: string) {
  const desk = DESK_BY_ID.get(deskId);
  if (!desk) return;
  const old = store.floorPlan.labels[deskId];
  let color = old?.color ?? lastColor();
  const input = h('input', { type: 'text', maxlength: MAX_LABEL, placeholder: 'Vận hành', 'aria-label': 'Biển tên', autocomplete: 'off', spellcheck: 'false' }) as HTMLInputElement;
  input.value = old?.text ?? '';
  const preview = h('div.sign-preview', { 'aria-hidden': 'true' });
  const swatches = h('div.swatches', { role: 'radiogroup', 'aria-label': 'Màu sắc' });
  const ideas = h('div.label-ideas');
  const submit = h('button.btn.primary', { type: 'submit' }, old ? 'Lưu' : '🪧 Treo biển') as HTMLButtonElement;
  const remove = old ? (h('button.btn.danger', { type: 'button' }, 'Gỡ xuống') as HTMLButtonElement) : null;
  const cancel = h('button.btn', { type: 'button' }, 'Hủy');
  const close = h('button.btn.close', { type: 'button', 'aria-label': 'Đóng' }, '✕');
  const form = h(
    'form.modal.desklabel',
    { role: 'dialog', 'aria-label': `Biển tên phía trên ${desk.label}` },
    h('header', {}, h('h2', {}, `🪧 Biển tên phía trên ${desk.label}`), close),
    h('div.body', {}, preview, h('label', { style: 'margin-top:14px' }, 'Nội dung biển'), input, ideas, h('label', { style: 'margin-top:14px' }, 'Màu sắc'), swatches),
    h('footer', {}, h('span.grow', {}, 'Biển được treo trên trần phía trên bàn để mọi người trên tầng này đều thấy.'), remove, cancel, submit),
  ) as HTMLFormElement;
  form.noValidate = true;

  const render = () => {
    const text = cleanLabel(input.value);
    preview.style.background = color;
    preview.style.color = signInk(color);
    preview.textContent = text || 'Vận hành';
    preview.classList.toggle('placeholder', !text);
    submit.disabled = !text && !old;
    submit.textContent = !text && old ? 'Gỡ xuống' : old ? 'Lưu' : '🪧 Treo biển';
    for (const b of swatches.children) (b as HTMLElement).classList.toggle('sel', (b as HTMLElement).dataset.color === color);
  };
  swatches.replaceChildren(
    ...SIGN_COLORS.map((c) =>
      h('button.swatch', {
        type: 'button',
        role: 'radio',
        title: c.name,
        'aria-label': c.name,
        'data-color': c.color,
        style: `background:${c.color}`,
        onclick: () => {
          color = c.color;
          try {
            localStorage.setItem(COLOR_KEY, color);
          } catch {
            // private mode: the color just isn't remembered
          }
          render();
        },
      }),
    ),
  );
  ideas.replaceChildren(
    ...LABEL_IDEAS.map((idea) =>
      h(
        'button.btn',
        {
          type: 'button',
          onclick: () => {
            input.value = idea;
            render();
            input.focus();
          },
        },
        idea,
      ),
    ),
  );
  input.addEventListener('input', render);

  const modal = openModal(form, { doing: `🪧 đang đặt biển tên cho ${desk.label}` });
  const send = (text: string) => {
    net.send({ t: 'desk.label', deskId, text, color });
    modal.close();
  };
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = cleanLabel(input.value);
    if (text || old) send(text);
  });
  remove?.addEventListener('click', () => send(''));
  cancel.addEventListener('click', () => modal.close());
  close.addEventListener('click', () => modal.close());
  render();
  input.focus();
  input.select();
}

/** E at the sign in the back office (or on the wall where it goes through): build it out, or wall it up. */
export function openExpand(net: Net) {
  const close = h('button.btn.close', { type: 'button', 'aria-label': 'Đóng' }, '✕');
  const status = h('div.expand-status');
  const expand = h('button.btn.primary', { type: 'button' }) as HTMLButtonElement;
  const shrink = h('button.btn', { type: 'button' }, '🧱 Xây tường ngăn hàng cuối') as HTMLButtonElement;
  const el = h(
    'div.modal.expand',
    { role: 'dialog', 'aria-label': 'Khu văn phòng phía sau' },
    h('header', {}, h('h2', {}, '🔨 Khu văn phòng phía sau'), close),
    h('div.body', {}, status),
    h('footer', {}, shrink, expand),
  );
  const names = (row: number) =>
    rowDesks(row)
      .map((d) => d.label)
      .join(' và ');
  const render = () => {
    const level = store.floorPlan.wing;
    const full = level >= WING.rows;
    const next = level + 1;
    const last = level > 0 ? rowDesks(level) : [];
    const busy = last.find((d) => store.workerAtDesk(d.id));
    status.replaceChildren(
      h('p', {}, level === 0 ? 'Có thể mở rộng văn phòng qua bức tường phía bắc, giữa chiếc cồng và góc phòng.' : `Khu văn phòng phía sau đã mở rộng ${level}/${WING.rows} hàng, thêm ${level * 2} bàn.`),
      h('div.expand-rows', {}, ...Array.from({ length: WING.rows }, (_, i) => h('span', { class: i < level ? 'on' : '', title: names(i + 1) }, i < level ? '🪑🪑' : '· ·'))),
      full ? h('p.setting-note', {}, "Không thể mở rộng thêm về phía sau.") : h('p.setting-note', {}, `Đập thông tường sẽ thêm ${names(next)}, mỗi bàn có thể treo biển riêng (nhấn L tại bàn).`),
      busy ? h('p.setting-note.bad', {}, `Có người đang ở ${busy.label}: cho họ về trước khi xây tường ngăn hàng đó.`) : '',
      h('p.setting-note', {}, 'Thay đổi áp dụng cho mọi người trên tầng và được giữ lại sau khi khởi động lại.'),
    );
    expand.disabled = full;
    expand.textContent = full ? 'Đã mở rộng tối đa' : level === 0 ? '🔨 Đập thông tường (+2 bàn)' : '🔨 Thêm một hàng (+2 bàn)';
    shrink.disabled = level === 0 || !!busy;
    shrink.style.display = level === 0 ? 'none' : '';
  };
  const off = [store.on('floorPlan', render), store.on('workers', render)];
  const modal = openModal(el, { doing: '🔨 đang ở khu văn phòng phía sau', onClose: () => off.forEach((f) => f()) });
  expand.addEventListener('click', () => {
    net.send({ t: 'floor.expand' });
    modal.close();
  });
  shrink.addEventListener('click', () => {
    net.send({ t: 'floor.shrink' });
    modal.close();
  });
  close.addEventListener('click', () => modal.close());
  render();
}
