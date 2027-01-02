/* ───────────── 改裝所 ─────────────
   選單 →「改裝所」。機甲站在維修架上，選一片漆，一圈燈管從頭掃到腳，掃過的地方換上新漆。拖曳轉、點部位看細節、切換試光，出擊就回到遊戲。
   開著時主迴圈整個讓給這裡（loop.ts），遊戲停著；機體用遊戲裡同一份網格，造型改了這裡自動跟著變。
   畫法在 src/tsl/craft/dock.ts，房間在 dock-room.ts，塗裝在 data/paints.ts。選好當下就穿上並存檔。 */
import * as THREE from './three';
import { PAINTS, type Rgb } from '../data/paints';
import { createDeckShade, createDockFinal, createDockMat, createPuffMat } from '../tsl/craft/dock';
import { createShipShadowMat } from '../tsl/craft/ship';
import { CALM, PI, V3, clamp, lerp, sstep } from './core';
import { K, LAMPS, RING, chips as chipGeo, room } from './dock-room';
import { hud } from './hud';
import { mecha } from './mecha';
import { fill, paint } from './paint';
import { U } from './planet';
import { RACK, rack } from './rack';
import { blit, cook, post, renderer } from './render';
import { frames } from './frames';
import { ship } from './ship';
import { gate, line } from './line';
import { sfx } from './sound';
import { game } from './state';
import { store } from './store';

const { min, max, sin, cos, abs, exp, hypot, round, sqrt } = Math;
type M4 = THREE.Matrix4;
type V = THREE.Vector3;
const M4 = THREE.Matrix4,
  v3 = (x = 0, y = 0, z = 0) => new V3(x, y, z) as V,
  four = (n = 4) => Array.from({ length: n }, () => new THREE.Vector4()),
  rnd = (a = 1, b = 0) => b + Math.random() * (a - b),
  /** 每秒靠近多少：和幀率無關 */
  ease = (dt: number, k: number) => 1 - exp(-dt * k);

/* ── 試光 ── room 廠房燈、d/c 主光方向與顏色、sky/gnd 環境、wc 螢幕反光、v 螢幕畫面 */
interface Env {
  room: number;
  d: Rgb;
  c: Rgb;
  sky: Rgb;
  gnd: Rgb;
  wc: Rgb;
}
const ENV: (Env & { name: string; v: number })[] = [
  {
    name: '廠房',
    room: 1,
    d: [-0.42, 0.78, 0.62],
    c: [2, 2.1, 2.25],
    sky: [0, 0, 0],
    gnd: [0, 0, 0],
    wc: [0.02, 0.035, 0.055],
    v: 0,
  },
  {
    name: '太空逆光',
    room: 0.07,
    d: [-0.72, 0.4, -0.56],
    c: [10, 10.6, 12],
    sky: [0.03, 0.05, 0.09],
    gnd: [0.006, 0.012, 0.03],
    wc: [0.06, 0.16, 0.42],
    v: 1,
  },
  {
    name: '熔岩紅光',
    room: 0.05,
    d: [0.55, -0.16, -0.62],
    c: [8.5, 1.9, 0.22],
    sky: [0.035, 0.012, 0.008],
    gnd: [1.15, 0.21, 0.025],
    wc: [0.85, 0.18, 0.03],
    v: 2,
  },
  {
    name: '冰星冷光',
    room: 0.1,
    d: [0.72, 0.52, 0.3],
    c: [2.6, 3.7, 4.9],
    sky: [0.1, 0.2, 0.34],
    gnd: [0.2, 0.34, 0.48],
    wc: [0.28, 0.46, 0.62],
    v: 3,
  },
];
/* ── 看細節 ── 骨頭編號、骨頭座標裡的位置、看過去的角度、多大範圍入鏡（公尺）、主要是哪種漆 */
interface Part {
  b: number;
  at: Rgb;
  yaw: number;
  r: number;
  n: string;
  role: 0 | 1 | 2;
  bones?: number[];
}
const PART: Part[] = [
  { b: 10, at: [0, 0.018, -0.012], yaw: 0.35, r: 4.6, n: '頭部', role: 0 },
  { b: 9, at: [0, 0.045, -0.03], yaw: -0.28, r: 7, n: '胸甲', role: 0 },
  { b: 27, at: [0.012, 0.006, -0.01], yaw: -0.75, r: 5, n: '右肩甲', role: 0 },
  { b: 26, at: [-0.012, 0.006, -0.01], yaw: 0.75, r: 5, n: '左肩甲', role: 0 },
  { b: 14, at: [0.006, -0.026, -0.006], yaw: -0.95, r: 5.4, n: '右前臂', role: 1 },
  { b: 13, at: [-0.006, -0.026, -0.006], yaw: 0.95, r: 5.4, n: '左前臂', role: 1 },
  { b: 8, at: [0, -0.006, -0.018], yaw: 0.3, r: 6.4, n: '腰與裙甲', role: 0, bones: [8, 25, 32, 33, 34, 35, 36, 37] },
  { b: 18, at: [0.004, -0.03, -0.018], yaw: -0.5, r: 7, n: '右小腿', role: 0 },
  { b: 17, at: [-0.004, -0.03, -0.018], yaw: 0.5, r: 7, n: '左小腿', role: 0 },
  { b: 16, at: [0.004, -0.03, -0.016], yaw: -0.45, r: 6.6, n: '右大腿', role: 0 },
  { b: 15, at: [-0.004, -0.03, -0.016], yaw: 0.45, r: 6.6, n: '左大腿', role: 0 },
  { b: 31, at: [0, -0.016, -0.016], yaw: -0.6, r: 5, n: '右腳', role: 0, bones: [31, 39] },
  { b: 30, at: [0, -0.016, -0.016], yaw: 0.6, r: 5, n: '左腳', role: 0, bones: [30, 38] },
];

/* ── 聲音 ── 單發的用遊戲裡的錄音，嗡嗡聲與噴氣聲當場合成。
   遊戲暫停時它的聲音引擎是停的，所以這裡自己開一個，關門就停掉 */
