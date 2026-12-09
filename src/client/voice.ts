import type { Net } from './net';
import { store } from './state';

interface Conn {
  pc: RTCPeerConnection;
  polite: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  audio: HTMLAudioElement;
  audioStream?: MediaStream;
  screen?: MediaStream;
  micSender?: RTCRtpSender;
  screenSender?: RTCRtpSender;
  level: number;
  analyser?: AnalyserNode;
}

type Signal = { description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit | null };

/**
 * WebRTC dạng lưới cho thoại + chia sẻ màn hình. Tín hiệu kết nối đi qua WebSocket của văn phòng.
 * Dùng mẫu "perfect negotiation" để hai bên có thể thêm track bất cứ lúc nào.
 */
export class Voice {
  readonly conns = new Map<string, Conn>();
  private mic: MediaStream | null = null;
  private screen: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private localAnalyser: AnalyserNode | null = null;
  private listeners = new Set<() => void>();
  private failListeners = new Set<(peerId: string) => void>();
  /** Đang xin quyền micro, nên lần tham gia thứ hai sẽ chờ lần đầu thay vì hỏi lại. */
  private joining: Promise<string | null> | null = null;
  /** Đang giữ nút nhấn-để-nói: thả ra sẽ tắt tiếng. */
  private talking = false;
  muted = false;
  localLevel = 0;

  constructor(private net: Net) {
    // Đủ thường xuyên để chuyển động miệng khớp với âm tiết.
    setInterval(() => this.sampleLevels(), 40);
  }

  get inVoice() {
    return !!this.mic;
  }

  get sharing() {
    return !!this.screen;
  }

  get localScreen() {
    return this.screen;
  }

  onChange(fn: () => void) {
    this.listeners.add(fn);
  }

  /** Cuộc gọi tới một người dùng không thể kết nối: cả trực tiếp lẫn qua máy chủ chuyển tiếp TURN. */
  onFailed(fn: (peerId: string) => void) {
    this.failListeners.add(fn);
  }

  private changed() {
    this.listeners.forEach((fn) => fn());
    this.net.send({ t: 'voice', voice: this.inVoice, muted: this.muted, sharing: this.sharing });
  }

  /** Các màn hình chia sẻ từ xa đang nhận, lập chỉ mục theo id của người dùng. */
  remoteScreens(): Map<string, MediaStream> {
    const out = new Map<string, MediaStream>();
    for (const [id, c] of this.conns) {
      const peer = store.peers.get(id);
      if (c.screen && peer?.sharing && c.screen.getVideoTracks().some((t) => t.readyState === 'live')) out.set(id, c.screen);
    }
    return out;
  }

  levelOf(peerId: string): number {
    return peerId === store.you ? this.localLevel : (this.conns.get(peerId)?.level ?? 0);
  }

  /** `muted` tham gia ở trạng thái tắt micro, dùng cho chế độ nhấn-để-nói. */
  joinVoice(muted = false): Promise<string | null> {
    if (this.mic) return Promise.resolve(null);
    this.joining ??= this.join(muted).finally(() => (this.joining = null));
    return this.joining;
  }

