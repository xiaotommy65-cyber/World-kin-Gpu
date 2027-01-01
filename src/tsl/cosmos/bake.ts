/* ───────────── 4K 行星地表／水域／雲圖／人口烘焙（src/shaders/bake.frag 原味 TSL 轉譯） ───────────── */
import * as TSL from 'three/tsl';
import * as THREE from 'three/webgpu';
import { PALETTES, spread, type PaletteId } from '../../data/palettes';
import { aaaU } from '../../js/aaa';
import { GFX } from '../../js/core';
import { HUBS } from '../../js/glsl';
import { makePassMat, passUV, refArr, refTexCube, refU } from '../helpers';
import { fbm, fbr, h31, h33, rdg, vn } from '../lib/noise';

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
  log,
  sin,
  cos,
  acos,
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
  texture: tex2,
} = TSL as any;

const dirOf: any = /*@__PURE__*/ Fn(([u]: any) => {
  const t = float(3.14159265).mul(float(1.0).sub(u.y));
  const p = u.x.mul(6.2831853);
  return vec3(cos(p).negate().mul(sin(t)), cos(t), sin(p).mul(sin(t)));
});

const edge: any = /*@__PURE__*/ Fn(([p]: any) => {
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

const crackle: any = /*@__PURE__*/ Fn(([p]: any) => {
  const w = vec3(vn(p.mul(5.0)), vn(p.mul(5.0).add(9.0)), vn(p.mul(5.0).sub(9.0))).sub(0.5);
  return clamp(min(edge(p.mul(4.2).add(w.mul(0.9))).mul(1.5), edge(p.mul(11.0).add(w.mul(1.6))).mul(1.7).add(0.07)), 0.0, 1.0);
}).setLayout({
  name: 'wk_crackle',
  type: 'float',
  inputs: [{ name: 'p', type: 'vec3' }],
});

const puffs3: any = /*@__PURE__*/ Fn(([p]: any) => {
  const i = floor(p.sub(0.5));
  const f = p.sub(i);
  const a = float(0.75).toVar();
  Loop({ start: 0, end: 8, type: 'int', name: 'k' }, ({ k }: any) => {
    const gx = float(k.bitAnd(1));
    const gy = float(k.shiftRight(1).bitAnd(1));
    const gz = float(k.shiftRight(2));
    const g = vec3(gx, gy, gz);
    const r = g.add(0.25).add(h33(i.add(g)).mul(0.5)).sub(f);
    a.assign(min(a, length(r)));
  });
  return float(1.0).sub(a);
}).setLayout({
  name: 'wk_puffs3',
  type: 'float',
  inputs: [{ name: 'p', type: 'vec3' }],
});

/** 每種地表用哪張色盤；同一張給幾種用時，各取橫軸不同的一段，顏色才不會撞 */
const PAL: PaletteId[] = ['terra', 'volcanic_kiln', 'europa_cryo', 'mars_arid', 'gas_giant', 'terra', 'europa_cryo', 'iceland_nordic', 'iceland_nordic', 'mars_arid', 'mars_arid', 'iceland_nordic'];
const sheets: Partial<Record<PaletteId, THREE.DataTexture>> = {};
const sheet = (id: PaletteId) =>
  (sheets[id] ||= (() => {
    const f = spread(PALETTES[id]),
      t = new THREE.DataTexture(Uint16Array.from(f, v => THREE.DataUtils.toHalfFloat(v)), 256, 256, THREE.RGBAFormat, THREE.HalfFloatType);
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  })());

/** 依照 (surfaceType, passIndex) 建立獨立編譯的 4K 行星烘焙 TSL 材質 */
export function createBakeMat(uType: number, uPass: number, bakeU: Record<string, any>, pal = false) {
  const dye = pal && uPass === 0; // 用二維色盤上色；地形、水、城市完全不受影響
  const hue = (u: any, v: any) => tex2(sheet(PAL[uType]), clamp(vec2(u, v), 0.002, 0.998)).level(0).rgb;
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
              d.mul(d).sub(1.0).mul(0.75).mul(R).add(R.mul(0.3).mul(smoothstep(0.6, 1.0, d))),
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
      k.addAssign(crat(p, 58.0, 0.55).mul(0.075).add(crat(p, 104.0, 0.6).mul(0.045)).add(crat(p, 190.0, 0.6).mul(0.026)));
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
    const rLim = int(3).add(select(uWear.greaterThan(99.0), int(1), int(0))).toVar();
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
        const a = dot(f.sub(o), sd).mul(1.7).add(h31(c.add(o)).sub(0.5).mul(0.35)).mul(6.2831853);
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
      out.assign(clamp(dh.div(d).mul(tiltGain).add(0.5).add(h31(vec3(screenCoordinate.xy, 3.0)).sub(0.5).div(255.0)), 0.0, 1.0));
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
      // T3 AAA 衛星雲態：略微收窄過厚棉團門檻（0.44 → 0.485）讓底下褶皺山脈與藍綠礁棚清楚透出
      const covCut = mix(float(0.44), float(0.488), uAAA);
      const t = pow(max(y.add(f2.sub(0.5).mul(0.2)).sub(covCut), 0.0).div(denom), 1.7);
      const th = t.div(float(1.0).add(t.mul(0.8))).mul(1.45);
      const bl = puffs3(p.mul(24.0).add(f1.sub(0.5).mul(5.0))).mul(0.5).add(puffs3(p.mul(61.0).add(f2.sub(0.5).mul(4.0))).mul(0.5));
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
    hub.assign(max(hub, smoothstep(0.045, 0.004, e.a).mul(0.6).mul(smoothstep(0.42, 0.56, n))).mul(float(0.3).add(reg.mul(0.7))));
    const E = normalize(vec3(p.z, 1e-5, p.x.negate()));
    const N = cross(p, E);
    const w = float(0.00614).mul(mix(1.0, 2.7, hub));
    const g = select(e.a.greaterThan(0.0), e.g, float(0.0)).toVar();
    Loop({ start: 0, end: 16, type: 'int', name: 'k' }, ({ k }: any) => {
      const fk = float(k);
      const t = fk.mul(0.7853982).add(select(k.greaterThan(7), float(0.39), float(0.0)));
      const o = select(k.greaterThan(7), float(1.6), float(0.8));
      const q = er(p.add(E.mul(cos(t)).add(N.mul(sin(t))).mul(w).mul(o)));
      If(q.a.greaterThan(0.002), () => {
        g.assign(max(g, q.g.mul(select(k.greaterThan(7), float(0.8), float(0.93)))));
      });
    });
    const big = smoothstep(0.15, 0.3, g);
    const dry = smoothstep(0.0, 0.004, e.a)
      .mul(float(1.0).sub(st.mul(0.8)))
      .mul(float(1.0).sub(smoothstep(0.195, 0.24, e.g).mul(0.94)));
    return vec2(
      big.mul(dry).mul(max(hub.mul(1.15), float(0.3).add(big.mul(0.7)).mul(float(0.1).add(reg.mul(0.9))).mul(float(0.45).add(town.mul(0.6))))),
      big.mul(dry).mul(hub),
    );
  });

  // ── PASS 2：雲層（依 uType 編譯專屬分支，保持與原版相同輕量編譯） ──
  if (uPass === 2) {
    const frag = Fn(() => {
      const p = dirOf(passUV());
      const q = p.mul(1.55).add(uSeed);
      const lat = abs(p.y);
      const w = vec3(fbm(q.mul(1.3), int(4)), fbm(q.mul(1.3).add(7.7), int(4)), fbm(q.mul(1.3).sub(5.1), int(4))).sub(0.5);

      if (uType === 3) {
        return vec4(0.0, 0.5, tilt(p));
      }
      if (uType === 5) {
        const u = vec3(p.x, p.y.mul(2.0), p.z).mul(2.3).add(uSeed.mul(2.0));
        const k = vec3(fbm(u, int(4)), fbm(u.add(5.0), int(4)), fbm(u.sub(5.0), int(4))).sub(0.5);
        const dk = deck(fbr(u.mul(1.5).add(k.mul(2.4)), int(5)).add(fbm(p.mul(1.7).add(uSeed), int(3)).sub(0.5).mul(0.5)).sub(0.06), p, p, k);
        const v = dk.x.mul(0.9).toVar();
        const ey = float(1.0).toVar();
        const st = float(0.0).toVar();
        Loop(5, ({ i }: any) => {
          const fi = float(i);
          const h = h33(uSeed.add(fi.mul(3.7)));
          const sg = select(i.bitAnd(1).equal(0), float(1.0), float(-1.0));
          const lo = fi.mul(1.2566).add(h.x.mul(0.7));
          const la = sg.mul(float(0.16).add(h.y.mul(0.42)));
          const R = select(i.equal(0), float(0.5), float(0.2).add(h.z.mul(0.24)));
          const a = vec3(cos(lo).mul(cos(la)), sin(la), sin(lo).mul(cos(la)));
          const X = normalize(cross(a, vec3(0.0, 1.0, 0.0)));
          const Y = cross(X, a);
          const r = acos(clamp(dot(p, a), -1.0, 1.0)).div(R).toVar();
          If(r.lessThanEqual(1.7), () => {
            r.mulAssign(float(1.0).add(fbm(p.mul(9.0).add(k.mul(2.0)), int(4)).sub(0.5).mul(0.35)));
            const th = atan(dot(p, Y), dot(p, X)).mul(sg);
            const sp = th.mul(2.0).add(log(r.add(0.03)).mul(5.2)).add(fbm(p.mul(16.0).add(k.mul(3.0)), int(5)).sub(0.5).mul(2.6));
            const arm = float(0.5).add(cos(sp).mul(0.5));
            const l3 = th.add(log(r.add(0.03)).mul(2.6));
            const fine = fbm(vec3(cos(l3).mul(3.0), sin(l3).mul(3.0), r.mul(16.0)), int(5));
            const den0 = exp(r.mul(r).negate().mul(2.1))
              .mul(mix(1.0, smoothstep(0.15, 0.95, arm), smoothstep(0.1, 0.55, r)))
              .mul(float(0.55).add(fine.mul(0.8)));
            const den = smoothstep(0.1, 0.62, den0);
            st.assign(max(st, den));
            v.assign(max(v.mul(smoothstep(0.5, 1.4, r)), den));
            ey.assign(min(ey, smoothstep(0.035, 0.075, r)));
          });
        });
        return vec4(v.mul(ey), mix(dk.y, clamp(fbm(u.mul(6.0).add(k), int(5)).mul(0.7).add(v.mul(0.35)), 0.0, 1.0), st), tilt(p));
      }
      if (uType === 9) {
        const y = p.y.add(fbm(p.mul(2.2).add(uSeed), int(5)).sub(0.5).mul(0.16));
        const b = fbm(vec3(p.x.mul(2.0), y.mul(9.0), p.z.mul(2.0)).add(uSeed).add(w.mul(2.0)), int(6));
        const f = fbm(p.mul(vec3(9.0, 30.0, 9.0)).add(w.mul(8.0)), int(5));
        return vec4(
          clamp(float(0.66).add(b.sub(0.5).mul(0.42)).add(f.sub(0.5).mul(0.2)).add(lat.mul(0.1)), 0.0, 1.0),
          clamp(float(0.5).add(f.sub(0.5).mul(0.7)), 0.0, 1.0),
          tilt(p),
        );
      }
      if (uType === 11) {
        const A = acos(clamp(p.x, -1.0, 1.0));
        const th = atan(p.z, p.y);
        const sp = th.mul(2.0).add(log(A.add(0.06)).mul(3.4)).add(fbm(p.mul(7.0).add(uSeed), int(5)).sub(0.5).mul(3.6));
        const n = fbr(p.mul(5.0).add(w.mul(3.0)).add(uSeed), int(7));
        const arm = smoothstep(0.1, 1.0, float(0.5).add(cos(sp).mul(0.5)));
        const cy = smoothstep(0.1, 0.24, A).mul(smoothstep(0.8, 0.3, A)).mul(arm).mul(smoothstep(0.4, 0.66, n)).mul(0.85);
        const ri = smoothstep(0.95, 1.25, A)
          .mul(smoothstep(1.95, 1.5, A))
          .mul(smoothstep(0.52, 0.74, fbr(p.mul(vec3(5.0, 8.0, 8.0)).add(w.mul(4.0)).add(uSeed.mul(2.0)), int(7))))
          .mul(0.95);
        return vec4(max(cy, ri), clamp(fbm(p.mul(17.0).add(w.mul(5.0)), int(5)), 0.0, 1.0), tilt(p));
      }
      // 一般星球的雲
      const c = p.toVar();
      Loop(6, ({ i }: any) => {
        const a = normalize(h33(uSeed.add(float(i).mul(3.7))).sub(0.5));
        const d = float(1.0).sub(dot(c, a));
        const t = select(i.bitAnd(1).equal(0), float(1.0), float(-1.0)).mul(2.6).mul(exp(d.negate().mul(70.0)));
        c.assign(c.mul(cos(t)).add(cross(a, c).mul(sin(t))).add(a.mul(dot(a, c)).mul(float(1.0).sub(cos(t)))));
      });
      const u = vec3(c.x, c.y.mul(1.9), c.z).mul(2.1).add(uSeed.mul(2.0));
      const k = vec3(fbm(u, int(4)), fbm(u.add(5.0), int(4)), fbm(u.sub(5.0), int(4))).sub(0.5);
      const x = fbr(u.mul(1.4).add(k.mul(2.2)), int(5)).add(fbr(c.mul(1.7).add(uSeed), int(3)).sub(0.5).mul(0.5));
      const ci = smoothstep(
        0.5,
        0.9,
        fbr(vec3(c.x.mul(5.0), c.y.mul(17.0), c.z.mul(5.0)).add(k.mul(3.0)).add(uSeed.mul(3.0)), int(5)).add(x.sub(0.5).mul(0.6)),
      ).mul(0.36);
      // T3 高空細絲狀信風捲雲（僅於 uAAA > 0.5 計算，WebGL2 零負擔）
      const cirrus = float(0.0).toVar();
      If(uAAA.greaterThan(0.5), () => {
        const cirrusRaw = rdg(vec3(c.x.mul(8.5), c.y.mul(26.0), c.z.mul(8.5)).add(k.mul(3.8)).add(uSeed.mul(2.7)), int(4));
        cirrus.assign(pow(smoothstep(0.56, 0.92, cirrusRaw), 2.0).mul(smoothstep(0.28, 0.68, x)).mul(0.34));
      });
      const d = deck(x, c, p, k);
      return vec4(max(d.x, max(ci, cirrus)), d.y, tilt(p));
    })();
    return makePassMat(frag, bakeU, { defines: { BAKE: 1, uType, uPass } });
  }

  // ── PASS 0 / 1 / 3：地表反照率＋高度（0）、城市／水域／人口／裂紋（1）、傷痕雜訊／人口／街道轉角（3） ──
  const frag = Fn(() => {
    const p = dirOf(passUV());
    const q = p.mul(1.55).add(uSeed);
    const lat = abs(p.y);
    const w = vec3(fbm(q.mul(1.3), int(4)), fbm(q.mul(1.3).add(7.7), int(4)), fbm(q.mul(1.3).sub(5.1), int(4))).sub(0.5);
    const c = fbm(q.add(w.mul(1.5)), int(8)).add(uType === 0 ? uVar.mul(0.05) : 0.0);
    const ck = crackle(p.add(uSeed));

    const al = vec3(0.0).toVar();
    const h = float(0.3).toVar();
    const wat = float(0.0).toVar();
    const pop = float(0.0).toVar();
    const city = float(0.0).toVar();
    const turn = float(1.0).toVar();

    const clus = smoothstep(0.5, 0.68, fbr(p.mul(5.5).add(uSeed.mul(2.0)), int(4))).toVar();
    const pts = pow(max(vn(p.mul(170.0)), 0.0), 5.0).mul(2.4).add(pow(max(vn(p.mul(90.0).add(5.0)), 0.0), 7.0).mul(2.0));
    const road = smoothstep(0.72, 0.95, rdg(p.mul(13.0).add(w.mul(2.0)), int(3)));

    const er4 = vec4(0.0).toVar();
    const eg = vec3(0.0).toVar();
    const rl = float(0.0).toVar();
    const st = float(0.0).toVar();
    const rv = float(0.0).toVar();
    const vl = float(0.0).toVar();
    const ao = float(1.0).toVar();
    const wr = uWear.greaterThan(0.0);
    if (uType === 0 || uType === 1 || uType === 2 || uType === 3 || uType === 5) {
      If(wr, () => {
        const res = reliefCalc(p);
        rl.assign(res.h);
        er4.assign(res.e);
        eg.assign(res.g);
        st.assign(smoothstep(1.4, 4.2, length(eg)));
        rv.assign(smoothstep(0.195, 0.24, er4.g).mul(smoothstep(0.0, 0.004, er4.a)));
        vl.assign(smoothstep(0.08, 0.17, er4.g));
        ao.assign(float(1.0).add(clamp(er4.b.mul(4.0), -0.34, 0.24)));
      });
    }

    if (uType === 0) {
      const land = smoothstep(0.498, 0.508, c);
      const e = max(c.sub(0.5), 0.0).mul(4.0);
      const mt = rdg(q.mul(2.6).add(w), int(7));
      const mo = fbm(q.mul(2.3).add(30.0), int(5));
      const dry = smoothstep(0.47, 0.6, mo.add(0.12).sub(abs(lat.sub(0.38)).mul(0.8)));
      const ice = smoothstep(0.79, 0.83, lat.add(fbm(p.mul(6.0), int(5)).sub(0.5).mul(0.22))).toVar();
      const sea = mix(vec3(0.004, 0.022, 0.055), vec3(0.012, 0.125, 0.15), pow(max(smoothstep(0.36, 0.5, c), 0.0), 3.0)).toVar();
      const g = mix(vec3(0.028, 0.075, 0.03), vec3(0.11, 0.125, 0.04), fbm(p.mul(22.0), int(4))).toVar();
      const desN = fbm(p.mul(16.0), int(4));
      const desCol = vec3(0.4, 0.25, 0.12).mul(float(0.75).add(desN.mul(0.5))).toVar();
      const foldRidge = float(0.0).toVar();

      // T1 WebGPU AAA 專屬 4K 衛星地質強化（包覆於 If(uAAA > 0.5) 內：WebGL2 與 ?legacy=1 零額外算力消耗！）
      If(uAAA.greaterThan(0.5), () => {
        // 極地碎裂浮冰帶（複用 ck 零額外雜訊）
        const iceEdge = smoothstep(0.73, 0.81, lat.add(mo.sub(0.5).mul(0.18)));
        const floes = smoothstep(0.035, 0.12, ck).mul(iceEdge).mul(float(1.0).sub(land));
        ice.assign(max(ice, floes.mul(0.86)));
        // 巴哈馬式藍綠珊瑚礁淺海大陸棚＋深海海溝
        const shelfNoise = fbm(p.mul(28.0).add(uSeed), int(3));
        const shelf = pow(max(smoothstep(0.38, 0.5, c), 0.0), 2.5);
        const reefShoal = smoothstep(0.455, 0.5, c.add(shelfNoise.sub(0.5).mul(0.048))).mul(float(0.55).add(shelfNoise.mul(0.85)));
        sea.assign(
          mix(
            mix(vec3(0.002, 0.014, 0.046), vec3(0.008, 0.068, 0.138), shelf),
            vec3(0.022, 0.25, 0.28),
            clamp(reefShoal.mul(0.85), 0.0, 0.94),
          ),
        );
        // 板塊褶皺山脈鏈（複用 mt 搭配單次 4-octave 褶皺調製，超快且極具喜馬拉雅脊線感）
        const beltMask = smoothstep(0.44, 0.72, mo.mul(0.6).add(rdg(q.mul(1.8).add(w), int(4)).mul(0.55)));
        foldRidge.assign(pow(mt, 1.55).mul(beltMask));
        // 深邃衛星雨林與撒哈拉鹽鹼沙漠色階
        g.assign(mix(vec3(0.015, 0.056, 0.02), vec3(0.125, 0.135, 0.045), smoothstep(0.28, 0.74, desN)));
        const desRich = mix(vec3(0.45, 0.27, 0.125), vec3(0.6, 0.5, 0.36), smoothstep(0.58, 0.86, desN));
        desCol.assign(desRich.mul(float(0.76).add(shelfNoise.mul(0.46))));
      });

      const l = mix(g, desCol, dry).toVar();
      l.assign(mix(l, vec3(0.16, 0.125, 0.1), smoothstep(0.32, 0.68, mt.mul(e).mul(1.7).add(foldRidge.mul(0.55)))));
      l.assign(mix(l, vec3(0.82, 0.87, 0.92), smoothstep(0.72, 0.93, mt.mul(e.add(0.5)).add(foldRidge.mul(0.45)).add(lat.mul(0.35)))));
      l.mulAssign(float(0.72).add(fbm(p.mul(50.0), int(4)).mul(0.5)));
      If(wr, () => {
        const n4 = fbm(p.mul(50.0), int(4));
        l.assign(mix(g, desCol, dry));
        l.assign(mix(l, g.mul(1.18).add(vec3(0.0, 0.015, 0.0)), vl.mul(float(0.35).add(dry.mul(0.5)))));
        l.assign(mix(l, vec3(0.16, 0.13, 0.105).mul(float(0.68).add(n4.mul(0.62))), clamp(st.mul(0.85).add(foldRidge.mul(0.45)), 0.0, 1.0)));
        l.assign(mix(l, vec3(0.145, 0.12, 0.1), smoothstep(0.1, 0.28, rl).mul(0.68)));
        l.assign(
          mix(
            l,
            vec3(0.82, 0.87, 0.92),
            smoothstep(0.19, 0.29, rl.add(foldRidge.mul(0.08)).add(lat.mul(0.12)).add(n4.sub(0.5).mul(0.12))).mul(float(1.0).sub(st.mul(0.42))),
          ),
        );
        l.mulAssign(float(0.72).add(n4.mul(0.5)).mul(ao));
      });
      al.assign(mix(sea, l, land));
      If(uAAA.greaterThan(0.5), () => {
        // 有機破碎的自然海岸沙灘（避免均勻卡通橘框，僅在部分溫暖淺岸自然露出沙洲）
        const beachBreak = smoothstep(0.32, 0.72, desN);
        const beachLine = smoothstep(0.496, 0.505, c).mul(smoothstep(0.517, 0.507, c)).mul(float(1.0).sub(ice)).mul(beachBreak);
        al.assign(mix(al, vec3(0.42, 0.39, 0.31), beachLine.mul(0.28)));
      });
      al.assign(mix(al, vec3(0.76, 0.85, 0.9).mul(float(0.85).add(fbm(p.mul(30.0), int(3)).mul(0.2))), ice));
      h.assign(mix(0.3, float(0.36).add(e.mul(0.5)).add(mt.mul(e).mul(0.55)).add(foldRidge.mul(0.14)), land));
      If(wr, () => {
        h.assign(mix(0.3, float(0.345).add(rl).add(foldRidge.mul(0.065)), land));
        const rivCol = mix(vec3(0.012, 0.075, 0.095), vec3(0.025, 0.14, 0.165), uAAA);
        al.assign(mix(al, rivCol, rv.mul(land).mul(float(1.0).sub(ice))));
        If(uAAA.greaterThan(0.5), () => {
          const plume = smoothstep(0.08, 0.22, er4.g).mul(float(1.0).sub(land)).mul(smoothstep(0.44, 0.5, c)).mul(float(1.0).sub(ice));
          al.assign(mix(al, vec3(0.14, 0.26, 0.22), plume.mul(0.65)));
        });
      });
      h.assign(mix(h, float(0.42).add(fbm(p.mul(20.0), int(4)).mul(0.05)).add(select(wr, rl.mul(0.5), float(0.0))), ice));
      if (dye) {
        const n4 = fbm(p.mul(50.0), int(4));
        const zone = mo.add(0.12).sub(abs(lat.sub(0.38)).mul(0.8));
        const wet = clamp(smoothstep(0.64, 0.44, zone).add(desN.sub(0.5).mul(0.5)), 0.0, 1.0);
        const u = clamp(wet.mul(mix(1.0, 0.66, smoothstep(0.12, 0.62, lat))).add(vl.mul(0.25)), 0.0, 1.0);
        const hi = select(wr, smoothstep(0.02, 0.27, rl.add(foldRidge.mul(0.08))), smoothstep(0.1, 0.8, mt.mul(e).mul(1.7).add(foldRidge.mul(0.45))));
        const v = mix(mix(0.5, 0.84, hi), 0.82, st.mul(0.8));
        const snow = select(
          wr,
          smoothstep(0.19, 0.29, rl.add(foldRidge.mul(0.08)).add(lat.mul(0.12)).add(n4.sub(0.5).mul(0.12))).mul(float(1.0).sub(st.mul(0.55))),
          smoothstep(0.72, 0.93, mt.mul(e.add(0.5)).add(foldRidge.mul(0.45)).add(lat.mul(0.35))),
        );
        const g0 = mix(hue(u, v), hue(u, 0.42), smoothstep(0.512, 0.503, c.add(desN.sub(0.5).mul(0.012))).mul(0.55));
        const l0 = mix(g0, hue(u, 0.99), snow).mul(float(0.72).add(n4.mul(0.5))).mul(ao);
        const shelf = smoothstep(0.37, 0.502, c.add(fbm(p.mul(28.0).add(uSeed), int(3)).sub(0.5).mul(0.05)));
        const s0 = hue(float(1.0).sub(lat.mul(0.9)), pow(max(shelf, 0.0), 1.8).mul(0.36));
        al.assign(mix(s0, l0, land));
        al.assign(mix(al, hue(0.7, 0.3), rv.mul(land)));
        al.assign(mix(al, hue(0.5, 0.99).mul(float(0.98).add(fbm(p.mul(30.0), int(3)).mul(0.2))), ice));
      }
      wat.assign(float(1.0).sub(land.mul(float(1.0).sub(rv))).mul(float(1.0).sub(ice)));
      const liv = land.mul(float(1.0).sub(ice)).mul(float(1.0).sub(dry.mul(0.75))).mul(exp(e.negate().mul(1.1))).toVar();
      if (uPass === 1 || uPass === 3) {
        If(uRiv.greaterThan(0.0).and(wr), () => {
          const bk = banks(p, er4, st);
          const rich = smoothstep(0.0, 0.3, bk.x);
          liv.assign(land.mul(float(1.0).sub(ice)).mul(mix(float(1.0).sub(dry.mul(0.75)).mul(exp(e.negate().mul(1.1))), 1.0, rich)));
          clus.assign(clus.mul(0.24).add(bk.x));
          pop.assign(liv.mul(float(0.02).add(clus)));
          city.assign(
            liv.mul(
              clus.mul(pts.mul(0.9).add(road.mul(0.1))).add(bk.x.mul(float(0.15).add(bk.x.mul(0.36)))).add(bk.y.mul(bk.y).mul(0.16)).add(pts.mul(0.03)),
            ),
          );
        }).Else(() => {
          pop.assign(liv.mul(float(0.05).add(clus)));
          city.assign(liv.mul(clus.mul(pts.add(road.mul(0.5))).add(pts.mul(0.1))));
        });
      } else {
        pop.assign(liv.mul(float(0.05).add(clus)));
        city.assign(liv.mul(clus.mul(pts.add(road.mul(0.5))).add(pts.mul(0.1))));
      }
    } else if (uType === 1) {
      const mt = rdg(q.mul(3.0).add(w), int(7));
      const sea = float(1.0).sub(smoothstep(0.435, 0.45, c));
      const riv = float(1.0).sub(smoothstep(0.02, 0.14, ck.add(mt.sub(0.4).mul(0.3))));
      // T1 熔岩星 AAA：黑曜玄武岩冷卻殼層理＋細銳地幔熔岩裂隙
      const basaltCrack = float(1.0).sub(smoothstep(0.0, 0.065, ck)).mul(uAAA);
      al.assign(mix(vec3(0.032, 0.024, 0.024), vec3(0.15, 0.045, 0.024), smoothstep(0.4, 0.7, fbm(q.mul(2.4).add(9.0), int(6)))));
      al.assign(mix(al, vec3(0.2, 0.15, 0.12), smoothstep(0.6, 0.9, mt).mul(0.6)));
      al.assign(mix(al, vec3(0.015, 0.013, 0.016), basaltCrack.mul(0.45)));
      al.mulAssign(float(0.6).add(fbm(p.mul(42.0), int(4)).mul(0.7)));
      wat.assign(max(sea.mul(float(0.55).add(smoothstep(0.12, 0.0, ck).mul(0.45))), max(riv.mul(0.75).mul(smoothstep(0.62, 0.45, c)), basaltCrack.mul(0.55))));
      h.assign(float(0.3).add(c.sub(0.43).mul(1.1).mul(float(1.0).sub(sea))).add(mt.mul(0.28).mul(float(1.0).sub(sea))));
      If(wr, () => {
        al.assign(mix(al, vec3(0.17, 0.125, 0.1), st.mul(0.5)).mul(ao));
        wat.assign(max(sea.mul(float(0.55).add(smoothstep(0.12, 0.0, ck).mul(0.45))), max(rv.mul(0.95), riv.mul(0.45).mul(smoothstep(0.62, 0.45, c)))));
        h.assign(float(0.3).add(float(0.045).add(rl).mul(float(1.0).sub(sea))));
      });
      if (dye) {
        // 只取冷掉的殼與剛冷的紅邊（縱軸 0.45 以下）：發光的岩漿由地表著色器照溫度畫，寫進底色會變成不會冷的火
        const f = fbm(q.mul(2.4).add(9.0), int(6));
        const near = smoothstep(0.16, 0.02, ck.add(mt.sub(0.4).mul(0.3))).mul(smoothstep(0.64, 0.46, c));
        al.assign(hue(smoothstep(0.34, 0.68, f), mix(mix(0.06, 0.34, smoothstep(0.35, 0.85, mt)), 0.45, near.mul(0.7))));
        al.mulAssign(float(0.7).add(fbm(p.mul(42.0), int(4)).mul(0.9)).mul(ao).mul(float(1.0).add(st.mul(0.6))));
      }
      const liv = float(1.0).sub(sea).mul(float(1.0).sub(riv)).mul(smoothstep(0.5, 0.75, c));
      pop.assign(liv.mul(float(0.05).add(clus)));
      city.assign(liv.mul(clus).mul(pts.mul(1.2).add(road.mul(0.4))));
    } else if (uType === 2) {
      const mt = rdg(q.mul(2.4).add(w.mul(2.0)), int(7));
      const f = fbm(q.mul(2.0).add(w.mul(2.0)), int(7));
      al.assign(mix(vec3(0.18, 0.36, 0.47), vec3(0.72, 0.82, 0.86), smoothstep(0.36, 0.62, f)));
      al.assign(mix(al, vec3(0.33, 0.22, 0.2), smoothstep(0.72, 0.92, rdg(q.mul(1.7).add(w.mul(2.6)), int(5))).mul(0.55)));
      // T1 冰封星 AAA：歐羅巴式深藍冰隙裂紋（Lineae）＋冰川壓脊
      const lineae = float(1.0).sub(smoothstep(0.0, 0.055, ck));
      al.assign(mix(al, vec3(0.05, 0.2, 0.29), float(1.0).sub(smoothstep(0.0, 0.09, ck)).mul(0.6)));
      al.assign(mix(al, vec3(0.04, 0.18, 0.34), lineae.mul(uAAA).mul(0.65)));
      al.mulAssign(float(0.5).add(fbm(p.mul(36.0), int(4)).mul(0.24)));
      wat.assign(float(1.0).sub(smoothstep(0.38, 0.44, f)).mul(0.8));
      h.assign(float(0.3).add(f.mul(0.35)).add(mt.mul(0.25)).sub(float(1.0).sub(smoothstep(0.0, 0.1, ck)).mul(0.09)));
      If(wr, () => {
        const ln = float(1.0).sub(wat.div(0.8));
        al.assign(mix(al, vec3(0.17, 0.17, 0.19).mul(float(0.6).add(fbm(p.mul(36.0), int(4)).mul(0.8))), st.mul(0.7).mul(ln)));
        al.assign(mix(al, vec3(0.3, 0.52, 0.62).mul(float(0.8).add(fbm(p.mul(70.0), int(3)).mul(0.4))), max(rv, vl.mul(0.45)).mul(ln)));
        al.mulAssign(ao);
        h.assign(float(0.3).add(f.mul(0.12)).add(rl).sub(float(1.0).sub(smoothstep(0.0, 0.1, ck)).mul(0.05)));
      });
      if (dye) {
        const salt = smoothstep(0.72, 0.92, rdg(q.mul(1.7).add(w.mul(2.6)), int(5)));
        const gap = float(1.0).sub(smoothstep(0.0, 0.08, ck));
        const u = mix(smoothstep(0.3, 0.7, fbm(q.mul(1.1).add(17.0), int(4))).mul(0.5), 0.92, salt.mul(0.6));
        const v0 = mix(0.46, 0.98, smoothstep(0.35, 0.63, f)).sub(st.mul(0.22)).sub(max(rv, vl.mul(0.45)).mul(0.25));
        al.assign(hue(u, mix(v0, 0.26, gap.mul(0.75))));
        al.mulAssign(float(0.55).add(fbm(p.mul(36.0), int(4)).mul(0.3)).mul(ao));
      }
      const liv = smoothstep(0.75, 0.35, lat).mul(smoothstep(0.42, 0.55, f));
      pop.assign(liv.mul(float(0.05).add(clus)));
      city.assign(liv.mul(clus).mul(pts.mul(1.3).add(road.mul(0.45))));
    } else if (uType === 3) {
      const f = fbm(q.mul(1.7).add(w.mul(2.0)), int(7)).toVar();
      const m = smoothstep(0.5, 0.62, fbm(q.mul(0.9).add(11.0), int(4)));
      const k = pits(p);
      // T1 荒岩星：於 AAA 模式亦啟用月球／水星式撞擊坑輻射紋（Ejecta Rays）與深峽谷層次
      If(uAAA.greaterThan(0.5).or(float(GFX.real ? 1.0 : 0.0).greaterThan(0.5)), () => {
        Loop(4, ({ i }: any) => {
          const fi = float(i);
          const a = normalize(h33(uSeed.add(fi.mul(7.3)).add(2.0)).sub(0.5));
          const X = normalize(cross(a, vec3(0.3, 1.0, 0.2)));
          const r = acos(clamp(dot(p, a), -1.0, 1.0));
          const th = atan(dot(p, cross(X, a)), dot(p, X));
          const ry = pow(max(vn(vec3(cos(th).mul(9.0), sin(th).mul(9.0), fi.mul(5.0))), 0.0), 3.0).mul(2.2);
          f.addAssign(ry.mul(exp(r.negate().mul(3.6))).mul(smoothstep(0.035, 0.06, r)).mul(0.42).mul(float(1.0).sub(m.mul(0.4))));
        });
      });
      al.assign(mix(vec3(0.21, 0.175, 0.15), vec3(0.07, 0.065, 0.068), m).mul(float(0.55).add(f.mul(0.8))));
      al.mulAssign(float(1.0).add(clamp(k.mul(2.2), -0.55, 0.8)));
      al.assign(mix(al, vec3(0.34, 0.29, 0.24), smoothstep(0.62, 0.85, rdg(q.mul(2.0).add(w), int(6))).mul(0.4)));
      al.mulAssign(float(0.72).add(fbm(p.mul(50.0), int(4)).mul(0.45)));
      h.assign(clamp(float(0.42).add(f.mul(0.2)).add(k.mul(0.75)), 0.0, 1.0));
      If(wr, () => {
        al.assign(mix(al, vec3(0.3, 0.235, 0.175).mul(float(0.6).add(f.mul(0.8))), vl.mul(0.45)));
        al.mulAssign(ao.mul(mix(1.0, 0.82, st)));
        h.assign(clamp(float(0.36).add(rl).add(k.mul(0.75)), 0.0, 1.0));
      });
      if (dye) {
        // 只取偏暗的赤鐵玄武岩那一段：再往右就是亮橘色的火星
        const r = smoothstep(0.62, 0.85, rdg(q.mul(2.0).add(w), int(6)));
        const v = float(0.1).add(f.mul(0.5)).sub(m.mul(0.16)).add(r.mul(0.12)).add(vl.mul(0.08));
        al.assign(hue(smoothstep(0.35, 0.7, fbm(q.mul(1.3).add(23.0), int(4))).mul(0.28), v));
        al.mulAssign(float(1.0).add(clamp(k.mul(2.2), -0.55, 0.8)).mul(float(0.72).add(fbm(p.mul(50.0), int(4)).mul(0.5))));
        al.mulAssign(ao.mul(mix(1.0, 0.82, st)));
      }
      const liv = float(1.0).sub(m.mul(0.6)).mul(smoothstep(0.55, 0.7, fbm(q.mul(2.0).add(3.0), int(4))));
      pop.assign(liv.mul(float(0.02).add(clus)));
      city.assign(liv.mul(clus).mul(pts).mul(0.5));
    } else if (uType === 5) {
      const ch = smoothstep(0.56, 0.8, rdg(q.mul(1.2).add(w.mul(2.0)), int(4))).mul(smoothstep(0.4, 0.6, fbm(q.mul(0.9).add(5.0), int(3))));
      const pk = fbm(p.mul(11.0).add(w.mul(3.0)).add(uSeed), int(7)).mul(0.86).add(ch.mul(0.2)).sub(0.045);
      const land = smoothstep(0.605, 0.625, pk);
      const sh = smoothstep(0.47, 0.605, pk);
      const cu = fbm(vec3(p.x.mul(3.0), p.y.mul(7.0), p.z.mul(3.0)).add(w.mul(5.0)).add(uSeed), int(7));
      al.assign(mix(vec3(0.0015, 0.013, 0.05), vec3(0.004, 0.05, 0.105), smoothstep(0.3, 0.72, cu)));
      al.assign(mix(al, vec3(0.006, 0.13, 0.17), sh.mul(sh).mul(0.8)));
      al.assign(mix(al, vec3(0.05, 0.42, 0.4), smoothstep(0.62, 0.97, sh).mul(float(0.6).add(fbm(p.mul(40.0), int(3)).mul(0.5)))));
      // T1 海洋星 AAA 重塑（《星際效應》寫實電影定調）：深邃藍寶石遠洋＋低調自然洋流深度層次＋真實淺海藍綠礁盤（絕不螢光假青）
      If(uAAA.greaterThan(0.5), () => {
        const trench = float(1.0).sub(smoothstep(0.0, 0.085, ck)).mul(float(1.0).sub(sh));
        const gyre = smoothstep(0.44, 0.78, cu).mul(smoothstep(0.58, 0.88, fbm(p.mul(16.0).add(w.mul(4.0)), int(3))));
        al.assign(mix(al, vec3(0.001, 0.006, 0.024), trench.mul(0.72)));
        al.assign(mix(al, vec3(0.006, 0.052, 0.088), gyre.mul(float(1.0).sub(sh)).mul(0.5)));
        const reefNoise = fbm(p.mul(32.0).add(uSeed), int(3));
        const wideShelf = smoothstep(0.42, 0.565, pk.add(reefNoise.sub(0.5).mul(0.04)));
        const atollRing = smoothstep(0.535, 0.582, pk).mul(smoothstep(0.618, 0.585, pk)).mul(float(0.55).add(reefNoise.mul(0.65)));
        al.assign(mix(al, vec3(0.01, 0.115, 0.165), wideShelf.mul(0.6)));
        al.assign(mix(al, vec3(0.032, 0.28, 0.31), clamp(atollRing.mul(0.88), 0.0, 0.8)));
      });
      const g = mix(vec3(0.05, 0.1, 0.035), vec3(0.2, 0.15, 0.1), smoothstep(0.63, 0.74, pk));
      al.assign(mix(al, mix(vec3(0.62, 0.54, 0.38), g, smoothstep(0.612, 0.632, pk)).mul(float(0.7).add(fbm(p.mul(60.0), int(3)).mul(0.5))), land));
      const il = lat.add(fbm(p.mul(5.0), int(5)).sub(0.5).mul(0.3));
      const lead = smoothstep(0.02, 0.1, ck);
      const ice = smoothstep(0.74, 0.8, il).mul(mix(lead, 1.0, smoothstep(0.84, 0.95, il)));
      al.assign(mix(al, vec3(0.7, 0.82, 0.88).mul(float(0.72).add(fbm(p.mul(26.0), int(4)).mul(0.4))), ice));
      If(wr, () => {
        al.assign(
          mix(
            al,
            mix(vec3(0.045, 0.095, 0.032), vec3(0.13, 0.115, 0.095), max(st.mul(0.8), smoothstep(0.12, 0.34, rl)))
              .mul(float(0.7).add(fbm(p.mul(60.0), int(3)).mul(0.5)))
              .mul(ao),
            land.mul(smoothstep(0.0, 0.015, er4.a)).mul(0.9),
          ),
        );
      });
      if (dye) {
        const warm = float(1.0).sub(lat.mul(0.7));
        const reef = fbm(p.mul(32.0).add(uSeed), int(3)).sub(0.5);
        const deep = smoothstep(0.3, 0.72, cu).mul(0.17);
        al.assign(hue(warm, mix(deep, 0.355, smoothstep(0.0, 1.0, sh.add(reef.mul(0.25))))));
        const top = select(wr, max(st.mul(0.9), smoothstep(0.08, 0.34, rl)), smoothstep(0.64, 0.76, pk));
        const isle = mix(hue(warm, 0.42), hue(warm, mix(0.5, 0.82, top)), smoothstep(0.612, 0.632, pk));
        al.assign(mix(al, isle.mul(float(0.7).add(fbm(p.mul(60.0), int(3)).mul(0.5))).mul(ao), land));
        al.assign(mix(al, hue(0.6, 0.97).mul(float(0.72).add(fbm(p.mul(26.0), int(4)).mul(0.4))), ice));
      }
      h.assign(float(0.3).add(cu.mul(0.012)).add(select(wr, land.mul(rl.add(0.03)), max(pk.sub(0.6), 0.0).mul(1.6))));
      h.assign(mix(h, float(0.37).add(fbm(p.mul(20.0), int(3)).mul(0.04)), ice));
      wat.assign(float(1.0).sub(land).mul(float(1.0).sub(ice)));
      const pf = cell(p.mul(34.0));
      const rf = step(0.8, pf.v.x).mul(smoothstep(0.4, 0.55, clus.add(sh.mul(0.5)))).mul(float(1.0).sub(ice)).mul(smoothstep(0.3, 0.24, length(pf.dl)));
      al.assign(mix(al, vec3(0.3, 0.31, 0.3).mul(float(0.6).add(pf.v.y.mul(0.8))), rf.mul(0.75)));
      wat.mulAssign(float(1.0).sub(rf));
      h.addAssign(rf.mul(0.05));
      const liv = max(rf, land.mul(0.9).mul(float(1.0).sub(ice))).add(sh.mul(0.12).mul(float(1.0).sub(ice)));
      pop.assign(liv.mul(0.9).add(float(1.0).sub(ice).mul(float(0.03).add(clus.mul(0.12)))));
      city.assign(rf.mul(float(0.75).add(pts.mul(0.3))).add(land.mul(clus.mul(pts.add(road.mul(0.4))).add(pts.mul(0.25))).mul(float(1.0).sub(ice))));
    } else if (uType === 6) {
      const j = w.mul(0.55);
      const a = cell(p.mul(4.6).add(j));
      const b = cell(p.mul(12.0).add(j.mul(2.0)));
      const e = cell(p.mul(31.0).add(j.mul(3.0)));
      const fld = smoothstep(0.4, 0.58, fbm(q.mul(1.8).add(7.0), int(5)).add(a.v.x.mul(0.1)).sub(0.05));
      const t1 = dot(a.dl, a.v.xyz.sub(0.5));
      const t2 = dot(b.dl, b.v.xyz.sub(0.5));
      const t3 = dot(e.dl, e.v.xyz.sub(0.5));
      const rvC = float(1.0)
        .sub(smoothstep(0.0, 0.085, ck.add(fbm(p.mul(9.0), int(4)).sub(0.5).mul(0.05))))
        .mul(smoothstep(0.53, 0.6, fbm(q.mul(1.5).add(21.0), int(4))));
      const fc = clamp(float(0.5).add(t1.mul(1.1)).add(t2.mul(0.9)).add(t3.mul(0.6)), 0.0, 1.0);
      const ro = mix(vec3(0.018, 0.02, 0.034), vec3(0.085, 0.08, 0.115), fbm(p.mul(13.0).add(w.mul(2.0)), int(6)));
      const cr = mix(vec3(0.012, 0.055, 0.13), vec3(0.26, 0.5, 0.66), fc.mul(fc).mul(fc)).toVar();
      cr.assign(
        mix(
          cr,
          mix(vec3(0.055, 0.018, 0.15), vec3(0.44, 0.26, 0.66), fc.mul(fc)),
          smoothstep(0.5, 0.66, fbm(q.mul(1.2).sub(4.0), int(3)).add(a.v.z.mul(0.14)).sub(0.07)),
        ),
      );
      cr.mulAssign(float(0.4).add(b.v.y).mul(float(0.7).add(e.v.y.mul(0.6))));
      cr.addAssign(
        vec3(0.3, 0.42, 0.5).mul(
          smoothstep(0.04, 0.0, a.v.w).mul(0.26).add(smoothstep(0.05, 0.0, b.v.w).mul(0.22)).add(smoothstep(0.05, 0.0, e.v.w).mul(0.08)),
        ),
      );
      al.assign(mix(ro, cr, fld));
      if (dye) {
        const vein = smoothstep(0.5, 0.66, fbm(q.mul(1.2).sub(4.0), int(3)).add(a.v.z.mul(0.14)).sub(0.07));
        const c0 = hue(mix(0.05, 0.66, vein), mix(0.12, 0.86, fc.mul(fc))).mul(float(0.4).add(b.v.y)).mul(float(0.7).add(e.v.y.mul(0.6))).toVar();
        c0.addAssign(hue(0.2, 0.8).mul(smoothstep(0.04, 0.0, a.v.w).mul(0.3).add(smoothstep(0.05, 0.0, b.v.w).mul(0.24)).add(smoothstep(0.05, 0.0, e.v.w).mul(0.1))));
        al.assign(mix(hue(0.95, fbm(p.mul(13.0).add(w.mul(2.0)), int(6)).mul(0.2)), c0, fld));
      }
      al.assign(mix(al, vec3(0.006, 0.012, 0.022), rvC.mul(0.92)));
      h.assign(
        clamp(
          float(0.36)
            .add(fbm(q.mul(2.0), int(5)).mul(0.12))
            .add(fld.mul(a.v.y.mul(0.1).add(t1.mul(0.42)).add(t2.mul(0.17)).add(t3.mul(0.06))))
            .sub(rvC.mul(0.16)),
          0.0,
          1.0,
        ),
      );
      wat.assign(0.0);
      const liv = rvC.mul(smoothstep(0.35, 0.6, clus.add(0.35)));
      pop.assign(liv.mul(0.9).add(0.02));
      city.assign(liv.mul(float(0.35).add(pts)));
    } else if (uType === 7 && uHub && uCiv && uToneA && uToneB) {
      const rr = float(9.0).toVar();
      const hs = float(1.0).toVar();
      const hy = float(0.0).toVar();
      const hc = vec3(0.0, 1.0, 0.0).toVar();
      Loop(HUBS, ({ i }: any) => {
        const k = uHub.element(i);
        If(k.w.greaterThan(0.0), () => {
          const r = acos(clamp(dot(p, k.xyz), -1.0, 1.0)).div(k.w);
          If(r.lessThan(rr), () => {
            rr.assign(r);
            hc.assign(k.xyz);
            hs.assign(k.w);
          });
          for (const jVal of [1, 3]) {
            const o = uHub.element(int(TSL.mod(float(i.add(jVal)), float(HUBS))));
            If(o.w.greaterThan(0.0), () => {
              const n = normalize(cross(k.xyz, o.xyz));
              If(dot(cross(k.xyz, p), n).greaterThanEqual(0.0).and(dot(cross(p, o.xyz), n).greaterThanEqual(0.0)), () => {
                const d = abs(dot(p, n).add(fbm(p.mul(3.0).add(float(i).add(jVal)), int(3)).sub(0.5).mul(0.1)));
                hy.assign(max(hy, smoothstep(0.0034, 0.001, d).mul(jVal === 1 ? 1.0 : 0.7)));
              });
            });
          }
        });
      });
      const hw0 = smoothstep(1.5, 0.1, rr);
      const hw = mix(hw0, hw0.mul(hw0), 0.4);
      const n5 = fbm(p.mul(9.0).add(w), int(5));
      const D = cell(p.mul(4.6));
      const S = cell(p.mul(14.0));
      const cc = normalize(p.add(S.dl.div(14.0)));
      const X0 = normalize(cross(cc, vec3(0.31, 0.95, 0.07)));
      const Y0 = cross(X0, cc);
      const an = D.v.x.mul(1.5708).add(select(S.v.x.greaterThan(0.72), float(0.7854), float(0.0)));
      const X = X0.mul(cos(an)).add(Y0.mul(sin(an))).toVar();
      const Y = cross(X, cc).toVar();
      const u = vec2(dot(p.sub(cc), X), dot(p.sub(cc), Y)).toVar();
      const sd = floor(S.v.z.mul(97.0)).toVar();
      const ar = smoothstep(0.022, 0.006, D.v.w).toVar();
      const sr = smoothstep(0.03, 0.01, S.v.w).toVar();
      const rg = float(0.0).toVar();
      const core = float(0.0).toVar();
      If(rr.lessThan(1.0), () => {
        const HX = normalize(cross(hc, vec3(0.3, 1.0, 0.2)));
        const HY = cross(HX, hc);
        const o = p.sub(hc);
        const v = vec2(dot(o, HX), dot(o, HY));
        const th = atan(v.y, v.x).div(6.2831853);
        const R = floor(rr.mul(4.0));
        const na = float(6.0).add(floor(h31(hc.mul(9.0).add(uSeed)).mul(5.0)));
        const m = R.add(1.0).mul(0.25).mul(hs).mul(6.2831853);
        core.assign(1.0);
        X.assign(normalize(HX.mul(v.x).add(HY.mul(v.y))));
        u.assign(vec2(rr.mul(hs), th.mul(m)));
        sd.assign(R.add(3.0));
        const sp = abs(fract(th.mul(na).add(fbm(p.mul(5.0), int(3)).sub(0.5).mul(0.5))).sub(0.5)).div(na).mul(6.2831853).mul(rr).mul(hs);
        const ringRoad = smoothstep(
          0.0046,
          0.0014,
          abs(fract(rr.mul(4.0).add(fbm(p.mul(6.0).add(3.0), int(3)).sub(0.5).mul(0.7)).add(0.5)).sub(0.5)).mul(0.25).mul(hs),
        ).mul(smoothstep(0.35, 0.5, vn(p.mul(7.0).add(R.mul(5.0))).add(float(1.0).sub(rr).mul(0.25))));
        rg.assign(max(smoothstep(0.0046, 0.0014, sp).mul(smoothstep(0.04, 0.12, rr)), ringRoad));
        ar.assign(0.0);
        sr.assign(0.0);
      });
      const gLot = lots(u.mul(13.0), sd.add(63.0));
      const aLot = lots(u.mul(44.0), sd);
      const bLot = lots(u.mul(125.0), sd.add(31.0));
      const sv0 = c.add(hw.mul(0.075)).add(aLot.x.sub(0.5).mul(0.01)).add(bLot.x.sub(0.5).mul(0.005));
      const liftK = smoothstep(1.15, 0.35, rr.add(n5.sub(0.5).mul(0.9)));
      const sv = max(sv0, mix(sv0, uCiv.x.add(0.03), liftK));
      const land = smoothstep(uCiv.x.sub(0.0016), uCiv.x.add(0.0016), sv);
      const sh = smoothstep(uCiv.x.sub(0.09), uCiv.x, sv);
      const ind = smoothstep(0.54, 0.62, fbm(q.mul(1.9).add(4.0), int(5)).add(uCiv.z).add(aLot.z.sub(0.5).mul(0.05))).mul(
        float(1.0).sub(smoothstep(1.3, 0.7, rr)),
      );
      const gr = max(
        smoothstep(0.57, 0.63, fbm(q.mul(2.9).add(21.0), int(6)).add(uCiv.y).add(bLot.z.sub(0.5).mul(0.07)))
          .mul(float(1.0).sub(hw.mul(0.75)))
          .mul(float(1.0).sub(ind))
          .mul(step(0.12, bLot.y)),
        core.mul(step(0.9, gLot.z)).mul(step(0.15, bLot.y)),
      );
      const roadC = max(max(ar.mul(0.9), sr.mul(0.6)), rg);
      const st1 = smoothstep(0.06, 0.02, aLot.w);
      const st2 = smoothstep(0.14, 0.04, bLot.w);
      const tVal = clamp(
        float(0.4)
          .add(fbm(q.mul(2.1).sub(9.0), int(5)).sub(0.5).mul(1.1))
          .add(n5.sub(0.5).mul(0.6))
          .add(select(core.greaterThan(0.5), gLot.y.sub(0.5).mul(0.55).sub(0.1), S.v.y.sub(0.5).mul(0.22)))
          .add(aLot.y.sub(0.5).mul(0.24))
          .add(bLot.y.sub(0.5).mul(0.34))
          .add(hw.mul(0.12)),
        0.0,
        1.0,
      );
      al.assign(mix(uToneA, uToneB, tVal));
      al.assign(mix(al, uToneA.mul(mix(vec3(1.15, 0.8, 0.62), vec3(0.8), bLot.z)).mul(float(0.6).add(bLot.y.mul(0.9))), ind.mul(0.85)));
      al.assign(
        mix(al, mix(vec3(0.016, 0.036, 0.02), vec3(0.05, 0.066, 0.034), fbm(p.mul(40.0), int(4))).mul(float(0.75).add(bLot.y.mul(0.5))), gr.mul(0.9)),
      );
      al.mulAssign(float(0.7).add(fbm(p.mul(70.0), int(4)).mul(0.62)));
      al.mulAssign(float(1.0).add(step(0.94, bLot.z).mul(0.55).mul(float(1.0).sub(gr))).sub(step(bLot.z, 0.12).mul(0.35)));
      al.mulAssign(float(1.0).sub(st2.mul(0.34)).mul(float(1.0).sub(st1.mul(0.3))));
      al.assign(mix(al, uToneA.mul(0.55), roadC.mul(0.8)));
      const sea = mix(vec3(0.003, 0.01, 0.021), vec3(0.01, 0.036, 0.048), sh.mul(sh));
      al.assign(mix(sea.mul(float(0.8).add(n5.mul(0.4))), al, land));
      if (dye) {
        // 樓與路的顏色是各個文明自己的，不動；只換海、綠地與工業區的底色
        const own = mix(al, hue(0.5, mix(0.56, 0.72, fbm(p.mul(40.0), int(4)))).mul(float(0.5).add(bLot.y.mul(0.4))), gr.mul(0.9));
        const soil = mix(own, hue(0.9, mix(0.4, 0.62, bLot.z)).mul(float(0.7).add(bLot.y.mul(0.6))), ind.mul(0.45));
        al.assign(mix(hue(0.3, sh.mul(sh).mul(0.2)).mul(float(0.8).add(n5.mul(0.4))), soil, land));
      }
      al.assign(mix(al, uToneB.mul(0.55), hy.mul(float(1.0).sub(land)).mul(0.9)));
      al.assign(mix(al, uToneA.mul(0.6), hy.mul(land).mul(0.7)));
      wat.assign(float(1.0).sub(land).mul(float(1.0).sub(hy)));
      h.assign(
        mix(
          0.3,
          float(0.345)
            .add(land.mul(bLot.y.mul(0.03).add(aLot.y.mul(0.03)).add(n5.sub(0.5).mul(0.1)).add(hw.mul(0.05))))
            .sub(st2.mul(0.01).add(st1.mul(0.018)).add(max(roadC, hy).mul(0.03)))
            .sub(gr.mul(0.02)),
          land,
        ),
      );
      pop.assign(
        land
          .mul(float(0.26).add(n5.mul(0.3)).add(hw.mul(0.6)))
          .mul(float(1.0).sub(gr.mul(0.75)))
          .mul(float(1.0).sub(ind.mul(0.35)))
          .mul(float(1.0).sub(max(roadC, hy).mul(0.6))),
      );
      const fab = smoothstep(0.36, 0.7, fbm(q.mul(2.6).add(13.0), int(6)).add(hw.mul(0.25)));
      const bx2 = bLot.x.mul(bLot.x);
      city.assign(
        land.mul(
          float(0.05)
            .add(fab.mul(fab).mul(0.34))
            .mul(float(0.25).add(bx2.mul(1.5)))
            .mul(float(1.0).sub(ind.mul(0.75)))
            .mul(float(1.0).sub(gr.mul(0.85)))
            .add(hw.mul(hw).mul(float(0.18).add(bx2.mul(0.34)).add(gLot.x.mul(0.1))))
            .add(ar.mul(0.45).add(sr.mul(0.3)).mul(fab).mul(fab))
            .add(smoothstep(0.8, 0.97, rdg(p.mul(7.0).add(w.mul(2.5)).add(uSeed), int(4))).mul(float(0.1).add(fab.mul(0.45))))
            .add(st1.mul(0.16).mul(fab))
            .add(rg.mul(float(0.55).add(hw.mul(0.4)))),
        ),
      );
      city.assign(max(city, hy.mul(float(0.55).add(n5.mul(0.35)))));
      if (uPass === 3) {
        const E = normalize(vec3(p.z, 1e-5, p.x.negate()));
        const N = cross(p, E);
        turn.assign(fract(atan(dot(X, N).negate(), dot(X, E)).div(1.5707963).add(1.0)));
      }
    } else if (uType === 8) {
      const f = fbm(q.mul(1.6).add(w.mul(2.2)), int(7));
      const k = crat(p, 1.7, 0.75)
        .mul(1.5)
        .add(crat(p, 4.1, 0.6).mul(0.8))
        .add(crat(p, 10.0, 0.6).mul(0.36))
        .add(crat(p, 25.0, 0.65).mul(0.16));
      const m = smoothstep(0.44, 0.6, fbm(q.mul(1.1).add(w).add(13.0), int(5)));
      const sc = rdg(q.mul(1.5).add(w.mul(1.8)).add(4.0), int(6));
      const gr = fbm(vec3(p.x.mul(9.0), p.y.mul(46.0), p.z.mul(9.0)).add(w.mul(7.0)), int(5));
      al.assign(mix(vec3(0.036, 0.038, 0.043), vec3(0.185, 0.21, 0.245), m.mul(float(0.35).add(f.mul(0.9)))));
      al.mulAssign(float(0.7).add(gr.mul(0.55)));
      al.assign(mix(al, vec3(0.105, 0.052, 0.03).mul(float(0.6).add(f.mul(0.8))), smoothstep(0.52, 0.7, fbm(q.mul(2.3).sub(8.0), int(6))).mul(float(1.0).sub(m)).mul(0.75)));
      const ol = smoothstep(0.5, 0.66, fbm(p.mul(19.0).add(w.mul(3.0)), int(5))).mul(smoothstep(0.52, 0.64, fbm(q.mul(1.4).add(31.0), int(4))));
      al.assign(mix(al, vec3(0.085, 0.076, 0.044).mul(float(0.4).add(fbm(p.mul(90.0), int(3)).mul(1.1))), ol.mul(0.6)));
      al.mulAssign(float(1.0).add(clamp(k.mul(1.9), -0.62, 0.75)));
      al.assign(mix(al, vec3(0.34, 0.35, 0.37), smoothstep(0.7, 0.92, sc).mul(0.4).mul(m)));
      al.mulAssign(float(0.76).add(fbm(p.mul(70.0), int(4)).mul(0.4)));
      if (dye) {
        const rust = smoothstep(0.52, 0.7, fbm(q.mul(2.3).sub(8.0), int(6))).mul(float(1.0).sub(m));
        // 兩端各查一次再混：橫軸中間是苔綠，鐵核不該長苔
        const lv = mix(0.38, 0.86, clamp(m.mul(float(0.25).add(f.mul(0.9))).add(smoothstep(0.7, 0.92, sc).mul(0.35).mul(m)), 0.0, 1.0));
        al.assign(mix(hue(0.02, lv), hue(0.98, mix(0.5, 0.58, f)), rust));
        al.mulAssign(float(0.7).add(gr.mul(0.55)).mul(float(1.0).add(clamp(k.mul(1.9), -0.62, 0.75))).mul(float(0.76).add(fbm(p.mul(70.0), int(4)).mul(0.4))).mul(1.5));
      }
      h.assign(clamp(float(0.42).add(f.sub(0.5).mul(0.16)).add(k.mul(0.62)).add(smoothstep(0.55, 0.62, sc).mul(0.055)), 0.0, 1.0));
      wat.assign(0.0);
      const liv = smoothstep(-0.02, -0.09, k).mul(float(0.4).add(clus.mul(0.6)));
      pop.assign(liv.mul(0.8).add(clus.mul(0.015)));
      city.assign(liv.mul(clus).mul(pts.add(road.mul(0.35))));
    } else if (uType === 9) {
      const el = fbm(q.mul(1.5).add(w.mul(1.6)), int(8));
      const mt = rdg(q.mul(2.2).add(w), int(6));
      const n4 = fbm(p.mul(48.0), int(4));
      const be = smoothstep(0.46, 0.28, lat.add(fbm(p.mul(3.0), int(4)).sub(0.5).mul(0.34))).mul(smoothstep(0.56, 0.47, el));
      const du = float(0.5).add(sin(p.y.add(fbm(p.mul(5.0).add(w), int(4)).sub(0.5).mul(0.1)).mul(230.0).add(w.x.mul(14.0))).mul(0.5));
      const lk = smoothstep(0.5, 0.66, lat.add(fbm(p.mul(2.4).add(7.0), int(4)).sub(0.5).mul(0.5))).mul(smoothstep(0.47, 0.462, el));
      const rvM = smoothstep(0.93, 0.985, rdg(q.mul(2.1).add(w.mul(2.6)).add(17.0), int(5))).mul(smoothstep(0.42, 0.6, lat)).mul(float(1.0).sub(lk));
      al.assign(mix(vec3(0.145, 0.09, 0.05), vec3(0.33, 0.255, 0.175), smoothstep(0.44, 0.66, el.add(mt.sub(0.5).mul(0.1)))));
      al.assign(mix(al, vec3(0.052, 0.03, 0.016).mul(float(0.55).add(du.mul(0.95))), be.mul(0.88)));
      al.mulAssign(float(0.66).add(n4.mul(0.62)));
      al.assign(mix(al, vec3(0.44, 0.38, 0.3), smoothstep(0.7, 0.9, mt).mul(smoothstep(0.52, 0.64, el)).mul(0.5)));
      al.assign(mix(al, vec3(0.095, 0.052, 0.024), smoothstep(0.485, 0.468, el).mul(float(1.0).sub(be)).mul(0.5)));
      if (dye) {
        const up = smoothstep(0.42, 0.66, el.add(mt.sub(0.5).mul(0.1)));
        const v0 = mix(mix(0.24, 0.66, up), float(0.1).add(du.mul(0.1)), be.mul(0.88));
        al.assign(hue(mix(0.45, 0.8, smoothstep(0.35, 0.65, fbm(q.mul(1.2).add(5.0), int(4)))), v0.add(smoothstep(0.7, 0.9, mt).mul(smoothstep(0.52, 0.64, el)).mul(0.14))));
        al.mulAssign(float(0.66).add(n4.mul(0.62)));
      }
      wat.assign(max(lk, rvM.mul(0.8)));
      al.assign(mix(al, vec3(0.004, 0.006, 0.008), wat));
      h.assign(
        mix(float(0.3).add(max(el.sub(0.465), 0.0)).add(mt.mul(0.1).mul(smoothstep(0.5, 0.62, el))).add(be.mul(du).mul(0.012)), 0.295, lk).sub(rvM.mul(0.02)),
      );
      const liv = float(1.0).sub(lk).mul(float(1.0).sub(be.mul(0.8))).mul(smoothstep(0.62, 0.5, abs(el.sub(0.52)).mul(4.0)));
      pop.assign(liv.mul(float(0.04).add(clus)));
      city.assign(liv.mul(clus).mul(pts.mul(1.2).add(road.mul(0.45))));
    } else if (uType === 10) {
      const j = w.mul(0.5);
      const a = cell(p.mul(4.2).add(j));
      const b = cell(p.mul(9.5).add(j.mul(1.6)));
      const e = cell(p.mul(22.0).add(j.mul(3.0)));
      const n4 = fbm(p.mul(40.0), int(4));
      const f = fbm(q.mul(1.7).add(w.mul(2.0)), int(6));
      const r1 = length(a.dl).div(float(0.3).add(a.v.x.mul(0.26)));
      const r2 = length(b.dl).div(float(0.24).add(b.v.x.mul(0.3)));
      const r3 = length(e.dl).div(float(0.2).add(e.v.x.mul(0.32)));
      const z = n4.sub(0.5).mul(0.34);
      const o1 = step(0.22, a.v.y).mul(smoothstep(0.0, 0.16, a.v.w));
      const o2 = step(0.18, b.v.y).mul(smoothstep(0.0, 0.16, b.v.w));
      const o3 = step(0.25, e.v.y).mul(smoothstep(0.0, 0.2, e.v.w));
      const p1 = smoothstep(1.06, 0.62, r1.add(z)).mul(o1);
      const p2 = smoothstep(1.06, 0.6, r2.add(z)).mul(o2);
      const p3 = smoothstep(1.05, 0.55, r3.add(z)).mul(o3);
      const rm1 = exp(pow(r1.add(z).sub(1.1).mul(6.0), 2.0).negate()).mul(o1);
      const rm2 = exp(pow(r2.add(z).sub(1.1).mul(5.0), 2.0).negate()).mul(o2).mul(0.8);
      const rm3 = exp(pow(r3.add(z).sub(1.1).mul(4.0), 2.0).negate()).mul(o3).mul(0.4);
      const rm = max(max(rm1, rm2), rm3);
      const dp = clamp(p1.mul(0.62).add(p2.mul(float(0.5).sub(p1.mul(0.12)))).add(p3.mul(0.24)), 0.0, 1.0);
      al.assign(mix(vec3(0.15, 0.138, 0.126), vec3(0.3, 0.275, 0.245), f).mul(float(0.62).add(n4.mul(0.72))));
      al.assign(mix(al, vec3(0.42, 0.395, 0.36), clamp(rm, 0.0, 1.0).mul(0.55).mul(float(1.0).sub(dp))));
      const fl = smoothstep(0.28, 0.6, dp);
      al.assign(mix(al, al.mul(vec3(0.36, 0.3, 0.27)), smoothstep(0.06, 0.4, dp)));
      al.assign(mix(al, vec3(0.02, 0.014, 0.011).mul(n4.add(0.6)), fl.mul(0.92)));
      if (dye) {
        const v0 = mix(0.82, 0.94, f).add(clamp(rm, 0.0, 1.0).mul(0.08).mul(float(1.0).sub(dp)));
        al.assign(hue(mix(0.9, 0.55, smoothstep(0.35, 0.65, fbm(q.mul(1.1).add(3.0), int(4)))), mix(v0, 0.06, smoothstep(0.06, 0.5, dp))));
        al.mulAssign(float(0.5).add(n4.mul(0.55)).mul(mix(1.0, 0.6, fl)));
      }
      h.assign(clamp(float(0.52).add(f.sub(0.5).mul(0.12)).add(rm.mul(0.035)).sub(dp.mul(0.42)), 0.0, 1.0));
      wat.assign(0.0);
      pop.assign(fl.mul(float(0.35).add(clus)).add(0.01));
      city.assign(fl.mul(float(0.16).add(clus)).mul(pts.mul(1.1).add(0.1).add(road.mul(0.25))));
    } else if (uType === 11) {
      const wb = fbm(p.mul(2.6).add(uSeed), int(5)).sub(0.5).mul(0.4).add(fbm(p.mul(11.0).add(w), int(5)).sub(0.5).mul(0.1));
      const A = acos(clamp(p.x, -1.0, 1.0)).add(wb);
      const th = atan(p.z, p.y);
      const n4 = fbm(p.mul(46.0), int(4));
      const el = fbm(q.mul(1.7).add(w.mul(1.4)), int(7));
      const mt = rdg(q.mul(2.5).add(w), int(7));
      const ra = vec2(cos(th), sin(th));
      const ry = rdg(vec3(ra.mul(float(5.0).add(w.x.mul(2.0))), A.mul(1.3).add(uSeed.x)).add(w.mul(1.1)), int(6));
      const rf = rdg(vec3(ra.mul(15.0), A.mul(2.6).add(uSeed.y)).add(w.mul(2.6)), int(5));
      const cn = smoothstep(0.66, 0.9, ry).mul(smoothstep(0.34, 0.62, A)).mul(smoothstep(1.32, 1.05, A));
      const cf = smoothstep(0.68, 0.92, rf).mul(smoothstep(0.45, 0.75, A)).mul(smoothstep(1.32, 1.1, A));
      const sd = mix(vec3(0.205, 0.112, 0.068), vec3(0.27, 0.205, 0.14), smoothstep(0.62, 1.12, A)).toVar();
      sd.assign(mix(sd, vec3(0.105, 0.048, 0.032), smoothstep(0.38, 0.62, fbm(q.mul(2.3).add(9.0), int(6))).mul(smoothstep(1.2, 0.6, A))));
      sd.mulAssign(float(0.62).add(n4.mul(0.72)));
      sd.assign(mix(sd, sd.mul(vec3(0.24, 0.2, 0.19)), max(cn, cf.mul(0.75))));
      const gl = mix(vec3(0.016, 0.013, 0.013), vec3(0.085, 0.048, 0.034), smoothstep(0.45, 0.7, el)).mul(float(0.6).add(n4.mul(0.8))).toVar();
      gl.assign(mix(gl, vec3(0.085, 0.035, 0.02), smoothstep(0.04, 0.0, ck).mul(0.45)));
      al.assign(mix(gl, sd, smoothstep(0.33, 0.56, A.add(mt.sub(0.5).mul(0.16)))));
      const rg = smoothstep(1.06, 1.2, A).mul(smoothstep(1.62, 1.5, A));
      const se = rg.mul(smoothstep(0.505, 0.492, el.add(n4.sub(0.5).mul(0.012))));
      const g = mix(vec3(0.03, 0.07, 0.026), vec3(0.125, 0.125, 0.045), fbm(p.mul(21.0), int(4))).mul(float(0.65).add(n4.mul(0.7))).toVar();
      g.assign(mix(g, vec3(0.17, 0.135, 0.105), smoothstep(0.55, 0.85, mt).mul(smoothstep(0.52, 0.62, el))));
      al.assign(mix(al, g, rg.mul(float(1.0).sub(smoothstep(1.24, 1.08, A).mul(0.25)))));
      al.assign(mix(al, mix(vec3(0.01, 0.085, 0.105), vec3(0.005, 0.03, 0.06), smoothstep(0.49, 0.44, el)), se));
      const mr = max(cn, cf.mul(0.7)).mul(smoothstep(0.98, 1.14, A));
      al.assign(mix(al, vec3(0.012, 0.075, 0.085), mr.mul(0.7)));
      const ic = smoothstep(1.5, 1.6, A.add(mt.sub(0.5).mul(0.18)));
      const cr = float(1.0).sub(smoothstep(0.0, 0.075, ck)).mul(ic);
      al.assign(mix(al, mix(vec3(0.5, 0.63, 0.7), vec3(0.8, 0.87, 0.91), smoothstep(0.4, 0.62, el)).mul(float(0.74).add(n4.mul(0.36))), ic));
      al.assign(mix(al, vec3(0.1, 0.27, 0.36), cr.mul(0.75)));
      if (dye) {
        const grain = float(0.62).add(n4.mul(0.72));
        const hot = smoothstep(0.33, 0.56, A.add(mt.sub(0.5).mul(0.16)));
        const up = smoothstep(0.42, 0.66, el);
        al.assign(hue(mix(0.1, mix(1.0, 0.72, smoothstep(0.62, 1.12, A)), hot), mix(mix(0.36, 0.44, up), mix(0.46, 0.58, up), hot)).mul(grain));
        al.mulAssign(float(1.0).sub(max(cn, cf.mul(0.75)).mul(0.74).mul(smoothstep(1.2, 1.0, A))));
        al.assign(mix(al, hue(mix(0.42, 0.62, fbm(p.mul(21.0), int(4))), mix(0.58, 0.84, smoothstep(0.5, 0.85, mt).mul(up))).mul(grain), rg));
        al.assign(mix(al, hue(0.8, mix(0.05, 0.22, smoothstep(0.44, 0.49, el))), max(se, mr.mul(0.7))));
        al.assign(mix(al, hue(0.0, mix(0.96, 1.0, up)).mul(float(0.84).add(n4.mul(0.36))), ic));
        al.assign(mix(al, hue(0.9, 0.24), cr.mul(0.7)));
      }
      h.assign(
        float(0.33)
          .add(el.sub(0.47).mul(0.34).mul(float(1.0).sub(ic)))
          .add(mt.mul(0.1).mul(float(1.0).sub(se)).mul(float(1.0).sub(ic)))
          .sub(max(cn.mul(0.1), cf.mul(0.04)))
          .add(ic.mul(float(0.13).add(el.mul(0.05))))
          .sub(cr.mul(0.05)),
      );
      h.assign(mix(h, 0.315, se).sub(smoothstep(0.55, 0.15, A).mul(0.05)));
      wat.assign(max(se, mr.mul(0.7)).mul(float(1.0).sub(ic)));
      const liv = rg.mul(float(1.0).sub(se)).mul(float(1.0).sub(ic)).mul(smoothstep(0.8, 0.55, mt));
      pop.assign(liv.mul(float(0.12).add(clus)));
      city.assign(liv.mul(clus.mul(pts.mul(1.3).add(road.mul(0.6))).add(pts.mul(0.12))));
    } else {
      // 氣態巨行星（uType === 4 或其他）：T1 AAA 升級朱諾號木星級高頻緯向噴流捲動與極地渦旋色帶
      const t = p.y.add(fbm(vec3(p.x, p.y.mul(3.0), p.z).mul(2.2).add(uSeed), int(5)).sub(0.5).mul(0.15));
      const b1 = fbm(vec3(t.mul(7.0), uSeed.x, 1.0), int(4));
      const b2 = fbm(vec3(t.mul(24.0), uSeed.y, 2.0), int(3));
      const sw = fbm(vec3(p.x.mul(3.0), t.mul(26.0), p.z.mul(3.0)).add(w.mul(3.0)).add(uSeed), int(6));
      const pa = vec3(0.5).add(cos(vec3(0.0, 0.1, 0.22).add(uSeed.z.mul(0.17)).mul(6.2832)).mul(0.5));
      al.assign(mix(vec3(0.27, 0.14, 0.07), vec3(0.62, 0.49, 0.35), smoothstep(0.32, 0.68, b1)));
      al.assign(mix(al, vec3(0.74, 0.67, 0.56), smoothstep(0.5, 0.72, b2).mul(0.6)));
      If(uAAA.greaterThan(0.5), () => {
        // 朱諾號木星級有機剪切渦旋（改用柔和剪切 fbm，杜絕高頻水平條紋掃描線）
        const tJet = t.add(sw.sub(0.5).mul(0.085));
        const jetEddy = fbm(vec3(p.x.mul(7.5), tJet.mul(18.0), p.z.mul(7.5)).add(w.mul(3.6)).add(uSeed), int(4));
        al.mulAssign(float(0.84).add(jetEddy.mul(0.34)));
        al.assign(mix(al, vec3(0.14, 0.22, 0.34).mul(float(0.6).add(sw.mul(0.7))), smoothstep(0.74, 0.94, lat).mul(0.55)));
      });
      al.mulAssign(mix(vec3(1.0), pa.mul(1.2).add(0.3), 0.55));
      al.mulAssign(float(0.62).add(sw.mul(0.75)));
      Loop(5, ({ i }: any) => {
        const k = h33(uSeed.add(float(i).mul(5.1)));
        const a0 = k.sub(0.5);
        const a = normalize(vec3(a0.x, a0.y.mul(0.7), a0.z));
        const d = p.sub(a);
        const r = length(vec3(d.x, d.y.mul(2.1), d.z)).div(float(0.05).add(k.z.mul(k.z).mul(0.13)));
        al.assign(
          mix(
            al,
            mix(vec3(0.66, 0.31, 0.17), vec3(0.8, 0.74, 0.64), step(0.6, k.x)).mul(float(0.7).add(sin(r.mul(14.0).add(sw.mul(9.0))).mul(0.45))),
            smoothstep(1.0, 0.55, r).mul(0.75),
          ),
        );
        al.mulAssign(float(1.0).sub(exp(pow(r.sub(1.05).mul(6.0), 2.0).negate()).mul(0.3)));
      });
      if (dye) {
        const jet = fbm(vec3(p.x.mul(7.5), t.add(sw.sub(0.5).mul(0.085)).mul(18.0), p.z.mul(7.5)).add(w.mul(3.6)).add(uSeed), int(4));
        const spot = float(0.0).toVar();
        const swirl = float(0.0).toVar();
        const rim = float(1.0).toVar();
        Loop(5, ({ i }: any) => {
          const k = h33(uSeed.add(float(i).mul(5.1)));
          const a0 = k.sub(0.5);
          const d = p.sub(normalize(vec3(a0.x, a0.y.mul(0.7), a0.z)));
          const r = length(vec3(d.x, d.y.mul(2.1), d.z)).div(float(0.05).add(k.z.mul(k.z).mul(0.13)));
          const on = smoothstep(1.0, 0.55, r);
          swirl.assign(mix(swirl, sin(r.mul(14.0).add(sw.mul(9.0))).mul(0.5).add(0.5), on));
          spot.assign(max(spot, on));
          rim.mulAssign(float(1.0).sub(exp(pow(r.sub(1.05).mul(6.0), 2.0).negate()).mul(0.3)));
        });
        const band = clamp(smoothstep(0.3, 0.7, b1).mul(0.62).add(smoothstep(0.35, 0.7, b2).mul(0.24)).add(jet.sub(0.5).mul(0.3)), 0.0, 0.72).add(0.1);
        al.assign(hue(mix(smoothstep(0.4, 0.75, jet).mul(0.55), 1.0, spot), mix(band, mix(0.34, 0.66, swirl), spot.mul(0.85))));
        al.assign(mix(al, hue(0.8, 0.88), smoothstep(0.72, 0.95, lat.add(sw.sub(0.5).mul(0.12))).mul(0.6)));
        al.mulAssign(float(0.66).add(sw.mul(0.7)).mul(rim));
      }
      h.assign(0.3);
      pop.assign(float(0.02).add(clus.mul(smoothstep(0.45, 0.6, b1))));
      city.assign(pop.mul(pts).mul(0.35));
    }

    if (uPass === 0) {
      const dith = h31(vec3(screenCoordinate.xy, 7.0)).sub(0.5).div(GFX.real ? 4096.0 : 255.0);
      return vec4(sqrt(clamp(al.mul(uTint), 0.0, 1.0)), clamp(h.add(dith), 0.0, 1.0));
    }
    if (uPass === 1) {
      return vec4(min(city, 1.0), wat, min(pop, 1.0), ck);
    }
    return vec4(clamp(fbm(p.mul(15.0), int(4)).sub(0.5).mul(1.7).add(0.5), 0.0, 1.0), rdg(p.mul(18.0), int(3)), min(pop, 1.0), turn);
  })();

  return makePassMat(frag, bakeU, { defines: { BAKE: 1, uType, uPass } });
}
