/* ───────────── 烘焙地表共用的：方向換算、格子、坑洞、河谷高度、雲層與沿河城市 ─────────────
   坑洞雜訊不能讀沖刷結果，人口只有 banks() 可以；改 banks() 會讓去過的星球換一座城（見 nav.ts 的 cityEra）。 */
import * as TSL from 'three/tsl';
import { aaaU } from '../../../js/aaa';
import { GFX } from '../../../js/core';
import { refArr, refTexCube, refU } from '../../helpers';
import { fbr, h31, h33, vn } from '../../lib/noise';

const {
  Fn,
  If,
  Loop,
  Continue,
  float,
  int,
  vec2,
  vec3,
  vec4,
  floor,
  fract,
  abs,
  sqrt,
  pow,
  exp,
  sin,
  cos,
  atan,
  dot,
  cross,
  length,
  normalize,
  min,
  max,
  clamp,
  mix,
  step,
  smoothstep,
  select,
  screenCoordinate,
} = TSL as any;

export const dirOf: any = /*@__PURE__*/ Fn(([u]: any) => {
  const t = float(3.14159265).mul(float(1.0).sub(u.y));
  const p = u.x.mul(6.2831853);
  return vec3(cos(p).negate().mul(sin(t)), cos(t), sin(p).mul(sin(t)));
});

export const edge: any = /*@__PURE__*/ Fn(([p]: any) => {
  const i = floor(p);
  const f = fract(p);
  const a = float(9.0).toVar();
  const b = float(9.0).toVar();
  Loop({ start: -1, end: 2, type: 'int', name: 'x' }, ({ x }: any) => {
    Loop({ start: -1, end: 2, type: 'int', name: 'y' }, ({ y }: any) => {
      Loop({ start: -1, end: 2, type: 'int', name: 'z' }, ({ z }: any) => {
        const g = vec3(float(x), float(y), float(z));
        const r = g.add(h33(i.add(g))).sub(f);
        const d = dot(r, r);
        If(d.lessThan(a), () => {
          b.assign(a);
          a.assign(d);
        }).ElseIf(d.lessThan(b), () => {
          b.assign(d);
        });
      });
    });
  });
  return sqrt(b).sub(sqrt(a));
}).setLayout({
  name: 'wk_edge',
  type: 'float',
  inputs: [{ name: 'p', type: 'vec3' }],
});

export const crackle: any = /*@__PURE__*/ Fn(([p]: any) => {
  const w = vec3(vn(p.mul(5.0)), vn(p.mul(5.0).add(9.0)), vn(p.mul(5.0).sub(9.0))).sub(0.5);
  return clamp(
    min(
      edge(p.mul(4.2).add(w.mul(0.9))).mul(1.5),
      edge(p.mul(11.0).add(w.mul(1.6)))
        .mul(1.7)
        .add(0.07),
    ),
    0.0,
    1.0,
  );
}).setLayout({
  name: 'wk_crackle',
  type: 'float',
  inputs: [{ name: 'p', type: 'vec3' }],
});

export const puffs3: any = /*@__PURE__*/ Fn(([p]: any) => {
  const i = floor(p.sub(0.5));
  const f = p.sub(i);
  const a = float(0.75).toVar();
  Loop({ start: 0, end: 8, type: 'int', name: 'k' }, ({ k }: any) => {
    const gx = float(k.bitAnd(1));
    const gy = float(k.shiftRight(1).bitAnd(1));
    const gz = float(k.shiftRight(2));
    const g = vec3(gx, gy, gz);
    const r = g
      .add(0.25)
      .add(h33(i.add(g)).mul(0.5))
      .sub(f);
    a.assign(min(a, length(r)));
  });
  return float(1.0).sub(a);
}).setLayout({
  name: 'wk_puffs3',
  type: 'float',
  inputs: [{ name: 'p', type: 'vec3' }],
});

/** 各段互相傳遞的節點：al 顏色、h 高度、wat 水、pop 人口、city 燈火…… */
export type Nodes = Record<string, any>;
export type Skin = ReturnType<typeof bakeKit>;

