// 改裝所樣稿：流程、鏡頭、介面。畫法在 shaders.js，房間在 bay.js，機甲在 mech.js
import * as T from './three.js';
import * as S from './shaders.js';
import { K, RING, LAMPS, room, chip } from './bay.js';
import { load } from './mech.js';

const $ = s => document.querySelector(s), { min, max, sin, cos, PI, abs, exp, hypot } = Math;
const clamp = (x, a = 0, b = 1) => max(a, min(b, x)), lerp = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const V3 = T.Vector3, v4 = (...a) => new T.Vector4(...a), v3 = (...a) => new V3(...a);
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches, Q = new URLSearchParams(location.search);

/* ── 塗裝 ── 每套四種漆：主漆、副漆、點綴、暗部。[顏色], [粗糙, 金屬, 亮光漆, 畫法]；em 是燈與眼睛的顏色 */
const ICE = [.55, 1.55, 3.6], FIRE = [2.5, .85, .17];
const LIV = [
  { id: 'std', name: '原廠', say: '石白配窯綠，出廠時的樣子', c: [[.355, .368, .375], [.02, .108, .094], [.52, .105, .014], [.052, .057, .064]], p: [[.44, 0, .8, 0], [.38, 0, .9, 0], [.4, 0, .9, 0], [.46, 0, .35, 0]], em: FIRE, f: ['半光白漆', '窯綠烤漆', '橘色識別漆'] },
  { id: 'white', name: '白瓷', say: '亮面白，邊角一點湛藍', c: [[.74, .76, .77], [.20, .235, .27], [.006, .085, .46], [.035, .04, .048]], p: [[.30, 0, 1, 0], [.34, 0, 1, 0], [.28, 0, 1, 0], [.5, 0, .3, 0]], em: ICE, f: ['亮面白瓷漆', '冷灰烤漆', '湛藍亮漆'] },
  { id: 'black', name: '深空黑', say: '黑到只剩輪廓，轉動才看見藍色珠光', c: [[.010, .012, .016], [.030, .034, .041], [.50, .54, .58], [.016, .018, .021]], p: [[.24, .15, 1, 1], [.55, 0, .25, 0], [.24, 1, .6, 0], [.6, 0, .1, 0]], em: [1.5, 2.1, 3.1], f: ['珠光黑漆', '消光黑', '裸銀飾條'] },
  { id: 'ti', name: '裸鈦', say: '不上漆，邊緣留著燒過的金與藍', c: [[.50, .485, .465], [.235, .24, .25], [.10, .25, .56], [.11, .115, .125]], p: [[.33, 1, 0, 2], [.40, 1, 0, 2], [.26, 1, .5, 0], [.42, 1, 0, 0]], em: FIRE, f: ['拉絲裸鈦', '深色鈦合金', '陽極藍鈦'] },
  { id: 'kiln', name: '窯變', say: '釉色隨光流動，稜線燒成鐵鏽紅', c: [[.02, .1, .12], [.022, .020, .019], [.62, .27, .12], [.03, .028, .027]], p: [[.26, 0, 1, 3], [.34, 0, 1, 0], [.28, 1, .4, 0], [.5, 0, .3, 0]], em: [2.7, 1.05, .28], f: ['流動釉漆', '鐵黑釉', '裸銅'] },
];
/* ── 試光 ── room 廠房燈、key 主光方向與顏色、sky/gnd 環境、wall 螢幕反光、view 螢幕畫面 */
const ENV = [
  { name: '廠房', room: 1, d: [-.42, .78, .62], c: [2.0, 2.1, 2.25], sky: [0, 0, 0], gnd: [0, 0, 0], wc: [.02, .035, .055], w: 1, v: 0 },
  { name: '太空逆光', room: .07, d: [-.72, .40, -.56], c: [10, 10.6, 12], sky: [.03, .05, .09], gnd: [.006, .012, .03], wc: [.06, .16, .42], w: 1, v: 1 },
  { name: '熔岩紅光', room: .05, d: [.55, -.16, -.62], c: [8.5, 1.9, .22], sky: [.035, .012, .008], gnd: [1.15, .21, .025], wc: [.85, .18, .03], w: 1, v: 2 },
  { name: '冰星冷光', room: .10, d: [.72, .52, .30], c: [2.6, 3.7, 4.9], sky: [.10, .20, .34], gnd: [.20, .34, .48], wc: [.28, .46, .62], w: 1, v: 3 },
];
/* ── 看細節 ── 骨頭編號、骨頭座標裡的位置、看過去的角度、多大範圍入鏡 */
const PART = [
  { b: 10, at: [0, .018, -.012], yaw: .35, r: 4.6, n: '頭部', role: 0, bones: [10] },
  { b: 9, at: [0, .045, -.03], yaw: -.28, r: 7, n: '胸甲', role: 0, bones: [9] },
  { b: 27, at: [.012, .006, -.01], yaw: -.75, r: 5, n: '右肩甲', role: 0, bones: [27] }, { b: 26, at: [-.012, .006, -.01], yaw: .75, r: 5, n: '左肩甲', role: 0, bones: [26] },
  { b: 14, at: [.006, -.026, -.006], yaw: -.95, r: 5.4, n: '右前臂', role: 1, bones: [14] }, { b: 13, at: [-.006, -.026, -.006], yaw: .95, r: 5.4, n: '左前臂', role: 1, bones: [13] },
  { b: 8, at: [0, -.006, -.018], yaw: .3, r: 6.4, n: '腰與裙甲', role: 0, bones: [8, 25, 32, 33, 34, 35, 36, 37] },
  { b: 18, at: [.004, -.03, -.018], yaw: -.5, r: 7, n: '右小腿', role: 0, bones: [18] }, { b: 17, at: [-.004, -.03, -.018], yaw: .5, r: 7, n: '左小腿', role: 0, bones: [17] },
  { b: 16, at: [.004, -.03, -.016], yaw: -.45, r: 6.6, n: '右大腿', role: 0, bones: [16] }, { b: 15, at: [-.004, -.03, -.016], yaw: .45, r: 6.6, n: '左大腿', role: 0, bones: [15] },
  { b: 31, at: [.0, -.016, -.016], yaw: -.6, r: 5, n: '右腳', role: 0, bones: [31, 39] }, { b: 30, at: [.0, -.016, -.016], yaw: .6, r: 5, n: '左腳', role: 0, bones: [30, 38] },
];

