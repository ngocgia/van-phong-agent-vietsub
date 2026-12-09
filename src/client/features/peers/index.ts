/**
 * Những người khác cùng tầng mà bạn nhìn thấy: vị trí và hoạt động của họ, đi bộ,
 * ngồi, leo trèo, lái xe và hút thuốc, lời họ nói (bong bóng trên đầu), cùng âm lượng
 * giọng nói của họ mà bạn nghe được.
 */
import * as THREE from 'three';
import { sameLook } from '../../../shared/avatar';
import { seatOn } from '../../../shared/maps';
import type { PeerInfo } from '../../../shared/protocol';
import { DRINK_BY_ID } from '../../../shared/rooftop';
import { SEAT_HIPS } from '../../../shared/garage';
import { gripOf, type Grip } from '../climbing/controller';
import type { Ctx } from '../../core/context';
import type { CoreState } from '../../core/ctx';
import { noOutline } from '../../core/outline';
import type { Parts } from '../../core/parts';
import { groundAt } from '../../player';
import { store } from '../../state';
import { clip } from '../../ui/dom';
import { renderPeople, updateSpeaking } from '../../ui/people';
import { whereabouts } from '../../ui/whereabouts';
import { Person } from '../../world/character';
import { disposeSprite, textSprite } from '../../world/toon';

/** Vượt tốc độ này (m/s) thì được coi là chạy: đi bộ là 4.6 và chạy là 7.5 (xem player/index.ts). */
const RUN_SPEED = 6;

export interface RemotePeer {
  person: Person;
  target: THREE.Vector3;
  rotY: number;
  moving: boolean;
  label: string;
  look: PeerInfo['look'];
  bubble?: { sprite: THREE.Sprite; until: number };
  /** Số giây đi bộ kể từ tiếng bước chân gần nhất. */
  stepT: number;
  /** Tốc độ di chuyển (m/s) đã làm mượt: khi chạy, chuyển động chân thể hiện điều đó. */
  speed: number;
  /** Đang bám thang hay cột, xác định theo vị trí hiện tại. */
  grip: Grip | null;
}

