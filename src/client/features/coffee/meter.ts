import { BUZZ_SECONDS, type Caffeine } from './caffeine';
import { $ } from '../../ui/dom';

let caffeineKey = '';
/** Thanh đo caffeine: mỗi cốc cà phê uống liên tiếp ứng với một biểu tượng cốc, cùng một thanh giảm dần trong một phút tác dụng. */
export function renderCaffeine(caffeine: Caffeine, now: number) {
  const left = caffeine.left(now);
  const jittery = caffeine.jitter(now) > 0;
  const k = `${Math.ceil(left)}|${caffeine.cups}|${jittery}`;
  if (k === caffeineKey) return;
  caffeineKey = k;
  const el = $('caffeine');
  el.classList.toggle('hidden', !left);
  el.classList.toggle('jittery', jittery);
  if (!left) return;
  $('caffeine-cups').textContent = '☕'.repeat(Math.min(caffeine.cups, 3));
  // Thanh giảm dần mỗi giây (xem hiệu ứng chuyển tiếp CSS), nên đặt giá trị ở mức nó sẽ đạt sau một giây.
  $('caffeine-fill').style.width = `${(Math.max(0, left - 1) / BUZZ_SECONDS) * 100}%`;
  $('caffeine-left').textContent = `${Math.ceil(left)}s`;
}
