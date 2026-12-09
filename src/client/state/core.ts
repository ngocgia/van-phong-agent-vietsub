// Các slice của phần lõi: cách các trường riêng của store (xem Store) cập nhật theo thông điệp từ máy chủ. Chúng được
// đăng ký cùng và xen kẽ với các slice tính năng (./slices/index.ts), vì khi nhận `welcome` các topic
// của chúng được phát xen kẽ với các topic của tính năng.

import type { PeerInfo } from '../../shared/protocol';
import { rememberFloor } from './persist';
import type { MsgOf, Slice, Take } from './store';

const peerUpdate: Take<MsgOf<'peer.join' | 'peer.update'>> = (s, m) => {
  s.peers.set(m.peer.id, m.peer);
  return ['peers'];
};

const peersOf = (peers: PeerInfo[]) => new Map(peers.map((p) => [p.id, p]));

/** Bạn và những người trong tòa nhà: họ đang ở đâu và họ đã nói gì trong khung chat. */
export const presence: Slice = {
  on: {
    welcome(s, m) {
      s.you = m.you;
      s.peers = peersOf(m.peers);
      s.ice = m.ice as RTCIceServer[];
      s.chat = m.chat;
      s.invites = m.invites;
      return ['peers', 'chat'];
    },
    'floor.enter'(s, m) {
      s.peers = peersOf(m.peers);
      return ['peers'];
    },
    'peer.join': peerUpdate,
    'peer.update': peerUpdate,
    'peer.move'(s, m) {
      const p = s.peers.get(m.id);
      if (p) Object.assign(p, { x: m.x, y: m.y, z: m.z, rotY: m.rotY, moving: m.moving });
    },
    'peer.leave'(s, m) {
      s.peers.delete(m.id);
      return ['peers'];
    },
    chat(s, m) {
      s.chat.push(m);
      if (s.chat.length > 200) s.chat.shift();
      return ['chat'];
    },
  },
};

/** Tài khoản bạn đang đăng nhập. */
export const me: Slice = {
  on: {
    welcome(s, m) {
      s.me = m.me;
      return ['me'];
    },
    me(s, m) {
      s.me = m.me;
      return ['me'];
    },
  },
};

/** Các tầng của tòa nhà, nơi các tầng mới được clone tới và các kho mã nguồn có thể tạo thành tầng. */
export const building: Slice = {
  on: {
    welcome(s, m) {
      s.floors = m.floors;
      s.projectsDir = m.projectsDir;
      return ['floors', 'projectsDir'];
    },
    floors(s, m) {
      s.floors = m.floors;
      return ['floors'];
    },
    projectsDir(s, m) {
      s.projectsDir = m.state;
      return ['projectsDir'];
    },
    'floor.repos'(s, m) {
      s.repos = { list: m.repos, error: m.error, loading: false, at: Date.now() };
      return ['repos'];
    },
  },
};

/** Tầng bạn đang ở: dự án, các nhân viên và màn hình của họ, các issue, pull request và hàng đợi của tầng đó. */
export const floor: Slice = {
  enter(s, v) {
    s.floor = v.floor;
    rememberFloor(v.floor);
    s.project = v.project;
    s.workers = new Map(v.workers.map((w) => [w.id, w]));
    s.screens.clear(); // các khung hình đầy đủ mới sẽ gửi tới ngay sau đó
    s.issues = v.issues;
    s.pulls = v.pulls;
    s.queue = v.queue;
    return ['floor', 'project', 'workers', 'issues', 'pulls', 'queue'];
  },
  on: {
    'worker.update'(s, m) {
      s.workers.set(m.worker.id, m.worker);
      return ['workers'];
    },
    'worker.remove'(s, m) {
      s.workers.delete(m.workerId);
      s.screens.delete(m.workerId);
      return ['workers'];
    },
    screen(s, m) {
      let sc = s.screens.get(m.workerId);
      if (!sc || m.full || sc.cols !== m.cols || sc.rows !== m.rows) {
        sc = { cols: m.cols, rows: m.rows, lines: [], cursor: m.cursor, version: (sc?.version ?? 0) + 1 };
        s.screens.set(m.workerId, sc);
      }
      for (const [k, v] of Object.entries(m.lines)) sc.lines[Number(k)] = v;
      sc.cursor = m.cursor;
      sc.version++;
      return ['screens'];
    },
    'gh.issues'(s, m) {
      s.issues = m.state;
      return ['issues'];
    },
    'gh.pulls'(s, m) {
      s.pulls = m.state;
      return ['pulls'];
    },
    queue(s, m) {
      s.queue = m.state;
      return ['queue'];
    },
  },
};
