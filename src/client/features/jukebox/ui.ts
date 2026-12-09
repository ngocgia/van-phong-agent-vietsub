import './ui.css';
import { JUKEBOX_TUNES, STREAM, checkStreamUrl, trackTitle, tuneById } from '../../../shared/jukebox';
import type { Net } from '../../net';
import { store } from '../../state';
import { h, openModal, toast } from '../../ui/dom';

/** The jukebox: what's on, the tunes to pick from, skip and stop, and a box for a stream. */
export function openJukebox(net: Net, openVolume: () => void) {
  const close = h('button.btn.close', { 'aria-label': 'Đóng' }, '✕');
  const now = h('div.jb-now');
  const list = h('ul.svc-list');
  const url = h('input', { type: 'text', placeholder: 'https://… radio trực tuyến hoặc liên kết đến tệp .mp3', 'aria-label': 'Liên kết luồng phát hoặc tệp âm thanh', spellcheck: 'false', autocomplete: 'off' }) as HTMLInputElement;
  const playUrl = h('button.btn.primary', { type: 'button' }, '📻 Phát');
  const volume = h('button.btn', { type: 'button' }, '🔈 Âm lượng của bạn');
  const el = h(
    'div.modal.jukebox',
    { role: 'dialog', 'aria-label': 'Máy phát nhạc' },
    h('header', {}, h('h2', {}, '🎵 Máy phát nhạc'), close),
    h(
      'div.body',
      {},
      now,
      h('label', { style: 'margin-top:16px' }, 'Phát một bản nhạc'),
      list,
      h('label', { style: 'margin-top:16px' }, 'Hoặc phát một luồng âm thanh'),
      h('div.webhook', {}, url, playUrl),
      h('p.setting-note', {}, 'Radio trực tuyến hoặc tệp âm thanh. Nhạc phát từ máy phát nhạc cho mọi người trên tầng này.'),
    ),
    h('footer', {}, h('span.grow', {}, 'Mọi người trên tầng này cùng nghe một bài hát; càng gần phòng chờ, nhạc càng lớn.'), volume),
  );

  const button = (label: string, title: string, send: () => void, primary = false) => h(primary ? 'button.btn.primary' : 'button.btn', { type: 'button', title, onclick: send }, label);

  const render = () => {
    const j = store.jukebox;
    const stream = j.track === STREAM;
    now.replaceChildren(
      h('span.jb-disc', { class: j.on ? 'spin' : '' }, stream ? '📻' : '💿'),
      h(
        'div.svc-main',
        {},
        h('div.svc-title', {}, j.on ? trackTitle(j) : 'Máy phát nhạc đang tắt'),
        h('div.svc-meta', {}, j.on ? [stream ? 'luồng âm thanh' : tuneById(j.track)?.mood, j.by && `do ${j.by} bật`].filter(Boolean).join(' · ') : j.by ? `${j.by} đã tắt nhạc` : 'Chọn một bản nhạc để phát'),
      ),
      j.on ? button('⏭️ Bỏ qua', 'Chuyển sang bản nhạc tiếp theo', () => net.send({ t: 'jukebox.skip' })) : button('▶️ Phát', `Phát lại ${trackTitle(j)}`, () => net.send({ t: 'jukebox.play' }), true),
      j.on ? button('⏹️ Dừng', 'Tắt máy phát nhạc', () => net.send({ t: 'jukebox.stop' })) : '',
    );
    list.replaceChildren(
      ...JUKEBOX_TUNES.map((t) => {
        const playing = j.on && j.track === t.id;
        const li = h(
          'li',
          { class: playing ? 'on' : '', tabindex: 0, role: 'button', 'aria-pressed': String(playing), title: playing ? 'Đang phát' : `Phát ${t.title}` },
          h('span.jb-icon', {}, playing ? '🔊' : '🎵'),
          h('div.svc-main', {}, h('div.svc-title', {}, t.title), h('div.svc-meta', {}, t.mood)),
        );
        const pick = () => {
          if (!playing) net.send({ t: 'jukebox.play', track: t.id });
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
  };

  const play = () => {
    const u = checkStreamUrl(url.value);
    if ('error' in u) {
      toast(u.error, 'warn');
      return url.focus();
    }
    net.send({ t: 'jukebox.play', url: u.url });
    url.value = '';
  };
  playUrl.addEventListener('click', play);
  url.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') play();
  });

  const modal = openModal(el, { doing: '🎵 đang ở máy phát nhạc', onClose: store.on('jukebox', render) });
  close.addEventListener('click', () => modal.close());
  volume.addEventListener('click', () => {
    modal.close();
    openVolume();
  });
  render();
}