const snd = {
  c: null as AudioContext | null,
  out: null as any,
  noise: null as any,
  hum: null as any,
  spray: null as any,
  wake() {
    if (this.c) return gate(this.c, this.out, true);
    try {
      const c = (this.c = line.open()),
        out = (this.out = c.createGain());
      out.connect(c.destination);
      const N = (this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)),
        d = N.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.set(this.loop(260, 0.6), 0.035, 2);
      this.spray = this.loop(5200, 0.9);
      this.hum = c.createGain();
      this.hum.gain.value = 0;
      this.hum.connect(out);
      for (const [f, g] of [
        [58, 0.5],
        [116.6, 0.22],
        [233, 0.07],
      ]) {
        const o = c.createOscillator(),
          a = c.createGain();
        o.type = 'triangle';
        o.frequency.value = f;
        a.gain.value = g;
        o.connect(a).connect(this.hum);
        o.start();
      }
    } catch {
      this.c = null;
    }
  },
  loop(f: number, q: number) {
    const c = this.c!,
      s = c.createBufferSource(),
      b = c.createBiquadFilter(),
      a = c.createGain();
    s.buffer = this.noise;
    s.loop = true;
    b.type = 'bandpass';
    b.frequency.value = f;
    b.Q.value = q;
    a.gain.value = 0;
    s.connect(b).connect(a).connect(this.out);
    s.start();
    return a;
  },
  set(n: any, v: number, t = 0.15) {
    if (this.c && n) n.gain.setTargetAtTime(v, this.c.currentTime, t);
  },
  play(name: string, g = 0.6, r = 1) {
    const b = sfx.buffers[name] as any;
    if (!this.c || !(b instanceof AudioBuffer)) return;
    const s = this.c.createBufferSource(),
      a = this.c.createGain();
    s.buffer = b;
    s.playbackRate.value = r;
    a.gain.value = g;
    s.connect(a).connect(this.out);
    s.start();
  },
  hiss(g = 0.3, t = 0.8) {
    const c = this.c;
    if (!c) return;
    const s = c.createBufferSource(),
      b = c.createBiquadFilter(),
      a = c.createGain(),
      n = c.currentTime;
    s.buffer = this.noise;
    b.type = 'highpass';
    b.frequency.value = 2400;
    a.gain.setValueAtTime(g, n);
    a.gain.exponentialRampToValueAtTime(0.001, n + t);
    s.connect(b).connect(a).connect(this.out);
    s.start(n, Math.random());
    s.stop(n + t);
  },
  rest() {
    this.set(this.hum, 0);
    this.set(this.spray, 0);
    if (this.c?.state === 'running') gate(this.c, this.out, false);
  },
};
document.addEventListener('visibilitychange', () => (document.hidden ? snd.rest() : dock.on && snd.wake()));

/* ── 共用的輸入 ── */
const u = <T>(value: T) => ({ value });
const bones = Array.from({ length: 46 }, () => new M4()),
  rigB = Array.from({ length: 46 }, () => new M4());
const RTO = { type: THREE.HalfFloatType };
const SHN = 1024,
  shRT = new THREE.RenderTarget(SHN, SHN, { ...RTO, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }),
  rtMir = new THREE.RenderTarget(4, 4, { ...RTO, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }),
  rtMain = new THREE.RenderTarget(4, 4, { ...RTO, samples: 4 });
const G = {
  uTime: u(0),
  uOn: u(0),
  uRoom: u(1),
  uScanY: u(-9),
  uScan: u(0),
  uWall: u(1),
  uSceneA: u(0),
  uSceneB: u(0),
  uSceneK: u(0),
  uKeyD: u(v3(0, 1, 0)),
  uKeyC: u(v3()),
  uSkyC: u(v3()),
  uGndC: u(v3()),
  uWallC: u(v3()),
  tN: U.tN,
  tSh: u(shRT.texture),
  uShW: u(new M4()),
  uE0: u(v3()),
  uE1: u(v3()),
  uC0: u(four()),
  uP0: u(four()),
  uC1: u(four()),
  uP1: u(four()),
  uEye: u(0.2),
  uEm: u(0.5),
  uWet: u(0),
};
const N = PAINTS.length;
/** 漆片有自己的燈：不管試光切到哪，片子的顏色都看得清楚 */
const GC = {
  ...G,
  uOn: u(1),
  uRoom: u(1),
  uScan: u(0),
  uWall: u(1),
  uKeyD: u(v3(-0.35, 0.6, 0.75).normalize()),
  uKeyC: u(v3(1.8, 1.9, 2)),
  uSkyC: u(v3()),
  uGndC: u(v3()),
  uWallC: u(v3()),
  uC1: u(four(N * 4)),
  uP1: u(four(N * 4)),
  uChM: u(Array.from({ length: N }, () => new M4())),
  uChR: u(four(N)),
};
PAINTS.forEach((p, i) => fill(p, GC.uC1.value.slice(i * 4), GC.uP1.value.slice(i * 4)));
const DK = { uTall: u(1), uDeck: u(1) },
  FN = {
    t: u(rtMain.texture),
    b: post.mips.length ? u(post.mips[0].texture) : u(null),
    uFlash: u(0),
    uDim: u(0),
    uAsp: u(1),
    uTime: G.uTime,
  };
const cam = new THREE.PerspectiveCamera(38, 1, 0.5, 1200),
  flat = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1),
  mechM = new M4(),
  shM = u(new M4());

/* ── 粒子 ── 噴漆的霧、蒸氣、尾焰 */
const PN = 900,
  ps = {
    v: new Float32Array(PN * 3),
    k: new Float32Array(PN * 4),
    l: new Float32Array(PN),
    L: new Float32Array(PN),
    z: new Float32Array(PN),
    g: new Float32Array(PN),
    i: 0,
    live: 0,
  };
const pg = new THREE.InstancedBufferGeometry(),
  aP = new THREE.InstancedBufferAttribute(new Float32Array(PN * 4), 4),
  aC = new THREE.InstancedBufferAttribute(new Float32Array(PN * 4), 4);
pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
pg.setIndex([0, 1, 2, 0, 2, 3]);
pg.setAttribute('aP', aP.setUsage(THREE.DynamicDrawUsage));
pg.setAttribute('aC', aC.setUsage(THREE.DynamicDrawUsage));
pg.instanceCount = PN;
function puff(p: number[], v: number[], life: number, size: number, grow: number, c: number[]) {
  const i = (ps.i = (ps.i + 1) % PN);
  (aP.array as Float32Array).set(p, i * 4);
  ps.v.set(v, i * 3);
  ps.l[i] = ps.L[i] = life;
  ps.z[i] = size;
  ps.g[i] = grow;
  ps.k.set(c, i * 4);
}
function puffs(dt: number) {
  const P = aP.array as Float32Array,
    C = aC.array as Float32Array,
    d = exp(-dt * 2.2);
  let live = 0;
  for (let i = 0; i < PN; i++) {
    const a = i * 4;
    if (ps.l[i] <= 0) {
      P[a + 3] = C[a + 3] = 0;
      continue;
    }
    live++;
    ps.l[i] -= dt;
    const t = clamp(1 - ps.l[i] / ps.L[i], 0, 1);
    for (let k = 0; k < 3; k++) {
      P[a + k] += ps.v[i * 3 + k] * dt;
      ps.v[i * 3 + k] *= d;
      C[a + k] = ps.k[a + k];
    }
    P[a + 3] = ps.z[i] + ps.g[i] * sqrt(t);
    C[a + 3] = ps.k[a + 3] * min(1, t * 9) * (1 - t) * (1 - t);
  }
  if (live || ps.live) aP.needsUpdate = aC.needsUpdate = true;
  ps.live = live;
  haze.visible = live > 0;
}
function steam(n: number, [x, y, z]: number[], v: number[], s = 1) {
  if (CALM) return;
  const k = 0.1 + G.uRoom.value * 0.34;
  while (n--)
    puff(
      [x + rnd(0.3, -0.3), y + rnd(0.3, -0.3), z + rnd(0.3, -0.3)],
      v.map(a => a * rnd(1.3, 0.4) + rnd(1, -1)),
      rnd(2.2, 1),
      0.5 * s,
      rnd(4, 2) * s,
      [k * 0.8, k * 0.92, k, rnd(0.3, 0.12)],
    );
}

