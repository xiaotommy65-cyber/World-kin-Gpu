/* ───────────── 星艦的機體：寬翼 ─────────────
   又扁又寬的一把刀，翼尖往上折，三具引擎並排。使用者從三種裡選的。單位與工具和 hull.ts 一樣：毫米，機頭朝 -Z。
   只在星艦形態出現；變成機甲時機翼先收起來，收到一半換成 hull.ts 的共用零件，由機甲接著變形，變回來時倒著走。
   骨頭照舊：0 主體、2 3 艏砲、4 5 彈艙、23 24 艙門、6 7 腹鰭、20–22 噴口；機翼借用 40 41（機甲的手指，星艦形態沒人用）。
   彈艙與艙門的位置不能動（ship.pod）。塗裝是原廠時，星艦穿白瓷，機甲維持原廠。?hull=0 換回舊的星艦，比較用。 */
import * as THREE from './three';
import { clamp, sstep } from './core';
import { Plating } from './armor';
import { facet } from './facet';
import { mecha } from './mecha';
import { motion } from './motion';
import { cockpit } from './cockpit';
import { fill, paint, paintU } from './paint';
import { ship } from './ship';

const H90 = Math.PI / 2,
  ALONG = [H90, 0, 0];
type Row = number[]; // 沿著機身的截面：[z, 半寬, 半高, 中心高度]
type Seg = [number, number, number]; // 從 z 到 z，用哪種材質
type Jet = [number, number, number]; // 噴口的 x、y 與大小

class Yard extends Plating {
  on!: (i: number) => void;
  // 截面在 z 處的大小
  cut(R: Row[], z: number): Row {
    let i = 1;
    while (i < R.length - 1 && R[i][0] < z) i++;
    const a = R[i - 1],
      b = R[i],
      k = clamp((z - a[0]) / (b[0] - a[0]), 0, 1);
    return [z, ...[1, 2, 3].map(j => (a[j] || 0) + ((b[j] || 0) - (a[j] || 0)) * k)];
  }
  /** 一整條船身：深色骨架，外面一段一段的護甲，段與段之間留縫。c 是切角 */
  body(R: Row[], S: Seg[], c = 0.42, x = 0, skin = 2.4) {
    const rows = (L: Row[], t: number) =>
      L.map(([z, w, h, y = 0]) => [z, Math.max(0.6, w - t), Math.max(0.6, h - t), c, x, -y]);
    this.shell(5, rows(R, skin), [0, 0, 0], ALONG, 0);
    for (const [a, b, m] of S)
      this.shell(
        m,
        rows([this.cut(R, a), ...R.filter(r => r[0] > a + 2 && r[0] < b - 2), this.cut(R, b)], 0),
        [0, 0, 0],
        ALONG,
        1.2,
      );
  }
  /** 平放的板子：[往右, 往前] */
  deck(m: number, poly: number[][], d: number, p: number[], b = 0.8) {
    this.plate(m, poly, d, p, [-H90, 0, 0], b);
  }
  /** 噴口與外面的護環 */
  jet(i: number, [x, y, k]: Jet, z = 178) {
    this.on(20 + i);
    this.bell([x, y, z], [0, 0, 1], 32, 15 * k, 20, 0.86);
    const ring = (m: number, a: number, r: number, l: number) =>
      this.turn(
        m,
        [
          [0, r - 2.4 * k],
          [0, r],
          [l, r],
          [l, r - 2.4 * k],
        ],
        [x, y, a],
        [0, 0, 1],
        20,
      );
    ring(5, z - 16, 10.6 * k, 9);
    ring(9, z + 6, 17.4 * k, 3);
    ring(10, z + 11, 18 * k, 8);
    for (let n = 0; n < 6; n++)
      this.at([x, y, z + 15], [0, 0, (n * Math.PI) / 3], () => this.box(5, 4 * k, 2.6, 18, [0, 17.6 * k, 0]));
  }
  /** 彈艙：門與發射口的位置固定，外殼由各機體決定大小。flat 越小越扁 */
  pods(w: number, h: number, mats: number[]) {
    for (const s of [-1, 1]) {
      const k = s > 0 ? 1 : 0;
      this.on(4 + k);
      this.at([s * 93, -2, 0], null, () => {
        const R: Row[] = [
          [12, w, h],
          [30, w + 1.4, h + 1.2],
          [74, w, h],
          [104, w * 0.62, h * 0.6],
        ];
        this.body(
          R,
          [
            [14, 24, mats[0]],
            [27, 62, mats[0]],
            [65, 98, mats[1]],
          ],
          0.34,
        );
        this.side(
          6,
          1.2,
          [
            [-30, 4.4],
            [-56, 4.4],
            [-58, 2.4],
            [-32, 2.4],
          ],
          s * (w + 1.6),
        );
        this.at([s * (w + 1.9), 0, 46], [0, -s * H90, 0], () => this.mark('07', 5.4, [s * 2, -5, -0.7], null, 0));
        for (let i = 0; i < 4; i++) this.box(9, w * 1.2, 1.4, 1.3, [0, h * 0.84, 70 + i * 5], [0.5, 0, 0]);
      });
      this.on(23 + k);
      this.box(mats[0], w * 2, h * 2, 2.8, [s * 93, -1.6, 8.8], null, 0.9);
      for (let i = 0; i < 3; i++) this.box(10, 5.2, h * 1.15, 0.8, [s * 93 + (i - 1) * 6.4, -1, 7.2]);
    }
  }
  /** 艏砲：左右兩條導軌，中間一道充能的光。x 離中線多遠、y 高度、z 從哪到哪 */
  prongs(x: number, y: number, a: number, b: number, w: number, h: number, m: number[]) {
    for (const s of [-1, 1]) {
      this.on(s > 0 ? 3 : 2);
      this.at([s * x, 0, 0], null, () => {
        const l = b - a,
          R: Row[] = [
            [a, w * 0.25, h * 0.3, y],
            [a + l * 0.22, w * 0.85, h * 0.85, y],
            [b, w, h, y],
          ];
        this.body(
          R,
          [
            [a + 2, a + l * 0.2, 9],
            [a + l * 0.23, a + l * 0.55, m[0]],
            [a + l * 0.59, b - 2, m[1]],
          ],
          0.4,
        );
        for (let i = 0; i < 4; i++) this.box(2, 1.2, h * 0.5, l * 0.13, [-s * (w + 0.2), y, a + l * (0.3 + i * 0.17)]);
        for (let i = 0; i < 6; i++) this.box(5, w * 1.1, 1.2, 3, [0, y + h + 0.5, a + l * (0.32 + i * 0.1)]);
      });
    }
  }
}

