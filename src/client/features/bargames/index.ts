/**
 * Phi tiêu và rìu tại quầy bar sân thượng: bước tới vạch ném, các cú ném trúng đích (của bạn và mọi người
 * trên đó) được ghi lên bảng, cùng những vòng chơi tốt nhất của bạn được lưu trong trình duyệt này.
 */
import * as THREE from 'three';
import { ROUND, score, targetFrame, type BarGame, type Score, type Toss } from '../../../shared/bargames';
import type { Ctx, Hint } from '../../core/context';
import { aside, hintTitle, key, onE } from '../../core/hint';
import { DESK_KEYS } from '../../interaction';
import { store } from '../../state';
import { Thrower } from './controller';
import { clip, h, toast } from '../../ui/dom';
import type { Person } from '../../world/character';
import type { Rooftop } from '../rooftop/world';

// Các loại vật thể có thể tương tác được định nghĩa tại đây (xem InteractKinds trong world/types.ts).
declare module '../../world/types' {
  interface InteractKinds {
    darts: true;
    axe: true;
  }
}

export interface BarGamesDeps {
  /** Sân thượng, sau khi được dựng (xem features/rooftop). */
  roof(): Rooftop | null;
  /** Đứng dậy khỏi chỗ đang ngồi (xem features/seating). */
  standUp(): void;
  /** Dừng việc đi tới chỗ ai đó, nếu đang đi. */
  stopWalking(): void;
  /** Một người khác trên tầng của bạn, theo góc nhìn của bạn. */
  personOf(id: string): Person | undefined;
}

