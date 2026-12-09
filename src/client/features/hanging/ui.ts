import './ui.css';
import { FRAMES, checkImageUrl, type Decoration } from '../../../shared/decor';
import { store } from '../../state';
import { holdPicture, loadPicture, type Picture } from './world';
import { h, openModal, timeAgo } from '../../ui/dom';
import { confirmDialog } from '../../ui/prompt';

export interface HangChoice {
  picture: Picture;
  title: string;
  frame: number;
}

const FRAME_KEY = 'agent-office.frame';
function lastFrame(): number {
  try {
    const n = Number(localStorage.getItem(FRAME_KEY));
    return Number.isInteger(n) && n >= 0 && n < FRAMES.length ? n : 0;
  } catch {
    return 0;
  }
}

const TIP = 'Dán liên kết đến ảnh. Trên mạng, nhấp chuột phải vào ảnh bất kỳ rồi chọn “Sao chép địa chỉ hình ảnh”.';

/** Chọn ảnh, tiêu đề và khung. Khi chỉnh sửa tranh (`initial`), các mục này được điền sẵn. */
export function openHangDialog(opts: { initial?: Decoration; onDone(choice: HangChoice): void }) {
  const init = opts.initial;
  const urlIn = h('input', { type: 'text', placeholder: 'https://…/picture.png', 'aria-label': 'Liên kết ảnh', spellcheck: 'false', autocomplete: 'off' }) as HTMLInputElement;
  const titleIn = h('input', { type: 'text', maxlength: 80, placeholder: 'Không bắt buộc', 'aria-label': 'Tiêu đề', autocomplete: 'off' }) as HTMLInputElement;
  urlIn.value = init?.url ?? '';
  titleIn.value = init?.title ?? '';
  let frame = init?.frame ?? lastFrame();
  const frames = h('div.seg', { role: 'radiogroup', 'aria-label': 'Khung' });
  const preview = h('div.hang-preview');
  const status = h('p.hang-status', {}, TIP);
  const submit = h('button.btn.primary', { type: 'submit', disabled: true }, init ? 'Lưu' : 'Chọn vị trí trên tường →') as HTMLButtonElement;
  const cancel = h('button.btn', { type: 'button' }, 'Hủy');
  const close = h('button.btn.close', { type: 'button', 'aria-label': 'Đóng' }, '✕');
  const form = h(
    'form.modal.hang',
    { role: 'dialog', 'aria-label': init ? 'Chỉnh sửa tranh' : 'Treo tranh' },
    h('header', {}, h('h2', {}, init ? '🖼️ Chỉnh sửa tranh' : '🖼️ Treo tranh'), close),
    h(
      'div.body',
      {},
      h('label', {}, 'Liên kết ảnh'),
      urlIn,
      h('label', { style: 'margin-top:12px' }, 'Tiêu đề'),
      titleIn,
      h('label', { style: 'margin-top:12px' }, 'Khung'),
      frames,
      preview,
      status,
    ),
    h('footer', {}, h('span.grow', {}, init ? '' : 'Sau đó hướng vào tường rồi nhấp chuột.'), cancel, submit),
  ) as HTMLFormElement;

  let pic: Picture | null = null;
  let release = () => {};
  let seq = 0;
  let loading = false;
  /** Đã nhấn Enter trước khi ảnh tải xong: tiếp tục ngay khi tải xong. */
  let submitWhenLoaded = false;

  const paintFrames = () => {
    frames.replaceChildren(
      ...FRAMES.map((f, i) =>
        h(
          'button.btn',
          { type: 'button', role: 'radio', 'aria-checked': String(i === frame), class: i === frame ? 'on' : '', onclick: () => ((frame = i), paintFrames()) },
          h('span.dot', { style: `background:${f.color}` }),
          f.name,
        ),
      ),
    );
    preview.style.setProperty('--frame', FRAMES[frame].color);
  };
  paintFrames();

  const setStatus = (text: string, kind: '' | 'loading' | 'error' = '') => {
    status.className = `hang-status ${kind}`;
    status.replaceChildren(kind === 'loading' ? h('span.spinner') : '', text);
  };

  const load = async () => {
    const my = ++seq;
    loading = false;
    pic = null;
    submit.disabled = true;
    release();
    release = () => {};
    preview.replaceChildren();
    const raw = urlIn.value.trim();
    if (!raw) return setStatus(TIP);
    const checked = checkImageUrl(raw);
    if ('error' in checked) return setStatus(checked.error, 'error');
    release = holdPicture(checked.url);
    setStatus('Đang tải ảnh…', 'loading');
    loading = true;
    try {
      const p = await loadPicture(checked.url);
      if (my !== seq) return;
      loading = false;
      pic = p;
      preview.replaceChildren(h('img', { src: p.src, alt: 'Xem trước' }));
      setStatus('');
      submit.disabled = false;
      if (submitWhenLoaded) finish();
    } catch (err) {
      if (my !== seq) return;
      loading = false;
      submitWhenLoaded = false;
      setStatus((err as Error).message, 'error');
    }
  };
  let timer = 0;
  urlIn.addEventListener('input', () => {
    submitWhenLoaded = false;
    clearTimeout(timer);
    timer = window.setTimeout(() => void load(), 350);
  });
  // Khi nút bị vô hiệu hóa, nhấn Enter sẽ không gửi biểu mẫu.
  for (const input of [urlIn, titleIn]) {
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing || pic) return;
      e.preventDefault();
      if (!urlIn.value.trim()) return;
      submitWhenLoaded = true;
      if (!loading) {
        clearTimeout(timer);
        void load();
      }
    });
  }

  const modal = openModal(form, {
    doing: '🖼️ đang treo tranh',
    onClose: () => {
      seq++;
      clearTimeout(timer);
      release();
    },
  });
  close.addEventListener('click', () => modal.close());
  cancel.addEventListener('click', () => modal.close());
  const finish = () => {
    if (!pic) return;
    try {
      localStorage.setItem(FRAME_KEY, String(frame));
    } catch {
      // bộ nhớ lưu trữ bị chặn
    }
    const choice = { picture: pic, title: titleIn.value.trim(), frame };
    modal.close();
    opts.onDone(choice);
  };
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    finish();
  });
  if (urlIn.value) void load();
  setTimeout(() => (init ? titleIn : urlIn).focus(), 30);
}

