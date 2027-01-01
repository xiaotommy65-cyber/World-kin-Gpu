// 改裝所的房間：全部用程式堆出來的零件，一次畫完。單位是公尺，存的時候除以 50（和機甲同一把尺，接縫與刮痕的粗細才一致）。
// 零件編號 bone：0 不動 1 掃描環 2–13 四支噴塗手臂（每支三節） 14/15 維修架左右夾 16/17 艙門左右 18 轉台 19 星空 20 吊鉤
import { BufferGeometry, BufferAttribute, Matrix4, Vector3, Euler, Quaternion } from './three.js';
export const K = 50;
export const M = { frame: 5, steel: 9, tube: 12, bulb: 13, screen: 14, floor: 15, cloth: 16, panel: 17, ring: 18, warn: 19, glow: 20, vest: 21, wall: 22, space: 23 };

class Build {
  constructor() { this.d = { position: [], aN: [], aG: [], aE: [], aX: [], aB: [] }; this.bone = 0; this.m = new Matrix4(); this.k = 1; this.n = 0; }
  at(x, y, z, rx = 0, ry = 0, rz = 0) { this.m.compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(rx, ry, rz)), new Vector3(1, 1, 1)); return this; }
  put(p, n, g, e, id, tone) {
    const D = this.d, v = new Vector3(...p).applyMatrix4(this.m);
    D.position.push(v.x / K, v.y / K, v.z / K);
    v.set(...n).transformDirection(this.m); D.aN.push(v.x, v.y, v.z);
    v.set(...g).transformDirection(this.m); D.aG.push(v.x, v.y, v.z);
    for (let i = 0; i < 4; i++) D.aE.push(Math.min(1, (e[i] ?? 25) / K / .5));
    D.aX.push(1, id / 255, tone, 0); D.aB.push(this.bone);
  }
  tone() { return ((++this.n * .618) % 1 - .5) * .6 + .5; }
  // 方塊：中心、大小。ch 是上緣往內縮多少（斜面）
  box(x, y, z, w, h, d, id, ch = 0) {
    const t = this.tone(), a = [w / 2, h / 2, d / 2], c = [x, y, z];
    for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) {
      const u = (ax + 1) % 3, v = (ax + 2) % 3, q = [];
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const l = [0, 0, 0]; l[ax] = s; l[u] = i; l[v] = j;
        const p = l.map((k, o) => c[o] + k * (a[o] - (ch && o !== 1 && l[1] > 0 ? ch : 0))), n = [0, 0, 0]; n[ax] = s;
        q.push([p, n, l, [(1 + i) * a[u], (1 - i) * a[u], (1 + j) * a[v], (1 - j) * a[v]]]);
      }
      for (const o of s > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) this.put(...q[o], id, t);
    }
    return this;
  }
  // 圓柱或管子：兩端點、半徑
  rod(a, b, r, id, n = 10, r2 = r) {
    const A = new Vector3(...a), B = new Vector3(...b), t = this.tone(), z = B.clone().sub(A), L = z.length(); z.normalize();
    const x = new Vector3(Math.abs(z.y) > .9 ? 1 : 0, Math.abs(z.y) > .9 ? 0 : 1, 0).cross(z).normalize(), y = z.clone().cross(x);
    const R = i => { const w = i / n * Math.PI * 2; return x.clone().multiplyScalar(Math.cos(w)).addScaledVector(y, Math.sin(w)); };
    for (let i = 0; i < n; i++) {
      const p = R(i), q = R(i + 1), P = (c, v, s) => c.clone().addScaledVector(v, s).toArray(), N = v => v.toArray();
      const G = (v, s) => v.clone().addScaledVector(z, s).normalize().toArray();
      const V = [[P(A, p, r), N(p), G(p, -1), [0, L]], [P(A, q, r), N(q), G(q, -1), [0, L]], [P(B, q, r2), N(q), G(q, 1), [L, 0]], [P(B, p, r2), N(p), G(p, 1), [L, 0]]];
      for (const o of [0, 1, 2, 0, 2, 3]) this.put(...V[o], id, t);
      for (const [C, s, rr] of [[A, -1, r], [B, 1, r2]]) for (const v of [null, p, q]) this.put(v ? P(C, v, rr) : N(C), z.clone().multiplyScalar(s).toArray(), v ? G(v, s) : z.clone().multiplyScalar(s).toArray(), [v ? 0 : rr], id, t);
    }
    return this;
  }
  // 一條垂下來的纜線
  cable(a, b, sag, r, id) { let p = a; for (let i = 1; i <= 12; i++) { const t = i / 12, q = a.map((v, k) => v + (b[k] - v) * t - (k === 1 ? sag * 4 * t * (1 - t) : 0)); this.rod(p, q, r, id, 6); p = q; } return this; }
  // 站著的人，1.75 公尺。有他們在，才看得出機甲多大
  man(x, y, z, ry, pose = 0) {
    this.at(x, y, z, 0, ry, 0);
    for (const s of [-1, 1]) {
      this.rod([s * .11, .02, 0], [s * .10, .86, 0], .085, M.cloth, 7, .1).box(s * .11, .05, .05, .13, .1, .3, M.frame);
      const el = pose && s > 0 ? [s * .30, 1.35, .30] : [s * .33, 1.14, .05], ha = pose && s > 0 ? [s * .22, 1.62, .52] : [s * .28, .92, .24];
      this.rod([s * .24, 1.42, 0], el, .06, M.cloth, 6).rod(el, ha, .05, M.cloth, 6);
    }
    this.box(0, 1.16, 0, .40, .62, .24, M.vest, .03).rod([0, 1.47, 0], [0, 1.58, 0], .06, M.cloth, 6).rod([0, 1.55, .01], [0, 1.70, .01], .105, M.steel, 9, .115).rod([0, 1.70, .01], [0, 1.77, .01], .115, M.steel, 9, .05);
    return this.at(0, 0, 0);
  }
  geo() { const g = new BufferGeometry(), W = { position: 3, aN: 3, aG: 3, aE: 4, aX: 4, aB: 1 }; for (const k in W) g.setAttribute(k, new BufferAttribute(new Float32Array(this.d[k]), W[k])); return g; }
}