export function installBarGames(ctx: Ctx, deps: BarGamesDeps) {
  /** Vòng chơi tốt nhất của bạn ở mỗi trò (điểm), được lưu trong trình duyệt này. */
  const THROW_KEY = 'agent-office.bargames';
  const throwBests: Partial<Record<BarGame, number>> = (() => {
    try {
      const r = JSON.parse(localStorage.getItem(THROW_KEY) ?? '{}') as Record<string, unknown>;
      const out: Partial<Record<BarGame, number>> = {};
      for (const g of ['darts', 'axe'] as BarGame[]) if (typeof r[g] === 'number') out[g] = r[g] as number;
      return out;
    } catch {
      return {};
    }
  })();
  function saveThrowBests() {
    try {
      localStorage.setItem(THROW_KEY, JSON.stringify(throwBests));
    } catch {
      // cửa sổ riêng tư: khi đó chỉ lưu cho lần truy cập này
    }
  }
  /** Vòng đang chơi ở mỗi trò trên này: của ai và điểm từng cú ném tính đến hiện tại. */
  const rounds: Partial<Record<BarGame, { by: string; name: string; color: string; scores: Score[] }>> = {};
  const thrower = new Thrower(ctx.player, ctx.me, ctx.camera, ctx.canvas, {
    holding: (game) => ctx.net.send({ t: 'act', throwing: game }),
    toss: (toss, from, turn) => {
      ctx.net.send({ t: 'toss', ...toss });
      tossHere(store.you, toss, from, turn);
    },
    aim: (game, u, v) => deps.roof()?.games.aim(game, u, v),
    done: () => ctx.hint.invalidate(),
  });
  ctx.activities.add({
    id: 'thrower',
    active: () => thrower.active,
    // Rời vạch ném trừ khi văn phòng đưa bạn khỏi tầng hoặc bản đồ thay đổi (cả hai đều không làm bạn đặt phi tiêu xuống).
    stop: (why) => {
      if (why !== 'taken' && why !== 'map') thrower.stop();
    },
    // Ở bảng phi tiêu hoặc làn ném rìu, E để lùi lại (Space để ném, xem Thrower); không với tới thứ gì khác và không thể biểu cảm khi đang ném.
    key: (e) => {
      if (e.code !== 'KeyF' && e.code !== 'KeyG' && !(e.code in DESK_KEYS) && !/^(?:Digit|Numpad)[1-6]$/.test(e.code)) return false;
      if (e.code === 'KeyE') thrower.stop();
      return true;
    },
    hint: (el) => renderThrowHint(el),
    takesCamera: true,
    hidesHands: true,
  });

  ctx.ticks.add('play', ({ dt }) => {
    // Bị đưa khỏi vạch ném (ngồi xuống, vào thang máy): cất lại phi tiêu hoặc rìu.
    if (thrower.active && (ctx.trip() || ctx.activities.running('hanger') || ctx.activities.running('climber') || ctx.player.seat || !ctx.upTop())) thrower.stop();
    thrower.drunk = ctx.player.effects.sway;
    thrower.update(dt);
  });

  /** Ai đang đứng ở vạch ném của một trò trên này, nếu có. */
  function lineTaken(game: BarGame): string | null {
    for (const p of store.peers.values()) if (p.id !== store.you && p.throwing === game && store.onMyFloor(p)) return p.name;
    return null;
  }

  /** Nhấn E ở bảng phi tiêu hoặc làn ném rìu: bước tới vạch với phi tiêu (hoặc rìu) trong tay. */
  function stepUp(game: BarGame) {
    if (thrower.active || ctx.trip() || ctx.activities.running('climber')) return;
    const other = lineTaken(game);
    if (other) return toast(`${game === 'darts' ? '🎯' : '🪓'} ${other} đang ném — hãy chờ đến lượt`, 'warn');
    if (ctx.player.seat) deps.standUp();
    ctx.activities.stopAll('start');
    deps.stopWalking();
    thrower.start(game);
  }

  /** Ở bảng phi tiêu hoặc làn ném rìu: ai đang ném, hoặc vòng chơi tốt nhất của bạn, và E để bước tới. */
  function throwHint(game: BarGame): Hint {
    const name = game === 'darts' ? '🎯 Phi tiêu' : '🪓 Ném rìu';
    const other = lineTaken(game);
    if (other) return { k: `taken|${other}`, parts: [hintTitle(name), aside(`${clip(other, 24)} đang ném`)] };
    const best = throwBests[game];
    const about = best !== undefined ? `vòng tốt nhất của bạn: ${best}` : game === 'darts' ? 'ba phi tiêu mỗi lượt' : 'năm rìu mỗi vòng';
    return { k: about, parts: [hintTitle(name), aside(about), key('E', game === 'darts' ? 'Bước tới vạch ném phi tiêu' : 'Bước tới vạch ném')] };
  }
  ctx.interactions.define('darts', {
    reach: 4,
    hint: () => throwHint('darts'),
    use: onE(() => stepUp('darts')),
  });
  ctx.interactions.define('axe', {
    reach: 5.5,
    hint: () => throwHint('axe'),
    use: onE(() => stepUp('axe')),
  });

  /** Nội dung hiện phía trên bia khi cú ném chạm đích. */
  function tossPop(game: BarGame, s: Score): string {
    if (game === 'darts') return s.points === 0 ? 'Trượt' : s.label === 'Bull' ? 'TRÚNG TÂM!' : s.label;
    return s.label === 'Killshot' ? 'TRÚNG ĐIỂM ĐẶC BIỆT!' : s.label === 'Bull' ? 'TRÚNG HỒNG TÂM!' : s.points === 0 ? (s.label === 'Drop' ? 'Keng!' : '0') : `+${s.points}`;
  }

  /** Cú ném của bạn hoặc người khác ở một trò trên này: bay, chạm đích và được ghi lên bảng phấn. */
  function tossHere(by: string, toss: Toss, from: THREE.Vector3, turn: number) {
    const r = deps.roof();
    if (!r || !ctx.upTop()) return;
    const { game } = toss;
    const mine = by === store.you;
    const peer = store.peers.get(by);
    let round = rounds[game];
    // Vòng mới (hoặc của người khác): trước tiên lấy phi tiêu của vòng trước ra khỏi bảng.
    if (toss.n === 1 || !round || round.by !== by) {
      r.games.clear(game);
      round = rounds[game] = { by, name: mine ? store.profile.name : (peer?.name ?? 'Ai đó'), color: mine ? store.profile.color : (peer?.color ?? '#8ecae6'), scores: [] };
      r.games.chalk(game, round);
      if (mine) thrower.setInfo('');
    }
    const it = round;
    ctx.sound.toss(game === 'darts' ? 'dart' : 'axe', from);
    r.games.launch(toss, from, turn, it.color, () => {
      const s = score(game, toss.u, toss.v, toss.stick);
      const at = r.games.point(game, toss.u, toss.v, new THREE.Vector3());
      ctx.sound.toss(game === 'darts' ? (s.label === 'Miss' ? 'wall' : 'board') : toss.stick ? 'thunk' : 'clank', at);
      // Vòng tiếp theo của ai đó đã bắt đầu khi vật ném còn đang bay: vẫn găm trên bảng, nhưng không tính vào vòng của họ.
      if (rounds[game] !== it || it.scores.length >= ROUND[game]) return;
      it.scores.push(s);
      r.games.chalk(game, it);
      r.games.pop(game, tossPop(game, s), it.color);
      if (s.label === 'Killshot') {
        const f = targetFrame(game);
        ctx.sound.toss('cheer', at);
        ctx.confetti.burst(at.x + f.out.x * 0.3, at.y, at.z + f.out.z * 0.3, 90, 0.5);
      }
      const total = it.scores.reduce((a, x) => a + x.points, 0);
      const done = it.scores.length === ROUND[game];
      if (mine) thrower.setInfo(`${it.scores.map((x) => x.label).join(' · ')}  =  ${total}`);
      if (done) roundOver(game, it.name, mine, total);
    });
  }

  /** Cú ném cuối cùng của vòng đã chạm đích: kết quả và tiếng reo mừng nếu đạt thành tích cao. */
  function roundOver(game: BarGame, name: string, mine: boolean, total: number) {
    const great = game === 'darts' ? total === 180 : total >= 30;
    if (great) {
      const f = targetFrame(game);
      ctx.sound.toss('cheer', f);
      ctx.confetti.burst(f.x + f.out.x * 0.5, f.y + 0.4, f.z + f.out.z * 0.5, 200, 0.9);
    }
    const what = game === 'darts' ? (total === 180 ? 'MỘT TRĂM TÁM MƯƠI!' : `${total} điểm với ba phi tiêu`) : `${total} trên 40 điểm với năm rìu`;
    const icon = game === 'darts' ? '🎯' : '🪓';
    if (!mine) {
      if (great) toast(`${icon} ${name}: ${what}`);
      return;
    }
    const best = throwBests[game];
    const beat = best === undefined || total > best;
    if (beat) {
      throwBests[game] = total;
      saveThrowBests();
    }
    toast(`${icon} ${what}${beat && best !== undefined ? ' — kỷ lục mới của bạn!' : ''}`);
  }

  ctx.messages.on('toss', (msg) => theirToss(msg.id, { game: msg.game, u: msg.u, v: msg.v, stick: msg.stick, n: msg.n }));
  /** Người khác trên này vừa ném: tay họ chuyển động, rồi vật ném bay khỏi tay. */
  function theirToss(id: string, toss: Toss) {
    const p = store.peers.get(id);
    if (!p || !store.onMyFloor(p) || !ctx.upTop()) return;
    const person = deps.personOf(id);
    const release = (from: THREE.Vector3, turn: number) => tossHere(id, toss, from, turn);
    if (person) person.tossAuto(release);
    else release(new THREE.Vector3(p.x, p.y + 1.5, p.z), 0);
  }

  /** Ở bảng phi tiêu hoặc làn ném rìu: cách ngắm, ném và lùi lại. */
  function renderThrowHint(el: HTMLElement) {
    const stage = thrower.doing;
    ctx.hint.draw(el, `throw|${stage === 'wind'}`, () => (stage === 'wind' ? [h('span.title', {}, 'Thả ra khi thanh lực ở vùng xanh!')] : [key('Mouse', 'Ngắm'), key('Space', 'Giữ để ném'), key('E', 'Lùi lại')]));
  }

  // Ở vạch ném phi tiêu hoặc rìu, góc nhìn thu hẹp về phía bia.
  ctx.view.add({ fov: (fov) => (thrower.active ? thrower.fov : fov) });

  /** Trở lại sân thượng: bạn không thấy các cú ném khi vắng mặt, nên các bảng được làm sạch. */
  function freshBoards(r: Rooftop) {
    for (const g of ['darts', 'axe'] as BarGame[]) {
      r.games.clear(g);
      r.games.chalk(g, null);
      delete rounds[g];
    }
  }

  return { thrower, freshBoards };
}
