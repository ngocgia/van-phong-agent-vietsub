/**
 * Khi bản đồ tòa nhà thay đổi (văn phòng, hoặc một bản đồ riêng như lâu đài): thế giới cũ biến mất,
 * thế giới mới được dựng lên cùng mọi người ngồi vào chỗ của họ, và bạn xuất hiện tại điểm đón. Ngoài ra
 * còn có màu sơn của tầng, rời sân thượng nếu bản đồ không có, và thông báo ai đang chờ ở tầng khác.
 */
import { floorPalette } from '../../shared/floors';
import { store } from '../state';
import { $, toast } from '../ui/dom';
import type { Ctx } from './context';
import type { CoreState } from './ctx';
import { builtFloors } from './floors';
import type { Parts } from './parts';
import { streetOf } from './worlds';

export type MapsParts = Pick<Parts, 'stage' | 'worlds' | 'place' | 'travel' | 'arrival' | 'views' | 'walking' | 'peers' | 'telescope' | 'smoking' | 'hoops' | 'arcade' | 'cabinet' | 'dog' | 'jukebox' | 'boards'>;

/** Đăng ký màu sơn của tầng (store 'floors'), bản đồ (store 'map') và số người chờ ở các tầng (thông điệp 'floors'). */
export function installMaps(ctx: Ctx, core: CoreState, parts: MapsParts) {
  const { player, sound, sky, me, hands } = ctx;
  const { holiday } = parts.stage;
  const { inOffice, plan } = parts.worlds;

  /** Bảng màu tầng nào mà tường hiện đang được sơn. */
  let painted = -1;
  function paintFloor() {
    const p = store.currentFloor()?.palette ?? 0;
    if (p === painted) return;
    painted = p;
    ctx.world().setLook(floorPalette(p));
  }
  // Một tầng mới tinh có thể xuất hiện trước khi danh sách thang máy cho biết màu của nó.
  store.on('floors', paintFloor);

  /**
   * Tòa nhà đã đổi bản đồ (hoặc bạn vừa đến và đó không phải văn phòng): thế giới cũ biến mất, thế giới
   * mới được dựng lên, mọi nhân viên ngồi vào chỗ của mình ở đó, và bạn xuất hiện tại điểm đón.
   */
  function applyMap() {
    const { worlds, views, boards, travel } = parts;
    const next = worlds.worldFor(store.plan());
    if (next.world === worlds.world()) return;
    // Mọi người rời chỗ ngồi ở bản đồ cũ; họ sẽ ngồi vào chỗ ở bản đồ mới bên dưới.
    for (const [id, v] of views.workerViews) {
      worlds.court()?.release(id);
      v.model.root.removeFromParent();
      v.laptop.root.removeFromParent();
      v.model.dispose();
      v.laptop.dispose();
      sound.removeTypist(id);
    }
    views.workerViews.clear();
    views.departures.clear();
    views.sendoffs.clear();
    views.arrivals.clear();
    parts.telescope.exit();
    ctx.activities.stopAll('map');
    parts.walking.stopWalkingTo();
    parts.smoking.stop();
    // Đồ riêng của văn phòng: bóng hạ xuống (rời khỏi tay mọi người vì đồng bộ bóng chỉ thuộc văn phòng), trò chơi dừng lại.
    if (parts.hoops.holding()) parts.hoops.dropBall();
    me.holdBall(false);
    hands.holdBall(false);
    for (const r of parts.peers.remotes.values()) r.person.holdBall(false);
    parts.arcade.stop();
    parts.cabinet.stop();
    worlds.world().group.visible = false;
    worlds.enter(next);
    const world = worlds.world();
    world.group.visible = !core.upTop;
    if (!core.upTop) player.colliders = world.colliders;
    player.room = { ...plan().bounds, ...world.room };
    if (!core.upTop && !inOffice()) player.street = streetOf(world);
    sky.setIndoors(world.room.enclosed);
    // Âm thanh bạn nghe thấy: tủ lạnh của văn phòng, hoặc cửa sổ và chiêng riêng của sảnh.
    sound.setHall(world.acoustics ? { bounds: plan().bounds, ...world.acoustics } : null);
    // Đồ riêng của văn phòng: đồ trang trí ngày lễ quanh tòa nhà và ngoài đường, chú chó, máy phát nhạc.
    holiday.group.visible = inOffice() && !core.upTop;
    parts.dog.root.visible = inOffice() && !!store.dog;
    parts.jukebox.playJukebox();
    boards.dressBoards(world);
    painted = -1;
    paintFloor();
    parts.arrival.renderProject();
    views.dressUp();
    views.syncPlan();
    // Họ đã ở đó sẵn rồi: không ai đi bộ vào (và khi mới kết nối, các nhân viên của tầng tới sau cũng vậy).
    views.syncWorkersSeated();
    views.syncJail();
    // Các bảng đặt tên chỗ ngồi theo cách của bản đồ này.
    boards.renderPullsBoard();
    boards.renderServicesBoard();
    boards.renderQueueBoard();
    if (store.floor && !core.upTop && !core.trip) {
      parts.place.placeInCar();
      // Quay lại văn phòng, trong thang máy của nó: cửa mở ra đón vào.
      travel.lift()?.setOpen(true);
    } else if (core.trip) travel.pending.placeOnArrival = true;
    views.heraldHires.clear();
    offTheRoof();
    ctx.hint.invalidate();
    ctx.hud.refresh();
  }
  store.on('map', applyMap);

  /** Xuống khỏi sân thượng, khi bản đồ không có sân thượng để đứng (nó đã đổi lúc bạn đang ở trên đó). */
  function offTheRoof() {
    if (!core.upTop || inOffice() || core.trip) return;
    const f = builtFloors()[0];
    if (!f) return;
    parts.travel.leaveRoofFor(f.id);
    toast(`Tòa nhà giờ là ${plan().icon} ${plan().name}, không có quầy bar sân thượng: đi xuống nào`);
  }

  ctx.messages.on('floors', () => noticeWaiting());
  /** Số nhân viên đang chờ ai đó trên mỗi tầng, lần cuối thang máy báo vậy. */
  const waitingOn = new Map<string, number>();
  /** Có ai đó đang chờ ở tầng khác: báo cho bạn biết vì từ đây bạn không nhìn hay nghe thấy. */
  function noticeWaiting() {
    let elsewhere = 0;
    for (const f of store.floors) {
      const before = waitingOn.get(f.id);
      waitingOn.set(f.id, f.waiting);
      if (f.id === store.floor) continue;
      elsewhere += f.waiting;
      if (before !== undefined && f.waiting > before) {
        toast(`🙋 Một nhân viên ở tầng ${f.name} đang chờ ai đó — hãy đi thang máy lên`, 'warn');
        sound.ding('needs_input');
      }
    }
    const badge = $('floors-waiting');
    badge.textContent = elsewhere ? String(elsewhere) : '';
    badge.classList.toggle('hidden', !elsewhere);
    $('project').title = elsewhere ? `${elsewhere} nhân viên ở tầng khác đang chờ ai đó — bấm để tới đó` : 'Các tầng: đi tới dự án khác';
  }

  return { paintFloor, applyMap, offTheRoof, noticeWaiting };
}
