// ⚙️ Settings' Outside, under Building: what the sky's doing, and which clock it keeps, for everyone
// (see server/sky.ts).
import type { Net } from '../net';
import { store } from '../state';
import { h } from './dom';
import { describeSky } from '../world/sky';

/**
 * The setting, made by `frame` from what goes in it: the sky now (`outside`, see describeSky), the
 * real time of day or a whole day and night every hour as buttons, and a note. Kept up to date until `off`.
 */
export function outsideSetting(net: Net, outside: { now: string; live: boolean }, frame: (body: Node[]) => HTMLElement): { section: HTMLElement; off: () => void } {
  const row = h('div.seg', { role: 'radiogroup', 'aria-label': 'Đồng hồ bầu trời' });
  const now = h('p.outside-now');
  const note = h('p.setting-note');
  const paint = () => {
    const real = !!store.sky?.realTime;
    now.textContent = store.sky ? describeSky(store.sky) : outside.now;
    row.replaceChildren(
      ...[true, false].map((r) =>
        h(
          'button.btn',
          {
            type: 'button',
            role: 'radio',
            'aria-checked': String(real === r),
            class: real === r ? 'on' : '',
            onclick: () => r !== !!store.sky?.realTime && net.send({ t: 'sky.clock', real: r }),
          },
          r ? '🕰️ Thời gian thực (24 giờ)' : '⏩ Một ngày mỗi giờ',
        ),
      ),
    );
    note.textContent = `Mọi người đều thấy cùng một bầu trời: ${real ? 'thời gian thực trong ngày' : 'trọn một ngày đêm mỗi giờ'}, và ${outside.live ? 'thời tiết trực tiếp tại địa điểm đó.' : 'thời tiết thay đổi theo chu kỳ. Khởi động văn phòng với --city để dùng dự báo của một thành phố thực.'}`;
  };
  paint();
  return { section: frame([now, row, note]), off: store.on('sky', paint) };
}