/** Đăng ký phần theo dõi mọi người trong văn phòng (store 'peers' và 'cars'), các nhịp cập nhật, cùng chat và peer.act. */
export function installPeers(ctx: Ctx, core: CoreState, parts: Pick<Parts, 'puff' | 'worlds' | 'cars' | 'walking' | 'talk' | 'hud'>) {
  const { scene, voice, sound, player, office } = ctx;
  const { plan, inOffice } = parts.worlds;
  const remotes = new Map<string, RemotePeer>();
  const editProfile = () => parts.hud.editProfile();
  const walkTo = (id: string) => parts.walking.walkTo(id);

  function syncPeers() {
    for (const [id, peer] of store.peers) {
      // Chỉ người cùng tầng mới ở chung phòng với bạn, trừ người dùng chế độ xem 2D: họ không đứng ở vị trí nào.
      if (id === store.you || !store.onMyFloor(peer) || peer.lite) continue;
      let r = remotes.get(id);
      if (!r) {
        const person = new Person(peer.name, peer.color, peer.look);
        person.setCostume(store.theme.active);
        person.onSmoke = parts.puff;
        person.root.position.set(peer.x, peer.y, peer.z);
        scene.add(person.root);
        noOutline(person.root);
        r = { person, target: new THREE.Vector3(peer.x, peer.y, peer.z), rotY: peer.rotY, moving: false, label: '', look: { ...peer.look }, stepT: 0, speed: 0, grip: null };
        remotes.set(id, r);
      }
      const label = `${peer.name}|${peer.voice ? (peer.muted ? 'm' : 'v') : '-'}|${peer.color}`;
      if (label !== r.label) {
        r.label = label;
        r.person.setLabel(peer.name, peer.voice ? peer.muted : null);
        r.person.setColor(peer.color);
        noOutline(r.person.root);
      }
      if (!sameLook(peer.look, r.look)) {
        r.look = { ...peer.look };
        r.person.setLook(peer.look);
        noOutline(r.person.root);
      }
      r.person.setSmoking(!!peer.smoking);
      r.person.setGolf(!!peer.golfing);
      r.person.setThrowing(peer.throwing ?? null);
      r.person.holdDrink(peer.drink ? (DRINK_BY_ID.get(peer.drink) ?? null) : null);
      r.person.carry(peer.carrying);
      r.person.read(!!peer.reading);
      r.person.sit(store.carOf(id) ? SEAT_HIPS : peer.seat ? (seatOn(plan(), peer.seat)?.hips ?? null) : null);
      r.person.setDoing(whereabouts(peer, store.carOf(id), plan()));
    }
    for (const [id, r] of remotes) {
      const peer = store.peers.get(id);
      if (!peer || !store.onMyFloor(peer) || peer.lite) {
        scene.remove(r.person.root);
        remotes.delete(id);
      }
    }
    renderPeople(voice, editProfile, walkTo);
    parts.talk.refreshShares();
  }
  store.on('peers', syncPeers);
  // Lên hoặc xuống xe: ngồi trong xe hoặc đứng dậy trở lại.
  store.on('cars', syncPeers);

  ctx.ticks.add('others', ({ dt, t, now }) => {
    for (const [id, r] of remotes) {
      const p = store.peers.get(id);
      if (!p) continue;
      // Khi ngồi, họ ở vị trí của ghế; khi ở trong xe, họ di chuyển cùng xe.
      const ride = parts.cars.rideOf(id);
      const sat = ride ?? (p.seat ? seatOn(plan(), p.seat) : undefined);
      const at = sat ?? p;
      r.target.set(at.x, at.y, at.z);
      const pos = r.person.root.position;
      const fromX = pos.x;
      const fromZ = pos.z;
      if (ride) {
        pos.copy(r.target);
        r.person.root.rotation.y = ride.rotY;
      } else {
        pos.lerp(r.target, Math.min(1, dt * 12));
        let diff = at.rotY - r.person.root.rotation.y;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        r.person.root.rotation.y += diff * Math.min(1, dt * 12);
      }
      // Đứng vững nếu đang đứng trên một bề mặt: sàn, bàn, bậc thang, gác lửng.
      const ground = groundAt(player.colliders, p.x, p.z, p.y);
      const airborne = !sat && p.y > ground + 0.05;
      // Hoặc đang bám thang hay cột; khi rời cột đáp xuống đệm, chuông trạm cứu hỏa vang lên.
      const holding = sat || core.upTop || !inOffice() ? null : gripOf(p, office.stack.poles(), ground);
      if (r.grip === 'pole' && !holding && Math.abs(p.y) < 0.2) sound.poleLanding(6, { x: pos.x, y: 0.5, z: pos.z });
      r.grip = holding;
      r.person.setGrip(holding);
      const walking = !sat && p.moving && !airborne;
      r.person.update(dt, t, walking || (holding === 'ladder' && p.moving), airborne && !holding && Math.abs(pos.y - r.target.y) > 0.01);
      // Chu kỳ bước chân của họ giống bạn: một bước mỗi π/11 giây khi đi bộ và mỗi π/14 giây khi chạy.
      if (dt > 0) r.speed += (Math.min(RUN_SPEED * 2, Math.hypot(pos.x - fromX, pos.z - fromZ) / dt) - r.speed) * Math.min(1, dt * 5);
      const running = r.speed > RUN_SPEED;
      const stride = Math.PI / (running ? 14 : 11);
      r.stepT = walking ? r.stepT + dt : 0.2;
      if (r.stepT >= stride) {
        r.stepT -= stride;
        sound.stepAt(pos.x, pos.z, pos.y, running ? 1 : 0);
      }
      r.person.setVoiceLevel(p.voice && !p.muted ? voice.levelOf(id) : 0);
      r.person.emojiLift = r.bubble ? 0.45 : 0;
      if (r.bubble && now > r.bubble.until) {
        r.person.root.remove(r.bubble.sprite);
        disposeSprite(r.bubble.sprite);
        r.bubble = undefined;
      }
      const d = Math.hypot(pos.x - player.pos.x, pos.z - player.pos.z);
      voice.setVolume(id, d < 4 ? 1 : Math.max(0.2, 1 - (d - 4) / 16));
    }
  });
  let speakTick = 0;
  ctx.ticks.add('hud', ({ now }) => {
    if (now - speakTick > 200) {
      speakTick = now;
      // Hoạt động của mọi người thay đổi khi họ đi lại, chứ không chỉ khi họ mở thứ gì đó.
      for (const [id, r] of remotes) {
        const p = store.peers.get(id);
        if (p) r.person.setDoing(whereabouts(p, store.carOf(id), plan()));
      }
      renderPeople(voice, editProfile, walkTo, false);
      updateSpeaking(voice);
      // Không nghe được người ở tầng khác tại đây (kết nối thoại vẫn duy trì để dùng khi gặp nhau).
      for (const p of store.peers.values()) if (p.id !== store.you && !store.onMyFloor(p)) voice.setVolume(p.id, 0);
    }
  });
  ctx.messages.on('chat', (msg) => sayBubble(msg.from, msg.text));
  ctx.messages.on('peer.act', (msg) => {
    const r = remotes.get(msg.id);
    if (msg.drink !== undefined) {
      // Cầm đồ uống từ quầy bar sân thượng trên tay, hoặc đặt xuống.
      const p = store.peers.get(msg.id);
      if (p) {
        if (msg.drink) p.drink = msg.drink;
        else delete p.drink;
      }
      if (msg.drink) r?.person.reach();
      r?.person.holdDrink(msg.drink ? (DRINK_BY_ID.get(msg.drink) ?? null) : null);
      return;
    }
    if (msg.throwing !== undefined) {
      // Tiến đến bảng phi tiêu hoặc làn ném rìu, hoặc rời khỏi đó.
      const p = store.peers.get(msg.id);
      if (p) {
        if (msg.throwing) p.throwing = msg.throwing;
        else delete p.throwing;
      }
      r?.person.setThrowing(msg.throwing);
      return;
    }
    if (msg.golf !== undefined) {
      // Lấy gậy ra tại điểm phát bóng, hoặc cất lại vào túi.
      const p = store.peers.get(msg.id);
      if (p) {
        if (msg.golf) p.golfing = true;
        else delete p.golfing;
      }
      r?.person.setGolf(msg.golf);
      return;
    }
    if (msg.smoke === undefined) {
      r?.person.reach();
      return;
    }
    const p = store.peers.get(msg.id);
    if (p) p.smoking = msg.smoke;
    r?.person.setSmoking(msg.smoke);
  });

  function sayBubble(from: string, text: string) {
    if (from === store.you) return;
    const r = remotes.get(from);
    if (!r) return;
    if (r.bubble) {
      r.person.root.remove(r.bubble.sprite);
      disposeSprite(r.bubble.sprite);
    }
    const sprite = textSprite(`💬 ${clip(text, 60)}`, { bg: '#ffffff', size: 34 });
    sprite.position.y = r.person.bubbleY;
    r.person.root.add(sprite);
    r.bubble = { sprite, until: performance.now() + 6000 };
  }

  return {
    /** Những người khác cùng tầng mà bạn nhìn thấy, theo id người tham gia. */
    remotes,
  };
}
