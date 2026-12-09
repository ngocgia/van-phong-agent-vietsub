import './style.css';
import { Net } from './net';
import { DesktopNotifier } from './notify';
import { store, loadProfile, loadSettings } from './state';
import { PlayerController, groundAt } from './player';
import { Hands } from './world/hands';
import { Confetti } from './world/confetti';
import { djFrame } from './dnb';
import { Voice } from './voice';
import { $ } from './ui/dom';
import { openCharacter } from './ui/character';
import { elevatorPanelOpen } from './ui/elevator';
import { onModelsProgress, preloadModels } from './world/models';
import { loadingScreen } from './ui/loading';
import { offerLite, touchOnly } from './ui/litesuggest';
import { createCtx } from './core/ctx';
import type { Parts } from './core/parts';
import { createScene, fitWindow, installSky, makeRenderer, noWebGL } from './core/scene';
import { createWorlds } from './core/worlds';
import { frameLoop, installLoop } from './core/loop';
import { installPlace } from './core/place';
import { installYou, makeMe, makeSmoke, makeSound } from './core/you';
import { installTravel } from './core/travel';
import { installArrival } from './core/arrival';
import { installMaps } from './core/maps';
import { installHintBar } from './core/hintbar';
import { installKeyboard, installKeyGuards } from './input/keyboard';
import { installFocus } from './input/focus';
import { installPointer } from './input/pointer';
import { installArcade } from './features/arcade';
import { installBar } from './features/bar';
import { installBarGames } from './features/bargames';
import { installBasketball } from './features/basketball';
import { installBoards } from './features/boards';
import { installBookshelf } from './features/bookshelf';
import { installCabinet } from './features/cabinet';
import { installCarrying } from './features/carrying';
import { installCars } from './features/cars';
import { installChat } from './features/chat';
import { installClimbing } from './features/climbing';
import { installCoffee } from './features/coffee';
import { installDictation } from './features/dictation';
import { installDog } from './features/dog';
import { installEmotes } from './features/emotes';
import { installGolf } from './features/golf';
import { installGong } from './features/gong';
import { installGallery, installHanging } from './features/hanging';
import { installHerald } from './features/herald';
import { installHud } from './features/hud';
import { installJukebox } from './features/jukebox';
import { installMeeting } from './features/meeting';
import { installNeedsYou } from './features/needsyou';
import { installPalette } from './features/palette';
import { installPeers } from './features/peers';
import { installRooftop } from './features/rooftop';
import { installSeating } from './features/seating';
import { installSmoke } from './features/smoke';
import { installLamplight } from './features/lamplight';
import { installTelescope } from './features/telescope';
import { installTv } from './features/tv';
import { installVoice } from './features/voice';
import { installWaiting } from './features/waiting';
import { installWalking } from './features/walking';
import { installWhiteboard } from './features/whiteboard';
import { installWorkerActions } from './features/workers/actions';
import { installWorkerViews } from './features/workers/views';

// Màn hình chờ giữ nguyên cho đến khi có văn phòng để hiển thị (xem boot và whoami ở cuối).
const loading = loadingScreen(onModelsProgress);
// Đến đây từ nút 🏢 3D của chế độ xem 2D: không gợi ý quay lại ngay.
const chose3d = new URLSearchParams(location.search).has('3d');
if (chose3d) history.replaceState(null, '', location.pathname);
/** Gợi ý chế độ xem 2D (/lite) khi chạy 3D gặp khó khăn. */
const offer2d = (why: 'touch' | 'slow') => chose3d || offerLite(why);
// Điện thoại không thể đi lại quanh văn phòng: chế độ xem 2D được tạo ra cho nó.
if (touchOnly()) offer2d('touch');
// Các mô hình tạo bằng Blender, được tải trước khi dựng thế giới chứa chúng (xem world/models.ts).
await preloadModels();

// ---- Ngữ cảnh mà mọi phần của văn phòng kết nối vào (xem core/context.ts) ----------------------------
// Khởi tạo trước các phần nó cung cấp, vốn sẽ sẵn sàng khi có nơi yêu cầu. Mỗi phần
// bên dưới được đưa vào `parts` khi tạo; chúng chỉ gọi tới nhau khi có sự kiện xảy ra, nên
// thứ tự ở đây là thứ tự đăng ký: tin nhắn, phím, tick, chủ đề store và listener chạy theo
// đúng thứ tự đó và được giữ nguyên có chủ đích.
const parts = {} as Parts;
const { ctx, core } = createCtx(parts);
// Các phần riêng của văn phòng trong mỗi khung hình, chạy trước mọi thứ khác.
installLoop(ctx, core, parts, { offer2d });