/* 1 刃翼：又扁又寬的一把刀。背後看是一道壓低的橫線，翼尖往上折 */
function blade(K: Yard, J: Jet[]) {
  const R: Row[] = [
    [-190, 3, 3, -3],
    [-120, 14, 9, -2],
    [-40, 23, 14, 0],
    [40, 27, 17, 2],
    [120, 25, 16, 2],
    [170, 19, 13, 1],
  ];
  K.on(0);
  K.body(R, [
    [-186, -130, 0],
    [-126, -62, 0],
    [-58, -44, 6],
    [-40, 34, 0],
    [38, 74, 10],
    [78, 122, 0],
    [126, 162, 1],
  ]);
  // 艦橋與背脊
  K.body(
    [
      [-96, 3, 3, 10],
      [-60, 8, 7, 14],
      [-16, 9, 9, 18],
      [60, 7, 9, 22],
      [150, 3, 10, 24],
    ],
    [
      [-92, -52, 10],
      [-49, 2, 0],
      [6, 64, 1],
      [68, 146, 0],
    ],
  );
  K.box(4, 14, 1.6, 9, [0, 19.5, -50], [0.28, 0, 0]);
  K.side(2, 1.4, [
    [-10, 28.5],
    [-130, 35.5],
    [-130, 34],
    [-10, 27],
  ]);
  // 主翼：前緣從機鼻旁一路斜到翼尖
  const LE = (u: number) => 78 - u * 1.27,
    TE = (u: number) => (u < 62 ? -146 + u * 0.5 : -115 - (u - 62) * 0.62);
  for (const s of [-1, 1]) {
    K.on(s > 0 ? 41 : 40);
    K.at([s * 20, -2, 0], [0, 0, -s * 0.09], () => {
      const band = (u0: number, u1: number, a: number, b: number) => {
          const q = (u: number, c: number) => [s * u, LE(u) + (TE(u) - LE(u)) * c],
            mid = u0 < 62 && u1 > 62 ? [62] : [];
          return [...[u0, ...mid, u1].map(u => q(u, a)), ...[u1, ...mid, u0].map(u => q(u, b))];
        },
        both = (m: number, P: number[][], y: number, d: number) => {
          K.deck(m, P, d, [0, y, 0], 1);
          K.deck(m === 6 ? 10 : m, P, d, [0, -y, 0], 1);
        };
      K.deck(5, band(0, 140, 0.02, 0.97), 6, [0, 0, 0], 1);
      K.deck(9, band(4, 140, 0, 0.045), 3.2, [0, 0, 0], 0);
      both(0, band(4, 44, 0.07, 0.5), 4.4, 3.4);
      both(1, band(4, 44, 0.53, 0.72), 4.2, 2.8);
      both(0, band(4, 44, 0.75, 0.97), 4, 2.8);
      both(0, band(48, 94, 0.08, 0.66), 4, 3);
      both(10, band(48, 94, 0.7, 0.96), 3.8, 2.4);
      both(0, band(98, 137, 0.1, 0.9), 3.6, 2.6);
      both(6, band(98, 106, 0.1, 0.9), 5, 1.2);
      for (let i = 0; i < 5; i++) K.box(5, 30, 2, 2, [s * 24, 6, 62 + i * 7], [0.5, 0, 0]);
      for (const [u, c] of [
        [8, 0.12],
        [40, 0.12],
        [52, 0.14],
        [90, 0.14],
        [52, 0.6],
        [90, 0.6],
      ])
        K.bolt([s * u, 5.6, -(LE(u) + (TE(u) - LE(u)) * c)], [0, 1, 0], 1.1);
      // 翼尖往上折，尾端一道光
      K.at([s * 140, 0, 0], [0, 0, -s * 0.42], () => {
        const P = [
          [-96, -16],
          [-112, 26],
          [-142, 60],
          [-158, 60],
          [-168, 20],
          [-164, -16],
        ];
        K.side(5, 4, P);
        for (const t of [-1, 1]) {
          K.side(
            0,
            1.8,
            [
              [-110, 4],
              [-119, 28],
              [-144, 55],
              [-155, 55],
              [-160, 30],
              [-160, 4],
            ],
            t * 2.7,
          );
          K.side(
            1,
            1.8,
            [
              [-102, -13],
              [-107, 0],
              [-160, 0],
              [-160, -13],
            ],
            t * 2.7,
          );
        }
        K.box(2, 2, 44, 1.4, [0, 20, 165], [-0.12, 0, 0]);
      });
    });
  }
  K.on(0);
  // 兩側引擎艙壓在翼根上
  J.push([0, 3, 0.95], [-44, 0, 1.1], [44, 0, 1.1]);
  for (const s of [-1, 1])
    K.body(
      [
        [26, 6, 6, 2],
        [60, 16, 14, 1],
        [130, 20, 18, 0],
        [172, 17, 16, 0],
      ],
      [
        [30, 66, 0],
        [70, 112, 0],
        [116, 126, 6],
        [130, 166, 10],
      ],
      0.5,
      s * 44,
    );
  K.pods(12.4, 8.4, [0, 1]);
  K.prongs(11, -3, -214, -96, 4, 5, [0, 1]);
  // 腹鰭
  for (const s of [-1, 1]) {
    K.on(s > 0 ? 7 : 6);
    K.at([s * 24, -14, 0], [0, 0, s * 0.5], () => {
      K.side(5, 3, [
        [-70, 2],
        [-112, -40],
        [-136, -40],
        [-144, 2],
      ]);
      for (const t of [-1, 1])
        K.side(
          t * s > 0 ? 0 : 1,
          1.6,
          [
            [-82, -6],
            [-113, -37],
            [-132, -37],
            [-138, -6],
          ],
          t * 2,
        );
    });
  }
}

