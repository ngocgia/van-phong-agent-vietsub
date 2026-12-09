/**
 * Nhân viên như bạn thấy: ngồi tại bàn với máy tính xách tay (hoặc đi lại trong lâu đài),
 * đi vào cuộc họp, thu dọn khi được cho về (hoặc bị áp giải xuống ngục), vẻ
 * mệt mỏi của họ, cùng các chỗ ngồi: chỗ trống, ghế lười, khu văn phòng phía sau được mở rộng. Cả
 * tòa nhà được trang trí dịp lễ và chi phí nhân viên đã dùng.
 */
import * as THREE from 'three';
import { FLOOR, WING, beanbagsOut, deskBuilt, vacantSeats, wingMinZ, wingRowZ } from '../../../shared/layout';
import { OFFICE_PLAN } from '../../../shared/maps';
import { MEETING_PATTERNS } from '../../../shared/meetings';
import type { WorkerInfo, WorkerTask } from '../../../shared/protocol';
import { workerPr } from '../../../shared/status';
import type { Ctx } from '../../core/context';
import type { CoreState } from '../../core/ctx';
import { pastTheWing, seatBuilt } from '../../core/floors';
import { aside, hintTitle, key, onE } from '../../core/hint';
import { noOutline } from '../../core/outline';
import type { Parts } from '../../core/parts';
import { waitingInOrder } from '../../nextup';
import { waitingOnSomeone } from '../../notify';
import { renderTitle } from '../../shared/title';
import { store } from '../../state';
import { $ } from '../../ui/dom';
import { openExpand } from '../../ui/floorplan';
import { renderWorkers } from '../../ui/workers-panel';
import { renderLimits } from '../../ui/limits';
import { modelBadge, providerLabel } from '../../ui/provider';
import { renderUsage } from '../../ui/usage';
import { Worker } from '../../world/character';
import { Drifters } from './adrift';
import { Jail } from './jail';
import { Laptop } from './laptop';
import { Arrivals, Departures } from './leaving';
import { Sendoffs } from './sendhome';

// Các loại tương tác được định nghĩa ở đây (xem InteractKinds trong world/types.ts).
declare module '../../world/types' {
  interface InteractKinds {
    expand: true;
  }
}

export interface WorkerView {
  model: Worker;
  laptop: Laptop;
  deskId: string;
  status: string;
  acked: boolean;
}

/** Khoảng cách (mét) khiến nhân viên ngừng nhảy và khoảng cách để họ nhảy lại. */
const HOLD_NEAR = 4;
const HOLD_LEAVE = 5;
/** Thời gian chờ nhân viên do sứ giả cử đi xuất hiện trước khi bỏ giữ chỗ. */
const HERALD_WAIT = 30_000;

export type WorkerViewsParts = Pick<Parts, 'stage' | 'worlds' | 'travel' | 'rooftop' | 'cabinet' | 'notifier' | 'waiting' | 'dog' | 'peers'>;

/**
 * Đăng ký các phần theo dõi nhân viên, nhà ngục, sơ đồ tầng, cuộc họp, yêu cầu hợp nhất và
 * hàng đợi, chủ đề, chi phí đã dùng (xem thứ tự bên dưới), cùng nhịp cập nhật của nhân viên.
 */
