/* ───────────── 機甲的精緻裝甲 ─────────────
   這裡是組裝用的工具，各部位的造型在 armor/（頭在 heads.ts）。單位是毫米（1 ＝艦體座標 0.001），原點就是那根骨頭的關節，機頭朝 -Z。
   做法：最裡面是深色骨架與機構，外面一層一層疊薄板，板與板之間留縫，縫裡看得到活塞、管線與軸承。
   左右對稱的零件用 s（-1 左、1 右）鏡射：座標乘 s，繞 Y、Z 的角度也乘 s。
   材質編號和 mecha.ts 的 build() 相同。 */
import * as THREE from './three';
import { loft } from './facet';
import { armoryKit, armoryPool } from './solid';
import { chest } from './armor/chest';
import { shoulder } from './armor/shoulder';
import { hand } from './armor/hand';
import { hips } from './armor/hips';
import { leg } from './armor/leg';
import { foot } from './armor/foot';

const H90 = Math.PI / 2;
const mm = (a: any) => (typeof a === 'number' ? a / 1000 : a.map(mm)); // 毫米 → 艦體座標。建模器的門檻是照艦體大小寫的，要先換算
export class Plating {
  declare add: any;
  declare k: any;
  constructor(add: any) {
    this.add = add;
    this.k = new armoryKit();
  }
  // 換一個座標：fn 裡的零件都以 p 為原點、轉 r
  at(p: any, r: any, fn: any) {
    this.k.at(mm(p), r, fn);
  }
  // 建模器剛寫好的三角形交給機體網格；壓扁成一條線的三角形丟掉
  put(m: number) {
    const L = this.k.layers.S,
      { P, I } = L,
      Q: any[] = [];
    for (let i = 0; i < L.m; i += 3) {
      const [a, b, c] = [I[i] * 3, I[i + 1] * 3, I[i + 2] * 3],
        x = P[b] - P[a],
        y = P[b + 1] - P[a + 1],
        z = P[b + 2] - P[a + 2],
        u = P[c] - P[a],
        v = P[c + 1] - P[a + 1],
        w = P[c + 2] - P[a + 2];
      if (Math.hypot(y * w - z * v, z * u - x * w, x * v - y * u) < 1e-10) continue;
      for (const j of [a, b, c]) Q.push(P[j], P[j + 1], P[j + 2]);
    }
    L.n = L.m = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(Q, 3));
    this.add.fine = m === 5 || m === 9 ? 1.4 : 2.2;
    this.add(g, m, 0, 0, 0);
    this.add.fine = 1;
  }
  // 建完收掉暫存
  done() {
    for (const n in armoryPool) delete armoryPool[n];
  }
  // 薄板：XY 平面的多邊形、厚 d、倒角 b。0.95 以下的小倒角交給著色器畫（lib-metal.glsl 的 edgeN），不花面數
  plate(m: any, poly: any, d: any, p = [0, 0, 0], r: any = null, b = 0.6) {
    this.k.at(mm(p), r, () => this.k.prism(mm(poly), mm(d), { b: b > 0.95 ? mm(b) : 0 }));
    this.put(m);
  }
  box(m: number, w: number, h: number, d: number, p: number[], r: number[] | null = null, b = 0) {
    this.k.at(mm(p), r, () => this.k.box(mm(w), mm(h), mm(d), b > 0.95 ? mm(b) : 0));
    this.put(m);
  }
  // 車削件：輪廓 [沿軸的位置, 半徑]，軸朝 dir
  turn(m: number, prof: any, p: any, dir: any, s = 14, b = 0) {
    this.k.aim(mm(p), dir, () => this.k.rev(mm(prof), { s, b: mm(b) }));
    this.put(m);
  }
  bolt(p: any, dir: any, r = 0.9, h = 0.7) {
    this.turn(
      5,
      [
        [0, r],
        [h, r],
        [h, 0],
      ],
      p,
      dir,
      6,
    );
  }
  // 管線：中間橡膠管，兩端金屬接頭
  hose(pts: any, r: number, n = 7) {
    this.k.tube(mm(pts), mm(r), { n, s: 6 });
    const [a, b, c, d] = this.k.ends.map((v: any) => v.clone());
    this.put(5);
    for (const [p, t] of [
      [a, b],
      [c, d.negate()],
    ])
      this.turn(
        9,
        [
          [-r * 0.4, 0],
          [-r * 0.4, r * 1.6],
          [r * 1.6, r * 1.6],
          [r * 1.6, r],
        ],
        p.toArray().map((x: number) => x * 1000),
        t.toArray(),
        6,
      );
  }
  // 活塞：a 端是套筒，b 端是拋光的桿子與接頭
  piston(a: any, b: any, r: number) {
    const d = b.map((x: number, i: any) => x - a[i]),
      l = Math.hypot(...d);
    this.turn(
      5,
      [
        [0, 0],
        [0, r],
        [l * 0.12, r],
        [l * 0.12, r * 0.8],
        [l * 0.5, r * 0.8],
        [l * 0.5, r],
        [l * 0.58, r],
        [l * 0.58, 0],
      ],
      a,
      d,
      10,
    );
    this.turn(
      9,
      [
        [l * 0.55, r * 0.48],
        [l * 0.9, r * 0.48],
        [l * 0.9, r * 0.85],
        [l, r * 0.85],
        [l, 0],
      ],
      a,
      d,
      8,
    );
  }
  // 有體積的大塊裝甲：一段段切角截面疊起來，每列是 [高, 半寬, 半深, 切角比例, 偏右, 偏後]。b 是上下緣的倒角
  shell(m: number, rows: number[][], p: any = [0, 0, 0], r: any = null, b = 0) {
    this.k.at(mm(p), r, () => {
      const S: any = rows.map(([y, w, d, c = 0.35, x = 0, z = 0]) => [...mm([y, w, d]), c, ...mm([x, z])]);
      if (b) S.b = b / 1000;
      this.add.fine = 1.5;
      this.add(loft(S).applyMatrix4(this.k.m), m, 0, 0, 0);
      this.add.fine = 1;
    });
  }
  // 側面輪廓 [往前, 高] 往左右擠出 w 寬
  side(m: number, w: number, poly: any, x = 0, r: any = null, b = 0.7) {
    this.at([x, 0, 0], r, () => this.plate(m, poly, w, [0, 0, 0], [0, H90, 0], b));
  }
  // 噴在漆面上的編號：七段鏤空字，朝 -Z，h 是字高。只是一層很薄的面，不算縫隙陰影也看不到厚度
  mark(text: string, h: number, p: any, r: any = null, m = 10) {
    const P: number[] = [],
      t = h * 0.17,
      w = h * 0.52,
      g = h * 0.035,
      q = (x0: number, y0: number, x1: number, y1: number) => {
        // 從外面看，右邊是 -X
        const [a, b] = [-x1, -x0];
        for (const [x, y] of [
          [a, y0],
          [a, y1],
          [b, y1],
          [a, y0],
          [b, y1],
          [b, y0],
        ])
          P.push(...mm([x, y, 0]));
      },
      SEG: any = { 0: 63, 1: 6, 2: 91, 3: 79, 4: 102, 5: 109, 6: 125, 7: 39, 8: 127, 9: 111, '-': 64 };
    let x = (-text.length * h * 0.7) / 2;
    for (const ch of text) {
      const n = SEG[ch];
      if (n & 1) q(x + t + g, h - t, x + w - t - g, h);
      if (n & 2) q(x + w - t, h / 2 + g, x + w, h);
      if (n & 4) q(x + w - t, 0, x + w, h / 2 - g);
      if (n & 8) q(x + t + g, 0, x + w - t - g, t);
      if (n & 16) q(x, 0, x + t, h / 2 - g);
      if (n & 32) q(x, h / 2 + g, x + t, h);
      if (n & 64) q(x + t + g, (h - t) / 2, x + w - t - g, (h + t) / 2);
      x += h * 0.7;
    }
    this.k.at(mm(p), r, () => {
      const o = new THREE.BufferGeometry();
      o.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      this.add.fine = 40;
      this.add(o.applyMatrix4(this.k.m), m, 0, 0, 0);
      this.add.fine = 1;
    });
  }
  // 噴口：外殼、內壁與底部的發熱面，從 p 朝 dir 噴，l 長、r 出口半徑、t 喉部佔出口的比例（尾焰的根部要藏得進去）
  bell(p: any, dir: any, l: number, r: number, s = 16, t = 0.5) {
    const n = t + (1 - t) * 0.25,
      T = (m: number, P: number[][]) =>
        this.turn(
          m,
          P.map(([x, y]) => [x * l, y * r]),
          p,
          dir,
          s,
        );
    T(5, [
      [-0.3, n - 0.12],
      [-0.3, n],
      [-0.1, n + 0.1],
      [0, n],
      [0.3, n + 0.1],
      [0.94, 1.01],
      [1, 1],
      [1, 0.9],
      [0.4, t + 0.08],
      [0.2, t],
    ]);
    T(3, [
      [0.21, t + 0.03],
      [0.23, 0],
    ]);
  }
  // 散熱柵：n 片斜葉，w 寬，間距 g，中心在 p；熱的那種後面透出火光
  vent(n: number, w: number, g: number, p: any, r: any, hot: number) {
    this.at(p, r, () => {
      for (let i = 0; i < n; i++) this.box(9, w, g * 0.5, 2.6, [0, ((n - 1) / 2 - i) * g, 0], [0.55, 0, 0]);
      if (hot) this.box(2, w - 1, n * g - 0.8, 0.6, [0, 0, hot * 1.5]);
    });
  }
}
/** 各部位的造型，掛在哪根骨頭由 mecha-plates.ts 決定 */
export const armor = { ...chest, ...shoulder, ...hand };
export const legs = { ...hips, ...leg, ...foot };