/* ── 聲音 ── 遊戲裡的 CC0 錄音，加上當場合成的嗡嗡聲與噴氣聲 */
const snd = { on: true, ctx: null, buf: {}, list: ['shield_deploy', 'rack', 'metal_hit_heavy', 'metal_hit_light', 'ui_click', 'ui_confirm', 'morph', 'boost', 'shutter', 'metal_groan'],
  wake() {
    if (this.ctx) return this.ctx.resume?.(); const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const c = (this.ctx = new C()); this.out = c.createGain(); this.out.gain.value = .8; this.out.connect(c.destination);
    for (const n of this.list) fetch(`sfx/${n}.ogg`).then(r => r.arrayBuffer()).then(b => c.decodeAudioData(b)).then(b => (this.buf[n] = b)).catch(() => {});
    const N = (this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)), d = N.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.air = this.loop(260, .6, 0); this.spray = this.loop(5200, .9, 0); this.hum = c.createGain(); this.hum.gain.value = 0; this.hum.connect(this.out);
    for (const [f, g] of [[58, .5], [116.6, .22], [233, .07]]) { const o = c.createOscillator(), a = c.createGain(); o.type = 'triangle'; o.frequency.value = f; a.gain.value = g; o.connect(a).connect(this.hum); o.start(); }
    this.set(this.air, .035, 2);
  },
  loop(f, q, g) { const c = this.ctx, s = c.createBufferSource(), b = c.createBiquadFilter(), a = c.createGain(); s.buffer = this.noise; s.loop = true; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; a.gain.value = g; s.connect(b).connect(a).connect(this.out); s.start(); return a; },
  set(n, v, t = .15) { if (this.ctx && n) n.gain.setTargetAtTime(v, this.ctx.currentTime, t); },
  play(n, g = .6, r = 1) { const c = this.ctx, b = this.buf[n]; if (!c || !b || !this.on) return; const s = c.createBufferSource(), a = c.createGain(); s.buffer = b; s.playbackRate.value = r; a.gain.value = g; s.connect(a).connect(this.out); s.start(); },
  hiss(g = .3, t = .8) { const c = this.ctx; if (!c) return; const s = c.createBufferSource(), b = c.createBiquadFilter(), a = c.createGain(), n = c.currentTime; s.buffer = this.noise; b.type = 'highpass'; b.frequency.value = 2400; a.gain.setValueAtTime(g, n); a.gain.exponentialRampToValueAtTime(.001, n + t); s.connect(b).connect(a).connect(this.out); s.start(n, Math.random()); s.stop(n + t); },
  mute(v) { this.on = !v; if (this.out) this.out.gain.value = v ? 0 : .8; } };

/* ── 顯示卡 ── */
const cv = $('canvas'), gl = new T.WebGLRenderer({ canvas: cv, antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: Q.has('shot') });
gl.toneMapping = T.NoToneMapping; gl.outputColorSpace = T.LinearSRGBColorSpace; gl.autoClear = false;
const N3 = (() => { const a = new Uint8Array(32768); let s = 7; for (let i = 0; i < a.length; i++) { s = (s * 16807) % 2147483647; a[i] = s >> 9 & 255; } const t = new T.Data3DTexture(a, 32, 32, 32); t.format = T.RedFormat; t.type = T.UnsignedByteType; t.minFilter = t.magFilter = T.LinearFilter; t.wrapS = t.wrapT = t.wrapR = T.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t; })();
const u = v => ({ value: v }), G = { // 全部共用的輸入
  uTime: u(0), uOn: u(0), uRoom: u(1), uScanY: u(-9), uScan: u(0), uWall: u(1), uSceneA: u(0), uSceneB: u(0), uSceneK: u(0), uSunK: u(0), uCam: u(v3()), uKeyD: u(v3(0, 1, 0)), uKeyC: u(v3()), uSkyC: u(v3()), uGndC: u(v3()), uWallC: u(v3()), uRing: u(v3(RING[0], 0, RING[1])),
  uWarm: u(LAMPS.map(l => v4(l[0], l[1] - .25, l[2], 1.5))), tN: u(N3), uVP: u(new T.Matrix4()), uShM: u(new T.Matrix4()), uMir: u(1), uE0: u(v3()), uE1: u(v3()), uC0: u([0, 1, 2, 3].map(() => v4())), uP0: u([0, 1, 2, 3].map(() => v4())), uC1: u([0, 1, 2, 3].map(() => v4())), uP1: u([0, 1, 2, 3].map(() => v4())),
  uEye: u(.2), uEm: u(.5), uLive: u(1), uFog: u(.0042), uWet: u(0), uRes: u(new T.Vector2()), tSh: u(null), tMir: u(null) };
