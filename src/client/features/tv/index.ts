/**
 * TV văn phòng: hiển thị màn hình ai đó trên tầng đang chia sẻ, hoặc thẻ chờ khi không có ai chia sẻ. Nội dung
 * được chia sẻ và việc xem toàn màn hình do features/voice phụ trách.
 */
import * as THREE from 'three';
import type { Ctx } from '../../core/context';
import { hintTitle, key, onE } from '../../core/hint';

// Các loại đối tượng có thể tương tác được định nghĩa ở đây (xem InteractKinds trong world/types.ts).
declare module '../../world/types' {
  interface InteractKinds {
    tv: true;
  }
}

export interface TvDeps {
  /** Các màn hình được chia sẻ trên tầng này, theo người chia sẻ (xem features/voice). */
  shares(): [string, MediaStream][];
  /** Xem nội dung trên TV ở chế độ toàn màn hình, hoặc chia sẻ màn hình của bạn khi chưa có ai chia sẻ (xem features/voice). */
  watch(): void;
}

export function installTv(ctx: Ctx, deps: TvDeps) {
  // Ti vi
  const tvVideo = document.createElement('video');
  tvVideo.muted = true;
  tvVideo.playsInline = true;
  tvVideo.autoplay = true;
  const tvTexture = new THREE.VideoTexture(tvVideo);
  tvTexture.colorSpace = THREE.SRGBColorSpace;
  const tvIdle = (() => {
    const c = document.createElement('canvas');
    c.width = 1280;
    c.height = 720;
    const g = c.getContext('2d')!;
    const grad = g.createLinearGradient(0, 0, 1280, 720);
    grad.addColorStop(0, '#3a0ca3');
    grad.addColorStop(1, '#4cc9f0');
    g.fillStyle = grad;
    g.fillRect(0, 0, 1280, 720);
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.font = '900 88px Nunito, ui-rounded, system-ui, sans-serif';
    g.fillText('📺 TV văn phòng', 640, 330);
    g.font = '700 44px Nunito, ui-rounded, system-ui, sans-serif';
    g.fillText('Nhấp “Chia sẻ màn hình” để hiển thị nội dung ở đây', 640, 420);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const tvMat = ctx.office.tvScreen.material as THREE.MeshBasicMaterial;
  tvMat.color.set('#ffffff');
  tvMat.map = tvIdle;
  tvMat.toneMapped = false;
  ctx.interactions.define('tv', {
    reach: 10,
    hint: () => {
      const any = deps.shares().length > 0;
      return { k: String(any), parts: [hintTitle('📺 TV văn phòng'), key('E', any ? 'Xem toàn màn hình' : 'Chia sẻ màn hình của bạn')] };
    },
    use: onE(() => deps.watch()),
  });

  let tvStream: MediaStream | null = null;
  /** Hiển thị `stream` trên TV, hoặc thẻ chờ khi không có luồng nào. */
  function show(stream: MediaStream | null) {
    if (stream !== tvStream) {
      tvStream = stream;
      tvVideo.srcObject = stream;
      if (stream) void tvVideo.play().catch(() => {});
      tvMat.map = stream ? tvTexture : tvIdle;
      tvMat.needsUpdate = true;
    }
  }

  return { show };
}