/** uType 是地表畫法（src/data/planets.ts 的 surface），uPass 是第幾張：0 顏色與高度、1 城市與水、2 雲、3 傷痕雜訊 */
export function bakeKit(uType: number, uPass: number, bakeU: Record<string, any>) {
  const uSeed = refU(bakeU.uSeed, 'vec3');
  const uTint = refU(bakeU.uTint, 'vec3');
  const uVar = refU(bakeU.uVar, 'float');
  const tE = refTexCube(bakeU.tE);
  const uWear = refU(bakeU.uWear, 'float');
  const uCell = refU(bakeU.uCell, 'float');
  const uRiv = refU(bakeU.uRiv, 'float');
  const uAAA = refU(aaaU.uAAA, 'float');
  const uHub = uType === 7 ? refArr(bakeU.uHub, 'vec4') : null;
  const uCiv = uType === 7 ? refU(bakeU.uCiv, 'vec3') : null;
  const uToneA = uType === 7 ? refU(bakeU.uToneA, 'vec3') : null;
  const uToneB = uType === 7 ? refU(bakeU.uToneB, 'vec3') : null;

  const er: any = Fn(([p]: any) => {
    const a = abs(p);
    const m = max(a.x, max(a.y, a.z));
    // 這個引擎取一般立方體貼圖時會把左右對調，先反過來，河谷才長在算出來的位置
    const q = atan(p.div(m)).mul(1.2732395);
    return tE.sample(vec3(q.x.negate(), q.yz));
  });

  const cell: any = (p: any) => {
    const i = floor(p);
    const f = fract(p);
    const a = float(9.0).toVar();
    const b = float(9.0).toVar();
    const id = i.toVar();
    const dl = vec3(0.0).toVar();
    Loop({ start: -1, end: 2, type: 'int', name: 'x' }, ({ x }: any) => {
      Loop({ start: -1, end: 2, type: 'int', name: 'y' }, ({ y }: any) => {
        Loop({ start: -1, end: 2, type: 'int', name: 'z' }, ({ z }: any) => {
          const g = vec3(float(x), float(y), float(z));
          const r = g.add(h33(i.add(g).add(uSeed))).sub(f);
          const d = dot(r, r);
          If(d.lessThan(a), () => {
            b.assign(a);
            a.assign(d);
            id.assign(i.add(g));
            dl.assign(r);
          }).ElseIf(d.lessThan(b), () => {
            b.assign(d);
          });
        });
      });
    });
    return { v: vec4(h33(id.add(3.7).add(uSeed)), sqrt(b).sub(sqrt(a))), dl };
  };

  const lots: any = Fn(([uIn, k]: any) => {
    const u = vec2(uIn.x.add(h31(vec3(floor(uIn.y), k, 3.0)).mul(0.5)), uIn.y);
    const i = floor(u).toVar();
    const f = fract(u).toVar();
    const h = h33(vec3(i.x, i.y, k).add(uSeed)).toVar();
    const c = float(0.3).add(h.x.mul(0.4)).toVar();
    If(h.y.greaterThan(0.6), () => {
      const s = step(c, f.x).toVar();
      i.x.addAssign(s.mul(0.5));
      f.x.assign(select(s.greaterThan(0.5), f.x.sub(c).div(float(1.0).sub(c)), f.x.div(c)));
    }).ElseIf(h.y.lessThan(0.35), () => {
      const s = step(c, f.y).toVar();
      i.y.addAssign(s.mul(0.5));
      f.y.assign(select(s.greaterThan(0.5), f.y.sub(c).div(float(1.0).sub(c)), f.y.div(c)));
    });
    const e = min(f, float(1.0).sub(f));
    return vec4(h33(vec3(i.x, i.y, k).mul(1.7).add(uSeed).add(9.1)), min(e.x, e.y));
  });

  const crat: any = Fn(([p, s, dn]: any) => {
    const x = p.mul(s);
    const i = floor(x);
    const f = x.sub(i);
    const h = float(0.0).toVar();
    Loop({ start: -1, end: 2, type: 'int', name: 'a' }, ({ a }: any) => {
      Loop({ start: -1, end: 2, type: 'int', name: 'b' }, ({ b }: any) => {
        Loop({ start: -1, end: 2, type: 'int', name: 'c' }, ({ c }: any) => {
          const g = vec3(float(a), float(b), float(c));
          const k = h33(i.add(g).add(uSeed.mul(1.7)));
          If(fract(k.x.mul(91.7)).greaterThan(dn), () => {
            Continue();
          });
          const R = float(0.16).add(k.y.mul(k.y).mul(0.34));
          const d = length(g.add(0.2).add(k.mul(0.6)).sub(f)).div(R);
          If(d.greaterThan(1.9), () => {
            Continue();
          });
          h.addAssign(
            select(
              d.lessThan(1.0),
              d
                .mul(d)
                .sub(1.0)
                .mul(0.75)
                .mul(R)
                .add(R.mul(0.3).mul(smoothstep(0.6, 1.0, d))),
              R.mul(0.3).mul(exp(float(1.0).sub(d).mul(5.0))),
            ),
          );
        });
      });
    });
    return h;
  });

  const pits: any = Fn(([p]: any) => {
    const k = crat(p, 3.0, 0.55)
      .add(crat(p, 7.0, 0.6).mul(0.5))
      .add(crat(p, 16.0, 0.7).mul(0.25))
      .add(crat(p, 34.0, 0.7).mul(0.12))
      .toVar();
    if (GFX.real) {
      k.addAssign(
        crat(p, 58.0, 0.55)
          .mul(0.075)
          .add(crat(p, 104.0, 0.6).mul(0.045))
          .add(crat(p, 190.0, 0.6).mul(0.026)),
      );
    }
    return k;
  });

  const reliefCalc = (p: any) => {
    const E = normalize(vec3(p.z, 1e-5, p.x.negate()));
    const N = cross(p, E);
    const d = uCell.mul(1.3);
    const e = er(p);
    const g = E.mul(er(p.add(E.mul(d))).r.sub(er(p.sub(E.mul(d))).r))
      .add(N.mul(er(p.add(N.mul(d))).r.sub(er(p.sub(N.mul(d))).r)))
      .div(d.mul(2.0))
      .toVar();
    const h = e.r.toVar();
    const l = uCell.mul(3.4).toVar();
    const on = smoothstep(0.0, 0.012, e.a).mul(float(1.0).sub(smoothstep(0.12, 0.2, e.g).mul(0.8)));
    const rLim = int(3)
      .add(select(uWear.greaterThan(99.0), int(1), int(0)))
      .toVar();
    Loop({ start: int(0), end: rLim, type: 'int', name: 'i' }, ({ i }: any) => {
      const s = length(g);
      const sd = cross(p, g).div(s.add(1e-4));
      const x = p.div(l.mul(1.7)).add(uSeed).add(float(i).mul(7.1));
      const c = floor(x);
      const f = x.sub(c);
      const u = f.mul(f).mul(float(3.0).sub(f.mul(2.0)));
      const v = vec2(0.0).toVar();
      Loop({ start: 0, end: 8, type: 'int', name: 'k' }, ({ k }: any) => {
        const ox = float(k.bitAnd(1));
        const oy = float(k.shiftRight(1).bitAnd(1));
        const oz = float(k.shiftRight(2));
        const o = vec3(ox, oy, oz);
        const w = mix(vec3(1.0).sub(u), u, o);
        const a = dot(f.sub(o), sd)
          .mul(1.7)
          .add(h31(c.add(o)).sub(0.5).mul(0.35))
          .mul(6.2831853);
        v.addAssign(vec2(cos(a), sin(a)).mul(w.x).mul(w.y).mul(w.z));
      });
      const m = length(v);
      const a = l.mul(0.11).mul(min(s, 9.0)).mul(on);
      v.divAssign(max(m, 0.55));
      h.addAssign(a.mul(v.x.sub(0.35)));
      g.subAssign(sd.mul(a.mul(v.y).mul(6.2831853).div(l)));
      l.mulAssign(0.47);
    });
    return { h, e, g };
  };

  const groundH: any = Fn(([p]: any) => {
    const r = reliefCalc(p);
    if (uType === 3) return r.h.add(pits(p).mul(0.75));
    return r.h;
  });

  const tilt: any = Fn(([p]: any) => {
    const out = vec2(0.0, 1.0).toVar();
    If(uWear.greaterThan(0.0), () => {
      const E = normalize(vec3(p.z, 1e-5, p.x.negate()));
      const N = cross(p, E);
      const d = float(0.0016);
      const h = groundH(p);
      const dh = vec2(groundH(normalize(p.add(E.mul(d)))).sub(h), groundH(normalize(p.add(N.mul(d)))).sub(h));
      // AAA 提高微斜率增益（0.07 → 0.105），保留 8-bit 通道內的銳利山脊稜線與峽谷壁轉折
      const tiltGain = mix(float(0.07), float(0.105), uAAA);
      out.assign(
        clamp(
          dh
            .div(d)
            .mul(tiltGain)
            .add(0.5)
            .add(h31(vec3(screenCoordinate.xy, 3.0)).sub(0.5).div(255.0)),
          0.0,
          1.0,
        ),
      );
    });
    return out;
  });

  const deck: any = Fn(([x, c, p, k]: any) => {
    const out = vec2(0.0, 0.4).toVar();
    If(x.greaterThanEqual(0.32), () => {
      const f0 = fbr(c.mul(4.2).add(k.mul(2.4)).add(uSeed.mul(1.3)), int(4));
      const f1 = fbr(c.mul(13.0).add(k.mul(3.0)).add(uSeed), int(GFX.map > 2048 ? 5 : 4));
      const f2 = fbr(p.mul(47.0).add(uSeed), int(GFX.map > 2048 ? 4 : 3));
      const cu = smoothstep(0.47, 0.66, fbr(c.mul(3.1).add(uSeed).add(40.0), int(3)));
      const y = x.add(f0.sub(0.5).mul(0.62)).add(f1.sub(0.5).mul(0.34));
      const denom = GFX.real ? 0.42 : 0.46;
      // 門檻和原版相同：調高的話薄雲整片消失，只剩一塊塊死白的厚雲
      const covCut = 0.44;
      const t = pow(max(y.add(f2.sub(0.5).mul(0.2)).sub(covCut), 0.0).div(denom), 1.7);
      const th = t.div(float(1.0).add(t.mul(0.8))).mul(1.45);
      const bl = puffs3(p.mul(24.0).add(f1.sub(0.5).mul(5.0)))
        .mul(0.5)
        .add(puffs3(p.mul(61.0).add(f2.sub(0.5).mul(4.0))).mul(0.5));
      const pop2 = smoothstep(0.52, 0.8, bl.mul(0.55).add(f2.mul(0.42)).add(f1.sub(0.5).mul(1.3)))
        .mul(cu)
        .mul(smoothstep(0.36, 0.52, x.add(f0.sub(0.5).mul(0.3))));
      out.assign(
        vec2(
          max(min(th, 1.0).mul(float(1.0).sub(cu.mul(0.3).mul(float(1.0).sub(bl)))), pop2.mul(0.3)),
          clamp(
            float(0.3)
              .add(min(th, 1.0).mul(0.22))
              .add(f0.sub(0.5).mul(0.85))
              .add(f1.sub(0.5).mul(0.3))
              .add(bl.sub(0.49).mul(0.34).mul(cu)),
            0.0,
            1.0,
          ),
        ),
      );
    });
    return out;
  });

  const banks: any = Fn(([p, e, st]: any) => {
    const n = fbr(p.mul(6.5).add(uSeed.mul(1.3)).add(9.0), int(3));
    const reg = smoothstep(0.37, 0.52, fbr(p.mul(3.6).add(uSeed).add(40.0), int(3)));
    const hub = smoothstep(0.52, 0.66, n).toVar();
    const town = smoothstep(0.42, 0.7, vn(p.mul(31.0).add(uSeed)));
    hub.assign(
      max(
        hub,
        smoothstep(0.045, 0.004, e.a)
          .mul(0.6)
          .mul(smoothstep(0.42, 0.56, n)),
      ).mul(float(0.3).add(reg.mul(0.7))),
    );
    const E = normalize(vec3(p.z, 1e-5, p.x.negate()));
    const N = cross(p, E);
    const w = float(0.00614).mul(mix(1.0, 2.7, hub));
    const g = select(e.a.greaterThan(0.0), e.g, float(0.0)).toVar();
    Loop({ start: 0, end: 16, type: 'int', name: 'k' }, ({ k }: any) => {
      const fk = float(k);
      const t = fk.mul(0.7853982).add(select(k.greaterThan(7), float(0.39), float(0.0)));
      const o = select(k.greaterThan(7), float(1.6), float(0.8));
      const q = er(
        p.add(
          E.mul(cos(t))
            .add(N.mul(sin(t)))
            .mul(w)
            .mul(o),
        ),
      );
      If(q.a.greaterThan(0.002), () => {
        g.assign(max(g, q.g.mul(select(k.greaterThan(7), float(0.8), float(0.93)))));
      });
    });
    const big = smoothstep(0.15, 0.3, g);
    const dry = smoothstep(0.0, 0.004, e.a)
      .mul(float(1.0).sub(st.mul(0.8)))
      .mul(float(1.0).sub(smoothstep(0.195, 0.24, e.g).mul(0.94)));
    return vec2(
      big.mul(dry).mul(
        max(
          hub.mul(1.15),
          float(0.3)
            .add(big.mul(0.7))
            .mul(float(0.1).add(reg.mul(0.9)))
            .mul(float(0.45).add(town.mul(0.6))),
        ),
      ),
      big.mul(dry).mul(hub),
    );
  });
  return {
    uType,
    uPass,
    uSeed,
    uTint,
    uVar,
    tE,
    uWear,
    uCell,
    uRiv,
    uAAA,
    uHub,
    uCiv,
    uToneA,
    uToneB,
    er,
    cell,
    lots,
    crat,
    pits,
    reliefCalc,
    groundH,
    tilt,
    deck,
    banks,
  };
}