/* ── 場景 ── 全部零件的座標都已經算好，引擎不必再算一次 */
const scn = (...m: THREE.Mesh[]) => {
  const s = new THREE.Scene();
  for (const x of m) {
    x.frustumCulled = false;
    x.matrixAutoUpdate = false;
    x.matrixWorldAutoUpdate = false;
    s.add(x);
  }
  s.matrixWorldAutoUpdate = false;
  return s;
};
const haze = new THREE.Mesh(pg, createPuffMat());
const quadGeo = new THREE.PlaneGeometry(2, 2);
let S: {
  main: THREE.Scene;
  mir: THREE.Scene;
  sh: THREE.Scene;
  final: any;
  mech: THREE.Mesh[];
  chips: THREE.Mesh;
} | null = null;
function build() {
  const geo = frames.base,
    R = room(),
    warm = LAMPS as number[][],
    GR = { ...G, uB: u(rigB) },
    GM = { ...G, uB: u(bones) };
  const mk = (g: THREE.BufferGeometry, m: any, order = 0) => {
    const o = new THREE.Mesh(g, m);
    o.renderOrder = order;
    return o;
  };
  const mech = [mk(geo, createDockMat(GM, 'mech', { warm })), mk(geo, createDockMat(GM, 'mech', { warm, mir: true }))],
    bay = [
      mk(R, createDockMat(GR, 'room', { warm, floor: rtMir.texture })),
      mk(R, createDockMat(GR, 'room', { warm, mir: true })),
    ];
  for (const b of bay) b.matrixWorld.makeScale(K, K, K);
  const shade = mk(quadGeo, createDeckShade(DK), 2),
    chips = mk(chipGeo(N), createDockMat(GC, 'chip', { warm }), 3);
  haze.renderOrder = 1;
  S = {
    main: scn(mech[0], bay[0], haze, shade, chips),
    mir: scn(mech[1], bay[1]),
    sh: scn(mk(geo, createShipShadowMat({ uB: GM.uB, uShM: shM }))),
    final: createDockFinal(FN),
    mech,
    chips,
  };
}

/* ── 骨架 ── 關節照遊戲裡的機甲複製一份，姿勢另外擺（站、低頭、蹲、飛），不會動到遊戲裡的 */
const J: Record<string, THREE.Group> = {};
let at: { j?: THREE.Object3D; m?: M4; dad?: number; hide?: boolean }[] = [],
  plates: number[] = [];
function skeleton() {
  const src = mecha.J as Record<string, THREE.Object3D>,
    name = new Map(Object.entries(src).map(([k, o]) => [o, k]));
  for (const k in src) {
    const o = (J[k] ||= new THREE.Group());
    o.position.copy(src[k].position);
    o.rotation.order = src[k].rotation.order;
    o.rotation.set(0, 0, 0);
  }
  for (const k in src) {
    const dad = name.get(src[k].parent!);
    if (dad) J[dad].add(J[k]);
  }
  const arm = RACK as any;
  at = bones.map((_, i) => {
    const dad = mecha.PA[i];
    if (dad != null) return { dad };
    if (i === 0) {
      const o = mecha.B[0] as THREE.Object3D;
      o.updateWorldMatrix(true, false);
      return { j: J.chest, m: new M4().copy(src.chest.matrixWorld).invert().multiply(o.matrixWorld) };
    }
    if (i > 7) return { j: J[name.get(mecha.B[i])!], hide: i === 19 }; // 19 號是光刃，收著
    // 1–7 號是武器零件，掛在收起來的位置。彈艙收在頭的兩旁時會遮住輪廓，就先卸下
    const pod = i === 4 || i === 5,
      [f, p, r, s] = (pod ? arm.laser : arm.missile).p[i],
      m = new M4().compose(
        v3(...(p as Rgb)),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(...(r as Rgb))),
        v3(s, s, s),
      ),
      c = (rack.C as any)[i] as Rgb;
    return {
      j: f === 'P' ? J.pel : J.chest,
      m: m.multiply(new M4().makeTranslation(-c[0], -c[1], -c[2])),
      hide: pod && p[1] > 0.1,
    };
  });
  // 一個部位有幾片板件：同一片的頂點連在一起，材質編號與深淺都一樣
  const A = frames.base.attributes,
    B = A.aB,
    M = A.aM;
  plates = Array(46).fill(0);
  for (let i = 0; i < ship.span[1][1]; i++)
    if (!i || M.getX(i) !== M.getX(i - 1) || B.getX(i) !== B.getX(i - 1)) plates[B.getX(i)]++;
}
/** c 蹲多低 h 低頭 f 飛行，都是 0–1 */
function pose(t: number, c: number, h: number, f: number) {
  const br = sin(t * 1.2),
    th = abs(J.shL.position.y),
    sh = abs(J.anL.position.y),
    ax = 0.05 + c * 0.78 - f * 0.22,
    kn = -Math.asin(clamp((th * sin(ax)) / sh, -0.98, 0.98)) - ax - f * 0.4,
    az = 0.085 + c * 0.05,
    a0 = 0.05 + c * 0.78;
  // 腳底永遠貼在台上：髖關節的高度由兩段腿的長度與角度推出來
  J.root.position.y = (th * cos(a0) + sh * cos(Math.asin(clamp((th * sin(a0)) / sh, -0.98, 0.98)))) * cos(az) + 0.0375;
  J.root.rotation.set(-f * 1.25, 0, 0);
  J.waist.rotation.set(-c * 0.3 + br * 0.004, 0, 0);
  J.chest.rotation.set(-0.03 - c * 0.22 + br * 0.007, 0, 0);
  J.head.rotation.set(-h * 0.3 + c * 0.42 + f * 0.95 + br * 0.006, 0, 0);
  for (const [k, d] of [
    ['L', -1],
    ['R', 1],
  ] as [string, number][]) {
    J['up' + k].rotation.set(-0.02 - c * 0.55 - f * 0.35, 0, d * (0.2 + br * 0.006 + c * 0.16 + f * 0.05));
    J['fo' + k].rotation.set(0.2 + c * 0.35, 0, 0);
    J['pa' + k].rotation.set(0, 0, d * (0.06 + c * 0.05));
    J['th' + k].rotation.set(ax, -d * 0.1, d * az);
    J['sh' + k].rotation.set(kn, 0, 0);
    J['an' + k].rotation.set(-(ax + kn) * (1 - f) - f * 0.7, 0, -d * az);
    J['to' + k].rotation.x = -f * 0.3;
    J['kf' + k].rotation.x = max(0, (ax - 0.12) * 0.82);
    J['ks' + k].rotation.set(ax * 0.3, 0, d * 0.03);
    J['fi' + k].rotation.x = 0.28;
    J['ti' + k].rotation.x = 0.36;
    J['tu' + k].rotation.x = 0.2;
  }
  J.root.updateMatrixWorld(true);
  at.forEach((a, i) => {
    if (!a.j) return;
    if (a.hide) return void bones[i].makeScale(0, 0, 0);
    bones[i].copy(a.j.matrixWorld);
    if (a.m) bones[i].multiply(a.m);
  });
  at.forEach((a, i) => a.dad != null && bones[i].copy(bones[a.dad]));
}