export const RING = [7.5, 7.0];
export const LAMPS = [[-8.3, 4.4, 1.2], [8.3, 4.4, 1.2], [-8.4, 9.5, -3.2], [8.4, 9.5, -3.2], [-8.2, 14.4, 1.2], [8.2, 14.4, 1.2]];

export function room() {
  const b = new Build(); b.at(0, 0, 0);
  // 地板分成小片，遠近的霧才算得順
  for (let z = -24; z < 36; z += 6) b.box(0, -.5, z + 3, 26, 1, 6, M.floor);
  // ── 兩側牆：凹進去的燈溝、上下兩段護板、管線 ──
  for (const s of [-1, 1]) {
    b.box(s * 13.6, 13.5, 3, 1, 27, 56, M.wall);
    for (let k = -5; k < 6; k++) {
      const z = 4.6 * (k + .5);
      b.box(s * 12.18, 11.6, z, .26, 18.8, .34, M.tube);
      for (const o of [-1, 1]) b.box(s * 12.62, 11.6, z + o * .5, .7, 19.6, .26, M.frame);
      b.box(s * 12.6, 1.6, z, .8, 1.1, 1.4, M.panel, .1).box(s * 12.55, 21.9, z, .9, .9, 1.5, M.panel, .1);
      const m = z + 2.3; b.box(s * 12.85, 5.2, m, .5, 6.6, 3.1, M.panel, .12).box(s * 12.9, 12.4, m, .35, 7, 3.1, M.wall).box(s * 12.8, 19.4, m, .6, 5.6, 3.1, M.panel, .12);
      b.box(s * 12.5, 9.1, m, .3, .5, 2.2, M.frame); if (k % 3 === 0) b.box(s * 12.5, 3.4, m, .2, 1.3, 1.9, M.warn);
    }
    for (const [y, r] of [[23.4, .28], [24.1, .18], [.55, .22]]) b.rod([s * 12.2, y, -24], [s * 12.2, y, 31], r, M.frame, 9);
  }
  // ── 天花板：橫樑、長燈、吊軌 ──
  b.box(0, 27.6, 3, 27, 1, 56, M.wall);
  for (let k = -6; k < 7; k++) { const z = 4.6 * k; b.box(0, 26.4, z, 26, 1.2, .5, M.panel).box(0, 25.75, z, 26, .14, .9, M.frame); for (const x of [-7.8, -2.6, 2.6, 7.8]) b.rod([x, 25.8, z], [x + 1.3, 27, z + 2.3], .09, M.frame, 5); }
  for (let k = -4; k < 4; k++) for (const x of [-5.2, 0, 5.2]) { const z = 7.5 * (k + .5); b.box(x, 25.45, z, .78, .1, 6.6, M.tube).box(x, 25.62, z, 1.15, .24, 6.9, M.frame); }
  for (const x of [-7.6, 7.6]) b.box(x, 24.9, 3, .5, .7, 54, M.panel);
  // ── 後牆與彈射門 ──
  for (const s of [-1, 1]) b.box(s * 11.4, 13.5, -24.4, 4.6, 27, 1.4, M.wall).box(s * 9.35, 11.4, -23.5, .7, 23, 1.0, M.panel, .1).box(s * 9.02, 11.2, -23.1, .10, 22, .12, M.glow).box(s * 11.1, 4, -23.5, 2.2, 7, .5, M.panel, .1).box(s * 11.1, 15, -23.5, 2.2, 12, .5, M.panel, .1);
  b.box(0, 24.6, -24.2, 26, 4.8, 1.2, M.wall).box(0, 22.6, -23.5, 19.4, .9, 1, M.panel, .1).box(0, 22.05, -23.1, 18, .1, .12, M.glow);
  for (const s of [-1, 1]) { b.bone = s < 0 ? 16 : 17; b.box(s * 4.5, 11, -24, 9, 22, .5, M.screen).box(s * .06, 11, -23.72, .12, 22, .08, M.frame).box(s * 4.5, .45, -23.68, 9, .9, .1, M.warn); }
  b.bone = 19; b.box(0, 0, 0, 900, 700, 1, M.space); b.bone = 0;
  // ── 維修塔：左右各一座，三層走道 ──
  for (const s of [-1, 1]) {
    for (const z of [-5, 1.9]) { b.box(s * 8.9, 10.6, z, .46, 21.2, .46, M.panel).box(s * 11.6, 10.6, z, .36, 21.2, .36, M.panel).box(s * 8.9, .25, z, 1.1, .5, 1.1, M.frame, .1); b.box(s * 8.62, 10.6, z, .12, 20.6, .2, M.steel); }
    for (let k = 0; k < 4; k++) { const y = 5 * k + .3; for (const z of [-5, 1.9]) b.rod([s * 8.9, y, z], [s * 11.6, y + 4.6, z], .09, M.frame, 6); b.rod([s * 11.6, y, -5], [s * 11.6, y + 4.6, 1.9], .09, M.frame, 6); }
    for (const y of [5, 10, 15]) {
      b.box(s * 10.1, y, -1.55, 3.4, .16, 7.4, M.frame).box(s * 8.38, y, -1.55, .1, .3, 7.5, M.warn);
      for (const h of [.55, 1.08]) b.rod([s * 8.5, y + h, -5.2], [s * 8.5, y + h, 2.1], .032, M.steel, 6).rod([s * 8.5, y + h, 2.1], [s * 11.7, y + h, 2.1], .032, M.steel, 6);
      for (let z = -5.2; z < 2.2; z += 1.46) b.rod([s * 8.5, y, z], [s * 8.5, y + 1.08, z], .03, M.steel, 5);
      for (let x = 9.5; x < 12; x += 1.1) b.rod([s * x, y, 2.1], [s * x, y + 1.08, 2.1], .03, M.steel, 5);
    }
    b.box(s * 10.6, 5.75, -3.6, 1.0, 1.3, 1.3, M.panel, .08).box(s * 10.4, 10.6, -.4, .9, 1.0, 1.6, M.panel, .08).box(s * 10.5, 15.5, -4, 1.1, .8, 1.2, M.frame, .06);
    b.box(s * 9.3, 21, -1.55, 1.2, .5, 8, M.panel, .08);
    b.cable([s * 9, 20.6, -3], [s * 2.2, 25, -6], 3.4, .07, M.frame).cable([s * 9, 15.2, -4.6], [s * 8.9, 20.5, 0], .9, .06, M.frame).cable([s * 11.8, 12, -9], [s * 11.8, 14, 7], 2.2, .08, M.frame);
  }
  for (const [x, y, z] of LAMPS) b.rod([x, y + .32, z], [x, y + .05, z], .1, M.frame, 8, .2).rod([x, y + .05, z], [x, y - .02, z], .15, M.bulb, 8);
  b.man(-9.3, 5.08, .6, 1.2, 1).man(9.4, 10.08, .2, -1.3).man(9.2, 0, 4.4, -2.1, 1).man(-10.4, 0, 3.4, 2.2).man(-9.4, 15.08, -2.4, 1.5);
  // ── 地上的東西：工具車、漆桶、料箱 ──
  b.at(10.4, 0, 6.2, 0, .3).box(0, .62, 0, 1.6, .9, .8, M.panel, .05).box(0, 1.1, 0, 1.7, .06, .9, M.steel).rod([-.6, .1, .3], [-.6, .1, .42], .1, M.frame, 8).rod([.6, .1, .3], [.6, .1, .42], .1, M.frame, 8).rod([-.3, 1.13, 0], [-.3, 1.5, 0], .14, 1, 10).rod([.1, 1.13, .1], [.1, 1.42, .1], .12, M.vest, 10).rod([.45, 1.13, -.1], [.45, 1.55, -.1], .1, M.steel, 10);
  b.at(-10.9, 0, 6.6, 0, -.25); for (const [x, z, h] of [[0, 0, 1.1], [.75, .15, 1.1], [.35, -.65, 1.1]]) b.rod([x, 0, z], [x, h, z], .34, M.panel, 14).rod([x, .35, z], [x, .42, z], .355, M.steel, 14).rod([x, .75, z], [x, .82, z], .355, M.steel, 14);
  b.at(10.8, 0, -8.5, 0, .1).box(0, 1, 0, 2.2, 2, 3, M.panel, .1).box(.1, 2.6, .3, 1.7, 1.1, 1.8, M.wall, .08); b.at(-10.9, 0, -9, 0, -.1).box(0, .8, 0, 2, 1.6, 3.4, M.wall, .1).box(0, 2, .6, 1.5, .8, 1.5, M.panel, .08);
  b.at(0, 0, 0);
  // ── 轉台 ──
  b.bone = 18; b.rod([0, 0, 0], [0, .30, 0], 5.6, M.panel, 48, 5.45).rod([0, .1, 0], [0, .17, 0], 5.66, M.glow, 48).rod([0, .30, 0], [0, .36, 0], 4.5, M.frame, 48, 4.46);
  for (let i = 0; i < 12; i++) { const w = i / 12 * 6.2832; b.at(Math.cos(w) * 4.98, .33, Math.sin(w) * 4.98, 0, -w).box(0, 0, 0, .55, .07, 1.5, i % 3 ? M.frame : M.warn); }
  b.at(0, 0, 0);
  // ── 掃描環：燈管朝內，外面包著機殼，掛在塔柱的軌道上 ──
  b.bone = 1; const [rx, rz] = RING;
  for (const s of [-1, 1]) {
    b.box(0, -.16, s * (rz + .29), rx * 2 - 1, .05, .03, M.ring).box(0, .22, s * rz, rx * 2 + .3, .16, .36, M.steel).box(0, 0, s * rz, rx * 2 - .5, .15, .15, M.ring).box(0, .02, s * (rz + .22), rx * 2 + .5, .42, .12, M.panel);
    b.box(s * rx, .22, 0, .36, .16, rz * 2 + .3, M.steel).box(s * rx, 0, 0, .15, .15, rz * 2 - .5, M.ring).box(s * (rx + .22), .02, 0, .12, .42, rz * 2 + .5, M.panel);
    for (const t of [-1, 1]) b.box(s * rx, .12, t * rz, .8, .62, .8, M.panel, .08);
    for (const z of [-5, 1.9]) b.box(s * (rx + .72), .12, z, .95, .5, .6, M.frame, .05);
  }
  // ── 噴塗手臂 ×4：座、上臂、前臂帶噴頭。每節沿 +Z 伸出去 ──
  for (let i = 0; i < 4; i++) {
    b.bone = 2 + i * 3; b.rod([0, -.35, 0], [0, .15, 0], .34, M.panel, 12).rod([0, -.55, 0], [0, -.35, 0], .24, M.steel, 12);
    b.bone = 3 + i * 3; b.rod([-.24, 0, 0], [.24, 0, 0], .25, M.steel, 12).box(0, 0, 1.15, .28, .34, 2.1, M.panel).box(0, .2, 1.1, .12, .1, 1.5, M.frame);
    b.bone = 4 + i * 3; b.rod([-.2, 0, 0], [.2, 0, 0], .2, M.steel, 12).box(0, 0, .8, .2, .24, 1.5, M.panel).rod([0, 0, 1.5], [0, 0, 1.85], .12, M.steel, 10).rod([0, 0, 1.85], [0, 0, 2.05], .05, M.frame, 8, .09);
  }
  // ── 維修架的夾臂 ──
  for (const s of [-1, 1]) {
    b.bone = s < 0 ? 14 : 15;
    b.box(s * 3.2, 0, 0, 4.2, .42, .5, M.panel).box(s * 3.2, .3, 0, 3.6, .14, .2, M.steel).box(s * 1.05, 0, 0, .3, 1.5, 1.3, M.frame, .05).box(s * .86, 0, 0, .1, 1.2, 1.0, M.vest);
    b.rod([s * 1.2, -.5, .2], [s * 4.8, -.5, .2], .08, M.steel, 8).box(s * 4.9, 0, 0, .5, 1, .9, M.panel, .06);
  }
  b.bone = 20; b.box(0, .7, 0, 1.4, .9, 1, M.panel, .1).rod([-.3, 1, 0], [-.3, 14, 0], .05, M.frame, 6).rod([.3, 1, 0], [.3, 14, 0], .05, M.frame, 6).rod([0, .3, 0], [0, -.5, 0], .13, M.steel, 9).rod([0, -.5, 0], [.45, -.85, 0], .12, M.steel, 8).rod([.45, -.85, 0], [.5, -.4, 0], .1, M.steel, 8);
  return b.geo();
}
// 漆片：微微拱起的一片，形狀與分色在著色器裡切
export function chip() {
  const X = 20, Y = 28, P = [], N = [], I = [], E = [], A = [], w = .0137, h = .0192;
  for (let j = 0; j <= Y; j++) for (let i = 0; i <= X; i++) { const u = i / X * 2 - 1, v = j / Y * 2 - 1, z = .0055 * (1 - u * u) + .003 * (1 - v * v), n = new Vector3(.011 * u / w, .006 * v / h, 1).normalize(); P.push(u * w, v * h, z); N.push(n.x, n.y, n.z); E.push(1, 1, 1, 1); A.push(1, 0, .5, 0); }
  for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++) { const a = j * (X + 1) + i; I.push(a, a + 1, a + X + 2, a, a + X + 2, a + X + 1); }
  const g = new BufferGeometry(), F = (a, n) => new BufferAttribute(new Float32Array(a), n);
  g.setAttribute('position', F(P, 3)); g.setAttribute('aN', F(N, 3)); g.setAttribute('aG', F(N, 3)); g.setAttribute('aE', F(E, 4)); g.setAttribute('aX', F(A, 4)); g.setAttribute('aB', F(new Array(P.length / 3).fill(0), 1)); g.setIndex(I); return g;
}