const OLD: Jet[] = [
    [0, 17, 1],
    [-19, -11, 1],
    [19, -11, 1],
  ],
  CUT = 0.42; // 變形走到這裡換零件
type Frame = { g: Geo; jets: Jet[]; flame: any };
const build = (): Frame => {
  const P: number[] = [],
    M: number[] = [],
    B: number[] = [],
    F = { N: [] as any[], G: [] as any[], E: [] as any[] },
    jets: Jet[] = [],
    v = new THREE.Vector3(),
    m4 = new THREE.Matrix4();
  let bone = 0,
    pn = 0;
  const add: any = (g: any, mat: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
    if (g.index) g = g.toNonIndexed();
    m4.makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);
    const a = g.attributes.position,
      S: number[] = [],
      tn = facet.tone(++pn);
    for (let i = 0; i < a.count; i++) {
      v.fromBufferAttribute(a, i).applyMatrix4(m4);
      S.push(v.x, v.y, v.z);
      M.push(mat + tn);
      B.push(bone);
    }
    for (const x of S) P.push(x);
    facet.add(S, F, add.fine);
  };
  const K = new Yard(add);
  K.on = i => (bone = i);
  blade(K, jets);
  jets.forEach((j, i) => K.jet(i, j));
  K.done();
  const g = new THREE.BufferGeometry(),
    N = P.length / 3;
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('aM', new THREE.Float32BufferAttribute(M, 1));
  g.setAttribute('aB', new THREE.Float32BufferAttribute(B, 1));
  g.setAttribute('aO', new THREE.Float32BufferAttribute(new Float32Array(N).fill(1), 1));
  facet.set(g, F);
  // 尾焰搬到新的噴口
  const f = ship.flame.geometry,
    o = f.attributes.position,
    b = f.attributes.aB,
    w = new Float32Array(o.array);
  for (let i = 0; i < o.count; i++) {
    const k = Math.round(b.getX(i)) - 20;
    if (k < 0 || k > 2) continue;
    const [x, y, s] = jets[k];
    w[i * 3] = (x + (o.getX(i) * 1000 - OLD[k][0]) * s) / 1000;
    w[i * 3 + 1] = (y + (o.getY(i) * 1000 - OLD[k][1]) * s) / 1000;
  }
  return { g: g as Geo, jets, flame: new THREE.BufferAttribute(w, 3) };
};
const _r = new THREE.Matrix4(),
  _e = new THREE.Euler(),
  _s = new THREE.Vector3();