const mat = (v, f, un, o = {}) => new T.RawShaderMaterial({ glslVersion: T.GLSL3, vertexShader: v, fragmentShader: f, uniforms: un, side: T.DoubleSide, ...o });
const scn = (...m) => { const s = new T.Scene(); for (const x of m) { x.frustumCulled = false; s.add(x); } s.matrixWorldAutoUpdate = false; return s; }, cam0 = new T.Camera();
const bayB = Array.from({ length: 46 }, () => new T.Matrix4()), I4 = new T.Matrix4(), mechM = new T.Matrix4();
const bayU = { ...G, uB: u(bayB), uModel: u(new T.Matrix4()), uK: u(K) };
const bay = new T.Mesh(room(), mat('precision highp float;' + S.VERT, S.FRAG, bayU, { defines: { FLOOR: 1 } })), bayMir = new T.Mesh(bay.geometry, mat('precision highp float;' + S.VERT, S.FRAG, bayU));
// 改裝所的座標已除以 50，乘回來；機甲的座標照原尺，由 uModel 放大
bayU.uK.value = 1; const SC = new T.Matrix4().makeScale(K, K, K); bayU.uModel.value = SC;
const quad = new T.Mesh(new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))), qs = scn(quad);
const fsq = (f, un, o) => mat('precision highp float;' + S.QUAD, f, un, { depthTest: false, depthWrite: false, ...o });
const mDown = fsq(S.DOWN, { t: u(null), uT: u(new T.Vector2()), uFirst: u(0) }), mUp = fsq(S.UP, { t: u(null), tB: u(null), uT: u(new T.Vector2()) }), mFin = fsq(S.FINAL, { t: u(null), tB: u(null), uTime: G.uTime, uFlash: u(0), uDim: u(0), uGlow: u(.13), uRes: G.uRes });
const mSh = fsq(S.SHADE, { uTall: u(1), uDeck: u(1) }, { transparent: true, blending: T.CustomBlending, blendSrc: 200, blendDst: 202 }); // 0 × 新 + 新 × 舊 = 相乘
const pass = (m, rt) => { quad.material = m; gl.setRenderTarget(rt); gl.render(qs, cam0); };
const RT = (w, h, o = {}) => new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, format: T.RGBAFormat, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: false, ...o });
const shRT = new T.WebGLRenderTarget(1, 1); { const n = 1024; shRT.setSize(n, n); const d = (shRT.depthTexture = new T.DepthTexture(n, n, T.UnsignedIntType)); d.compareFunction = T.LessEqualCompare; d.minFilter = d.magFilter = T.LinearFilter; G.tSh.value = d; }
let rtMain, rtMir, chain = [], W = 1, H = 1, scale = 1;
function size() {
  const w = innerWidth, h = innerHeight, cap = Math.sqrt(1.6e6 / (w * h)); W = w; H = h;
  const r = min(devicePixelRatio || 1, 2, cap) * scale, pw = Math.round(w * r), ph = Math.round(h * r); gl.setPixelRatio(1); gl.setSize(pw, ph, false);
  rtMain?.dispose(); rtMir?.dispose(); chain.forEach(c => c.forEach(x => x.dispose()));
  rtMain = RT(pw, ph, { depthBuffer: true, samples: Q.has('shot') ? 4 : 4 }); rtMir = RT(Math.round(pw * .4), Math.round(ph * .4), { depthBuffer: true, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter });
  chain = []; for (let i = 1; i < 7; i++) { const a = max(2, pw >> i), b = max(2, ph >> i); chain.push([RT(a, b), RT(a, b)]); } G.uRes.value.set(pw, ph);
}

/* ── 粒子 ── 噴漆的霧、蒸氣、尾焰 */
const PN = 900, ps = { p: new Float32Array(PN * 3), c: new Float32Array(PN * 4), s: new Float32Array(PN), v: new Float32Array(PN * 3), l: new Float32Array(PN), L: new Float32Array(PN), g: new Float32Array(PN), k: new Float32Array(PN * 4), z: new Float32Array(PN), i: 0 };
const pg = new T.BufferGeometry(); pg.setAttribute('position', new T.BufferAttribute(ps.p, 3)); pg.setAttribute('aC', new T.BufferAttribute(ps.c, 4)); pg.setAttribute('aS', new T.BufferAttribute(ps.s, 1));
const pts = new T.Points(pg, mat(S.PV, S.PF, { uVP: G.uVP, uCam: G.uCam, uPx: u(1) }, { transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor }));
const rnd = (a = 1, b = 0) => b + Math.random() * (a - b);
function puff(x, y, z, vx, vy, vz, life, size, grow, r, g, b, a) { const i = ps.i = (ps.i + 1) % PN; ps.p.set([x, y, z], i * 3); ps.v.set([vx, vy, vz], i * 3); ps.l[i] = ps.L[i] = life; ps.z[i] = size; ps.g[i] = grow; ps.k.set([r, g, b, a], i * 4); }
function puffs(dt) { for (let i = 0; i < PN; i++) { if (ps.l[i] <= 0) { ps.s[i] = 0; ps.c[i * 4 + 3] = 0; continue; } ps.l[i] -= dt; const t = clamp(1 - ps.l[i] / ps.L[i]), d = exp(-dt * 2.2); for (let k = 0; k < 3; k++) { ps.p[i * 3 + k] += ps.v[i * 3 + k] * dt; ps.v[i * 3 + k] *= d; ps.c[i * 4 + k] = ps.k[i * 4 + k]; } ps.s[i] = ps.z[i] + ps.g[i] * Math.sqrt(t); ps.c[i * 4 + 3] = ps.k[i * 4 + 3] * min(1, t * 9) * (1 - t) * (1 - t); } for (const k in pg.attributes) pg.attributes[k].needsUpdate = true; }
function steam(n, x, y, z, vx, vy, vz, s = 1) { const k = .10 + G.uRoom.value * .34; while (n--) puff(x + rnd(.3, -.3), y + rnd(.3, -.3), z + rnd(.3, -.3), vx * rnd(1.3, .4) + rnd(1, -1), vy * rnd(1.3, .4) + rnd(1, -1), vz * rnd(1.3, .4) + rnd(1, -1), rnd(2.2, 1), .5 * s, rnd(4, 2) * s, k * .8, k * .92, k, rnd(.30, .12)); }

