import { armoryPi, armoryRR, armoryTau, armoryTorus } from '../solid';
import { armoryBall, type WeaponModel } from './shapes';

/* 微型黑洞：事件視界與細吸積環，懸在三軸環架中央 */
export const blackhole: WeaponModel = {
  light: [
    [0, 0, 0],
    [2.2, 0.85, 0.22],
    [0, 0, 0],
    [0, 0, 0],
  ],
  view: [-0.46, 0.34, 0.1],
  glow: (t: number) => 0.96 + 0.06 * Math.sin(t * 1.7),
  move: {
    a: (g, t) => {
      g.rotation.set(t * 0.32 - 0.02, 0, 0);
    },
    b: (g, t) => {
      g.rotation.set(t * 0.32 - 0.02, t * 0.47 - 0.12, 0, 'XYZ');
    },
  },
  build(k) {
    const hoop = (
      R: number,
      w: number,
      h: number,
      M: string[],
      seg: number,
      g: number,
      o: { w?: number; a?: number } = {},
    ) => {
      const d = armoryTau / seg;
      for (let i = 0; i < seg; i++) {
        k.mat(M[i % M.length], o.w || 0).rev(
          [
            [-w, R - h],
            [-w, R + h * 0.25],
            [-w * 0.55, R + h],
            [w * 0.55, R + h],
            [w, R + h * 0.25],
            [w, R - h],
          ],
          {
            closed: 1,
            b: 0.009,
            s: Math.ceil(72 / seg),
            a0: i * d + g + (o.a || 0),
            a1: (i + 1) * d - g + (o.a || 0),
          },
        );
      }
    };
    // 外環（環面朝 Z，固定）：裝甲弧段、內側導軌、兩端軸承座、上下掛點
    k.at([0, 0, 0], [0, armoryPi / 2, 0], () => {
      hoop(0.915, 0.092, 0.062, ['HULL', 'GRAPH', 'HULL', 'HULL', 'GRAPH', 'HULL'], 12, 0.02, { w: 5 });
      k.mat('GUN').rev(
        [
          [-0.06, 0.838],
          [-0.06, 0.88],
          [0.06, 0.88],
          [0.06, 0.838],
        ],
        { closed: 1, b: 0.007, s: 72 },
      );
      k.mat('FIRE').rev(
        [
          [0.009, 0.8365],
          [-0.009, 0.8365],
        ],
        { b: 0, s: 72 },
      );
      for (const q of [-1, 1]) {
        k.bolts(24, 0.893, q * 0.092, 0.01, 0.065, q);
        k.mat('ORANGE');
        for (let i = 0; i < 4; i++)
          k.rev(
            q > 0
              ? [
                  [0.09, 0.905],
                  [0.09, 0.925],
                  [0.096, 0.925],
                  [0.096, 0.905],
                ]
              : [
                  [-0.096, 0.905],
                  [-0.096, 0.925],
                  [-0.09, 0.925],
                  [-0.09, 0.905],
                ],
            { closed: 1, b: 0.002, s: 8, a0: (i * armoryPi) / 2 + 0.62, a1: (i * armoryPi) / 2 + 0.95 },
          );
      }
      k.ring(
        12,
        0.975,
        0,
        () => {
          k.mat('GUN').box(0.11, 0.026, 0.05, 0.007);
        },
        0,
      );
    });
    for (const s of [-1, 1]) {
      k.at([s * 0.88, 0, 0], [0, s < 0 ? armoryPi : 0, 0], () => {
        k.mat('GRAPH').loft(
          armoryRR(1.15, 1, 0.4),
          [
            [-0.04, 0.08],
            [-0.04, 0.125],
            [0.1, 0.125],
            [0.135, 0.09],
            [0.135, 0],
          ],
          { b: 0.012 },
        );
        k.mat('HULL').loft(
          armoryRR(1.15, 1, 0.4),
          [
            [0.005, 0.126],
            [0.012, 0.136],
            [0.062, 0.136],
            [0.069, 0.126],
          ],
          { b: 0.004 },
        );
        k.mat('BRASS').rev(
          [
            [-0.115, 0],
            [-0.115, 0.034],
            [-0.08, 0.04],
            [-0.08, 0.062],
            [-0.035, 0.062],
          ],
          { b: 0.005, s: 24 },
        );
        k.mat('STEEL').rev(
          [
            [0.13, 0.06],
            [0.16, 0.06],
            [0.16, 0],
          ],
          { b: 0.007, s: 6 },
        );
        k.mat('FIRE').rev(
          [
            [0.1605, 0.026],
            [0.163, 0],
          ],
          { b: 0, s: 14 },
        );
      });
      k.at([0, s * 0.965, 0], null, () => {
        k.mat('GRAPH').prism(
          [
            [-0.19, -s * 0.03],
            [-0.12, s * 0.055],
            [0.12, s * 0.055],
            [0.19, -s * 0.03],
          ],
          0.13,
          { b: 0.012 },
        );
        k.mat('ORANGE').at([0, s * 0.056, 0], null, () => k.box(0.13, 0.018, 0.08, 0.006));
        k.mat('STEEL');
        for (const u of [-1, 1]) k.at([u * 0.105, s * 0.046, 0], [0, 0, (s * armoryPi) / 2], () => k.bolt(0.016));
      });
    }
    // 中環：繞 X 軸
    k.on('a', () => {
      k.at([0, 0, 0], [0, armoryPi / 2, 0], () => {
        hoop(0.752, 0.056, 0.03, ['STEEL'], 1, 0);
        hoop(0.778, 0.04, 0.026, ['GRAPH', 'ORANGE', 'GRAPH', 'HULL'], 8, 0.1, { a: armoryPi / 8 });
        for (const q of [-1, 1]) k.bolts(16, 0.752, q * 0.056, 0.0095, armoryPi / 16, q);
      });
      for (const s of [-1, 1]) {
        k.at([s * 0.775, 0, 0], [0, s < 0 ? armoryPi : 0, 0], () =>
          k.mat('STEEL').rev(
            [
              [-0.05, 0],
              [-0.05, 0.062],
              [0.03, 0.062],
              [0.03, 0.03],
              [0.06, 0.03],
            ],
            { b: 0.007, s: 20 },
          ),
        );
        k.at([0, s * 0.745, 0], [0, 0, (s * armoryPi) / 2], () =>
          k.mat('BRASS').rev(
            [
              [-0.1, 0],
              [-0.1, 0.024],
              [-0.045, 0.03],
              [-0.045, 0.06],
              [0.055, 0.06],
              [0.055, 0],
            ],
            { b: 0.007, s: 20 },
          ),
        );
      }
    });
    // 內環：八支聚焦針指向奇點
    k.on('b', () => {
      k.at([0, 0, 0], [0, armoryPi / 2, 0], () => {
        hoop(0.622, 0.04, 0.024, ['TUNG'], 1, 0);
        k.mat('COPPER', 101).rev(armoryTorus(0, 0.65, 0.024, 10), { closed: 1, b: 0, s: 72, sm: -1 });
        k.ring(
          8,
          0.618,
          0,
          () => {
            k.mat('GRAPH').box(0.104, 0.066, 0.07, 0.01);
            k.mat('STEEL').at([0, -0.03, 0], [0, 0, -armoryPi / 2], () =>
              k.rev(
                [
                  [0, 0.021],
                  [0.022, 0.021],
                  [0.03, 0.012],
                  [0.066, 0.005],
                  [0.066, 0],
                ],
                { b: 0.002, s: 12 },
              ),
            );
            k.mat('FIRE').at([0, -0.096, 0], [0, 0, -armoryPi / 2], () =>
              k.rev(
                [
                  [-0.004, 0.006],
                  [0.014, 0],
                ],
                { s: 8, b: 0 },
              ),
            );
          },
          armoryPi / 8,
        );
      });
    });
    k.on('E', () => k.mat('WHITE', 2).rev(armoryBall(0.64), { s: 32, b: 0 }));
  },
};
