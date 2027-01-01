/* ───────────── 星艦的新機體 ─────────────
   三種候選造型，只在星艦形態出現，變形時換回 hull.ts 的共用零件。單位與工具和 hull.ts 一樣：毫米，機頭朝 -Z。
   平常從背後看，所以背面的輪廓最重要：刃翼是橫的、雙脊是兩道直的、天柱是十字。
   骨頭照舊：0 主體、2 3 艏砲、4 5 彈艙、23 24 艙門、6 7 可動翼、20–22 噴口；彈艙與艙門的位置不能動（ship.pod）。
   網址 ?hull=1～3；塗裝用 ?paint=代號（data/paints.ts）先看，不寫進存檔。 */
import * as THREE from './three';
import { clamp } from './core';
import { Plating } from './armor';
import { facet } from './facet';
import { motion } from './motion';
import { paint } from './paint';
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
  for (const s of [-1, 1])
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

/* 2 雙脊：兩片高聳的船身夾著一門長砲。背後看是兩道直立的牆，中間是空的 */
function twin(K: Yard, J: Jet[]) {
  const R: Row[] = [
    [-164, 4, 9, 4],
    [-118, 9, 30, 2],
    [-40, 14, 54, 0],
    [50, 16, 66, 0],
    [128, 16, 62, 0],
    [170, 13, 50, 0],
  ];
  for (const s of [-1, 1]) {
    K.on(0);
    K.at([s * 56, 0, 0], [0, 0, -s * 0.13], () => {
      K.body(
        R,
        [
          [-160, -122, 9],
          [-118, -62, 0],
          [-58, -14, 0],
          [-10, 2, 10],
          [6, 66, 0],
          [70, 84, 6],
          [88, 132, 0],
          [136, 166, 1],
        ],
        0.5,
      );
      // 外側第二層重甲
      for (const [z0, z1, y0, y1, m] of [
        [-96, -18, 4, 30, 0],
        [-80, -18, -32, -2, 10],
        [10, 62, 6, 50, 0],
        [10, 62, -50, 0, 1],
        [92, 128, 4, 46, 10],
        [92, 128, -48, -2, 0],
      ]) {
        const a = K.cut(R, z0)[1],
          b = K.cut(R, z1)[1],
          g = (y1 - y0) * 0.22;
        K.at([s * ((a + b) / 2 + 1.6), 0, (z0 + z1) / 2], [0, s * Math.atan2(b - a, z1 - z0), 0], () => {
          const h = (z1 - z0) / 2;
          K.side(
            m,
            3.6,
            [
              [h - g, y1],
              [-h, y1],
              [-h, y0],
              [h, y0],
              [h, y1 - g],
            ],
            0,
            null,
            1,
          );
          for (const [f, y] of [
            [h - g - 3, y1 - 3],
            [3 - h, y1 - 3],
            [3 - h, y0 + 3],
            [h - 3, y0 + 3],
          ])
            K.bolt([s * 1.8, y, -f], [s, 0, 0], 1.1);
        });
      }
      K.at([s * 20, 0, 36], [0, -s * H90, 0], () => K.mark('07', 15, [0, 20, -1.4], null, 1));
      // 內側：整條發光的砲管冷卻槽，從背後看得到
      for (const y of [-26, 26]) {
        K.box(5, 3, 9, 150, [-s * 15, y, 66]);
        K.box(2, 1.6, 2.6, 140, [-s * 16.6, y, 66]);
      }
      // 上下緣的脊
      K.side(
        0,
        7,
        [
          [40, 56],
          [-8, 78],
          [-96, 84],
          [-136, 74],
          [-120, 58],
        ],
        0,
        null,
        1.2,
      );
      K.side(9, 2, [
        [44, 57],
        [-8, 81],
        [-98, 87],
        [-98, 83],
        [-8, 77],
      ]);
      K.side(
        1,
        7,
        [
          [10, -60],
          [-30, -80],
          [-104, -80],
          [-124, -58],
        ],
        0,
        null,
        1.2,
      );
      // 尾端：上下各一道直立的噴縫，推力越大越亮
      for (const y of [-34, 34]) {
        K.box(5, 20, 30, 6, [0, y, 168], null, 1);
        K.box(3, 11, 23, 1, [0, y, 171.6]);
        for (let i = 0; i < 4; i++) K.box(5, 12, 1.4, 3, [0, y - 8.4 + i * 5.6, 172]);
      }
      for (let i = 0; i < 7; i++) K.box(9, 13, 1.6, 1.6, [0, 83, 20 + i * 9], [0.5, 0, 0]);
    });
  }
  // 中央的砲身與前後兩道橫樑
  K.on(0);
  K.body(
    [
      [-70, 9, 9],
      [-20, 13, 12],
      [90, 15, 14],
      [170, 11, 11],
    ],
    [
      [-66, -10, 1],
      [-6, 10, 10],
      [14, 84, 0],
      [88, 128, 10],
      [132, 166, 1],
    ],
  );
  for (const [z, l, m] of [
    [20, 44, 0],
    [112, 34, 10],
  ]) {
    K.deck(
      5,
      [
        [-46, l * 0.3],
        [-12, l / 2],
        [12, l / 2],
        [46, l * 0.3],
        [46, -l / 2],
        [-46, -l / 2],
      ],
      9,
      [0, 0, z],
      1,
    );
    for (const s of [-1, 1])
      for (const y of [-6, 6])
        K.deck(
          m,
          [
            [s * 17, l * 0.38],
            [s * 41, l * 0.24],
            [s * 41, -l * 0.4],
            [s * 17, -l * 0.4],
          ],
          3,
          [0, y, z],
          1,
        );
  }
  K.body(
    [
      [-34, 4, 3, 12],
      [-10, 8, 6, 17],
      [34, 6, 5, 17],
    ],
    [
      [-32, 0, 10],
      [3, 32, 0],
    ],
  );
  K.box(4, 11, 1.6, 7, [0, 20.4, -14], [0.3, 0, 0]);
  J.push([0, 0, 0.8], [-56, 0, 0.92], [56, 0, 0.92]);
  K.pods(12, 14, [0, 10]);
  K.prongs(8.5, 0, -224, -66, 4.4, 8.5, [0, 1]);
}