/* ── 狀態 ── */
const st = { on: 0, liv: 0, from: 0, next: -1, scan: -1, env: 0, envK: 1, e0: null, yaw: .2, pit: .02, vy: 0, zoom: 1, tz: 1, part: null, pk: 0, go: -1, idle: 0, eye: .15, h: 1, clamp: 1, turn: 0, c: 0, f: 0, door: 0, z: 0, y: 0, ring: 21.6, wet: 0, flash: 0, shake: 0, ready: false, chipV: 0 };
const setLiv = (i, C, P, E) => { LIV[i].c.forEach((c, k) => C.value[k].set(...c, 1)); LIV[i].p.forEach((p, k) => P.value[k].set(...p)); E?.value.set(...LIV[i].em); };
setLiv(0, G.uC0, G.uP0, G.uE0); setLiv(0, G.uC1, G.uP1, G.uE1);
let mech, mechMesh, shMesh, mainS, mirS, shS, ptS, chipS, chipM, chipU;
const SCAN = CALM ? 2.4 : 5.4, TOP = 20.6;

function pick(i) {
  if (st.go >= 0 || st.on < .9) return; focus(null);
  if (st.scan >= 0) { st.next = i; } else if (i !== st.liv) start(i);
  mark(i);
}
function start(i) { st.from = st.liv; st.liv = i; st.scan = 0; setLiv(st.from, G.uC0, G.uP0, G.uE0); setLiv(i, G.uC1, G.uP1, G.uE1); G.uScanY.value = TOP; snd.play('shield_deploy', .4, .8); }
function mark(i) { document.querySelectorAll('.chip').forEach((b, k) => { b.setAttribute('aria-checked', k === i); }); $('#say b').textContent = LIV[i].name; $('#say span').textContent = LIV[i].say; }
function light(i) { if (i === st.env || st.go >= 0) return; st.e0 = now(); st.env = i; st.envK = 0; document.querySelectorAll('#env button').forEach((b, k) => b.setAttribute('aria-checked', k === i)); snd.play('shutter', .35); G.uSceneA.value = G.uSceneB.value; G.uSceneB.value = ENV[i].v; }
const now = () => ({ room: G.uRoom.value, d: G.uKeyD.value.toArray(), c: G.uKeyC.value.toArray(), sky: G.uSkyC.value.toArray(), gnd: G.uGndC.value.toArray(), wc: G.uWallC.value.toArray(), w: G.uWall.value });
function envs(dt) {
  st.envK = min(1, st.envK + dt / 1.1); const A = st.e0 || ENV[0], B = ENV[st.env], k = ss(0, 1, st.envK), off = st.e0 ? 1 - .85 * sin(k * PI) : 1, m = (a, b) => a.map((v, i) => lerp(v, b[i], k));
  // 先暗下來再換光，像攝影棚
  const on = ss(.35, .9, st.on), dim = 1 - .86 * ss(0, 1, st.door) * (st.env ? .2 : 1);
  const o = ss(.05, 1, st.door), mo = (a, b) => a.map((v, i) => lerp(v, b[i], o)); // 艙門一開，外面的光從背後照進來
  G.uRoom.value = lerp(A.room, B.room, k) * off * dim; G.uKeyD.value.set(...mo(m(A.d, B.d), [-.22, .26, -.94])).normalize(); G.uKeyC.value.set(...mo(m(A.c, B.c).map(v => v * off * on), [7, 7.8, 9.5])); G.uSkyC.value.set(...m(A.sky, B.sky)).multiplyScalar(on); G.uGndC.value.set(...m(A.gnd, B.gnd)).multiplyScalar(on); G.uWallC.value.set(...mo(m(A.wc, B.wc), [.10, .22, .50])).multiplyScalar(on); G.uWall.value = lerp(A.w, B.w, k) * on; G.uSceneK.value = k;
}
function focus(p) {
  st.part = p; document.body.classList.toggle('near', !!p); if (!p) return;
  const L = LIV[st.liv], n = p.bones.reduce((a, b) => a + mech.pieces[b], 0); $('#tag b').textContent = p.n; $('#tag span').textContent = L.f[p.role]; $('#tag i').textContent = `${n} 片板件`; st.fy = Math.round((st.yaw - p.yaw) / (2 * PI)) * 2 * PI + p.yaw; snd.play('ui_click', .4);
}
function launch() { if (st.go >= 0 || st.scan >= 0 || st.on < 1) return; focus(null); st.t0 = st.turn; st.t1 = (Math.round((st.turn - PI) / (2 * PI)) * 2 + 1) * PI; st.go = 0; st.ev = 0; document.body.classList.add('go'); snd.play('ui_confirm', .5); }

/* ── 操作 ── 拖曳轉、兩指或滾輪縮放、點機甲看細節 */
const fing = new Map(); let moved = 0, pin = 0;
cv.addEventListener('pointerdown', e => { snd.wake(); fing.set(e.pointerId, [e.clientX, e.clientY]); cv.setPointerCapture(e.pointerId); if (fing.size === 1) moved = 0; st.idle = 0; });
cv.addEventListener('pointermove', e => { const a = fing.get(e.pointerId); if (!a || st.go >= 0) return; const dx = e.clientX - a[0], dy = e.clientY - a[1]; a[0] = e.clientX; a[1] = e.clientY; moved += abs(dx) + abs(dy); st.idle = 0;
  if (fing.size === 2) { const [p, q] = [...fing.values()], d = hypot(p[0] - q[0], p[1] - q[1]); if (pin) st.tz = clamp(st.tz * pin / d, .42, 1.25); pin = d; return; }
  const k = 4.2 / min(W, 700); if (st.part) { st.fy -= dx * k * .7; return; } st.yaw -= dx * k; st.vy = -dx * k * 60; st.pit = clamp(st.pit + dy * k * .3, -.11, .30); });