/* ── 狀態 ── */
const SCAN = CALM ? 2.4 : 5.4, // 燈環掃一趟幾秒
  TOP = 20.6;
const st0 = () => ({
  on: 0, // 開燈進度
  liv: 0,
  next: -1,
  scan: -1,
  env: 0,
  envK: 1,
  e0: null as Env | null,
  yaw: 0.2,
  pit: 0.02,
  vy: 0,
  zoom: 1,
  tz: 1,
  part: null as Part | null,
  last: null as Part | null,
  fy: 0,
  pk: 0,
  go: -1, // 出擊演到第幾秒
  t0: 0,
  t1: 0,
  idle: 0,
  eye: 0.15,
  blink: 0,
  h: 1,
  clamp: 1,
  turn: 0,
  c: 0,
  f: 0,
  door: 0,
  z: 0,
  y: 0,
  ring: 21.6,
  wet: 0,
  flash: 0,
  shake: 0,
  out: -1, // 離開前變暗
  fly: false, // 還在噴就按了出擊：噴完自動出發
  arm: [0, 0, 0, 0],
});
let st = st0(),
  clock = 0,
  W = 1,
  H = 1,
  camD = 48,
  box: HTMLElement,
  speed = 0; // 進來之前的時間快慢
const el = (s: string) => box.querySelector(s) as HTMLElement;
const coats = (i: number, old: boolean) =>
  old ? fill(PAINTS[i], G.uC0.value, G.uP0.value, G.uE0.value) : fill(PAINTS[i], G.uC1.value, G.uP1.value, G.uE1.value);
function mark(i: number) {
  cards.forEach((c, k) => {
    c.el.setAttribute('aria-checked', String(k === i));
    c.el.tabIndex = k === i ? 0 : -1;
  });
  el('.say b').textContent = PAINTS[i].name;
  el('.say span').textContent = PAINTS[i].say;
}
function start(i: number) {
  coats(st.liv, true);
  st.liv = i;
  coats(i, false);
  st.scan = 0;
  G.uScanY.value = TOP;
  paint.wear(PAINTS[i].id);
  store.save();
  snd.play('shield_deploy', 0.4, 0.8);
}
const nowEnv = (): Env => ({
  room: G.uRoom.value,
  d: G.uKeyD.value.toArray() as Rgb,
  c: G.uKeyC.value.toArray() as Rgb,
  sky: G.uSkyC.value.toArray() as Rgb,
  gnd: G.uGndC.value.toArray() as Rgb,
  wc: G.uWallC.value.toArray() as Rgb,
});
function envs(dt: number) {
  st.envK = min(1, st.envK + dt / 1.1);
  const A = st.e0 || ENV[0],
    B = ENV[st.env],
    k = sstep(0, 1, st.envK),
    off = st.e0 ? 1 - 0.85 * sin(k * PI) : 1, // 先暗下來再換光，像攝影棚
    on = sstep(0.35, 0.9, st.on),
    o = sstep(0.05, 1, st.door), // 艙門一開，外面的光從背後照進來
    m = (a: Rgb, b: Rgb, s = 1, to?: Rgb) =>
      a.map((v, i) => (to ? lerp(lerp(v, b[i], k) * s, to[i], o) : lerp(v, b[i], k) * s)) as Rgb;
  G.uRoom.value = lerp(A.room, B.room, k) * off * (1 - 0.86 * sstep(0, 1, st.door) * (st.env ? 0.2 : 1));
  G.uKeyD.value.set(...m(A.d, B.d, 1, [-0.22, 0.26, -0.94])).normalize();
  G.uKeyC.value.set(...m(A.c, B.c, off * on, [7, 7.8, 9.5]));
  G.uSkyC.value.set(...m(A.sky, B.sky, on));
  G.uGndC.value.set(...m(A.gnd, B.gnd, on));
  G.uWallC.value.set(...m(A.wc, B.wc, 1, [0.1, 0.22, 0.5])).multiplyScalar(on);
  G.uWall.value = on;
  G.uSceneK.value = k;
}

/* ── 鏡頭 ── 拖曳是轉台帶著機甲轉，鏡頭幾乎不動，所以不會撞牆，反光會滑過漆面 */
const want = v3(),
  _p = v3();
/** 世界座標落在螢幕哪裡，第三個是離鏡頭多遠 */
function scr(p: V) {
  const d = -_p.copy(p).applyMatrix4(cam.matrixWorldInverse).z;
  _p.copy(p).project(cam);
  return [(_p.x * 0.5 + 0.5) * W, (0.5 - _p.y * 0.5) * H, d];
}
const anchor = (p: Part) =>
  v3(...p.at)
    .applyMatrix4(bones[p.b])
    .applyMatrix4(mechM);
