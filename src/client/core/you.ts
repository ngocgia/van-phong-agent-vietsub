/**
 * Bạn: nhân vật của bạn dưới góc nhìn của mọi người, khói thuốc lá bay ra từ đó, những gì bạn nghe thấy, và
 * việc vươn tay ra để sử dụng một vật gì đó.
 */
import * as THREE from 'three';
import { OfficeSound } from '../sound';
import { store, type Profile, type Settings } from '../state';
import { toast } from '../ui/dom';
import { Person } from '../world/character';
import { Smoke } from '../world/smoke';
import type { Ctx } from './context';
import { noOutline } from './outline';

/** Một làn khói thuốc lá từ điếu thuốc của ai đó: một sợi khói bay lên, hoặc một hơi thở ra. */
export type Puff = (kind: 'wisp' | 'exhale', at: THREE.Vector3, dir: THREE.Vector3) => void;

/** Nhân vật của chính bạn, dưới góc nhìn của mọi người (không có thẻ tên trên đầu bạn). */
export function makeMe(ctx: Ctx): Person {
  const me = new Person(store.profile.name, store.profile.color, store.profile.look);
  me.showLabel(false);
  ctx.scene.add(me.root);
  noOutline(me.root);
  return me;
}

/** Khói thuốc lá từ bất kỳ ai đang nghỉ hút thuốc: các hạt khói và làn khói bay ra từ điếu thuốc. Cần tạo ctx.me trước. */
export function makeSmoke(ctx: Ctx): { smoke: Smoke; puff: Puff } {
  const smoke = new Smoke();
  ctx.scene.add(smoke.group);
  const puff: Puff = (kind, at, dir) => (kind === 'wisp' ? smoke.wisp(at) : smoke.exhale(at, dir));
  const camLocal = new THREE.Vector3();
  // Ở góc nhìn thứ nhất, khói của bạn bay ra từ điếu thuốc trên tay và phả ra phía trước camera.
  ctx.me.onSmoke = (kind, at, dir) => {
    const { camera } = ctx;
    if (ctx.player.view !== 'first') return puff(kind, at, dir);
    if (kind === 'wisp') return smoke.wisp(camera.localToWorld(ctx.hands.cigTip(camLocal)));
    smoke.exhale(camera.localToWorld(camLocal.set(0, -0.14, -0.3)), camera.getWorldDirection(camLocal).setY(0.1).normalize());
  };
  return { smoke, puff };
}

/** Những gì bạn nghe thấy, theo mức âm lượng trong cài đặt của bạn. */
export function makeSound(settings: Settings): OfficeSound {
  const sound = new OfficeSound();
  sound.setVolume(settings.volume, settings.muted);
  sound.setMusicVolume(settings.music, settings.musicMuted);
  sound.onMusicError = (text) => toast(text, 'warn');
  return sound;
}

/** Vươn tay ra để dùng đồ vật, và cập nhật diện mạo của bạn. */
export function installYou(ctx: Ctx) {
  let lastActSent = 0;
  /** Phát hoạt ảnh vươn tay trên đôi tay và nhân vật của bạn, đồng thời hiển thị cho mọi người khác thấy. */
  function reach() {
    if (ctx.player.view === 'first') ctx.hands.reach();
    ctx.me.reach();
    const now = performance.now();
    if (now - lastActSent > 120) {
      lastActSent = now;
      ctx.net.send({ t: 'act' });
    }
  }

  /** Cập nhật nhân vật và đôi tay của bạn theo `p`. */
  function showMyProfile(p: Profile) {
    const { me, hands } = ctx;
    me.setColor(p.color);
    me.setLook(p.look);
    hands.setColor(p.color);
    hands.setSkin(me.skinColor);
  }

  return { reach, showMyProfile };
}