/* 3 天柱：直立的重甲戰艦。背後看是一把插下來的劍：高背鰭、深龍骨、左右兩塊肩甲 */
function pillar(K: Yard, J: Jet[]) {
  const R: Row[] = [
    [-186, 4, 8, -2],
    [-118, 13, 22, 0],
    [-30, 20, 34, 2],
    [60, 24, 44, 2],
    [130, 24, 58, 2],
    [170, 20, 60, 2],
  ];
  K.on(0);
  K.body(
    R,
    [
      [-182, -124, 0],
      [-120, -66, 0],
      [-62, -50, 6],
      [-46, 22, 0],
      [26, 66, 10],
      [70, 118, 0],
      [122, 164, 1],
    ],
    0.5,
  );
  const fin = (up: number, P: number[][], Q: number[][][], M: number[]) => {
    const f = (a: number[][]) => a.map(([x, y]) => [x, y * up]);
    K.side(5, 8, f(P), 0, null, 1);
    Q.forEach((q, i) => {
      for (const t of [-1, 1]) K.side(M[i], 3, f(q), t * 5.2, null, 1);
    });
  };
  fin(
    1,
    [
      [34, 30],
      [-22, 86],
      [-66, 128],
      [-108, 134],
      [-150, 104],
      [-164, 56],
    ],
    [
      [
        [24, 42],
        [-22, 84],
        [-60, 84],
        [-60, 46],
      ],
      [
        [-28, 89],
        [-66, 124],
        [-90, 127],
        [-90, 89],
      ],
      [
        [-65, 46],
        [-65, 84],
        [-150, 84],
        [-158, 60],
      ],
      [
        [-95, 89],
        [-95, 127.6],
        [-108, 129],
        [-146, 101],
        [-149, 89],
      ],
    ],
    [0, 0, 1, 0],
  );
  fin(
    -1,
    [
      [76, 24],
      [28, 72],
      [-26, 104],
      [-70, 100],
      [-150, 58],
    ],
    [
      [
        [64, 32],
        [28, 67],
        [-20, 67],
        [-20, 34],
      ],
      [
        [22, 72],
        [-25, 99],
        [-66, 95],
        [-66, 72],
      ],
      [
        [-25, 40],
        [-25, 67],
        [-122, 67],
        [-140, 58],
      ],
    ],
    [0, 10, 1],
  );
  K.side(9, 3, [
    [36, 31],
    [-22, 89],
    [-66, 131],
    [-66, 127],
    [-22, 84],
  ]);
  K.box(2, 2, 62, 1.6, [0, 96, 159], [-0.28, 0, 0]);
  K.box(6, 10.6, 3, 30, [0, 112, 106]);
  // 艦橋嵌在背鰭根部
  K.body(
    [
      [-62, 5, 4, 36],
      [-34, 11, 8, 42],
      [20, 9, 9, 48],
    ],
    [
      [-60, -20, 10],
      [-16, 18, 0],
    ],
  );
  K.box(4, 17, 1.8, 8, [0, 49.4, -34], [0.3, 0, 0]);
  for (const s of [-1, 1]) {
    // 橫臂：撐著彈艙
    K.at([s * 24, -2, 0], null, () => {
      const P = (a: number, b: number, c: number, d: number) => [
        [s * a, c],
        [s * b, c - (b - a) * 0.45],
        [s * b, d],
        [s * a, d],
      ];
      K.deck(5, P(-4, 60, 6, -96), 9, [0, 0, 0], 1);
      for (const y of [-6.4, 6.4]) {
        K.deck(0, P(8, 54, 0, -40), 4, [0, y, 0], 1);
        K.deck(10, P(8, 54, -44, -90), 3.4, [0, y, 0], 1);
      }
      for (let i = 0; i < 5; i++) K.box(9, 26, 1.8, 1.8, [s * 32, 9, 50 + i * 7], [0.5, 0, 0]);
    });
    // 肩甲：離船身一段距離的大盾，用活塞撐住
    K.at([s * 40, 20, 24], [0, 0, -s * 0.3], () => {
      const P = [
        [92, 4],
        [58, 34],
        [-60, 40],
        [-96, 20],
        [-96, -10],
        [56, -14],
      ];
      K.side(5, 4, P, 0, null, 1);
      K.side(
        0,
        4,
        [
          [86, 5],
          [57, 30],
          [8, 32.6],
          [8, -9],
          [55, -10.6],
        ],
        s * 3.6,
        null,
        1.1,
      );
      K.side(
        0,
        4,
        [
          [3, 33],
          [-58, 36],
          [-62, 35],
          [-62, -7.6],
          [3, -9],
        ],
        s * 3.6,
        null,
        1.1,
      );
      K.side(
        6,
        3.6,
        [
          [-66, 33],
          [-71, 31],
          [-71, -7],
          [-66, -7],
        ],
        s * 3.6,
      );
      K.side(
        1,
        4,
        [
          [-75, 29],
          [-92, 18],
          [-92, -7],
          [-75, -7],
        ],
        s * 3.6,
        null,
        1,
      );
      for (const [f, y] of [
        [54, 26],
        [12, 28],
        [12, -5],
        [-2, 28],
        [-56, 31],
        [-56, -3],
      ])
        K.bolt([s * 5.8, y, -f], [s, 0, 0], 1.3);
      K.at([s * 6, 0, 30], [0, -s * H90, 0], () => K.mark('07', 15, [0, 6, -0.6], null, 1));
    });
    for (const z of [-20, 40, 90]) K.piston([s * 18, 14, z], [s * 39, 20, z], 3.6);
    K.hose(
      [
        [s * 22, 6, -40],
        [s * 31, 4, 0],
        [s * 31, 2, 60],
        [s * 24, 4, 110],
      ],
      2.2,
    );
  }
  J.push([0, 42, 1], [0, 2, 1.1], [0, -38, 1]);
  K.pods(12.4, 13, [0, 1]);
  K.prongs(9, -3, -222, -104, 4, 9, [0, 1]);
}