function camera(dt: number, t: number) {
  const tall = W / H < 0.85,
    low = H < 520;
  st.pk += ((st.part ? 1 : 0) - st.pk) * ease(dt, 4.2);
  const k = sstep(0, 1, st.pk);
  st.zoom += (st.tz - st.zoom) * ease(dt, 8);
  if (!fing.size) {
    st.yaw += st.vy * dt;
    st.vy *= exp(-dt * 2.6);
  } else st.vy *= exp(-dt * 10);
  st.idle += dt;
  if (st.idle > 6 && !CALM && st.go < 0) st.yaw += dt * 0.05 * min(1, (st.idle - 6) / 3) * (sin(t * 0.11) > 0 ? 1 : -1);
  const fov = tall ? 38 : 32,
    tan = Math.tan((fov * PI) / 360),
    frac = tall ? 0.53 : low ? 0.74 : 0.76,
    aim = 9.3 + (st.scan >= 0 ? (G.uScanY.value - 9) * 0.05 : 0);
  let D = (18.6 / frac / 2 / tan) * lerp(1, st.zoom, 1 - k),
    yaw = clamp(-st.vy * 0.02, -0.08, 0.08) + 0.05 + (CALM ? 0 : sin(t * 0.23) * 0.018),
    pit = st.pit;
  want.set(0, aim * lerp(1, 1.05, 1 - min(1, st.zoom)), 0);
  const p = (st.last = st.part || st.last);
  if (k > 0 && p) {
    const a = anchor(p);
    want.lerp(a, k);
    pit = lerp(pit, a.y < 5 ? 0.12 : 0.06, k);
    D = lerp(D, p.r / 2 / tan / (tall ? 0.62 : 0.66), k);
  }
  // 出擊：鏡頭壓低，從背後看它衝出去
  const g = st.go < 0 ? 0 : sstep(0.6, 3, st.go);
  if (g) {
    yaw = lerp(yaw, 0.07, g);
    pit = lerp(pit, -0.035, g);
    D = lerp(D, tall ? 41 : 34, g);
    want.y = lerp(want.y, 9.4 + st.y * 0.35, g);
    want.z = st.z * 0.12;
  }
  DK.uTall.value = +tall;
  DK.uDeck.value = (tall ? 1 + k * 0.25 : 1 - k * 0.5) * (1 - g) * st.on;
  const cx = lerp(tall ? 0 : lerp(W > 1000 ? 0.07 : 0.1, 0, g), tall ? 0 : 0.1, k),
    cy = lerp(tall ? lerp(0.165, 0.03, g) : 0.02, tall ? 0.2 : 0, k);
  cam.position
    .set(sin(yaw) * cos(pit), sin(pit), cos(yaw) * cos(pit))
    .multiplyScalar(D)
    .add(want);
  cam.position.y = max(cam.position.y, 0.7);
  cam.position.x += sin(t * 61) * st.shake * 0.12;
  cam.position.y += sin(t * 47 + 1) * st.shake * 0.12;
  camD = cam.position.distanceTo(want);
  cam.lookAt(want);
  cam.fov = fov;
  cam.aspect = W / H;
  cam.setViewOffset(W, H, cx * W, cy * H, W, H); // 機甲讓出介面的位置
  cam.updateMatrixWorld();
  FN.uAsp.value = W / H;
}

/* ── 房間裡會動的東西 ── */
const UP = v3(0, 1, 0),
  TR = (i: number, x: number, y: number, z: number) => rigB[i].makeTranslation(x / K, y / K, z / K),
  dirM = (m: M4, p: V, d: V) => {
    const x = v3().crossVectors(UP, d).normalize(),
      y = v3().crossVectors(d, x);
    m.makeBasis(x, y, d).setPosition(p.x / K, p.y / K, p.z / K);
  };
