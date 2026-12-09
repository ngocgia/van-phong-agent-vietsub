import * as THREE from 'three';

/**
 * Thế giới trông ra sao sau vài ly ở quầy bar sân thượng (xem booze.ts). Khi bạn say,
 * khung hình được vẽ vào kết cấu trước, rồi lên màn hình qua bộ đổ bóng tạo ảnh kép (hai
 * ảnh trôi xa rồi lại gần nhau), làm nhòe, uốn lượn như dưới nước, khiến màu sắc loang
 * tách ra ở viền và làm tối xung quanh. Khi tỉnh, mọi thứ được vẽ thẳng lên màn hình như
 * bình thường, không tốn thêm tài nguyên.
 */

const FRAGMENT = /* glsl */ `
uniform sampler2D map;
uniform float amount;
uniform float time;
uniform float motion;
uniform vec2 texel;
varying vec2 vUv;

vec3 tap( vec2 uv ) {
  return texture2D( map, clamp( uv, vec2( 0.001 ), vec2( 0.999 ) ) ).rgb;
}

// Làm nhòe nhẹ: lấy mẫu ở giữa và bốn điểm xung quanh.
vec3 smear( vec2 uv, vec2 r ) {
  return tap( uv ) * 0.4 + ( tap( uv + vec2( r.x, 0.0 ) ) + tap( uv - vec2( r.x, 0.0 ) ) + tap( uv + vec2( 0.0, r.y ) ) + tap( uv - vec2( 0.0, r.y ) ) ) * 0.15;
}

void main() {
  float a = clamp( amount, 0.0, 1.6 );
  float k = min( a, 1.0 );
  float t = time * motion;
  vec2 c = vUv - 0.5;
  // Căn phòng phồng lên xẹp xuống, gợn sóng như ở dưới nước.
  vec2 uv = 0.5 + c * ( 1.0 - 0.03 * a * ( 0.5 + 0.5 * sin( t * 0.8 ) ) );
  uv += vec2( sin( uv.y * 7.0 + t * 1.4 ), cos( uv.x * 6.0 + t * 1.1 ) ) * 0.005 * a;
  // Mọi thứ đều thành ảnh kép.
  vec2 off = vec2( sin( t * 0.7 + 1.0 ), 0.45 * cos( t * 0.53 ) ) * ( 0.008 + 0.014 * a ) * k;
  vec2 r = texel * ( 1.0 + 3.5 * a );
  vec3 col = mix( smear( uv, r ), smear( uv + off, r ), 0.45 * k );
  // Màu sắc loang tách ra về phía viền.
  float edge = dot( c, c );
  vec2 ca = c * 0.02 * a * ( 0.25 + edge * 2.5 );
  col.r = mix( col.r, tap( uv + ca ).r, 0.6 * k );
  col.b = mix( col.b, tap( uv - ca ).b, 0.6 * k );
  // Tông ấm, hơi quá bão hòa và tối quanh viền.
  float lum = dot( col, vec3( 0.299, 0.587, 0.114 ) );
  col = max( mix( vec3( lum ), col, 1.0 + 0.4 * k ), 0.0 );
  col *= mix( vec3( 1.0 ), vec3( 1.08, 0.98, 0.9 ), k );
  col *= 1.0 - smoothstep( 0.12, 0.62, edge ) * 0.6 * k;
  gl_FragColor = vec4( col, 1.0 );
  #include <colorspace_fragment>
}
`;

export class DrunkVision {
  private target: THREE.WebGLRenderTarget | null = null;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly mat: THREE.ShaderMaterial;
  private readonly warmMap = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  private readonly size = new THREE.Vector2();
  private prepared = false;

  constructor(private renderer: THREE.WebGLRenderer) {
    this.warmMap.colorSpace = THREE.SRGBColorSpace;
    this.warmMap.needsUpdate = true;
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        map: { value: null },
        amount: { value: 0 },
        time: { value: 0 },
        motion: { value: 1 },
        texel: { value: new THREE.Vector2() },
      },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
      fragmentShader: FRAGMENT,
      depthTest: false,
      depthWrite: false,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    quad.frustumCulled = false;
    this.scene.add(quad);
  }

  /** Cấp phát đích kết xuất và biên dịch bộ đổ bóng trước khi khung hình say đầu tiên cần đến. */
  prepare() {
    const target = this.ensureTarget();
    if (this.prepared) return;
    const previous = this.renderer.getRenderTarget();
    const u = this.mat.uniforms;
    u.map.value = this.warmMap;
    u.amount.value = 0;
    u.time.value = 0;
    u.motion.value = 0;
    u.texel.value.set(1 / target.width, 1 / target.height);
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(previous);
    this.prepared = true;
  }

  private ensureTarget(): THREE.WebGLRenderTarget {
    // Tối đa 1.5 điểm ảnh cho mỗi điểm ảnh CSS: dù sao toàn bộ cũng sẽ bị làm nhòe.
    const css = this.renderer.getSize(this.size);
    const scale = Math.min(this.renderer.getPixelRatio(), 1.5);
    const w = Math.max(1, Math.round(css.x * scale));
    const h = Math.max(1, Math.round(css.y * scale));
    if (!this.target || this.target.width !== w || this.target.height !== h) {
      this.target?.dispose();
      // Đích sRGB tránh phân dải ở vùng tối với 8 bit; lấy mẫu đa điểm như màn hình.
      this.target = new THREE.WebGLRenderTarget(w, h, { samples: 4, colorSpace: THREE.SRGBColorSpace });
      this.prepared = false;
    }
    return this.target;
  }

  /** Đưa phần vẽ tiếp theo vào kết cấu thay vì lên màn hình. */
  begin() {
    const target = this.ensureTarget();
    this.renderer.setRenderTarget(target);
  }

  /** Đưa khung hình lên màn hình với độ say `amount` (xem Booze.amount); `motion` false giữ ảnh đứng yên. */
  end(amount: number, time: number, motion: boolean) {
    const target = this.target!;
    this.renderer.setRenderTarget(null);
    const u = this.mat.uniforms;
    u.map.value = target.texture;
    u.amount.value = amount;
    u.time.value = time;
    u.motion.value = motion ? 1 : 0;
    u.texel.value.set(1 / target.width, 1 / target.height);
    this.renderer.render(this.scene, this.camera);
  }

  /** Giải phóng kết cấu khi bạn đã tỉnh rượu. */
  release() {
    this.target?.dispose();
    this.target = null;
    this.prepared = false;
  }
}