/** Xem kỹ tranh trên tường, kèm người treo và các tùy chọn di chuyển, chỉnh sửa hoặc gỡ xuống. */
export function openPicture(d: Decoration, actions: { move(): void; edit(): void; remove(): void }) {
  const release = holdPicture(d.url);
  const stage = h('div.picture-stage', {}, h('span.spinner'));
  loadPicture(d.url).then(
    (pic) => stage.replaceChildren(h('img', { src: pic.src, alt: d.title ?? 'Tranh' })),
    (err) => stage.replaceChildren(h('p.hang-status.error', {}, `⚠️ ${(err as Error).message}`)),
  );
  const link = h('a', { href: d.url, target: '_blank', rel: 'noopener noreferrer' }, 'Mở ảnh gốc ↗');
  const close = h('button.btn.close', { type: 'button', 'aria-label': 'Đóng' }, '✕');
  const takeDown = h('button.btn.danger', { type: 'button' }, 'Gỡ xuống');
  const edit = h('button.btn', { type: 'button' }, '✏️ Chỉnh sửa');
  const move = h('button.btn.primary', { type: 'button' }, '↔️ Di chuyển');
  const el = h(
    'div.modal.picture',
    { role: 'dialog', 'aria-label': d.title || 'Tranh' },
    h('header', {}, h('h2', {}, `🖼️ ${d.title || 'Một bức tranh'}`), close),
    h('div.body', {}, stage, h('p.picture-meta', {}, `Người treo: ${d.by} · ${timeAgo(d.at)} · `, link)),
    h('footer', {}, takeDown, h('span.grow'), edit, move),
  );
  // Người khác đã gỡ tranh xuống trong lúc bạn đang xem.
  const unsub = store.on('decor', () => {
    if (!store.decor.some((x) => x.id === d.id)) modal.close();
  });
  const modal = openModal(el, {
    onClose: () => {
      unsub();
      release();
    },
  });
  close.addEventListener('click', () => modal.close());
  move.addEventListener('click', () => {
    modal.close();
    actions.move();
  });
  edit.addEventListener('click', () => {
    modal.close();
    actions.edit();
  });
  takeDown.addEventListener('click', () =>
    confirmDialog('Gỡ bức tranh này xuống?', 'Tranh sẽ được gỡ khỏi tường đối với tất cả mọi người.', 'Gỡ xuống', () => {
      modal.close();
      actions.remove();
    }),
  );
}