function rig(dt: number, t: number) {
  const y = G.uScanY.value,
    s = st.scan >= 0;
  st.ring += ((s ? y : st.go >= 0 ? 24.2 : 21.6) - st.ring) * ease(dt, s && abs(st.ring - y) < 0.6 ? 60 : 5);
  TR(1, 0, st.ring, 0);
  for (let i = 0; i < 4; i++) {
    // 手臂：肩膀沿著環滑，兩段臂用餘弦定理去對準機身
    const sx = i & 1 ? 1 : -1,
      sz = i & 2 ? 1 : -1,
      sw = sin(t * 1.7 + i * 1.9),
      a = (st.arm[i] = lerp(st.arm[i], s ? 1 : 0, ease(dt, 3))),
      B = v3(sx * (RING[0] - 0.1), st.ring - 0.35, sz * lerp(6.6, 2.6 + sw * 2.2, a)),
      hip = clamp((9 - st.ring) / 5, 0, 1),
      ty = st.ring - 0.55 - 0.25 * sin(t * 2.3 + i);
    const X = v3(
        sx * lerp(6.2, lerp(3.9, 3.1, hip) + 0.5 * sin(t * 1.3 + i), a),
        lerp(st.ring - 2.9, ty, a),
        sz * lerp(5.6, lerp(3, 2.5, hip) + sw * 0.8, a),
      ),
      D = X.sub(B),
      L = min(D.length(), 3.9),
      d = D.normalize(),
      l1 = 2.15,
      l2 = 2.05,
      c1 = clamp((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1),
      pole = v3(0, 1, 0).addScaledVector(d, -d.y).normalize(),
      E = B.clone()
        .addScaledVector(d, l1 * c1)
        .addScaledVector(pole, l1 * sqrt(1 - c1 * c1)),
      end = B.clone().addScaledVector(d, L),
      d2 = end.clone().sub(E).normalize();
    rigB[2 + i * 3].makeRotationY(Math.atan2(d.x, d.z)).setPosition(B.x / K, B.y / K, B.z / K);
    dirM(rigB[3 + i * 3], B, E.clone().sub(B).normalize());
    dirM(rigB[4 + i * 3], E, d2);
    if (s && a > 0.7 && y > 0.5 && dt > 0)
      for (let n = 0; n < (CALM ? 1 : 2); n++) {
        const k = rnd(9, 5),
          m = 0.1 + G.uRoom.value * 0.16,
          [cr, cg, cb] = PAINTS[st.liv].coats[0].c.map(v => m * lerp(0.9, min(1, v * 2 + 0.15), 0.6)),
          j = () => rnd(1.5, -1.5);
        puff(
          [end.x, end.y, end.z],
          [d2.x * k + j(), d2.y * k + j(), d2.z * k + j()],
          rnd(0.75, 0.35),
          0.12,
          rnd(1.7, 0.9),
          [cr * 0.9, cg, cb * 1.15, 0.22],
        );
      }
  }
  // 夾臂：掃描環經過時先讓開，過了再夾回去
  const open = st.go >= 0 || (s && y > 11 && y < 17.2) || abs(sin(st.turn)) > 0.24 || cos(st.turn) < 0 || st.on < 0.5,
    was = st.clamp;
  st.clamp += ((open ? 0 : 1) - st.clamp) * ease(dt, open ? 7 : 4);
  if (was < 0.93 && st.clamp >= 0.93 && st.on >= 1) {
    snd.play('metal_hit_light', 0.35);
    for (const q of [-1, 1]) steam(3, [q * 4.9, 13.4, -0.6], [q * 1.5, -1, 1], 0.35);
  }
  for (const q of [-1, 1]) TR(q < 0 ? 14 : 15, q * (lerp(4, 3.75, st.clamp) + (1 - st.clamp) * 1.4), 13.2, -1.2);
  const dr = sstep(0, 1, st.door) * 9.3;
  TR(16, -dr, 0, 0);
  TR(17, dr, 0, 0);
  rigB[18].makeRotationY(st.turn);
  TR(19, 0, 40, -420);
  TR(20, 3.4, 23.4 + sin(t * 0.4) * 0.05, -9);
}

/* ── 時間表 ── 開燈、掃描換漆、出擊 */
const both = (f: (q: number) => void) => [-1, 1].forEach(f);
function flow(dt: number, t: number) {
  const on0 = st.on;
  st.on = min(1, st.on + dt / (CALM ? 1 : 3.2));
  if (on0 < 0.55 && st.on >= 0.55) snd.play('rack', 0.5);
  if (st.scan >= 0) {
    st.scan += (dt * (st.next >= 0 ? 2.6 : 1)) / SCAN; // 已經選了下一片，這一趟就快轉
    const k = st.scan;
    G.uScan.value = sstep(0, 0.05, k) * (1 - sstep(0.95, 1, k));
    G.uScanY.value = lerp(TOP, -0.6, k * 0.8 + sstep(0, 1, k) * 0.2);
    st.wet = 1;
    snd.set(snd.hum, 0.3);
    snd.set(snd.spray, 0.05 + 0.03 * sin(t * 5));
    if (k >= 1) {
      st.scan = -1;
      G.uScan.value = 0;
      G.uScanY.value = -9;
      snd.set(snd.hum, 0, 0.4);
      snd.set(snd.spray, 0);
      snd.play('morph', 0.28, 1.15);
      st.blink = 1;
      both(q => steam(8, [q * 5, 0.6, 1], [q * 2, 0.6, 2], 0.8));
      const n = st.next;
      st.next = -1;
      if (n >= 0 && n !== st.liv) start(n);
      else if (st.fly) dock.launch();
    }
  } else st.wet *= exp(-dt * 0.55);
  G.uWet.value = st.wet;
  st.blink = max(0, st.blink - dt * 0.9);
  if (st.go < 0) st.turn = -lerp(st.yaw, st.last ? st.fy : st.yaw, sstep(0, 1, st.pk));
  let eye = 0.32 + 0.05 * sin(t * 1.3),
    head = 0.55;
  if (st.go >= 0) {
    const was = st.go,
      n = (st.go += dt),
      hit = (x: number) => was < x && n >= x;
    head *= 1 - sstep(0.5, 1.5, n);
    eye = n > 0.7 ? 1.7 : 0.3;
    if (hit(0.02)) {
      snd.hiss(0.35, 1.2);
      snd.play('metal_hit_heavy', 0.5);
      both(q => {
        steam(20, [q * 4.8, 13.4, -0.8], [q * 3.5, -1.5, 2.5], 0.8);
        steam(16, [q * 4.6, 0.8, 2], [q * 4, 1, 3], 1);
      });
    }
    if (hit(1.1)) snd.play('metal_groan', 0.5);
    if (hit(1.5)) snd.play('shutter', 0.6, 0.7);
    if (hit(3)) {
      snd.play('rack', 0.6, 0.8);
      snd.hiss(0.3, 1.5);
    }
    if (hit(3.65)) {
      snd.play('boost', 0.9);
      snd.play('metal_hit_heavy', 0.6, 0.8);
      st.flash = CALM ? 0 : 0.1;
      st.shake = CALM ? 0 : 1;
    }
    st.turn = lerp(st.t0, st.t1, sstep(1, 2.9, n));
    st.door = sstep(1.5, 3.1, n);
    st.c = sstep(3, 3.5, n) * (1 - sstep(3.62, 3.85, n));
    st.f = sstep(3.6, 4.1, n);
    const q = max(0, n - 3.62);
    st.z = -min(700, 26 * q * q + 15 * q * q * q + 5 * q);
    st.y = 1.2 * sstep(0, 0.5, q) + q * q * 1.3;
    if (n > 2.9 && n < 3.62) steam(2, [rnd(3, -3), 0.6, 2.5], [rnd(4, -4), 1, 5]);
    if (q > 0 && q < 2.4) {
      const mm = mechM.clone().multiply(bones[20]),
        D = v3(0, 0, 1).transformDirection(mm);
      for (const [x, y] of [
        [0, 0.017],
        [-0.019, -0.011],
        [0.019, -0.011],
      ]) {
        const P = v3(x, y, 0.19).applyMatrix4(mm);
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * 5.5 + rnd(0.3);
          puff(
            [P.x + D.x * a, P.y + D.y * a, P.z + D.z * a],
            [D.x * 5, D.y * 5, D.z * 5],
            rnd(0.1, 0.04),
            1.7 - a * 0.24,
            -0.4,
            [1, 2.2, 5, 0.3],
          );
        }
      }
      if (q < 0.5) steam(7, [rnd(4, -4), 0.5, 2], [rnd(9, -9), 2, rnd(14, 6)], 1.5);
    }
    if (n > 5.6) FN.uDim.value = 1 - sstep(5.6, 6.3, n);
    if (n > 6.4) return dock.close();
  } else if (st.out >= 0) {
    st.out += dt;
    FN.uDim.value = max(0, 1 - st.out / 0.3);
    if (st.out > 0.34) return dock.close();
  } else FN.uDim.value = min(1, FN.uDim.value + dt / 0.7);
  st.h += (head - st.h) * ease(dt, 3);
  st.eye += (eye * (0.3 + 0.7 * sstep(0.6, 1, st.on)) + st.blink * 1.6 - st.eye) * ease(dt, 7);
  G.uEye.value = st.eye;
  G.uEm.value = 0.45 + st.blink * 0.8 + (st.go >= 0 ? sstep(0.7, 3.4, st.go) * 1.2 : 0);
  st.flash *= exp(-dt * 9);
  st.shake *= exp(-dt * 1.8);
  FN.uFlash.value = st.flash;
  G.uOn.value = st.on;
  pose(CALM ? 0 : t, st.c, st.h, st.f);
  mechM
    .makeRotationY(PI + st.turn)
    .scale(v3(K, K, K))
    .setPosition(0, 0.36 + st.y, st.z);
}

/* ── 漆片 ── 掛著晃：拖動機甲時跟著擺，平常也一直很慢地轉，漆面的反光才看得到 */
let cards: { el: HTMLElement; k: number }[] = [];
function hang(dt: number, t: number) {
  S!.chips.visible = !st.part && st.go < 0;
  if (!S!.chips.visible) return;
  const s = 1.1 / 0.0384,
    e = new THREE.Euler(),
    sc = v3(s, s, s);
  cards.forEach((c, i) => {
    const r = c.el.getBoundingClientRect(),
      on = c.el.getAttribute('aria-checked') === 'true';
    c.k += ((on ? 1 : 0) - c.k) * ease(dt, 10);
    const px = (r.height / 0.0384) * (0.9 + c.k * 0.1),
      q = CALM ? 0 : 1;
    e.set(
      -0.12 + sin(t * 0.53 + i) * 0.07 * q,
      sin(t * 0.7 + i * 1.1) * 0.3 * q + clamp(st.vy * 0.12, -0.5, 0.5),
      sin(t * 0.9 + i * 2) * 0.02 * q,
    );
    GC.uChM.value[i]
      .makeRotationFromEuler(e)
      .scale(sc)
      .setPosition(-4 + i * 2, 11, 9);
    GC.uChR.value[i].set(
      ((r.left + r.width / 2) / W) * 2 - 1,
      1 - ((r.top + r.height / 2 - c.k * 7) / H) * 2,
      ((px / s) * 2) / W,
      ((px / s) * 2) / H,
    );
  });
}