export const frames = {
  on: new URLSearchParams(location.search).get('hull') !== '0',
  now: null as Frame | null,
  base: null as any, // 共用零件的網格
  fire: null as any, // 共用零件的尾焰位置
  white: false,
  /** 直向手機的寬度放不下整片機翼，縮小一點 */
  fit: (tall: boolean) => (tall && frames.on ? 0.84 : 1),
  /** 每幀：m 是變形走到哪（0 星艦、1 機甲）。回傳現在是不是新機體 */
  wear(m: number) {
    const o = this.on && m < CUT && !ship.jets ? this.now : null,
      g = o ? o.g : this.base,
      h = ship.hull;
    this.dress(!!o);
    if (h.geometry === g) return !!o;
    h.geometry = g; // 座艙裡看到的機身維持共用零件：新的船身會擋住眼睛
    if (ship.sh) ship.sh.m0.geometry = g;
    ship.flame.geometry.setAttribute('position', o ? o.flame : this.fire);
    motion.jets = (o ? o.jets : OLD).map(j => [j[0] / 1000, j[1] / 1000]);
    if (m > 0 && m < 1) ship.ch = Math.max(ship.ch, 1.3); // 換零件的那一下全身亮起來
    return !!o;
  },
  /** 沒選塗裝時，星艦穿白瓷 */
  dress(o: boolean) {
    const std = paint.id === 'std',
      u = paintU;
    if (o && std && !u.uPaint.value) {
      fill(paint.of('white'), u.uCoatC.value, u.uCoatP.value, u.uCoatE.value);
      u.uPaint.value = 1;
      this.white = true;
    } else if (!o && this.white) {
      if (std) paint.wear('std');
      this.white = false;
    }
  },
  /** 變形：機翼往上收、貼回船身。在 mecha.pose 之後呼叫 */
  fold(m: number) {
    if (ship.hull.geometry === this.base || cockpit.k > 0.9) return;
    const f = sstep(0, CUT, m);
    for (const s of [-1, 1]) {
      const M = mecha.M[s > 0 ? 41 : 40],
        k = 1 - f * 0.72;
      _r.makeRotationFromEuler(_e.set(0, -s * f * 0.5, s * f * 1.35, 'YZX'));
      M.makeTranslation(s * 0.02, -0.002, 0.06)
        .multiply(_r)
        .multiply(_r.makeScale(k, 1, k))
        .multiply(_r.makeTranslation(-s * 0.02, 0.002, -0.06));
      for (const i of s > 0 ? [5, 24] : [4, 23]) mecha.M[i].elements[12] -= s * f * 0.045; // 機翼收了，彈艙跟著靠過來
      mecha.M[s > 0 ? 7 : 6].scale(_s.setScalar(1 - f));
    }
    const k = 1 - f * 0.3;
    mecha.M[0].makeScale(1 - f * 0.12, 1 - f * 0.12, k).setPosition(0, 0, 0.045 * (1 - k));
  },
  init() {
    this.base = ship.hull.geometry;
    this.fire = ship.flame.geometry.attributes.position;
    if (this.on) this.now = build();
    const id = new URLSearchParams(location.search).get('paint');
    if (id) paint.wear(id);
  },
};
