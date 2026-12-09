/**
 * Mọi phần của văn phòng mà main.ts tạo và cài đặt, theo tên, dành cho các phần cần dùng lẫn nhau.
 * Mỗi phần được gán ngay khi tạo (xem danh sách cài đặt trong main.ts) và chỉ đọc khi có sự kiện (một
 * thông điệp, phím bấm, khung hình), không bao giờ đọc lúc cài đặt: nên thứ tự cài đặt chỉ là
 * thứ tự đăng ký, và một phần có thể truy cập phần cài sau nó. Mỗi phần liệt kê các phần nó
 * cần dùng (bằng `Pick`). Chỉ chứa kiểu dữ liệu.
 */
import type { Net } from '../net';
import type { DesktopNotifier } from '../notify';
import type { PlayerController } from '../player';
import type { OfficeSound } from '../sound';
import type { Settings } from '../state';
import type { Voice } from '../voice';
import type { Person } from '../world/character';
import type { Confetti } from '../world/confetti';
import type { Hands } from '../world/hands';
import type { Smoke } from '../world/smoke';
import type { installArcade } from '../features/arcade';
import type { installBar } from '../features/bar';
import type { installBarGames } from '../features/bargames';
import type { installBasketball } from '../features/basketball';
import type { installBoards } from '../features/boards';
import type { installBookshelf } from '../features/bookshelf';
import type { installCabinet } from '../features/cabinet';
import type { installCarrying } from '../features/carrying';
import type { installCars } from '../features/cars';
import type { installClimbing } from '../features/climbing';
import type { installCoffee } from '../features/coffee';
import type { installDog } from '../features/dog';
import type { installEmotes } from '../features/emotes';
import type { installGolf } from '../features/golf';
import type { installGallery, installHanging } from '../features/hanging';
import type { installHud } from '../features/hud';
import type { installJukebox } from '../features/jukebox';
import type { installMeeting } from '../features/meeting';
import type { installNeedsYou } from '../features/needsyou';
import type { installPeers } from '../features/peers';
import type { installRooftop } from '../features/rooftop';
import type { installSeating } from '../features/seating';
import type { installSmoke } from '../features/smoke';
import type { installTelescope } from '../features/telescope';
import type { installTv } from '../features/tv';
import type { installVoice } from '../features/voice';
import type { installWaiting } from '../features/waiting';
import type { installWalking } from '../features/walking';
import type { installWorkerActions } from '../features/workers/actions';
import type { installWorkerViews } from '../features/workers/views';
import type { installFocus } from '../input/focus';
import type { installPointer } from '../input/pointer';
import type { installArrival } from './arrival';
import type { installHintBar } from './hintbar';
import type { installMaps } from './maps';
import type { installPlace } from './place';
import type { Stage } from './scene';
import type { installTravel } from './travel';
import type { createWorlds } from './worlds';
import type { Puff, installYou } from './you';

type Made<F extends (...args: never[]) => unknown> = ReturnType<F>;

export interface Parts {
  // ---- Cấu tạo của văn phòng ----------------------------------------------------------------------
  stage: Stage;
  /** Bản đồ của tòa nhà khi được dựng, và bản đồ hiện tại đang dùng (xem core/worlds.ts). */
  worlds: Made<typeof createWorlds>;
  net: Net;
  voice: Voice;
  /** Nhân vật của chính bạn. */
  me: Person;
  settings: Settings;
  player: PlayerController;
  /** Đôi tay của bạn ở góc nhìn thứ nhất. */
  hands: Hands;
  /** Hệ thống yêu cầu giảm chuyển động: không rung góc nhìn, không lắc lư. */
  reduceMotion: MediaQueryList;
  /** Khói thuốc lá, từ bất kỳ ai đang nghỉ giải lao hút thuốc. */
  smoke: Smoke;
  /** Một làn khói tỏa ra từ điếu thuốc của ai đó. */
  puff: Puff;
  sound: OfficeSound;
  /** Pháo giấy mừng khi merge, rơi xuống bất cứ bề mặt nào bên dưới. */
  confetti: Confetti;
  notifier: DesktopNotifier;

  // ---- Các phần cốt lõi của văn phòng --------------------------------------------------------------
  place: Made<typeof installPlace>;
  you: Made<typeof installYou>;
  travel: Made<typeof installTravel>;
  arrival: Made<typeof installArrival>;
  maps: Made<typeof installMaps>;
  hintbar: Made<typeof installHintBar>;
  focus: Made<typeof installFocus>;
  pointer: Made<typeof installPointer>;

  // ---- Các tính năng -------------------------------------------------------------------------------
  boards: Made<typeof installBoards>;
  gallery: Made<typeof installGallery>;
  tv: Made<typeof installTv>;
  arcade: Made<typeof installArcade>;
  rooftop: Made<typeof installRooftop>;
  telescope: Made<typeof installTelescope>;
  dog: Made<typeof installDog>;
  jukebox: Made<typeof installJukebox>;
  cabinet: Made<typeof installCabinet>;
  golf: Made<typeof installGolf>;
  bargames: Made<typeof installBarGames>;
  hanging: Made<typeof installHanging>;
  climbing: Made<typeof installClimbing>;
  cars: Made<typeof installCars>;
  peers: Made<typeof installPeers>;
  walking: Made<typeof installWalking>;
  views: Made<typeof installWorkerViews>;
  actions: Made<typeof installWorkerActions>;
  waiting: Made<typeof installWaiting>;
  needsYou: Made<typeof installNeedsYou>;
  meeting: Made<typeof installMeeting>;
  bookshelf: Made<typeof installBookshelf>;
  bar: Made<typeof installBar>;
  coffee: Made<typeof installCoffee>;
  smoking: Made<typeof installSmoke>;
  hoops: Made<typeof installBasketball>;
  cards: Made<typeof installCarrying>;
  seating: Made<typeof installSeating>;
  emotes: Made<typeof installEmotes>;
  talk: Made<typeof installVoice>;
  hud: Made<typeof installHud>;
}
