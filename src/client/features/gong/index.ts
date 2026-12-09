/**
 * Chiêng merge: phím E để gõ, và văn phòng sẽ đánh chiêng cho mọi người trên tầng khi một pull request
 * được merge (tiệc nhảy múa dưới mưa pháo giấy) hoặc hàng đợi tác vụ trống (ba hồi chiêng và ăn mừng).
 */
import * as THREE from 'three';
import type { GongWhy } from '../../../shared/protocol';
import { isAsleep } from '../../../shared/status';
import type { Ctx } from '../../core/context';
import { aside, hintTitle, key, onE } from '../../core/hint';
import { store, workerForPull } from '../../state';
import type { Stage, Worker } from '../../world/character';
import type { Area } from '../../world/confetti';
import type { Court } from '../../world/court';
import type { DeskView } from '../../world/types';

// Các loại đối tượng có thể tương tác mà module này định nghĩa (xem InteractKinds trong world/types.ts).
declare module '../../world/types' {
  interface InteractKinds {
    gong: true;
  }
}

export interface GongDeps {
  /** Pháo giấy trên một bàn: ngay trên đầu nhân viên của bàn đó, dù ở đâu (xem burstOver trong features/workers/views.ts). */
  burstOver(deskId: string, n: number): void;
  /** Các nhân viên trên tầng này, theo cách họ được vẽ tại bàn của mình. */
  workerViews: ReadonlyMap<string, { deskId: string; model: Worker }>;
  /** Trên bản đồ kiểu lâu đài, các nhân viên đang đi lại giữa chỗ ngồi và hàng chờ tới ngai vàng (xem Court). */
  court(): Court | null;
  /** Các agent bảng đang chờ bên cạnh bảng của mình trên bản đồ này. */
  idleAgents(): readonly { model: Worker; view: DeskView }[];
}

export function installGong(ctx: Ctx, deps: GongDeps) {
  let lastHit = 0;
  /** Nhấn E tại chiêng. Văn phòng sẽ đánh chiêng cho mọi người trên tầng, kể cả bạn (xem gongRang). */
  function hitGong() {
    const now = performance.now();
    if (now - lastHit < 500) return;
    lastHit = now;
    ctx.net.send({ t: 'gong' });
  }

  ctx.interactions.define('gong', {
    reach: 3.5,
    hint: () => ({ k: '', parts: [hintTitle('🎉 Chiêng merge'), aside('vang lên khi một PR được merge'), key('E', 'Gõ chiêng')] }),
    use: onE(() => hitGong()),
  });

  /** Nơi nhân viên tại `desk` trèo lên để nhảy múa, trong hệ tọa độ của vật mà họ đang ngồi hoặc đứng trong đó. */
  function stageOf(desk: DeskView, model: Worker): Stage {
    const seat = model.root.parent!;
    seat.updateWorldMatrix(true, false);
    desk.stage.updateWorldMatrix(true, false);
    const m = seat.matrixWorld.clone().invert().multiply(desk.stage.matrixWorld);
    const pos = new THREE.Vector3();
    const turn = new THREE.Quaternion();
    m.decompose(pos, turn, new THREE.Vector3());
    const ahead = new THREE.Vector3(0, 0, 1).applyQuaternion(turn);
    return { pos, yaw: Math.atan2(ahead.x, ahead.z) };
  }

  /** Một pull request đã merge: mọi nhân viên đang thức trên tầng đều đứng lên bàn của mình và nhảy múa. */
  function danceParty() {
    const court = deps.court();
    for (const [id, v] of deps.workerViews) {
      const desk = ctx.world().desks.get(v.deskId);
      if (!desk || isAsleep(store.workers.get(id)?.status ?? 'offline')) continue;
      // Đang đi lại xa bàn của mình: nhảy cẫng lên ăn mừng ngay tại chỗ đang đứng.
      if (court?.away(id)) v.model.cheer(4);
      else v.model.dance(stageOf(desk, v.model));
    }
    // Cả các agent bảng vẫn đang chờ được giao việc nữa.
    for (const a of deps.idleAgents()) if (a.view.vacancy.visible) a.model.dance(stageOf(a.view, a.model));
  }

  /** Mật độ pháo giấy trên mỗi mét vuông tầng khi một pull request được merge, và tổng số tối đa. */
  const CONFETTI_DENSITY = 3.5;
  const CONFETTI_MOST = 4000;
  const floorArea = (a: Area) => (a.maxX - a.minX) * (a.maxZ - a.minZ);

  ctx.messages.on('gong', (msg) => gongRang(msg.why, msg.pr));
  /** Có người gõ chiêng, một pull request được merge (tiệc nhảy múa dưới mưa pháo giấy), hoặc hàng đợi đã trống (ăn mừng). */
  function gongRang(why: GongWhy, pr?: number) {
    const world = ctx.world();
    const confetti = ctx.confetti;
    const gong = world.gong;
    gong?.strike(why === 'hit' ? 0.7 : 1);
    ctx.sound.gong(why);
    // Nơi pháo giấy bung ra: phía trên chiêng, hoặc nếu không có chiêng thì ngay trên chỗ bạn đứng.
    const player = ctx.player;
    const top = gong?.top ?? new THREE.Vector3(player.pos.x, player.pos.y + 3, player.pos.z);
    if (why === 'merged') {
      // Pháo giấy rơi như mưa khắp cả tầng, và bung lên trên bàn tạo ra PR đó khi nhân viên vẫn còn ở đó.
      const area = world.rain.reduce((n, r) => n + floorArea(r.area), 0);
      const density = Math.min(CONFETTI_DENSITY, CONFETTI_MOST / Math.max(1, area));
      for (const r of world.rain) confetti.rain(r.area, floorArea(r.area) * density, 3, r.top);
      const it = store.pulls.items.find((p) => p.number === pr);
      const w = pr === undefined ? undefined : workerForPull(store.workers.values(), it ?? { number: pr, headRefName: '' });
      if (w && deps.workerViews.has(w.id)) deps.burstOver(w.deskId, 220);
      else confetti.burst(top.x, top.y, top.z, 220);
      danceParty();
    } else if (why === 'queue') {
      // Ba hồi chiêng (sound.gong phát âm thanh): một đợt bung tại chiêng, sau đó tới từng bàn, rồi một phát đại pháo.
      confetti.burst(top.x, top.y, top.z, 160);
      setTimeout(() => {
        gong?.strike(0.85);
        for (const [id, v] of deps.workerViews) {
          deps.burstOver(v.deskId, 120);
          if (!isAsleep(store.workers.get(id)?.status ?? 'offline')) v.model.cheer(4);
        }
      }, 850);
      setTimeout(() => {
        gong?.strike(1.2);
        confetti.burst(top.x, top.y, top.z, 450, 1.5);
      }, 1700);
    }
  }
}