const BUILD = [blade, twin, pillar];
const OLD: Jet[] = [
  [0, 17, 1],
  [-19, -11, 1],
  [19, -11, 1],
];
const ask = (k: string) => +(new URLSearchParams(location.search).get(k) || 0) || 0;
export const frames = {
  i: clamp(ask('hull'), 0, BUILD.length),
  /** 直向手機的寬度放不下刃翼，縮小一點 */
  fit(tall: boolean) {
    return tall && this.i === 1 ? 0.84 : 1;
  },
  names: ['現在', '刃翼', '雙脊', '天柱'],
  L: [] as (null | { g: Geo; jets: Jet[]; flame: any })[],
  base: null as any,
  /** 第 n 種機體，第一次用到才建 */
  get(n: number) {
    if (!n) return null;
    return (this.L[n] ||= this.build(n));
  },
  build(n: number) {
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
    BUILD[n - 1](K, jets);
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
  },
  set(n: number) {
    this.i = clamp(n, 0, BUILD.length);
  },
  /** 每幀：星艦形態用新機體，變形一開始就換回共用零件。form 是 ship.ts 的形態（0 星艦） */
  wear(form: number) {
    const o = form ? null : this.get(this.i),
      g = o ? o.g : this.base,
      h = ship.hull;
    if (h.geometry === g) return !!o;
    h.geometry = g; // 座艙裡看到的機身維持共用零件：新機體的船身會擋住眼睛
    if (ship.sh) ship.sh.m0.geometry = g;
    this.at0 ||= ship.flame.geometry.attributes.position;
    ship.flame.geometry.setAttribute('position', o ? o.flame : this.at0);
    motion.jets = (o ? o.jets : OLD).map(j => [j[0] / 1000, j[1] / 1000]);
    return !!o;
  },
  at0: null as any,
  init() {
    this.base = ship.hull.geometry;
    const id = new URLSearchParams(location.search).get('paint');
    if (id) paint.wear(id);
  },
};