/* ── 畫一張 ── 影子 → 倒影 → 房間 → 光暈 → 上螢幕 */
function draw() {
  const w = post.rt.width,
    h = post.rt.height;
  if (rtMain.width !== w || rtMain.height !== h) {
    rtMain.setSize(w, h);
    rtMir.setSize(max(4, round(w * 0.4)), max(4, round(h * 0.4)));
  }
  const z = G.uKeyD.value,
    x = v3().crossVectors(UP, z).normalize(),
    y = v3().crossVectors(z, x),
    r = 1 / 12.5,
    c = v3(0, 9.4 + st.y, st.z);
  // 從光的方向看過去的正投影
  // prettier-ignore
  G.uShW.value.set(x.x * r, x.y * r, x.z * r, -x.dot(c) * r, y.x * r, y.y * r, y.z * r, -y.dot(c) * r, -z.x * r, -z.y * r, -z.z * r, z.dot(c) * r, 0, 0, 0, 1);
  shM.value.multiplyMatrices(G.uShW.value, mechM);
  for (const m of S!.mech) m.matrixWorld.copy(mechM);
  frames.base.setDrawRange(0, ship.span[1][1]); // 遊戲裡每幀會照形態再設回去
  const pass = (s: THREE.Scene, rt: THREE.RenderTarget, k: THREE.Camera) => {
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(s, k);
  };
  pass(S!.sh, shRT, flat);
  pass(S!.mir, rtMir, cam);
  pass(S!.main, rtMain, cam);
  post.glow(rtMain as any);
  FN.b.value = post.mips[0].texture;
  blit(S!.final, null);
}
/** 細節的標籤：一條線從零件拉到字 */
function label() {
  const g = el('svg'),
    b = el('.tag'),
    a = st.part ? sstep(0.6, 0.95, st.pk) : 0;
  g.style.opacity = b.style.opacity = String(a);
  if (!a) return;
  const [sx, sy] = scr(anchor(st.part!)),
    r = b.getBoundingClientRect(),
    x = r.left,
    y = r.top + 15;
  el('svg path').setAttribute(
    'd',
    `M${sx} ${sy} L${lerp(sx, max(x - 26, sx + 8), a)} ${lerp(sy, y, a)} L${lerp(sx, x - 7, a)} ${lerp(sy, y, a)}`,
  );
  el('svg circle').setAttribute('cx', String(sx));
  el('svg circle').setAttribute('cy', String(sy));
}

/* ── 操作 ── 拖曳轉、兩指或滾輪縮放、點機甲看細節 */
const fing = new Map<number, number[]>();
function tap(x: number, y: number) {
  if (st.go >= 0 || st.on < 1) return;
  if (st.part) return dock.focus(null);
  if (st.scan >= 0) return;
  let b: Part | null = null,
    bd = max(46, H * 0.06);
  for (const p of PART) {
    const s = scr(anchor(p)),
      d = hypot(s[0] - x, s[1] - y) + (s[2] - camD) * 2.5;
    if (d < bd) {
      bd = d;
      b = p;
    }
  }
  dock.focus(b);
}
function controls() {
  const pad = el('.pad');
  let moved = 0,
    pin = 0;
  // 遊戲的操作聽的是整個視窗，這裡的手指不能漏過去
  for (const t of [
    'pointerdown',
    'pointermove',
    'pointerup',
    'pointercancel',
    'wheel',
    'touchstart',
    'touchmove',
    'touchend',
    'click',
  ])
    box.addEventListener(t, e => e.stopPropagation());
  pad.addEventListener('pointerdown', e => {
    snd.wake();
    if (!fing.size) moved = 0;
    fing.set(e.pointerId, [e.clientX, e.clientY]);
    try {
      pad.setPointerCapture(e.pointerId);
    } catch {}
    st.idle = 0;
  });
  pad.addEventListener('pointermove', e => {
    const a = fing.get(e.pointerId);
    if (!a || st.go >= 0) return;
    const dx = e.clientX - a[0],
      dy = e.clientY - a[1];
    a[0] = e.clientX;
    a[1] = e.clientY;
    moved += abs(dx) + abs(dy);
    st.idle = 0;
    if (fing.size === 2) {
      const [p, q] = [...fing.values()],
        d = hypot(p[0] - q[0], p[1] - q[1]);
      if (pin) st.tz = clamp((st.tz * pin) / d, 0.42, 1.25);
      pin = d;
      return;
    }
    const k = 4.2 / min(W, 700);
    if (st.part) return void (st.fy -= dx * k * 0.7);
    st.yaw -= dx * k;
    st.vy = -dx * k * 60;
    st.pit = clamp(st.pit + dy * k * 0.3, -0.11, 0.3);
  });
  const up = (e: PointerEvent) => {
    const a = fing.get(e.pointerId);
    fing.delete(e.pointerId);
    pin = 0;
    if (a && moved < 9 && !fing.size && e.type === 'pointerup') tap(a[0], a[1]);
  };
  pad.addEventListener('pointerup', up);
  pad.addEventListener('pointercancel', up);
  pad.addEventListener(
    'wheel',
    e => {
      e.preventDefault();
      st.tz = clamp(st.tz * exp(e.deltaY * 0.0011), 0.42, 1.25);
      st.idle = 0;
    },
    { passive: false },
  );
  addEventListener(
    'keydown',
    e => {
      if (!dock.on) return;
      e.stopImmediatePropagation(); // 鍵盤全部歸這裡，否則會在背後開火、換武器
      snd.wake();
      if (e.key === 'Escape') {
        e.preventDefault();
        return st.part ? dock.focus(null) : dock.leave();
      }
      const d = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[e.key];
      if (!d) return;
      e.preventDefault();
      const f = document.activeElement,
        g = f?.closest('#dock [role=radiogroup]');
      if (!g) return void (st.vy = 2 * d);
      const L = [...g.children] as HTMLElement[],
        n = L[(L.indexOf(f as HTMLElement) + d + L.length) % L.length];
      n.focus();
      n.click();
    },
    true,
  );
}
function dom() {
  box = document.createElement('section');
  box.id = 'dock';
  box.tabIndex = -1;
  box.setAttribute('aria-label', '改裝所');
  const opt = (c: string, name: string, body = name) =>
    `<button type="button" class="${c}" role="radio" aria-checked="false" aria-label="${name}">${body}</button>`;
  box.innerHTML = `<div class="pad"></div><svg aria-hidden="true"><path/><circle r="3"/></svg>
<button type="button" class="bye">離開</button>
<div class="tag" aria-live="polite"><b></b><span></span><i></i></div>
<div class="deck"><div class="say" aria-live="polite"><b></b><span></span></div>
<div class="chips" role="radiogroup" aria-label="塗裝">${PAINTS.map(p => opt('chip', p.name, `<span>${p.name}</span>`)).join('')}</div>
<div class="act"><div class="env" role="radiogroup" aria-label="試光">${ENV.map(e => opt('', e.name)).join('')}</div><button type="button" class="fire">出擊</button></div></div>
<div class="load" role="status">改裝所開門中</div>`;
  document.body.append(box);
  cards = ([...box.querySelectorAll('.chip')] as HTMLElement[]).map((e, i) => {
    e.onclick = () => dock.pick(i);
    return { el: e, k: 0 };
  });
  box.querySelectorAll<HTMLElement>('.env button').forEach((b, i) => (b.onclick = () => dock.light(i)));
  el('.fire').onclick = () => dock.launch();
  el('.bye').onclick = () => dock.leave();
  controls();
}