const up = e => { const a = fing.get(e.pointerId); fing.delete(e.pointerId); pin = 0; if (a && moved < 9 && !fing.size && e.type === 'pointerup') tap(a[0], a[1]); };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
cv.addEventListener('wheel', e => { e.preventDefault(); st.tz = clamp(st.tz * exp(e.deltaY * .0011), .42, 1.25); st.idle = 0; }, { passive: false });
const P4 = v4(); function scr(p) { P4.set(p.x, p.y, p.z, 1).applyMatrix4(G.uVP.value); return [(P4.x / P4.w * .5 + .5) * W, (.5 - P4.y / P4.w * .5) * H, P4.w]; }
const anchor = p => v3(...p.at).applyMatrix4(mech.bones[p.b]).applyMatrix4(mechM);
function tap(x, y) {
  if (st.go >= 0 || !mech || st.on < 1) return; if (st.part) return focus(null); if (st.scan >= 0) return; let b = null, bd = max(46, H * .06);
  for (const p of PART) { const s = scr(anchor(p)), d = hypot(s[0] - x, s[1] - y) + (s[2] - camD) * 2.5; if (d < bd) { bd = d; b = p; } } focus(b);
}
addEventListener('keydown', e => { snd.wake(); if (e.key === 'Escape') focus(null); if (e.key === 'ArrowLeft' && !e.target.closest?.('[role=radiogroup]')) st.vy = -2; if (e.key === 'ArrowRight' && !e.target.closest?.('[role=radiogroup]')) st.vy = 2; });

/* ── 鏡頭 ── */
const Vw = new T.Matrix4(), Pj = new T.Matrix4(), eye = v3(), tgt = v3(), want = v3(), UP = v3(0, 1, 0); let camD = 48, cx = 0, cy = 0;
function camera(dt, t) {
  const tall = W / H < .85, flat = H < 520, f = st.part ? 1 : 0; st.pk += (f - st.pk) * (1 - exp(-dt * 4.2)); const k = ss(0, 1, st.pk);
  st.zoom += (st.tz - st.zoom) * (1 - exp(-dt * 8)); if (!fing.size) { st.yaw += st.vy * dt; st.vy *= exp(-dt * 2.6); } else st.vy *= exp(-dt * 10);
  st.idle += dt; if (st.idle > 6 && !CALM && st.go < 0) st.yaw += dt * .05 * min(1, (st.idle - 6) / 3) * (sin(t * .11) > 0 ? 1 : -1);
  const fov = (tall ? 38 : 32) * PI / 180, tan = Math.tan(fov / 2), frac = tall ? .53 : flat ? .74 : .76, aim = 9.3 + (st.scan >= 0 ? (G.uScanY.value - 9) * .05 : 0);
  let D = 18.6 / frac / 2 / tan * lerp(1, st.zoom, 1 - k), yaw = clamp(-st.vy * .02, -.08, .08) + .05, pit = st.pit; want.set(0, aim * lerp(1, 1.05, 1 - min(1, st.zoom)), 0);
  if (!CALM) yaw += sin(t * .23) * .018;
  if (k > 0 && (st.part || st.last)) { const p = st.last = st.part || st.last, a = anchor(p); want.lerp(a, k); pit = lerp(pit, a.y < 5 ? .12 : .06, k); D = lerp(D, p.r / 2 / tan / (tall ? .62 : .66), k); }
  // 出擊：鏡頭壓低，從背後看它衝出去
  const g = st.go < 0 ? 0 : ss(.6, 3.0, st.go); if (g) { yaw = lerp(yaw, .07, g); pit = lerp(pit, -.035, g); D = lerp(D, (tall ? 41 : 34), g); want.y = lerp(want.y, 9.4 + st.y * .35, g); want.z = st.z * .12; }
  mSh.uniforms.uTall.value = +tall; mSh.uniforms.uDeck.value = (tall ? 1 + k * .25 : 1 - k * .5) * (1 - max(0, g)) * st.on; const sx = tall ? 0 : lerp(W > 1000 ? .07 : .10, 0, max(0, g)), sy = tall ? lerp(.165, .03, g) : .02;
  cx = lerp(sx, tall ? 0 : .10, k); cy = lerp(sy, tall ? .20 : 0, k);
  tgt.copy(want); eye.set(sin(yaw) * cos(pit), sin(pit), cos(yaw) * cos(pit)).multiplyScalar(D).add(tgt); eye.y = max(eye.y, .7);
  const q = st.shake * .12; eye.x += sin(t * 61) * q; eye.y += sin(t * 47 + 1) * q; camD = eye.distanceTo(tgt);
  Vw.lookAt(eye, tgt, UP).setPosition(eye).invert(); const n = .5, far = 1200, a = W / H; Pj.set(1 / tan / a, 0, cx * 2, 0, 0, 1 / tan, -cy * 2, 0, 0, 0, -(far + n) / (far - n), -2 * far * n / (far - n), 0, 0, -1, 0);
  G.uVP.value.multiplyMatrices(Pj, Vw); G.uCam.value.copy(eye); pts.material.uniforms.uPx.value = gl.domElement.height / tan / 2;
}