  private async join(muted: boolean): Promise<string | null> {
    if (!window.isSecureContext) return 'Thoại cần HTTPS (hoặc localhost). Hãy nhờ người vận hành văn phòng bật TLS.';
    try {
      this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (err) {
      return `Không thể sử dụng micro: ${(err as Error).message}`;
    }
    this.muted = muted;
    this.talking = false;
    this.mic.getAudioTracks().forEach((t) => (t.enabled = !muted));
    this.ensureAudioCtx();
    if (this.audioCtx) {
      const src = this.audioCtx.createMediaStreamSource(this.mic);
      this.localAnalyser = this.audioCtx.createAnalyser();
      this.localAnalyser.fftSize = 1024;
      src.connect(this.localAnalyser);
    }
    const track = this.mic.getAudioTracks()[0];
    for (const c of this.conns.values()) c.micSender = c.pc.addTrack(track, this.mic);
    this.changed();
    return null;
  }

  leaveVoice() {
    if (!this.mic) return;
    for (const c of this.conns.values()) {
      if (c.micSender) {
        try {
          c.pc.removeTrack(c.micSender);
        } catch {
          // kết nối đã đóng
        }
        c.micSender = undefined;
      }
    }
    this.mic.getTracks().forEach((t) => t.stop());
    this.mic = null;
    this.localAnalyser = null;
    this.localLevel = 0;
    this.talking = false;
    this.changed();
  }

  toggleMute() {
    this.setMuted(!this.muted);
  }

  setMuted(muted: boolean) {
    if (!this.mic) return;
    this.talking = false;
    if (muted === this.muted) return;
    this.muted = muted;
    this.mic.getAudioTracks().forEach((t) => (t.enabled = !muted));
    this.changed();
  }

  /** Nhấn-để-nói: bật micro khi đang giữ phím, và tắt tiếng ngay khi thả ra (xem stopTalking). */
  startTalking() {
    if (!this.mic || this.talking) return;
    this.setMuted(false);
    this.talking = true;
  }

  stopTalking() {
    if (this.talking) this.setMuted(true);
  }

  async startShare(): Promise<string | null> {
    if (this.screen) return null;
    if (!window.isSecureContext || !navigator.mediaDevices?.getDisplayMedia) return 'Chia sẻ màn hình cần HTTPS (hoặc localhost).';
    try {
      this.screen = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 15 }, audio: false });
    } catch (err) {
      return (err as Error).name === 'NotAllowedError' ? null : `Không thể chia sẻ: ${(err as Error).message}`;
    }
    const track = this.screen.getVideoTracks()[0];
    track.contentHint = 'detail';
    track.addEventListener('ended', () => this.stopShare());
    for (const c of this.conns.values()) c.screenSender = c.pc.addTrack(track, this.screen);
    this.changed();
    return null;
  }

  stopShare() {
    if (!this.screen) return;
    for (const c of this.conns.values()) {
      if (c.screenSender) {
        try {
          c.pc.removeTrack(c.screenSender);
        } catch {
          // đã đóng
        }
        c.screenSender = undefined;
      }
    }
    this.screen.getTracks().forEach((t) => t.stop());
    this.screen = null;
    this.changed();
  }

  /** Được gọi mỗi khi danh sách người kết nối thay đổi. */
  syncPeers() {
    // Không ai ở chế độ xem 2D dùng thoại (xem PeerInfo.lite), nên không có gì để kết nối.
    for (const [id, p] of store.peers) if (id !== store.you && !p.lite && !this.conns.has(id)) this.connect(id);
    for (const id of [...this.conns.keys()]) if (!store.peers.has(id) || store.peers.get(id)!.lite) this.drop(id);
  }

  reset() {
    for (const id of [...this.conns.keys()]) this.drop(id);
  }

  /** Thoại theo khoảng cách: to hơn khi ở gần, không bao giờ tắt hẳn. */
  setVolume(peerId: string, volume: number) {
    const c = this.conns.get(peerId);
    if (c) c.audio.volume = Math.max(0, Math.min(1, volume));
  }

  async handleSignal(from: string, data: Signal) {
    const c = this.conns.get(from) ?? this.connect(from);
    const { pc } = c;
    try {
      if (data.description) {
        const collision = data.description.type === 'offer' && (c.makingOffer || pc.signalingState !== 'stable');
        c.ignoreOffer = !c.polite && collision;
        if (c.ignoreOffer) return;
        await pc.setRemoteDescription(data.description);
        if (data.description.type === 'offer') {
          await pc.setLocalDescription();
          this.signal(from, { description: pc.localDescription!.toJSON() });
        }
      } else if (data.candidate !== undefined) {
        try {
          await pc.addIceCandidate(data.candidate ?? undefined);
        } catch (err) {
          if (!c.ignoreOffer) throw err;
        }
      }
    } catch (err) {
      console.warn('rtc signal failed', err);
    }
  }

  private signal(to: string, data: Signal) {
    this.net.send({ t: 'rtc', to, data });
  }

  private ensureAudioCtx() {
    if (!this.audioCtx) {
      try {
        this.audioCtx = new AudioContext();
      } catch {
        this.audioCtx = null;
      }
    }
    void this.audioCtx?.resume();
  }

  private connect(id: string): Conn {
    const pc = new RTCPeerConnection({ iceServers: store.ice });
    const audio = new Audio();
    audio.autoplay = true;
    const c: Conn = { pc, polite: store.you < id, makingOffer: false, ignoreOffer: false, audio, level: 0 };
    this.conns.set(id, c);

    pc.onnegotiationneeded = async () => {
      try {
        c.makingOffer = true;
        await pc.setLocalDescription();
        this.signal(id, { description: pc.localDescription!.toJSON() });
      } catch (err) {
        console.warn('rtc negotiation failed', err);
      } finally {
        c.makingOffer = false;
      }
    };
    pc.onicecandidate = ({ candidate }) => this.signal(id, { candidate: candidate ? candidate.toJSON() : null });
    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'failed') pc.restartIce();
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') this.failListeners.forEach((fn) => fn(id));
    };
    pc.ontrack = ({ track, streams }) => {
      const stream = streams[0] ?? new MediaStream([track]);
      if (track.kind === 'audio') {
        c.audioStream = stream;
        audio.srcObject = stream;
        void audio.play().catch(() => {
          // Tự động phát bị chặn cho đến khi người dùng tương tác; thử lại ở lần nhấp chuột tiếp theo.
          window.addEventListener('pointerdown', () => void audio.play().catch(() => {}), { once: true });
        });
        this.ensureAudioCtx();
        if (this.audioCtx) {
          try {
            const src = this.audioCtx.createMediaStreamSource(stream);
            c.analyser = this.audioCtx.createAnalyser();
            c.analyser.fftSize = 1024;
            src.connect(c.analyser);
          } catch {
            // bộ phân tích âm thanh là tùy chọn
          }
        }
      } else {
        c.screen = stream;
        track.addEventListener('unmute', () => this.listeners.forEach((fn) => fn()));
        track.addEventListener('ended', () => this.listeners.forEach((fn) => fn()));
      }
      this.listeners.forEach((fn) => fn());
    };

    // Chia sẻ bất cứ luồng nào chúng ta đang gửi sẵn.
    if (this.mic) c.micSender = pc.addTrack(this.mic.getAudioTracks()[0], this.mic);
    if (this.screen) c.screenSender = pc.addTrack(this.screen.getVideoTracks()[0], this.screen);
    return c;
  }

  private drop(id: string) {
    const c = this.conns.get(id);
    if (!c) return;
    c.pc.close();
    c.audio.srcObject = null;
    this.conns.delete(id);
    this.listeners.forEach((fn) => fn());
  }

  private readonly levelBuf = new Uint8Array(1024);

  private sampleLevels() {
    const buf = this.levelBuf;
    const rms = (a: AnalyserNode) => {
      a.getByteTimeDomainData(buf);
      let s = 0;
      for (const v of buf) s += ((v - 128) / 128) ** 2;
      return Math.sqrt(s / buf.length);
    };
    this.localLevel = this.localAnalyser && !this.muted ? rms(this.localAnalyser) : 0;
    for (const c of this.conns.values()) c.level = c.analyser ? rms(c.analyser) : 0;
  }
}