// ---- Bộ kết xuất & cảnh 3D -----------------------------------------------------------------------
const canvas = $('scene') as HTMLCanvasElement;
parts.stage = createScene(canvas, makeRenderer(canvas) ?? (await noWebGL()));
parts.worlds = createWorlds(ctx);
installSky(ctx);

// ---- Danh sách cài đặt ---------------------------------------------------------------------------
parts.boards = installBoards(ctx, { aimedNote: () => parts.pointer.aimedNote(), pickUp: (it) => parts.cards.pickUp(it), boardActions: () => parts.actions.boardActions(), showQueue: () => parts.waiting.showQueue() });
parts.gallery = installGallery(ctx);
installWhiteboard(ctx);
// Rơi lên bề mặt bạn đang đứng: sàn tầng và nội thất văn phòng, hoặc sân thượng.
parts.confetti = new Confetti((x, z, y) => groundAt(ctx.player.colliders, x, z, y, false));
ctx.scene.add(parts.confetti.mesh);
parts.tv = installTv(ctx, { shares: () => parts.talk.currentShares(), watch: () => parts.talk.watchShare() });
parts.arcade = installArcade(ctx);
parts.rooftop = installRooftop(ctx, { ambient: parts.stage.ambient, hemi: parts.stage.hemi });

// Bạn và cách bạn giao tiếp với văn phòng.
parts.net = new Net(() => store.profile, () => parts.arrival.whereNow());
parts.voice = new Voice(parts.net);
parts.me = makeMe(ctx);
parts.settings = loadSettings();
parts.player = new PlayerController(ctx.camera, canvas, ctx.office.colliders);
parts.telescope = installTelescope(ctx, { clearTarget: () => parts.pointer.clearTarget(), backToGame: () => parts.focus.backToGame() });
installKeyGuards(ctx, parts);
parts.place = installPlace(ctx, core, parts);
// Mọi người đều đến bằng thang máy (tin nhắn chào mừng cho biết chính xác vị trí).
parts.place.placeInCar();
parts.player.view = parts.settings.view;
parts.hands = new Hands(store.profile.color, parts.me.skinColor);
parts.you = installYou(ctx);
parts.reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
({ smoke: parts.smoke, puff: parts.puff } = makeSmoke(ctx));
parts.sound = makeSound(parts.settings);

parts.dog = installDog(ctx);
parts.jukebox = installJukebox(ctx, { showSettings: (pane) => parts.hud.showSettings(pane) });
parts.cabinet = installCabinet(ctx, { openTerminal: (id) => parts.waiting.openWorkerTerminal(id) });
parts.notifier = new DesktopNotifier(() => parts.settings.notify, (id) => parts.waiting.answerWorker(id));
const standUp = () => parts.seating.standUp();
const stopWalking = () => parts.walking.stopWalkingTo();
const personOf = (id: string) => parts.peers.remotes.get(id)?.person;
const reach = () => parts.you.reach();
parts.golf = installGolf(ctx, { standUp, stopWalking, stopSmoking: () => parts.smoking.stop(), personOf });
parts.bargames = installBarGames(ctx, { roof: parts.rooftop.roof, standUp, stopWalking, personOf });
parts.hanging = installHanging(ctx, { gallery: parts.gallery, reach });
parts.climbing = installClimbing(ctx, { travel: (floorId, how, at) => parts.travel.travel(floorId, how, at), standUp, stopWalking });
parts.cars = installCars(ctx, { standUp, stopWalking });

parts.travel = installTravel(ctx, core, parts);
parts.arrival = installArrival(ctx, core, parts);
parts.maps = installMaps(ctx, core, parts);
parts.peers = installPeers(ctx, core, parts);
parts.walking = installWalking(ctx, core, parts);
parts.views = installWorkerViews(ctx, core, parts);
parts.actions = installWorkerActions(ctx, core, parts);
parts.waiting = installWaiting(ctx, core, parts);
parts.needsYou = installNeedsYou(ctx, parts);
installPalette(ctx, parts);
parts.meeting = installMeeting(ctx, parts);
parts.bookshelf = installBookshelf(ctx);
installHerald(ctx, parts);

parts.bar = installBar(ctx, { roof: parts.rooftop.roof, djAt: parts.rooftop.djAt, reach });
parts.coffee = installCoffee(ctx);
parts.smoking = installSmoke(ctx);
installLamplight(ctx, parts);
parts.hoops = installBasketball(ctx, { remotes: parts.peers.remotes, reach });
parts.cards = installCarrying(ctx, {
  hold: (card) => void (core.carrying = card),
  boards: parts.boards,
  aimedNote: () => parts.pointer.aimedNote(),
  reach,
  dropBall: parts.hoops.dropBall,
  hire: parts.actions.hire,
  heraldSeat: parts.views.heraldSeat,
  heraldHires: parts.views.heraldHires,
  officeIsFull: parts.actions.officeIsFull,
  showMeeting: parts.meeting.showMeeting,
});
parts.seating = installSeating(ctx, { shares: () => parts.talk.currentShares(), watchShare: () => parts.talk.watchShare(), arcade: parts.arcade, showBar: parts.bar.showBar, usable: () => parts.pointer.usable() });
installGong(ctx, { burstOver: parts.views.burstOver, workerViews: parts.views.workerViews, court: () => parts.worlds.court(), idleAgents: () => parts.worlds.idleAgents() });