export function installWorkerViews(ctx: Ctx, core: CoreState, parts: WorkerViewsParts) {
  const { scene, sound, player, camera, office, sky, confetti, hands, me, net } = ctx;
  const { holiday } = parts.stage;
  const { plan, groundHere, officeWing, inOffice } = parts.worlds;

  const workerViews = new Map<string, WorkerView>();
  /** Nhân viên đang được `worker.remove` xóa khỏi kho trạng thái. Họ đi ra khỏi tòa nhà; nhân viên biến mất do bạn đổi tầng thì biến mất ngay. */
  const sentHome = new Set<string>();
  // Nhân viên được cho về, thu dọn và đi ra với hộp đựng đồ đạc.
  const departures = new Departures(
    scene,
    groundHere,
    (x, y, z) => sound.stepAt(x, z, y),
    () => arrangeSeats(),
    () => ctx.world().ways,
  );
  /** Diện mạo của người được văn phòng giữ lại: trang phục của bản đồ và vẻ mệt mỏi do làm việc. */
  const dressKept = (model: Worker, p: { workedMs?: number }) => {
    model.setOutfit(plan().agents.outfit === 'peasant' ? 'peasant' : null);
    model.setAge(agedBy(p.workedMs ?? 0));
  };
  // Nhân viên bị giam trong ngục, trên bản đồ có ngục, héo mòn trong phòng giam.
  const jail = new Jail(() => store.jail, () => store.officeNow(), dressKept);
  // Hoặc trên trạm, chính những người đó trôi dạt ngoài khoang khóa khí.
  const adrift = new Drifters(() => store.jail, () => store.officeNow(), dressKept);
  // Nhân viên được cho về trên bản đồ có kịch bản riêng (cận vệ hoàng gia áp giải xuống ngục trong lâu đài, an ninh đưa tới khoang khóa khí trên trạm).
  const sendoffs = new Sendoffs(
    scene,
    groundHere,
    { step: (x, y, z) => sound.stepAt(x, z, y), door: (at, open) => sound.cellDoor(at, open), thud: (at) => sound.thud(at), airlock: (at, what) => sound.airlock(at, what) },
    () => arrangeSeats(),
    () => ctx.world(),
    jail,
    adrift,
  );
  // Nhân viên được gọi họp, đi từ thang máy (hoặc cửa) tới bàn họp.
  const arrivals = new Arrivals(
    scene,
    groundHere,
    (x, y, z) => sound.stepAt(x, z, y),
    () => ctx.world().ways,
  );
  /** Được đặt khi nhân viên đến cùng tầng (lời chào, chuyến thang máy): họ đã ngồi sẵn. */
  let seatedAlready = false;
  /** Khi đến một tầng (lời chào, floor.enter): không ai còn đang đi ra hay đi vào, nhân viên đã ngồi sẵn. */
  function seatedOnArrival() {
    departures.clear();
    sendoffs.clear();
    arrivals.clear();
    seatedAlready = true;
  }

  function syncWorkers() {
    const world = ctx.world();
    const court = parts.worlds.court();
    for (const w of store.workers.values()) {
      let v = workerViews.get(w.id);
      const desk = world.desks.get(w.deskId);
      if (!desk) continue;
      if (!v) {
        departures.vacate(w.deskId);
        sendoffs.vacate(w.deskId);
        const model = new Worker(w.name, w.color);
        model.setCostume(store.theme.active);
        model.setOutfit(plan().agents.outfit === 'peasant' ? 'peasant' : null);
        model.setAge(ageOf(w));
        desk.seatAnchor.add(model.root);
        // Quả địa cầu lơ lửng cạnh máy tính xách tay (hoặc quầy kiốt), tránh bị che bởi thẻ trên
        // đầu và lưng ghế để có thể nhìn thấy từ phía bên kia phòng.
        const beside = desk.def.station ? new THREE.Vector3(0.62, 0.9, 0) : new THREE.Vector3(0.64, 0.5, -0.1);
        model.setPropSpot(model.root.worldToLocal(desk.laptopAnchor.localToWorld(beside)));
        // Vừa được gọi họp: lần lượt ra khỏi thang máy và tới bàn.
        if (desk.def.room && !seatedAlready) arrivals.add(model, desk);
        // Trong lâu đài, nhân viên tại bàn đứng dậy đi lại (xem Court): người mới chạy vào chỗ ngồi.
        else if (court && inCourt(w)) court.add(w.id, model, desk, seatedAlready ? undefined : cameFrom(w));
        const laptop = new Laptop(world.device);
        desk.laptopAnchor.add(laptop.root);
        noOutline(desk.group);
        desk.chair.rotation.y = 0;
        v = { model, laptop, deskId: w.deskId, status: '', acked: true };
        workerViews.set(w.id, v);
      }
      if (v.status !== w.status || v.acked !== w.acked) {
        // Vừa hoàn thành hoặc bắt đầu chờ bạn (không phải trạng thái sẵn có khi trang nhận được): phát tiếng chuông (người cần bạn có báo động riêng, xem features/needsyou) và thông báo nếu bạn đi vắng.
        if (waitingOnSomeone(w) && v.status !== '' && w.status !== v.status) {
          if (w.status === 'done') sound.ding('done');
          parts.notifier.alert(w);
          // Đang chơi máy trò chơi: một nhân viên của bạn khiến trò chơi dừng lại.
          if (w.status === 'needs_input' && yours(w)) parts.cabinet.needsYou(w);
        }
        // Hoàn thành việc đang làm: xoay nhẹ và tung một chùm hoa giấy.
        if (w.status === 'done' && (v.status === 'working' || v.status === 'needs_input')) {
          v.model.celebrate();
          burstOver(w.deskId, 40);
        }
        v.status = w.status;
        v.acked = w.acked;
        v.model.setStatus(w.status, waitingOnSomeone(w));
        noOutline(v.model.root);
      }
      v.model.setAction(w.action);
      v.model.setPr(workerPr(w, store.pulls.items, store.queue.tasks));
      v.model.setLost(!!w.lost);
      const engineBadge = w.kind === 'agent' ? modelBadge(w.provider, w.model, w.effort, w.usage?.model) : undefined;
      v.model.setTask(meetingCard(w) ?? (w.task && w.kind === 'agent' ? { ...w.task, name: `${providerLabel(w.provider, store.project)}${engineBadge ? ` · ${engineBadge}` : ''} · ${w.task.name}` } : w.task));
      const deskDef = plan().byId.get(w.deskId);
      // Phím kêu khi gõ, không kêu khi đọc, theo dõi kiểm thử hay duyệt web.
      if (deskDef) sound.setTyping(w.id, deskDef.x, deskDef.z, w.status === 'working' && (!w.action || w.action === 'edit'));
      const again = w.kind === 'shell' ? 'khởi động lại' : 'tiếp tục';
      v.laptop.setPlaceholder(w.lost ? `🌿 Worktree của ${w.name} đã bị xóa — nhấn E để sửa` : w.status === 'offline' ? `💤 ${w.name} đang ngủ — nhấn R để ${again}` : w.status === 'exited' ? `${w.name} đã thoát` : 'đang khởi động…');
    }
    for (const [id, v] of workerViews) {
      if (store.workers.has(id)) continue;
      arrivals.forget(v.model);
      const desk = world.desks.get(v.deskId);
      // Đang đi lại trong lâu đài: khởi hành từ vị trí đang đứng.
      const up = court?.release(id);
      // Được cho về: thu dọn rồi đi ra, chỗ ngồi hiện trống khi đứng dậy (xem departures), hoặc
      // dùng cách tiễn riêng của bản đồ (như đưa vào ngục trong lâu đài khi bị giam).
      const send = plan().sendHome;
      if (desk && sentHome.has(id) && send && (!send.keeps || store.jail.prisoners.some((p) => p.id === id))) sendoffs.add(id, v.model, v.laptop, desk, up);
      else if (desk && sentHome.has(id)) departures.add(v.model, v.laptop, desk, up);
      else {
        v.model.root.removeFromParent();
        v.laptop.root.removeFromParent();
        v.model.dispose();
        v.laptop.dispose();
      }
      sound.removeTypist(id);
      workerViews.delete(id);
    }
    arrangeSeats();
    // Người đang chờ ai đó xếp hàng trước ngai vàng, người chờ lâu nhất đứng đầu.
    court?.line(waitingInOrder(store.workers.values()).filter(inCourt).map((w) => w.id));
    renderWorkers((id) => parts.waiting.openWorkerTerminal(id));
    parts.waiting.renderWaiting();
    parts.notifier.sync(store.workers);
    renderTitle();
  }

  /** Nhân viên ngồi ở các bàn (không phải agent ở bảng hay tại bàn họp): đứng dậy xếp hàng trước ngai vàng. */
  function inCourt(w: WorkerInfo): boolean {
    const d = plan().byId.get(w.deskId);
    return w.kind === 'agent' && !!d && !d.station && !d.room && !w.meeting;
  }

  /**
   * Chỗ ngồi cho nhân viên do sứ giả cử đi: chỗ trống đầu tiên, không tính chỗ bạn
   * vừa cử người khác tới (chỗ chỉ được tính là có người khi văn phòng xác nhận).
   */
  function heraldSeat(): string | undefined {
    const now = performance.now();
    for (const [id, s] of heraldHires) if (now - s.at > HERALD_WAIT) heraldHires.delete(id);
    return [...plan().desks, ...plan().overflow].find((d) => !store.workerAtDesk(d.id) && !heraldHires.has(d.id))?.id;
  }

  /** Các chỗ vừa được bạn cử nhân viên từ sứ giả tới (xem hireFromHerald), để người tiếp theo tới chỗ khác. */
  const heraldHires = new Map<string, { floor: string | null; at: number }>();

  /** Nơi nhân viên mới tuyển chạy tới chỗ ngồi từ đó: sứ giả, cửa (từ hàng đợi), hoặc không đâu cả (đã ở đó). */
  function cameFrom(w: WorkerInfo): [number, number] | undefined {
    heraldHires.delete(w.deskId);
    // Được sứ giả cử đi (bởi bất kỳ ai: văn phòng xác nhận): từ bên cạnh ông ấy.
    const h = plan().herald;
    if (w.via === 'herald' && h) return [h.x + Math.sin(h.rotY) * 1.1, h.z + Math.cos(h.rotY) * 1.1];
    if (w.createdBy.endsWith('(queue)')) return [plan().door.x, plan().door.z];
    return undefined;
  }

  /** Mức mệt mỏi của nhân viên trên bản đồ này, 0–1: thời gian đã làm so với ageMinutes của bản đồ. */
  function ageOf(w: WorkerInfo): number {
    return agedBy((w.workedMs ?? 0) + (w.workingSince !== undefined && w.status === 'working' ? Math.max(0, store.officeNow() - w.workingSince) : 0));
  }

  /** Mức mệt mỏi do `worked` mili giây làm việc gây ra cho nhân viên trên bản đồ này, 0–1. */
  function agedBy(worked: number): number {
    const full = plan().agents.ageMinutes;
    return full ? Math.min(1, worked / (full * 60_000)) : 0;
  }

  /** Những người tầng này giữ lại: bị giam trong phòng ngục hoặc trôi dạt ngoài khoang khóa khí. */
  function syncJail() {
    jail.sync(ctx.world().dungeon, plan().sendHome);
    adrift.sync(ctx.world().airlock, plan().sendHome);
  }
  store.on('jail', syncJail);

  /** Được bạn tuyển (tại bàn hoặc qua hàng đợi), hoặc được bạn giao việc gần nhất. */
  function yours(w: WorkerInfo): boolean {
    const name = store.peers.get(store.you)?.name ?? store.profile.name;
    return w.createdBy === name || w.createdBy === `${name} (queue)` || w.lastInput?.by === name;
  }

  /**
   * Thẻ trên đầu nhân viên tại bàn họp: vai trò, vòng và liệu họ đang phát biểu
   * (làm phần việc của mình) hay đang lắng nghe trong lúc người khác làm phần của họ.
   */
  function meetingCard(w: WorkerInfo): WorkerTask | undefined {
    const m = store.meeting.current;
    if (!w.meeting || !m || m.id !== w.meeting) return undefined;
    const i = m.seats.findIndex((s) => s.workerId === w.id);
    if (i < 0) return undefined;
    const role = m.seats[i].role;
    const p = MEETING_PATTERNS[m.pattern];
    if (m.status !== 'running') return { name: `${role} · ${p.icon} ${p.label}`, summary: m.status === 'done' ? `✅ Cuộc họp đã ghi ${m.output}` : `⛔ Đã dừng: ${m.reason ?? 'đã dừng'}` };
    const t = m.turns.find((x) => x.seat === i);
    if (!t || t.state === 'done') return { name: `👂 ${role} · vòng ${m.round} trên ${m.rounds}`, summary: t ? 'Đã viết xong phần việc: đang lắng nghe' : 'Đang lắng nghe' };
    return { name: `💬 ${role} · vòng ${m.round} trên ${m.rounds}`, summary: t.state === 'working' ? t.doing : `${t.doing} (lượt tiếp theo)` };
  }

  /**
   * Chỗ ngồi hoặc kiốt chỉ hiện trống (dấu cộng hoặc agent ở bảng chờ tại đó) khi chưa có ai ở
   * đó; khi mọi bàn đều có người, ghế lười xuất hiện cho nhân viên không còn chỗ.
   */
  function arrangeSeats() {
    const world = ctx.world();
    // Người được cho về vẫn chiếm chỗ cho tới khi đứng dậy, nên ghế lười vẫn ở dưới họ.
    const free = vacantSeats(store.workers.values(), (id) => departures.seated(id) || sendoffs.seated(id));
    for (const [id, desk] of world.desks) desk.vacancy.visible = free.has(id) && seatBuilt(id);
    const appeared = world.setBeanbags(beanbagsOut((id) => !free.has(id), store.floorPlan.wing));
    // Ghế xuất hiện đúng nơi bạn đứng (trên sàn văn phòng, không phải dưới gara): bạn được đưa lên trên ghế.
    const p = player.pos;
    for (const c of appeared) if (p.y > -0.1 && p.y < c.top && p.x > c.minX - 0.3 && p.x < c.maxX + 0.3 && p.z > c.minZ - 0.3 && p.z < c.maxZ + 0.3) p.y = c.top;
  }
  store.on('workers', syncWorkers);
  const workerPos = new THREE.Vector3();
  /** Thời điểm (performance.now()) cập nhật diện mạo nhân viên theo thời gian đã làm gần nhất. */
  let agedAt = 0;
  ctx.ticks.add('others', ({ dt, t, now }) => {
    const camPos = camera.position;
    // Vẻ mệt mỏi của từng người khi tiếp tục làm việc (khoảng mỗi giây là đủ).
    const aging = !!plan().agents.ageMinutes && now - agedAt > 1000;
    if (aging) agedAt = now;
    for (const [id, v] of workerViews) {
      const desk = plan().byId.get(v.deskId)!;
      if (aging) {
        const w = store.workers.get(id);
        if (w) v.model.setAge(ageOf(w));
      }
      // Nhân viên đang nhảy sẽ đứng yên khi bạn đủ gần để đọc thẻ, rồi nhảy lại khi bạn đi xa.
      const d = v.model.root.getWorldPosition(workerPos).distanceTo(player.pos);
      v.model.held = d < (v.model.held ? HOLD_LEAVE : HOLD_NEAR);
      v.model.update(dt, t);
      // Kiốt của agent ở bảng không có máy tính xách tay để vẽ (xem buildKiosk).
      if (!desk.station) v.laptop.update(dt, store.screens.get(id), Math.hypot(desk.x - camPos.x, desk.z - camPos.z));
    }
    for (const a of parts.worlds.idleAgents()) if (a.view.vacancy.visible) a.model.update(dt, t);
    departures.update(dt, t);
    if (!core.upTop) {
      sendoffs.update(dt, t);
      jail.update(dt, t, camera.position);
      adrift.update(dt, t, camera.position);
    }
    arrivals.update(dt);
    parts.worlds.court()?.update(dt);
  });

  /** Sơ đồ tầng hiển thị gần nhất, để phân biệt việc đập tường mở rộng với việc đến tầng đã mở rộng (hoặc trở lại bản đồ văn phòng). */
  let shownPlan: { floor: string | null; map: string; wing: number } = { floor: null, map: OFFICE_PLAN.id, wing: 0 };
  /**
   * Khu văn phòng phía sau của tầng, tới phần đã xây, cùng biển trên các bàn. Mọi thứ
   * di chuyển quanh tầng đều biết phạm vi mới; một hàng được mở rộng hiện lên trong đám
   * bụi, và người đứng ngoài phạm vi mới sẽ được đưa vào trong trước.
   */
  function syncPlan() {
    const fp = store.floorPlan;
    const level = officeWing();
    const was = shownPlan;
    shownPlan = { floor: store.floor, map: plan().id, wing: level };
    const p = player.pos;
    if (inOffice() && pastTheWing(p, level)) {
      // Ra lối đi bên cạnh phần còn lại hoặc trở vào phòng.
      const side = p.x < (WING.minX + WING.maxX) / 2 ? WING.minX + 0.6 : WING.maxX - 0.6;
      p.set(level ? side : p.x, 0, level ? wingMinZ(level) + 0.6 : FLOOR.minZ + 1.6);
    }
    office.setWing(level);
    office.signs.set(fp.labels, (d) => deskBuilt(d, level));
    player.wing = sound.wing = level;
    sky.setWing(level);
    parts.travel.syncStack();
    parts.rooftop.syncRoof();
    arrangeSeats();
    if (was.floor === store.floor && was.map === shownPlan.map && level > was.wing) {
      const at = { x: (WING.minX + WING.maxX) / 2, y: 1.2, z: wingRowZ(level) };
      confetti.burst(at.x, 2.4, at.z, 140, 0.8);
      sound.toss('thunk', at);
    }
  }
  store.on('floorPlan', syncPlan);
  ctx.interactions.define('expand', {
    reach: 8,
    hint: () => {
      const level = store.floorPlan.wing;
      if (level >= WING.rows) return { k: 'full', parts: [hintTitle('🏢 Văn phòng phía sau'), aside('đã mở rộng hết'), key('E', 'Xây tường thu lại một hàng')] };
      return { k: String(level), parts: [hintTitle(level ? '🚧 Còn chỗ để mở rộng' : '🚧 Đập tường để mở rộng'), aside(level ? `Đã xây ${level} trên ${WING.rows} hàng` : 'có thể mở rộng văn phòng ở đây'), key('E', level ? 'Thêm một hàng: thêm 2 bàn' : 'Đập tường: thêm 2 bàn')] };
    },
    use: onE(() => openExpand(net)),
  });
  // Nhân viên tại bàn họp hiện vai trò và vòng trên đầu (xem meetingCard).
  store.on('meeting', syncWorkers);
  // Bong bóng của nhân viên cho biết yêu cầu hợp nhất đang mở (xanh lá) hay đã hợp nhất (tím: cho về).
  const paintPrs = () => {
    for (const [id, v] of workerViews) {
      const w = store.workers.get(id);
      if (w) v.model.setPr(workerPr(w, store.pulls.items, store.queue.tasks));
    }
  };
  store.on('pulls', paintPrs);
  store.on('queue', paintPrs);
  store.on('workers', renderUsage);

  /**
   * Trang trí tòa nhà theo dịp lễ đã chọn (⚙️ Cài đặt), hoặc gỡ hết: bầu trời và
   * đồ trang trí, chó, tay và nhân vật của bạn, những người khác cùng mọi nhân viên.
   */
  function dressUp() {
    const theme = store.theme.active;
    holiday.set(theme);
    sky.setTheme(theme);
    parts.dog.setCostume(theme);
    hands.setCostume(theme);
    me.setCostume(theme);
    for (const r of parts.peers.remotes.values()) r.person.setCostume(theme);
    for (const v of workerViews.values()) v.model.setCostume(theme);
    for (const a of parts.worlds.idleAgents()) a.model.setCostume(theme);
    ctx.world().herald?.person.setCostume(theme);
  }
  store.on('theme', dressUp);
  store.on('usage', renderUsage);
  store.on('limits', renderLimits);
  // Các bộ đếm thời gian đặt lại tiếp tục giảm giữa các lần đọc.
  setInterval(renderLimits, 30_000);
  $('limits').addEventListener('click', () => net.send({ t: 'limits.refresh' }));

  /** Nơi tung hoa giấy trên bàn: phía trên đầu nhân viên. */
  function burstOver(deskId: string, n: number) {
    // Đang đi lại trong lâu đài: phía trên vị trí hiện tại.
    const w = store.workerAtDesk(deskId);
    const v = w && parts.worlds.court()?.away(w.id) ? workerViews.get(w.id) : undefined;
    if (v) {
      const at = v.model.root.position;
      return confetti.burst(at.x, at.y + 2.1, at.z, n);
    }
    const d = plan().byId.get(deskId);
    if (d) confetti.burst(d.x, 2.3, d.z, n);
  }

  /** Đồng bộ nhân viên như thể đã ngồi sẵn: không ai đi vào (xem applyMap trong core/maps.ts). */
  function syncWorkersSeated() {
    const already = seatedAlready;
    seatedAlready = true;
    syncWorkers();
    seatedAlready = already;
  }

  return {
    /** Nhân viên trên tầng này, được vẽ tại bàn của họ. */
    workerViews,
    departures,
    jail,
    adrift,
    sendoffs,
    arrivals,
    seatedOnArrival,
    /** Một `worker.remove` đang xóa `id` khỏi kho trạng thái: nhân viên đi ra khỏi tòa nhà. */
    sendingHome: (id: string) => void sentHome.add(id),
    /** Kho trạng thái đã nhận thông điệp: người đến hoặc đi từ giờ không còn thuộc quá trình đến tầng. */
    settled() {
      seatedAlready = false;
      sentHome.clear();
    },
    syncWorkers,
    syncWorkersSeated,
    syncJail,
    syncPlan,
    dressUp,
    heraldSeat,
    heraldHires,
    burstOver,
  };
}