/* ── 房間裡會動的東西 ── */
const TR = (m, x, y, z) => m.makeTranslation(x / K, y / K, z / K), q1 = new T.Quaternion(), one = v3(1, 1, 1), ZZ = v3(0, 0, 1);
const dirM = (m, p, d) => { const x = v3().crossVectors(UP, d).normalize(), y = v3().crossVectors(d, x); return m.makeBasis(x, y, d).setPosition(p.x / K, p.y / K, p.z / K); };
function rig(dt, t) {
  const y = G.uScanY.value, s = st.scan >= 0; st.ring += ((s ? y : st.go >= 0 ? 24.2 : 21.6) - st.ring) * (1 - exp(-dt * (s && abs(st.ring - y) < .6 ? 60 : 5))); TR(bayB[1], 0, st.ring, 0);
  for (let i = 0; i < 4; i++) { // 手臂：肩膀沿著環滑，兩段臂用餘弦定理去對準機身
    const sx = i & 1 ? 1 : -1, sz = i & 2 ? 1 : -1, sw = sin(t * 1.7 + i * 1.9), k = s ? 1 : 0; st['a' + i] = lerp(st['a' + i] || 0, k, 1 - exp(-dt * 3)); const a = st['a' + i];
    const B = v3(sx * (RING[0] - .1), st.ring - .35, sz * lerp(6.6, 2.6 + sw * 2.2, a)), hip = clamp((9 - st.ring) / 5), ty = st.ring - .55 - .25 * sin(t * 2.3 + i);
    const X = v3(sx * lerp(6.2, lerp(3.9, 3.1, hip) + .5 * sin(t * 1.3 + i), a), lerp(st.ring - 2.9, ty, a), sz * lerp(5.6, lerp(3.0, 2.5, hip) + sw * .8, a)), D = X.clone().sub(B), L = min(D.length(), 3.9), d = D.clone().normalize(), l1 = 2.15, l2 = 2.05;
    const c1 = clamp((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1), pole = v3(0, 1, 0).addScaledVector(d, -d.y).normalize(), E = B.clone().addScaledVector(d, l1 * c1).addScaledVector(pole, l1 * Math.sqrt(1 - c1 * c1)), end = B.clone().addScaledVector(d, L), d1 = E.clone().sub(B).normalize(), d2 = end.clone().sub(E).normalize();
    bayB[2 + i * 3].makeRotationY(Math.atan2(d.x, d.z)).setPosition(B.x / K, B.y / K, B.z / K); dirM(bayB[3 + i * 3], B, d1); dirM(bayB[4 + i * 3], E, d2);
    if (s && a > .7 && y > .5 && dt > 0) for (let n = 0; n < (CALM ? 1 : 2); n++) { const k = rnd(9, 5), m = .10 + G.uRoom.value * .16, c = LIV[st.liv].c[0], z = c.map(v => m * lerp(.9, min(1, v * 2 + .15), .6)); puff(end.x, end.y, end.z, d2.x * k + rnd(1.5, -1.5), d2.y * k + rnd(1.5, -1.5), d2.z * k + rnd(1.5, -1.5), rnd(.75, .35), .12, rnd(1.7, .9), z[0] * .9, z[1], z[2] * 1.15, .22); }
  }
  // 夾臂：掃描環經過時先讓開，過了再夾回去
  const near = s && y > 11 && y < 17.2, to = st.go >= 0 || near || abs(sin(st.turn)) > .24 || cos(st.turn) < 0 || st.on < .5 ? 0 : 1, c0 = st.clamp; st.clamp += (to - st.clamp) * (1 - exp(-dt * (to ? 4 : 7))); if (c0 < .93 && st.clamp >= .93 && st.on >= 1) { snd.play('metal_hit_light', .35); if (!CALM) for (const q of [-1, 1]) steam(3, q * 4.9, 13.4, -.6, q * 1.5, -1, 1, .35); }
  for (const q of [-1, 1]) TR(bayB[q < 0 ? 14 : 15], q * lerp(4.0, 3.75 - .0, st.clamp) + q * (1 - st.clamp) * 1.4, 13.2, -1.2);
  const dr = ss(0, 1, st.door) * 9.3; TR(bayB[16], -dr, 0, 0); TR(bayB[17], dr, 0, 0); TR(bayB[19], 0, 40, -420); bayB[18].makeRotationY(st.turn); TR(bayB[20], 3.4, 23.4 + sin(t * .4) * .05, -9);
}

/* ── 出擊的時間表（秒） ── */
function flow(dt, t) {
  if (st.on < 1) st.on = min(1, st.on + dt / (CALM ? 1 : 3.2));
  const onK = st.on >= .55; if (onK && !st.s0) { st.s0 = 1; snd.play('rack', .5); }
  if (st.scan >= 0) {
    st.scan += dt * (st.next >= 0 ? 2.6 : 1) / SCAN; const k = st.scan; G.uScan.value = ss(0, .05, k) * (1 - ss(.95, 1, k)); G.uScanY.value = lerp(TOP, -.6, k * .8 + ss(0, 1, k) * .2); st.wet = 1;
    snd.set(snd.hum, .30); snd.set(snd.spray, .05 + .03 * sin(t * 5));
    if (k >= 1) { st.scan = -1; G.uScan.value = 0; G.uScanY.value = -9; snd.set(snd.hum, 0, .4); snd.set(snd.spray, 0); snd.play('morph', .28, 1.15); st.blink = 1; if (!CALM) for (const q of [-1, 1]) steam(8, q * 5, .6, 1, q * 2, .6, 2, .8); if (st.next >= 0) { const n = st.next; st.next = -1; if (n !== st.liv) start(n); } }
  } else st.wet *= exp(-dt * .55);
  G.uWet.value = st.wet; st.blink = max(0, (st.blink || 0) - dt * .9);
  if (st.go < 0) { const k = ss(0, 1, st.pk); st.turn = -lerp(st.yaw, st.part || st.last ? st.fy ?? st.yaw : st.yaw, k); }
  let look = 0, eyeTo = .32 + .05 * sin(t * 1.3), head = .55;
  const g = st.go; if (g >= 0) {
    const was = g, n = (st.go += dt), at = x => was < x && n >= x; head = 1 - ss(.5, 1.5, n); head *= .55; eyeTo = n > .7 ? 1.7 : .3;
    if (at(.02) || (was === 0)) { if (!st.g0) { st.g0 = 1; snd.hiss(.35, 1.2); snd.play('metal_hit_heavy', .5); for (const q of [-1, 1]) { steam(20, q * 4.8, 13.4, -.8, q * 3.5, -1.5, 2.5, .8); steam(16, q * 4.6, .8, 2, q * 4, 1, 3, 1); } } }
    if (at(1.1)) snd.play('metal_groan', .5); if (at(1.5)) snd.play('shutter', .6, .7); if (at(3.0)) { snd.play('rack', .6, .8); snd.hiss(.3, 1.5); } if (at(3.65)) { snd.play('boost', .9); snd.play('metal_hit_heavy', .6, .8); st.flash = .10; st.shake = 1; }
    st.turn = lerp(st.t0, st.t1, ss(1.0, 2.9, n)); st.door = ss(1.5, 3.1, n); st.c = ss(3.0, 3.5, n) * (1 - ss(3.62, 3.85, n)); st.f = ss(3.6, 4.1, n); const q = max(0, n - 3.62); st.z = -min(700, 26 * q * q + 15 * q * q * q + 5 * q); st.y = 1.2 * ss(0, .5, q) + q * q * 1.3;
    if (n > 2.9 && n < 3.62 && !CALM) steam(2, rnd(3, -3), .6, 2.5, rnd(4, -4), 1, 5, 1);
    if (q > 0 && q < 2.4) { const mm = mechM.clone().multiply(mech.bones[20]), D = v3(0, 0, 1).transformDirection(mm); for (const [x, y] of [[0, .017], [-.019, -.011], [.019, -.011]]) { const P = v3(x, y, .19).applyMatrix4(mm); for (let i = 0; i < 16; i++) { const a = i / 16 * 5.5 + rnd(.3); puff(P.x + D.x * a, P.y + D.y * a, P.z + D.z * a, D.x * 5, D.y * 5, D.z * 5, rnd(.10, .04), 1.7 - a * .24, -.4, 1.0, 2.2, 5, .30); } } if (q < .5) steam(7, rnd(4, -4), .5, 2, rnd(9, -9), 2, rnd(14, 6), 1.5); }
    if (n > 5.6) mFin.uniforms.uDim.value = 1 - ss(5.6, 6.3, n);
    if (n > 6.7) { Object.assign(st, { go: -1, g0: 0, turn: 0, door: 0, c: 0, f: 0, z: 0, y: 0, on: CALM ? .9 : .25, s0: 0, yaw: .2, pit: .02, vy: 0, clamp: 1, tz: 1 }); ps.l.fill(0); document.body.classList.remove('go'); }
  }
  st.h += (head - st.h) * (1 - exp(-dt * 3)); st.eye += (eyeTo * (.3 + .7 * ss(.6, 1, st.on)) + st.blink * 1.6 - st.eye) * (1 - exp(-dt * 7)); G.uEye.value = st.eye; G.uEm.value = .45 + st.blink * .8 + (g >= 0 ? ss(.7, 3.4, g) * 1.2 : 0);
  if (g < 0) mFin.uniforms.uDim.value = min(1, mFin.uniforms.uDim.value + dt / .7); st.flash *= exp(-dt * 9); st.shake *= exp(-dt * 1.8); mFin.uniforms.uFlash.value = st.flash; G.uOn.value = st.on;
  mech.pose(CALM ? 0 : t, { c: st.c, h: st.h, f: st.f, look }); mechM.makeRotationY(PI + st.turn).scale(v3(K, K, K)).setPosition(0, .36 + st.y, st.z);
}

/* ── 陰影、漆片、整張圖 ── */
function shadow() {
  const d = G.uKeyD.value, z = d, x = v3(0, 1, 0).cross(z).normalize(), y = v3().crossVectors(z, x), r = 1 / 12.5, c = v3(0, 9.4 + st.y, st.z); // 光的方向看過去的正投影
  G.uShM.value.set(x.x * r, x.y * r, x.z * r, -x.dot(c) * r, y.x * r, y.y * r, y.z * r, -y.dot(c) * r, -z.x * r, -z.y * r, -z.z * r, z.dot(c) * r, 0, 0, 0, 1);
  const t = G.tSh.value; gl.setRenderTarget(shRT); gl.clear(); gl.render(shS, cam0); G.tSh.value = t;
}
let chips = [];
function drawChips(t) {
  if (st.go >= 0) return; gl.clearDepth(); const vp = G.uVP.value, m = new T.Matrix4(), U = chipU, hide = st.pk;
  const save = [G.uMir.value, G.uCam.value.clone()]; 
  chips.forEach((c, i) => {
    const r = c.el.getBoundingClientRect(); if (!r.width) return; const on = c.el.getAttribute('aria-checked') === 'true'; c.k += ((on ? 1 : 0) - c.k) * .16; const px = r.height / .0384 * (.90 + c.k * .10);
    // 掛著晃：拖動機甲時跟著擺，平常也一直很慢地轉，漆面的反光才看得到
    const ry = sin(t * .7 + i * 1.1) * .30 + clamp(st.vy * .12, -.5, .5), rx = -.12 + sin(t * .53 + i) * .07, rz = sin(t * .9 + i * 2) * .02;
    const at = v3(-4 + i * 2, 11, 9), s = 1 / .0384 * 1.1; m.makeRotationFromEuler(new T.Euler(rx, ry, rz)); U.uModel.value.copy(m).scale(v3(s, s, s)).setPosition(at);
    const kx = px / s * 2 / W, ky = px / s * 2 / H, sx = (r.left + r.width / 2) / W * 2 - 1, sy = 1 - (r.top + r.height / 2 - c.k * 7 + hide * 0) / H * 2;
    U.uVP.value.set(kx, 0, 0, sx - at.x * kx, 0, ky, 0, sy - at.y * ky, 0, 0, -.05, at.z * .05, 0, 0, 0, 1); U.uCam.value.set(at.x, at.y, at.z + 30); setLiv(i, U.uC1, U.uP1); chipM.uniformsNeedUpdate = true; gl.render(chipS, cam0);
  });
}
function draw(t) {
  shadow(); // 倒影先畫：同一間房上下翻過來
  G.uMir.value = -1; const cam = G.uCam.value.y; G.uCam.value.y = -cam; bayU.uCam = G.uCam; gl.setRenderTarget(rtMir); gl.setClearColor(0, 1); gl.clear(); gl.render(mirS, cam0); G.uMir.value = 1; G.uCam.value.y = cam;
  G.tMir.value = rtMir.texture; gl.setRenderTarget(rtMain); gl.clear(); gl.render(mainS, cam0); gl.render(ptS, cam0); pass(mSh, rtMain); if (chipS && st.ready && !document.body.classList.contains('near')) drawChips(t);
  let src = rtMain; chain.forEach(([a], i) => { mDown.uniforms.t.value = src.texture; mDown.uniforms.uT.value.set(1 / src.width, 1 / src.height); mDown.uniforms.uFirst.value = i ? 0 : 1; pass(mDown, a); src = a; });
  for (let i = chain.length - 2; i >= 0; i--) { mUp.uniforms.t.value = src.texture; mUp.uniforms.tB.value = chain[i][0].texture; mUp.uniforms.uT.value.set(1 / src.width, 1 / src.height); pass(mUp, chain[i][1]); src = chain[i][1]; }
  mFin.uniforms.t.value = rtMain.texture; mFin.uniforms.tB.value = src.texture; pass(mFin, null);
}
function label() {
  const g = $('#line'); if (!st.part || st.pk < .6) { g.style.opacity = 0; $('#tag').style.opacity = 0; return; }
  const s = scr(anchor(st.part)), b = $('#tag'), r = b.getBoundingClientRect(), a = ss(.6, .95, st.pk), x = r.left, y = r.top + 15; g.style.opacity = b.style.opacity = a; $('#line path').setAttribute('d', `M${s[0]} ${s[1]} L${lerp(s[0], max(x - 26, s[0] + 8), a)} ${lerp(s[1], y, a)} L${lerp(s[0], x - 7, a)} ${lerp(s[1], y, a)}`); $('#line circle').setAttribute('cx', s[0]); $('#line circle').setAttribute('cy', s[1]);
}
/* ── 每幀 ── */
let last = 0, clock = 0, slow = 0, nf = 0, acc = 0;
function step(dt, paint = true) { clock += dt; G.uTime.value = clock % 1000; flow(dt, clock); envs(dt); camera(dt, clock); rig(dt, clock); puffs(dt); if (paint) { draw(clock); label(); } }
function frame(ms) {
  requestAnimationFrame(frame); const raf = (ms - last) / 1000; last = ms; if (document.hidden || raf <= 0) return; step(min(raf, .05));
  // 量一秒的平均，撐不住就把解析度降一階（不閹割畫法）
  if (raf < .25) { acc += raf; if (++nf >= 50) { const a = acc / nf; if (a > 1 / 42 && scale > .55) { scale = max(.55, scale * .85); size(); } nf = acc = 0; } }
}
cv.addEventListener('webglcontextlost', () => setTimeout(() => location.reload(), 400));
async function boot() {
  const bar = $('#load i'), C = $('#chips'); size(); addEventListener('resize', size);
  LIV.forEach((l, i) => { const b = document.createElement('button'); b.className = 'chip'; b.type = 'button'; b.setAttribute('role', 'radio'); b.setAttribute('aria-label', l.name); b.innerHTML = `<span>${l.name}</span>`; b.onclick = () => { snd.wake(); pick(i); }; C.append(b); chips.push({ el: b, k: 0 }); });
  ENV.forEach((e, i) => { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'radio'); b.textContent = e.name; b.setAttribute('aria-checked', i === 0); b.onclick = () => { snd.wake(); light(i); }; $('#env').append(b); });
  for (const g of document.querySelectorAll('[role=radiogroup]')) g.addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); const L = [...g.children], n = L[(L.indexOf(document.activeElement) + d + L.length) % L.length]; n.focus(); n.click(); });
  $('#fire').onclick = () => { snd.wake(); launch(); }; $('#mute').onclick = e => { snd.wake(); const m = snd.on; snd.mute(m); e.currentTarget.setAttribute('aria-pressed', !m); e.currentTarget.textContent = m ? '聲音：關' : '聲音：開'; };
  mech = await load(k => (bar.style.transform = `scaleX(${k * .9})`)); const mu = { ...G, uB: u(mech.bones), uModel: u(mechM), uK: u(.4) };
  const mm = mat('precision highp float;' + S.VERT, S.FRAG, mu); mainS = scn(new T.Mesh(mech.geo, mm), bay); mirS = scn(new T.Mesh(mech.geo, mm), bayMir); shS = scn(new T.Mesh(mech.geo, mat(S.SHV, S.SHF, { uB: mu.uB, uModel: mu.uModel, uK: mu.uK, uShM: G.uShM }, { colorWrite: false }))); ptS = scn(pts);
  chipU = { ...G, uB: u(Array.from({ length: 46 }, () => I4)), uModel: u(new T.Matrix4()), uK: u(1), uVP: u(new T.Matrix4()), uCam: u(v3()), uC1: u([0, 1, 2, 3].map(() => v4())), uP1: u([0, 1, 2, 3].map(() => v4())), uScan: u(0), uOn: u(1), uRoom: u(1), uWall: u(1), uKeyD: u(v3(-.35, .6, .75).normalize()), uKeyC: u(v3(1.8, 1.9, 2)), uSkyC: u(v3()), uGndC: u(v3()), uWallC: u(v3()), uShM: u(new T.Matrix4().makeScale(0, 0, 0).setPosition(5, 5, 5)) };
  chipM = mat('precision highp float;' + S.VERT, S.FRAG, chipU, { defines: { CHIP: 1 }, alphaToCoverage: true }); chipS = scn(new T.Mesh(chip(), chipM)); mark(0); document.body.classList.add('in');
  await Promise.all([mainS, mirS, chipS].map(s => gl.compileAsync ? gl.compileAsync(s, cam0) : 0)); bar.style.transform = 'scaleX(1)'; step(0); st.ready = true; $('#load').classList.add('off'); setTimeout(() => $('#load').remove(), 900);
  window.BAY = { st, G, pick, light, focus, launch, step, PART, LIV, gl }; if (!Q.has('shot')) requestAnimationFrame(ms => { last = ms; frame(ms + 1); });
}
boot().catch(e => { console.error(e); $('#load p').textContent = '打不開：' + (e.message || e) + '。換成最新版的 Chrome 再試一次。'; });