parts.hintbar = installHintBar(ctx, core, parts);
parts.emotes = installEmotes(ctx, { personOf });
installKeyboard(ctx, parts);
parts.focus = installFocus(ctx, core, parts);
parts.pointer = installPointer(ctx, core, parts);
installChat(ctx);
parts.talk = installVoice(ctx, { tv: parts.tv });
installDictation(ctx);
parts.hud = installHud(ctx, core, parts);

// ---- Vòng lặp chính ----------------------------------------------------------------------------------
fitWindow(ctx);
const frame = frameLoop(ctx, loading);

// ---- Khởi động ------------------------------------------------------------------------------------
function boot() {
  parts.net.connect();
  requestAnimationFrame(frame);
}

/** Tài khoản bạn đang đăng nhập. Nếu có tài khoản riêng, tên bạn sẽ lấy theo tài khoản đó. */
async function whoami() {
  try {
    const res = await fetch('/api/whoami', { cache: 'no-store' });
    if (res.status === 401) location.href = '/login';
    const { me } = (await res.json()) as { me?: typeof store.me };
    if (me) store.me = me;
  } catch {
    // tin nhắn chào mừng cũng báo thông tin này
  }
}

void whoami().then(() => {
  const saved = loadProfile();
  if (saved && store.me.account) saved.name = store.me.account.name;
  if (store.me.account) store.profile.name = store.me.account.name;
  store.emit('me');
  if (saved?.look) {
    store.profile = { ...saved, look: saved.look };
    parts.you.showMyProfile(store.profile);
    boot();
    // Vào ngay khi tầng bạn đang ở đã tải xong cùng chú chó, để chú chó không bất ngờ hiện ra sau.
    const welcomed = new Promise<void>((resolve) => {
      const off = store.on('floor', () => {
        off();
        resolve();
      });
    });
    loading.until([
      { say: 'Đang gõ cửa', done: welcomed },
      { say: 'Đang gọi chú chó', done: parts.dog.firstReady },
    ]);
  } else {
    // Chọn nhân vật trước (người dùng từ trước khi có lựa chọn vẫn giữ tên và màu của họ).
    if (saved) Object.assign(store.profile, { name: saved.name, color: saved.color });
    // Kết xuất văn phòng phía sau màn hình chọn nhân vật.
    requestAnimationFrame(frame);
    openCharacter(true, (p) => {
      parts.you.showMyProfile(p);
      parts.net.connect();
    });
    // Chưa tải tầng nào trước khi bạn chọn, nên chỉ chờ dựng xong văn phòng phía sau màn hình chọn nhân vật.
    loading.until([]);
  }
});

// Biến gỡ lỗi để kiểm tra nhanh từ console / ảnh chụp trình duyệt không giao diện.
const { worlds, views, rooftop, bar, coffee, golf, bargames, hanging, climbing, cars, emotes, hoops } = parts;
(window as any).__office = { world: () => worlds.world(), court: () => worlds.court(), sendoffs: views.sendoffs, jail: views.jail, adrift: views.adrift, plan: worlds.plan, applyMap: parts.maps.applyMap, roof: rooftop.roof, booze: bar.booze, dj: () => djFrame(rooftop.djAt()), store, player: parts.player, caffeine: coffee.caffeine, camera: ctx.camera, arcade: parts.arcade, cabinet: parts.cabinet, workerViews: views.workerViews, departures: views.departures, arrivals: views.arrivals, scene: ctx.scene, net: parts.net, renderer: ctx.renderer, hands: parts.hands, me: parts.me, remotes: parts.peers.remotes, settings: parts.settings, gallery: parts.gallery, hanger: hanging.hanger, office: ctx.office, ride: parts.travel.ride, switchFloor: parts.travel.switchFloor, climber: climbing.climber, driver: cars.driver, getIn: cars.getIn, getOut: cars.getOut, golf: golf.golf, balls: golf.balls, thrower: bargames.thrower, elevatorPanelOpen, confetti: parts.confetti, dog: parts.dog, sky: ctx.sky, holiday: parts.stage.holiday, carried: () => core.carrying, emoteWheel: emotes.emoteWheel, emote: emotes.emote, ball: hoops.ball };
(window as any).__voice = parts.voice;
(window as any).__sound = parts.sound;
(window as any).__notify = parts.notifier;
