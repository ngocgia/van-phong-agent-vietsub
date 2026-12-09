import './litesuggest.css';
// Offering the 2D view (/lite) where the 3D office is hard going: on a phone, with no keys to walk
// with, or on a computer where frames come slowly (see framerate.ts).

import { h } from './dom';

/** Said to stay in 3D: this browser isn't offered the 2D view again (it's in the ☰ menu). */
const DECLINED_KEY = 'agent-office.lite-declined';

/** A touch screen and no mouse: a phone or a tablet, which can't walk around the office anyway. */
export function touchOnly(): boolean {
  return matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
}

function declined(): boolean {
  try {
    return localStorage.getItem(DECLINED_KEY) === '1';
  } catch {
    return false;
  }
}

let offered = false;

/** Offers the 2D view, at most once a page, unless this browser said to stay in 3D before. */
export function offerLite(why: 'touch' | 'slow') {
  if (offered || declined()) return;
  offered = true;
  const say =
    why === 'touch'
      ? '📱 Bạn đang dùng điện thoại? Chế độ 2D được thiết kế cho điện thoại: xem mọi nhân viên và tình trạng làm việc, terminal của họ cùng các bảng.'
      : '🐢 Văn phòng 3D đang chạy chậm trên máy tính này. Chế độ 2D hiển thị các nhân viên, terminal của họ và các bảng dưới dạng 2D.';
  const stay = h('button.btn', { type: 'button' }, 'Tiếp tục dùng 3D');
  const el = h(
    'div.lite-offer.panel',
    { role: 'dialog', 'aria-label': 'Thử chế độ 2D' },
    h('p', {}, say),
    h('div.lite-offer-btns', {}, h('a.btn.primary', { href: '/lite' }, 'Mở chế độ 2D'), stay),
  );
  stay.addEventListener('click', () => {
    try {
      localStorage.setItem(DECLINED_KEY, '1');
    } catch {
      // storage blocked: it's only this page then
    }
    el.remove();
  });
  document.body.append(el);
}