/** 先在背景把著色器編好，第一張圖才不會卡住 */
async function compile() {
  const send = (s: THREE.Scene, k: THREE.Camera, rt: THREE.RenderTarget) => {
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(rt);
    (renderer as any).depth = true; // 見 gpu.send：不先打開，編出來的沒有深度，真的要畫時又得重編
    const job = (renderer as any).compileAsync(s, k).catch((e: any) => console.warn('著色器編譯失敗', '改裝所', e));
    (renderer as any).depth = false;
    renderer.setRenderTarget(was);
    return job as Promise<void>;
  };
  haze.visible = true;
  await Promise.all([
    send(S!.sh, flat, shRT),
    send(S!.mir, cam, rtMir),
    send(S!.main, cam, rtMain),
    cook(S!.final, null),
  ]);
}
const tick = () => new Promise(r => requestAnimationFrame(() => setTimeout(r)));

export const dock = {
  on: false,
  /** 門開好了，可以畫 */
  ready: false,
  get st() {
    return st;
  },
  G,
  PART,
  /** 測試用：畫好的那張，與畫過幾張 */
  rt: rtMain,
  drawn: 0,
  async open() {
    if (this.on) return;
    this.on = true;
    this.ready = false;
    speed = game.time;
    hud.time(0);
    if (!box) dom();
    box.hidden = false;
    box.className = 'wait';
    document.body.classList.add('dock');
    st = st0();
    fing.clear();
    ps.l.fill(0);
    clock = 0;
    FN.uDim.value = 0;
    G.uScan.value = 0;
    G.uScanY.value = -9;
    G.uSceneA.value = G.uSceneB.value = 0;
    st.liv = max(
      0,
      PAINTS.findIndex(p => p.id === paint.id),
    );
    coats(st.liv, true);
    coats(st.liv, false);
    mark(st.liv);
    lamp(0);
    snd.wake();
    await tick(); // 先讓「開門中」畫出來：下面會忙一陣子
    ship.arm();
    skeleton();
    if (!S) {
      build();
      this.step(0);
      await compile();
    }
    if (!this.on) return;
    this.ready = true;
    box.className = 'in';
    box.focus({ preventScroll: true }); // 讀螢幕的人從這裡開始
  },
  /** 走一小段時間，不畫 */
  step(dt: number) {
    W = innerWidth;
    H = innerHeight;
    clock += dt;
    G.uTime.value = clock % 1000;
    flow(dt, clock);
    if (!this.on) return;
    envs(dt);
    camera(dt, clock);
    rig(dt, clock);
    puffs(dt);
  },
  /** 主迴圈每幀呼叫，取代整個遊戲的畫面 */
  frame(dt: number) {
    if (!this.ready) return;
    this.step(dt);
    if (!this.on) return;
    hang(dt, clock);
    draw();
    this.drawn++;
    label();
  },
  pick(i: number) {
    snd.wake();
    if (!this.ready || st.go >= 0 || st.out >= 0 || st.on < 0.9) return;
    this.focus(null);
    st.fly = false;
    if (st.scan >= 0) st.next = i;
    else if (i !== st.liv) start(i);
    mark(i);
  },
  light(i: number) {
    snd.wake();
    if (i === st.env || st.go >= 0) return;
    st.e0 = nowEnv();
    st.env = i;
    st.envK = 0;
    G.uSceneA.value = G.uSceneB.value;
    G.uSceneB.value = ENV[i].v;
    lamp(i);
    snd.play('shutter', 0.35);
  },
  focus(p: Part | null) {
    st.part = p;
    box.classList.toggle('near', !!p);
    if (!p) return;
    el('.tag b').textContent = p.n;
    el('.tag span').textContent = PAINTS[st.liv].parts[p.role];
    el('.tag i').textContent = `${(p.bones || [p.b]).reduce((a, b) => a + plates[b], 0)} 片板件`;
    st.fy = round((st.yaw - p.yaw) / (2 * PI)) * 2 * PI + p.yaw;
    snd.play('ui_click', 0.4);
  },
  launch() {
    snd.wake();
    if (!this.ready || st.go >= 0 || st.out >= 0 || st.on < 1) return;
    if (st.scan >= 0) {
      st.fly = true;
      st.next = st.next < 0 ? st.liv : st.next; // 這一趟快轉
      return;
    }
    this.focus(null);
    st.t0 = st.turn;
    st.t1 = (round((st.turn - PI) / (2 * PI)) * 2 + 1) * PI;
    st.go = 0;
    box.classList.add('go');
    snd.play('ui_confirm', 0.5);
  },
  /** 先變暗再關 */
  leave() {
    if (!this.ready) return this.close();
    if (st.go < 0 && st.out < 0) {
      st.out = 0;
      box.classList.add('go');
    }
  },
  close() {
    if (!this.on) return;
    this.on = this.ready = false;
    // 還在排隊的那一片：人已經選了，就算沒看完也要穿上
    if (st.next >= 0) paint.wear(PAINTS[st.next].id);
    store.save();
    box.hidden = true;
    document.body.classList.remove('dock');
    snd.rest();
    rtMain.setSize(4, 4);
    rtMir.setSize(4, 4);
    if (speed) hud.time(speed);
  },
};
function lamp(i: number) {
  box.querySelectorAll<HTMLElement>('.env button').forEach((b, k) => {
    b.setAttribute('aria-checked', String(k === i));
    b.tabIndex = k === i ? 0 : -1;
  });
}
