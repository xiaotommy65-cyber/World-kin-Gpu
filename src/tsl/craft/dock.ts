/* ───────────── 改裝所的畫法 ─────────────
   燈都用算的，不用貼圖：光線打到哪面牆、那裡有沒有燈管，當場算出來，所以燈管滑過漆面時反光永遠是利的。
   機甲、房間、漆片共用同一套光（kit），漆面和遊戲裡用同一支 coat()。單位是公尺，零件自己的座標（vO）除以 50。 */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { makeNodeMat, makePassMat, modelWorldMatrix, passUV, positionLocal, refArr, refTex2D, refU } from '../helpers';
import { agxToneMap } from '../post/pipeline';
import { coat, fbmOf, grainOf } from './coat';

const {
  Discard,
  Fn,
  If,
  abs,
  atan,
  attribute,
  cameraPosition,
  cameraProjectionMatrix,
  cameraViewMatrix,
  clamp,
  cross,
  dFdx,
  dFdy,
  dot,
  exp,
  float,
  floor,
  fract,
  frontFacing,
  fwidth,
  int,
  length,
  mat3,
  max,
  min,
  mix,
  normalize,
  pow,
  reflect,
  screenUV,
  screenCoordinate,
  select,
  sign,
  sin,
  smoothstep,
  sqrt,
  step,
  texture,
  varying,
  vec2,
  vec3,
  vec4,
} = TSL as any;

/** 房間的半寬、高、後牆與前牆，和掃描環的半寬、半深 */
const WX = 13,
  HY = 27,
  ZB = -24,
  ZF = 30;
export const RING: [number, number] = [7.5, 7];
const RINGC = vec3(0.62, 0.86, 1.35),
  COOL = vec3(0.86, 0.95, 1.1);
const sat = (x: any) => clamp(x, 0.0, 1.0);
// 一排燈管模糊以後的亮度：h 半寬、w 模糊半徑（精確的方框平均，不會閃）
const barI = (x: any, h: any) => {
  const f = floor(x);
  return f.mul(h * 2).add(clamp(x.sub(f).sub(0.5).add(h), 0.0, h * 2));
};
const bars = (x: any, h: number, w0: any) => {
  const w = max(w0, 0.002);
  return barI(x.add(w), h)
    .sub(barI(x.sub(w), h))
    .div(w.mul(2.0));
};
const seg = (x: any, a: number, b: number, w: any) =>
  smoothstep(float(a).sub(w), float(a).add(w), x).mul(float(1.0).sub(smoothstep(float(b).sub(w), float(b).add(w), x)));

/** 這間房的光。warm 是工作燈的位置 */
function kit(G: Record<string, any>, warm: number[][]) {
  const f = (k: string) => refU(G[k], 'float'),
    v = (k: string) => refU(G[k], 'vec3');
  const uTime = f('uTime'),
    uOn = f('uOn'),
    uRoom = f('uRoom'),
    uScanY = f('uScanY'),
    uScan = f('uScan'),
    uWall = f('uWall'),
    uSceneA = f('uSceneA'),
    uSceneB = f('uSceneB'),
    uSceneK = f('uSceneK'),
    uKeyD = v('uKeyD'),
    uKeyC = v('uKeyC'),
    uSkyC = v('uSkyC'),
    uGndC = v('uGndC'),
    uWallC = v('uWallC');
  const vn = grainOf(G.tN.value),
    fbm = fbmOf(vn);
  // 燈一排一排亮：uOn 從 0 走到 1，越裡面的越早亮
  const lit = (z: any) => {
    const k = sat(uOn.mul(1.5).sub(z.add(24.0).div(46.0)).mul(6.0));
    return k.mul(
      select(
        k.lessThan(1.0),
        step(0.35, fract(k.mul(3.7)))
          .mul(0.6)
          .add(0.1),
        float(1.0),
      ),
    );
  };
  /* 後牆的螢幕，也是彈射門外的景色：0 待機 1 太空逆光 2 熔岩星 3 冰星 */
  const view = Fn(([s, p]: any) => {
    const o = vec3(0.01, 0.018, 0.028)
      .mul(smoothstep(16.0, 0.0, abs(p.y.sub(11.0))).add(0.4))
      .toVar();
    If(s.greaterThan(2.5), () => {
      const q = p.sub(vec2(-9.0, 15.0)),
        r = length(q).toVar(),
        R = 13.5;
      o.assign(vec3(0.012, 0.03, 0.055).mul(float(1.0).add(p.y.mul(0.03))));
      const hz = float(6.0)
        .add(vn(vec3(p.x.mul(0.35), 1.0, 1.0)).mul(2.2))
        .add(vn(vec3(p.x.mul(1.3), 4.0, 1.0)).mul(0.8))
        .toVar();
      If(r.lessThan(R), () => {
        const N = vec3(q.div(R), sqrt(max(float(1.0).sub(r.mul(r).div(R * R)), 0.0))).toVar();
        const l = sat(dot(N, normalize(vec3(0.75, 0.45, 0.35))));
        const k = fbm(N.mul(3.5).add(vn(N.mul(7.0))));
        o.assign(
          mix(vec3(0.2, 0.42, 0.62), vec3(0.75, 0.9, 1.0), smoothstep(0.35, 0.7, k))
            .mul(l)
            .mul(1.1)
            .add(0.01),
        );
      });
      o.addAssign(
        vec3(0.1, 0.35, 0.7)
          .mul(exp(abs(r.sub(R)).mul(-1.6)))
          .mul(0.35),
      );
      If(p.y.lessThan(hz), () => {
        const k = sat(
          hz
            .sub(p.y)
            .mul(0.05)
            .add(fbm(vec3(p.x.mul(0.5), p.y.mul(1.2), 3.0)).mul(0.7)),
        );
        o.assign(mix(vec3(0.1, 0.22, 0.34), vec3(0.62, 0.82, 1.0), k).mul(0.55));
      });
    })
      .ElseIf(s.greaterThan(1.5), () => {
        const y = p.y.sub(7.5).toVar();
        If(y.greaterThan(0.0), () => {
          const h = fbm(vec3(p.x.mul(0.12).add(uTime.mul(0.01)), p.y.mul(0.3), uTime.mul(0.02)));
          o.assign(mix(vec3(1.5, 0.3, 0.03), vec3(0.1, 0.015, 0.006), sat(y.mul(0.13))).mul(h.add(0.35)));
        }).Else(() => {
          const d = float(9.0).div(float(0.6).sub(y));
          const q = vec3(p.x.mul(d).mul(0.1), d.mul(1.4), 2.0).toVar();
          const a = abs(vn(q.mul(0.9).add(vn(q.mul(2.0)).mul(0.6))).sub(0.5)).toVar();
          o.assign(
            vec3(0.012, 0.008, 0.008)
              .add(
                vec3(2.6, 0.55, 0.05)
                  .mul(smoothstep(0.075, 0.0, a))
                  .mul(float(0.7).add(sin(uTime.mul(0.7).add(q.y)).mul(0.3))),
              )
              .add(vec3(0.35, 0.05, 0.01).mul(smoothstep(0.2, 0.0, a))),
          );
        });
      })
      .ElseIf(s.greaterThan(0.5), () => {
        const R = 33.0,
          e = length(p.sub(vec2(3.0, -27.0)))
            .sub(R)
            .toVar();
        const g = floor(p.mul(2.4)),
          h = fract(sin(dot(g, vec2(12.9898, 78.233))).mul(43758.5453)).toVar(),
          b = fract(h.mul(91.7)).toVar();
        const q = fract(p.mul(2.4))
          .sub(0.5)
          .sub(
            vec2(fract(h.mul(37.0)), fract(h.mul(53.0)))
              .sub(0.5)
              .mul(0.7),
          );
        const stars = step(0.82, h)
          .mul(smoothstep(b.mul(0.07).add(0.05), 0.0, length(q)))
          .mul(b.mul(b).mul(b).mul(1.6).add(0.15))
          .mul(step(0.0, e));
        const d = p.sub(vec2(-3.4, 5.6)),
          sun = exp(dot(d, d).mul(-0.05)).toVar();
        o.assign(vec3(0.8, 0.9, 1.0).mul(stars));
        o.addAssign(
          vec3(0.05, 0.28, 1.0)
            .mul(exp(max(e, 0.0).mul(-1.1)))
            .mul(step(0.0, e))
            .mul(sun.mul(3.0).add(0.35))
            .mul(1.4),
        );
        o.addAssign(
          vec3(0.02, 0.07, 0.2)
            .mul(exp(min(e, 0.0).mul(0.5)))
            .mul(step(e, 0.0))
            .mul(sun.mul(2.0).add(0.2)),
        );
        o.addAssign(
          vec3(1.0, 1.05, 1.15)
            .mul(
              smoothstep(1.15, 0.7, length(p.sub(vec2(-3.4, 5.9))))
                .mul(9.0)
                .add(sun.mul(0.7)),
            )
            .mul(smoothstep(-0.3, 0.3, e)),
        );
      });
    return o;
  }).setLayout({
    name: 'wk_dockView',
    type: 'vec3',
    inputs: [
      { name: 's', type: 'float' },
      { name: 'p', type: 'vec2' },
    ],
  });
  const scene = Fn(([p]: any) => {
    const a = view(uSceneB, p).toVar();
    If(uSceneK.lessThan(0.999), () => {
      a.assign(mix(view(uSceneA, p), a, uSceneK));
    });
    return a;
  }).setLayout({ name: 'wk_dockScene', type: 'vec3', inputs: [{ name: 'p', type: 'vec2' }] });

  /** 從 P 往 R0 看出去，會看到房間裡的什麼光。ro 越粗，看到的越糊 */
  const env = Fn(([P, R0, ro]: any) => {
    const R = R0.add(vec3(1e-5)).toVar(),
      iR = vec3(1.0).div(R);
    const m = max(vec3(WX, HY, ZF).sub(P).mul(iR), vec3(-WX, 0, ZB).sub(P).mul(iR)).toVar();
    const t = min(m.x, min(m.y, m.z)).toVar(),
      w = ro.mul(ro).mul(t).mul(0.9).add(0.03).toVar(),
      H = P.add(R.mul(t)).toVar();
    const c = vec3(0.011, 0.014, 0.019).mul(uRoom).toVar(),
      cool = lit(H.z).mul(uRoom).toVar();
    If(t.equal(m.y), () => {
      If(R.y.greaterThan(0.0), () => {
        // 天花板：順著走道的長燈
        c.addAssign(
          COOL.mul(4.6)
            .mul(bars(H.x.div(5.2).add(0.5), 0.075, w.div(5.2)))
            .mul(seg(abs(H.x), -1, 9.5, w))
            .mul(bars(H.z.div(7.5), 0.44, w.div(7.5)).mul(0.75).add(0.25))
            .mul(cool),
        );
      }).Else(() => {
        c.addAssign(vec3(0.034, 0.0388, 0.0444).mul(uRoom).mul(uOn).add(uGndC.mul(0.5)));
      });
    })
      .ElseIf(t.equal(m.x), () => {
        // 兩側：一根一根的直燈管
        c.addAssign(
          COOL.mul(6.2)
            .mul(bars(H.z.div(4.6), 0.06, w.div(4.6)))
            .mul(seg(H.y, 2.2, 21, w))
            .mul(cool),
        );
        c.addAssign(uGndC.mul(0.35).mul(smoothstep(14.0, 0.0, H.y)));
      })
      .ElseIf(R.z.lessThan(0.0), () => {
        const s = scene(clamp(H.xy, vec2(-9.0, 0.0), vec2(9.0, 22.0)));
        c.addAssign(
          mix(s, uWallC, sat(w.mul(0.35)))
            .mul(seg(abs(H.x), -1, 9, w))
            .mul(seg(H.y, 0.8, 22, w))
            .mul(uWall)
            .mul(2.2),
        );
      })
      .Else(() => {
        // 鏡頭這一側：兩片柔光布，照出正面
        c.addAssign(
          COOL.mul(seg(abs(H.x), 4.5, 9, w.add(0.8)).mul(1.5).add(0.16))
            .mul(seg(H.y, 4, 24, w.add(2.0)))
            .mul(lit(float(4.0)))
            .mul(uRoom),
        );
      });
    return c;
  }).setLayout({
    name: 'wk_dockEnv',
    type: 'vec3',
    inputs: [
      { name: 'P', type: 'vec3' },
      { name: 'R0', type: 'vec3' },
      { name: 'ro', type: 'float' },
    ],
  });

  // 掃描環的四支燈管：起點、方向、長度
  const [RX, RZ] = RING;
  const tubes = [1, -1].flatMap(s => [
    { a: vec3(-RX, uScanY, s * RZ), d: vec3(1, 0, 0), l: RX * 2 },
    { a: vec3(s * RX, uScanY, -RZ), d: vec3(0, 0, 1), l: RZ * 2 },
  ]);
  const ringSpec = Fn(([P, R, ro]: any) => {
    const g = float(0.0).toVar();
    If(uScan.greaterThan(0.01), () => {
      for (const { a, d, l } of tubes) {
        const w = P.sub(a),
          b = dot(R, d),
          q = dot(R, w),
          e = dot(d, w),
          D = max(float(1.0).sub(b.mul(b)), 1e-4);
        const t0 = max(b.mul(e).sub(q).div(D), 0.0),
          s = clamp(e.add(t0.mul(b)), 0.0, l),
          t = max(dot(a.add(d.mul(s)).sub(P), R), 0.0).toVar();
        const x = length(P.add(R.mul(t)).sub(a).sub(d.mul(s))),
          W = float(0.19).add(ro.mul(ro).mul(t).mul(0.8)).toVar();
        g.addAssign(
          smoothstep(W.mul(1.6), W.mul(0.3), x)
            .mul(min(float(0.17).div(W).mul(1.4), 1.0))
            .mul(step(0.01, t)),
        );
      }
    });
    return g.mul(uScan).mul(15.0);
  }).setLayout({
    name: 'wk_dockRing',
    type: 'float',
    inputs: [
      { name: 'P', type: 'vec3' },
      { name: 'R', type: 'vec3' },
      { name: 'ro', type: 'float' },
    ],
  });
  const ringDiff = (P: any, n: any) => {
    const g = float(0.0).toVar();
    If(uScan.greaterThan(0.01), () => {
      for (const { a, d, l } of tubes) {
        const v = a.add(d.mul(clamp(dot(P.sub(a), d), 0.0, l))).sub(P),
          q = dot(v, v).toVar();
        g.addAssign(sat(dot(n, v).div(sqrt(q)).mul(0.9).add(0.1)).div(q.add(1.2)));
      }
    });
    return RINGC.mul(7.0).mul(g).mul(uScan);
  };
  /** 四面八方的柔光。near 是房間自己的東西：燈離得近，工作燈也照得到 */
  const amb = (P: any, n: any, near: boolean) => {
    const up = n.y.mul(0.5).add(0.5).toVar(),
      si = abs(n.x);
    const c = COOL.mul(
      up
        .mul(up)
        .mul(0.34)
        .add(si.mul(0.17).mul(up.mul(0.6).add(0.4)))
        .add(sat(n.z).mul(0.13))
        .add(0.018),
    )
      .mul(near ? 0.55 : 1.0)
      .mul(lit(P.z))
      .mul(uRoom)
      .toVar();
    c.addAssign(
      uSkyC.mul(up).add(uGndC.mul(pow(max(float(1.0).sub(up), 0.0), 1.5)).mul(mix(1.0, 0.55, sat(P.y.div(20.0))))),
    );
    c.addAssign(
      uWallC
        .mul(uWall)
        .mul(sat(n.z.mul(-0.6).add(0.25)))
        .mul(0.55),
    );
    for (const [x, y, z] of warm) {
      const v = vec3(x, y - 0.25, z).sub(P),
        q = dot(v, v).toVar();
      c.addAssign(
        vec3(1.0, 0.52, 0.2)
          .mul(sat(dot(n, v).div(sqrt(q))).div(q.mul(0.35).add(1.0)))
          .mul(uOn)
          .mul(near ? 1.5 : 0.45),
      );
    }
    return c.add(ringDiff(P, n));
  };
  return {
    uTime,
    uOn,
    uRoom,
    uScanY,
    uScan,
    uWall,
    uKeyD,
    uKeyC,
    uSkyC,
    uWallC,
    vn,
    lit,
    view,
    scene,
    env,
    ringSpec,
    amb,
  };
}
const ggx = (nh: any, a: any) => {
  const a2 = a.mul(a),
    d = nh.mul(nh).mul(a2.sub(1.0)).add(1.0);
  return a2.div(d.mul(d).mul(3.14159265));
};

/** mech 機甲、room 房間、chip 漆片。mir 是地板倒影用的那一份：上下翻過來，從地板下的鏡頭看 */
export function createDockMat(
  G: Record<string, any>,
  kind: 'mech' | 'room' | 'chip',
  {
    mir = false,
    warm = [],
    floor: below = null,
  }: { mir?: boolean; warm?: number[][]; floor?: THREE.Texture | null } = {},
) {
  const mech = kind === 'mech',
    room = kind === 'room',
    chip = kind === 'chip';
  const L = kit(G, warm),
    { vn, env, ringSpec, uOn, uRoom, uWall, uKeyD, uKeyC } = L;
  const vO = varying(vec3(0.0), 'vO'),
    vW = varying(vec3(0.0), 'vW'),
    vN = varying(vec3(0.0), 'vN'),
    vG = varying(vec3(0.0), 'vG'),
    vS = varying(vec3(0.0), 'vS'),
    vL = varying(vec3(0.0), 'vL'),
    vE = varying(vec4(0.0), 'vE'),
    vQ = varying(vec4(0.0), 'vQ'), // 材質編號、骨頭、明暗、漆片第幾片
    vC = varying(vec3(0.0), 'vC'); // 漆片自己的鏡頭
  const uB = chip ? null : refArr(G.uB, 'mat4'),
    uShW = chip ? null : refU(G.uShW, 'mat4');
  const uChM = chip ? refArr(G.uChM, 'mat4') : null,
    uChR = chip ? refArr(G.uChR, 'vec4') : null;
  const vert = Fn(() => {
    const aB = attribute('aB', 'float');
    vO.assign(positionLocal);
    if (chip) {
      const i = int(aB.add(0.5)),
        M = uChM.element(i),
        r = uChR.element(i),
        w = M.mul(vec4(positionLocal, 1.0)).toVar(),
        at = M.mul(vec4(0.0, 0.0, 0.0, 1.0)).toVar();
      vW.assign(w.xyz);
      vN.assign(mat3(M).mul(attribute('aN', 'vec3')));
      vC.assign(at.xyz.add(vec3(0.0, 0.0, 30.0)));
      vQ.assign(vec4(0.0, 0.0, 1.0, aB));
      return vec4(w.xy.sub(at.xy).mul(r.zw).add(r.xy), 0.5, 1.0);
    }
    const aM = attribute('aM', 'float');
    vQ.assign(vec4(aM, aB, attribute('aO', 'float'), 0.0));
    vE.assign(attribute('aE', 'vec4'));
    const b = uB.element(int(aB.add(0.5))),
      l = b.mul(vec4(positionLocal, 1.0)).toVar(),
      w = modelWorldMatrix.mul(l).toVar(),
      r = mat3(modelWorldMatrix).mul(mat3(b));
    vN.assign(r.mul(attribute('aN', 'vec3')));
    vG.assign(r.mul(attribute('aG', 'vec3')));
    vL.assign(l.xyz);
    vW.assign(w.xyz);
    vS.assign(uShW.mul(w).xyz);
    return cameraProjectionMatrix.mul(cameraViewMatrix.mul(mir ? vec4(w.x, w.y.negate(), w.z, 1.0) : w));
  });

  const sh = chip ? null : texture(G.tSh.value);
  const SHN = chip ? 1 : G.tSh.value.image.width;
  // 影子：3×3 格，照落在格子的哪裡加權，邊緣不會一格一格
  const shadow = (nl: any) => {
    if (chip) return float(1.0);
    const res = float(1.0).toVar();
    If(max(max(abs(vS.x), abs(vS.y)), abs(vS.z)).lessThan(0.98), () => {
      const z = float(0.5)
          .sub(vS.z.mul(0.5))
          .add(mix(0.0035, 0.0009, nl)),
        p = vec2(vS.x.mul(0.5).add(0.5), float(0.5).sub(vS.y.mul(0.5)))
          .mul(SHN)
          .sub(0.5),
        i = floor(p),
        f = p.sub(i).toVar(),
        s = float(0.0).toVar();
      const wx = [float(1.0).sub(f.x), float(1.0), f.x],
        wy = [float(1.0).sub(f.y), float(1.0), f.y];
      for (let y = 0; y < 3; y++)
        for (let x = 0; x < 3; x++)
          s.addAssign(
            step(sh.sample(i.add(vec2(x - 0.5, y - 0.5)).div(SHN)).level(0.0).r, z)
              .mul(wx[x])
              .mul(wy[y]),
          );
      res.assign(s.div(4.0));
    });
    return res;
  };

  const two = mech ? 2 : chip ? 1 : 0;
  const uC = two ? [refArr(G.uC1, 'vec4'), two > 1 ? refArr(G.uC0, 'vec4') : null] : [],
    uP = two ? [refArr(G.uP1, 'vec4'), two > 1 ? refArr(G.uP0, 'vec4') : null] : [];
  const u = (k: string) => refU(G[k], 'float');
  const uE0 = mech ? refU(G.uE0, 'vec3') : null,
    uE1 = mech ? refU(G.uE1, 'vec3') : null,
    uEye = mech ? u('uEye') : null,
    uEm = mech ? u('uEm') : null,
    uWet = mech ? u('uWet') : null;
  const below2 = below ? texture(below) : null;

  const frag = Fn(() => {
    const eye = chip ? vC : mir ? cameraPosition.mul(vec3(1.0, -1.0, 1.0)) : cameraPosition;
    const toEye = eye.sub(vW).toVar(),
      V = normalize(toEye).toVar(),
      n0 = normalize(vN).toVar();
    const id = floor(vQ.x.add(0.5)).toVar(),
      tn = vQ.x.sub(id).toVar();
    if (mir) Discard(id.equal(15.0).or(vW.y.lessThan(0.02)));
    // 微分一律先算好：後面有分支，進去以後就不能算了
    const fO = length(fwidth(vO)).toVar(),
      px = fO.mul(0.7).toVar(),
      dxW = dFdx(vW).toVar(),
      dyW = dFdy(vW).toVar(),
      dOx = max(length(dFdx(vO)), 1e-9).toVar();
    const e = float(0.0).toVar(),
      el = float(1.0).toVar(),
      cov = float(1.0).toVar(),
      n = n0.toVar(),
      slot = int(0).toVar();
    if (chip) {
      // 漆片：上面主漆，斜切一刀是副漆，中間夾一條點綴色；四周是磨亮的金屬邊，上緣一個掛孔
      const q = vO.xy,
        dd = abs(q).sub(vec2(0.01, 0.0155)),
        sd = length(max(dd, vec2(0.0)))
          .add(min(max(dd.x, dd.y), 0.0))
          .sub(0.0035)
          .toVar(),
        hole = length(q.sub(vec2(0.0, 0.0155)))
          .sub(0.0016)
          .toVar(),
        cut = q.y.add(q.x.mul(0.55)).add(0.0062).toVar();
      cov.assign(sat(float(0.5).sub(max(sd, hole.negate()).div(px))));
      e.assign(min(sd.negate(), hole));
      el.assign(min(abs(cut), abs(cut.add(0.0032))));
      slot.assign(select(cut.lessThan(-0.0032), int(1), select(cut.lessThan(0.0), int(2), int(0))));
    } else {
      e.assign(min(min(vE.x, vE.y), min(vE.z, vE.w)));
      n.assign(
        normalize(
          mix(
            n0,
            normalize(vG),
            smoothstep(max(px.mul(1.25), 0.0011), 0.0, e)
              .mul(0.92)
              .mul(min(float(0.0024).div(px), 1.0)),
          ),
        ),
      );
      slot.assign(select(id.equal(1.0), int(1), select(id.equal(6.0), int(2), select(id.equal(10.0), int(3), int(0)))));
      const back = dot(n0, V).lessThan(0.0);
      If(mir ? back : back.and(frontFacing.not()), () => {
        n.assign(n.negate());
      });
    }
    const dEx = dFdx(e).toVar(),
      dEy = dFdy(e).toVar();
    const metal = id.equal(5.0).or(id.equal(9.0)).toVar();
    const key = vQ.y;
    const lo = vn(vO.mul(15.0).add(key.mul(3.7))).toVar(),
      gr = vn(vO.mul(46.0).add(key.mul(5.0))).toVar(),
      fi = vn(vO.mul(210.0).add(key)).toVar(),
      st = vn(vO.mul(select(metal, vec3(190.0, 26.0, 190.0), vec3(120.0, 12.0, 120.0))).add(key)).toVar();
    const al = vec3(0.018, 0.021, 0.026).mul(gr.mul(0.4).add(0.8)).toVar(),
      ro = float(0.5).toVar(),
      met = float(0.3).toVar(),
      cc = float(0.0).toVar(),
      ln = float(0.0).toVar(),
      wet = float(0.0).toVar(),
      em = vec3(0.0).toVar(),
      vA = vQ.z;
    const ao = mix(0.16, 1.0, vA.mul(vA).mul(0.35).add(vA.mul(0.65))).toVar(),
      nv0 = sat(dot(n, V)).toVar();
    const both = () => {
      al.assign(vec3(0.17, 0.18, 0.2).mul(st.mul(0.5).add(0.74)).mul(tn.mul(0.7).add(1.0)));
      ro.assign(lo.sub(0.5).mul(0.16).add(0.4));
      met.assign(1.0);
    };
    const bright = () => {
      al.assign(vec3(0.62, 0.63, 0.65).mul(st.mul(0.22).add(0.88)));
      ro.assign(gr.mul(lo).mul(0.16).add(0.2));
      met.assign(1.0);
    };
    if (chip) {
      const at = int(vQ.w.add(0.5)).mul(4).add(slot);
      coat(
        vn,
        { C: uC[0].element(at).toVar(), K: uP[0].element(at).toVar(), o: vO, w: vW, st, lo, e: el, nv: nv0, px },
        al,
        ro,
        met,
        cc,
      );
      ln.assign(smoothstep(px.mul(1.2), 0.0, abs(el).sub(0.0001)).mul(0.5));
      const rim = smoothstep(0.0009, 0.0004, e).toVar();
      al.assign(mix(al, vec3(0.5), rim));
      met.assign(mix(met, 1.0, rim));
      cc.mulAssign(float(1.0).sub(rim));
      ro.assign(mix(ro, 0.6, rim));
    }
    if (mech) {
      If(id.equal(5.0), both)
        .ElseIf(id.equal(9.0), bright)
        .Else(() => {
          // 光帶以上是新漆、以下是舊漆，交界參差不齊
          const d = vW.y
            .sub(L.uScanY)
            .add(lo.sub(0.5).mul(0.55))
            .add(gr.sub(0.5).mul(0.35))
            .add(fi.sub(0.5).mul(0.12))
            .toVar();
          const k = smoothstep(-0.05, 0.05, d).toVar(),
            now = k.greaterThan(0.5);
          const C = select(now, uC[0].element(slot), uC[1].element(slot)).toVar(),
            K = select(now, uP[0].element(slot), uP[1].element(slot)).toVar();
          coat(vn, { C, K, o: vO, w: vL.mul(50.0), st, lo, e, nv: nv0, px }, al, ro, met, cc);
          // 光帶前面一小段：舊漆先被剝成灰底；光帶後面：漆還是濕的，慢慢收乾
          const strip = L.uScan
            .mul(float(1.0).sub(k))
            .mul(smoothstep(-2.3, -0.5, d))
            .toVar();
          al.assign(mix(al, vec3(0.17, 0.175, 0.18).mul(gr.mul(0.3).add(0.85)), strip));
          ro.assign(mix(ro, 0.62, strip));
          cc.mulAssign(float(1.0).sub(strip));
          met.mulAssign(float(1.0).sub(strip));
          wet.assign(uWet.mul(k).mul(exp(max(d, 0.0).mul(-0.16))));
          ro.assign(mix(ro, 0.24, wet.mul(0.7)));
          cc.assign(mix(cc, 1.0, wet));
          em.assign(
            RINGC.mul(3.4)
              .mul(L.uScan)
              .mul(smoothstep(0.16, 0.0, abs(d)))
              .mul(fi.mul(0.65).add(0.35)),
          );
          const dt = smoothstep(0.42, 0.8, st.add(lo).mul(0.55)).mul(float(1.25).sub(vA.mul(0.75)));
          al.mulAssign(tn.mul(0.37).add(1.0).mul(gr.mul(0.11).add(0.93)));
          al.mulAssign(mix(vec3(1.0), vec3(0.66, 0.64, 0.61), dt.mul(0.42).mul(float(1.0).sub(wet))));
          ln.assign(
            float(1.0)
              .sub(smoothstep(0.0, px.mul(1.1), abs(e.sub(0.0044)).sub(0.00014)))
              .mul(float(1.0).sub(smoothstep(0.0008, 0.0022, px)))
              .mul(min(float(0.00055).div(px).add(0.2), 1.0))
              .mul(smoothstep(-0.12, 0.0, tn.mul(2.86))),
          );
          // 邊緣磨出一點底鋼（這裡是剛保養過的，比出勤時少）
          const wr = smoothstep(0.0, 0.1, gr.mul(0.62).add(fi.mul(0.55)).sub(0.56).sub(e.mul(260.0)))
            .mul(smoothstep(0.0022, 0.0007, px))
            .mul(0.55)
            .mul(float(1.0).sub(wet))
            .mul(float(1.0).sub(strip))
            .toVar();
          al.assign(mix(al, vec3(0.36), wr));
          met.assign(mix(met, 1.0, wr));
          ro.assign(mix(ro, 0.32, wr).add(gr.sub(0.5).mul(0.08)));
          cc.mulAssign(float(1.0).sub(wr));
        });
    }
    if (room) {
      const set = (c: any, r: any, m = 0) => {
        al.assign(c);
        ro.assign(r);
        met.assign(m);
      };
      If(id.equal(5.0), both)
        .ElseIf(id.equal(9.0), bright)
        .ElseIf(id.equal(15.0), () => set(vec3(0.03, 0.033, 0.037), 0.3))
        .ElseIf(id.equal(16.0), () => set(vec3(0.055, 0.065, 0.08), 0.7))
        .ElseIf(id.equal(17.0), () => {
          set(
            vec3(0.06, 0.067, 0.075).mul(gr.mul(0.4).add(0.8)).mul(tn.mul(0.6).add(1.0)),
            lo.sub(0.5).mul(0.2).add(0.46),
          );
          cc.assign(0.25);
          ln.assign(
            float(1.0)
              .sub(smoothstep(0.0, px.mul(1.1), abs(e.sub(0.0052)).sub(0.00018)))
              .mul(float(1.0).sub(smoothstep(0.0008, 0.003, px)))
              .mul(0.7),
          );
        })
        .ElseIf(id.equal(19.0), () =>
          set(
            mix(vec3(0.55, 0.1, 0.012), vec3(0.02), step(0.5, fract(vO.x.add(vO.y).add(vO.z).mul(46.0)))).mul(
              gr.mul(0.4).add(0.75),
            ),
            0.5,
          ),
        )
        .ElseIf(id.equal(21.0), () => set(vec3(0.6, 0.17, 0.02), 0.8));
    }
    if (!chip) {
      // 接縫與拉絲的凹凸
      const sg = clamp(e.sub(0.0044).div(0.00016), -1.0, 1.0)
          .mul(ln)
          .mul(0.5)
          .mul(smoothstep(0.0004, 0.00014, px)),
        H = select(metal, gr.sub(0.5).mul(0.00006).add(st.sub(0.5).mul(0.00008)), float(0.0)).toVar(),
        hx = dFdx(H).toVar(),
        hy = dFdy(H).toVar(),
        hf = smoothstep(0.0011, 0.0003, px),
        ca = cross(dyW, n),
        cb = cross(n, dxW),
        det = dot(dxW, ca).toVar();
      n.assign(
        normalize(
          n
            .mul(abs(det))
            .sub(
              sign(det).mul(
                ca
                  .mul(hx.mul(hf).add(dEx.mul(sg)))
                  .add(cb.mul(hy.mul(hf).add(dEy.mul(sg))))
                  .mul(length(dxW).div(dOx)),
              ),
            )
            .add(n.mul(1e-12)),
        ),
      );
    }
    al.mulAssign(float(1.0).sub(ln.mul(0.6)));
    ao.mulAssign(float(1.0).sub(ln.mul(0.5)));
    const qv = dot(n, V).toVar();
    If(qv.lessThan(0.04), () => {
      n.assign(normalize(n.add(V.mul(float(0.04).sub(qv)))));
    });
    const dn = dFdx(n).toVar(),
      dm = dFdy(n).toVar();
    const nv = max(dot(n, V), 0.02).toVar(),
      nl = max(dot(n, uKeyD), 0.0).toVar();
    const va = min(dot(dn, dn).add(dot(dm, dm)).mul(0.25), 0.12),
      a = sqrt(sat(ro.mul(ro).mul(ro).mul(ro).add(va))).toVar(),
      rr = sqrt(a).toVar();
    const R = reflect(V.negate(), n).toVar(),
      f0 = mix(vec3(0.04), al, met).toVar(),
      nh = max(dot(n, normalize(uKeyD.add(V))), 0.0).toVar(),
      f5 = pow(float(1.0).sub(max(nv, 0.1)), 5.0).toVar();
    const F = f0
      .add(
        max(vec3(float(1.0).sub(rr)), f0)
          .sub(f0)
          .mul(f5),
      )
      .toVar();
    const fog = float(1.0).sub(exp(length(toEye).mul(-0.0042))),
      haze = vec3(0.012, 0.018, 0.027).mul(uRoom).mul(uOn).add(L.uWallC.mul(0.02).mul(uWall));
    const lit0 = shadow(nl).toVar(),
      sh1 = select(nl.greaterThan(0.0), lit0, float(0.0)).toVar(),
      cl = mix(pow(max(ao, 0.01), 1.25), 1.0, wet.mul(0.25)).toVar();
    const D = L.amb(vW, n, room).toVar();
    if (room) {
      // 貼牆的燈管把旁邊的牆照亮
      const z = fract(vW.z.div(4.6)).sub(0.5).mul(4.6);
      D.addAssign(
        vec3(0.65, 0.754, 0.91)
          .mul(smoothstep(7.0, 13.0, abs(vW.x)).div(z.mul(z).mul(1.1).add(1.0)))
          .mul(seg(vW.y, 1, 22, float(2.0)))
          .mul(L.lit(vW.z))
          .mul(uRoom),
      );
    }
    const c = al
      .mul(float(1.0).sub(met))
      .mul(D.mul(cl).add(uKeyC.mul(nl).mul(sh1)))
      .toVar();
    const vis = float(0.25).div(mix(nl.mul(nv), nl.add(nv).mul(0.25), a).add(0.02));
    c.addAssign(
      uKeyC.mul(
        min(
          F.mul(ggx(nh, max(a, 0.03)))
            .mul(vis)
            .mul(nl)
            .mul(sh1),
          vec3(9.0),
        ),
      ),
    );
    c.addAssign(
      env(vW, R, rr)
        .add(RINGC.mul(ringSpec(vW, R, rr)))
        .add(L.uSkyC.mul(0.5).mul(sat(R.y.mul(0.5).add(0.5))))
        .mul(F)
        .mul(mix(0.25, 1.0, cl)),
    );
    If(cc.greaterThan(0.01), () => {
      const fc = f5
          .mul(0.9)
          .add(0.045)
          .mul(cc)
          .mul(float(1.0).sub(f5.mul(0.35)))
          .toVar(),
        rc = mix(0.11, 0.05, wet).toVar();
      const K = env(vW, R, rc).add(RINGC.mul(ringSpec(vW, R, rc)));
      c.assign(
        c
          .mul(float(1.0).sub(fc.mul(0.6)))
          .add(K.mul(fc).mul(mix(0.3, 1.0, cl)))
          .add(uKeyC.mul(min(ggx(nh, float(0.05)).mul(0.25).mul(nl).mul(sh1), 14.0)).mul(fc)),
      );
    });
    if (mech) {
      const eC = mix(uE0, uE1, smoothstep(-0.05, 0.05, vW.y.sub(L.uScanY))).toVar(),
        core = smoothstep(0.0, max(px, 0.0022), e).toVar();
      If(id.equal(2.0), () => {
        c.assign(
          eC
            .mul(mix(0.35, 1.0, core))
            .mul(
              sin(L.uTime.mul(2.0).add(vO.z.mul(60.0)))
                .mul(0.14)
                .add(0.5),
            )
            .mul(uEm),
        );
      });
      If(id.equal(7.0), () => {
        c.assign(eC.mul(mix(0.35, 1.2, core)).mul(uEye));
      });
      If(id.equal(3.0), () => {
        c.assign(c.mul(0.25).add(vec3(0.7, 1.5, 1.9).mul(uEm.mul(0.03).add(0.02)).mul(nv)));
      });
    }
    c.assign(mix(min(c.add(em), vec3(30.0)), haze, chip ? float(0.0) : fog));
    if (room) {
      If(id.equal(12.0), () => {
        c.assign(vec3(0.8, 0.93, 1.15).mul(mix(0.04, 3.6, L.lit(vW.z).mul(uRoom))));
      });
      If(id.equal(13.0), () => {
        c.assign(vec3(4.16, 2.16, 0.8).mul(uOn));
      });
      If(id.equal(18.0), () => {
        c.assign(RINGC.mul(mix(0.1, 7.0, L.uScan)));
      });
      If(id.equal(20.0), () => {
        c.assign(vec3(0.45, 0.93, 1.95).mul(uOn).mul(uRoom.mul(0.5).add(0.5)));
      });
      // 門開了以後外面的太空，和門上的螢幕
      If(id.equal(23.0), () => {
        c.assign(L.view(float(1.0), vec2(vW.x, vW.y.sub(40.0)).mul(0.175).add(vec2(-1.5, 9.0))).mul(1.3));
      });
      const g = abs(fract(vW.xy.div(vec2(3.0, 2.75))).sub(0.5)),
        aa = max(fO.mul(20.0), 0.006);
      If(id.equal(14.0), () => {
        const s = smoothstep(0.5, float(0.5).sub(aa), max(g.x, g.y));
        const q = L.scene(vW.xy)
          .mul(uWall)
          .mul(mix(0.72, 1.0, s))
          .add(env(vW, reflect(V.negate(), n0), float(0.32)).mul(0.05));
        c.assign(mix(q, vec3(0.01, 0.014, 0.02).mul(uOn).mul(uRoom), fog.mul(0.5)));
      });
      if (!mir) {
        // 地板：走道線、轉台刻度、磨過的環氧樹脂，加上倒影
        const p = vW.xz,
          r = length(p).toVar(),
          aR = fO.mul(40.0).add(0.01),
          aX = fO.mul(40.0).add(0.01);
        If(id.equal(15.0), () => {
          const lane = smoothstep(aX, aX.negate(), abs(abs(p.x).sub(4.2)).sub(0.11)).mul(step(8.6, r)),
            arc = smoothstep(aR, aR.negate(), abs(r.sub(8.3)).sub(0.1));
          const ticks = smoothstep(0.02, -0.02, abs(fract(atan(p.y, p.x).mul(36 / Math.PI)).sub(0.5)).sub(0.06)).mul(
            smoothstep(aR, aR.negate(), abs(r.sub(7.85)).sub(0.16)),
          );
          const wn = vn(vec3(p.mul(0.35), 2.0)).toVar(),
            sc = vn(vec3(p.mul(vec2(6.0, 0.7)), 1.0)),
            pt = max(max(lane, arc), ticks.mul(0.7))
              .mul(
                smoothstep(
                  0.22,
                  0.5,
                  vn(vec3(p.mul(2.2), 5.0))
                    .mul(0.6)
                    .add(wn.mul(0.6)),
                ),
              )
              .toVar();
          const J = abs(fract(p.div(6.0).add(0.5)).sub(0.5)).mul(6.0),
            jt = smoothstep(0.05, 0.0, min(J.x, J.y).sub(0.015));
          const A = mix(vec3(0.03, 0.033, 0.037).mul(wn.mul(0.6).add(0.7)), vec3(0.34, 0.37, 0.4), pt.mul(0.75)).mul(
            float(1.0).sub(jt.mul(0.7)),
          );
          const lod = wn.mul(0.3).add(sc.mul(0.12)).add(0.16).mul(6.0).add(1.0).toVar(),
            jg = vec2(vn(vec3(p.mul(9.0), 1.0)), vn(vec3(p.mul(9.0), 9.0)))
              .sub(0.5)
              .mul(0.006)
              .toVar();
          const m = below2
            ? below2
                .sample(screenUV.add(jg))
                .level(lod)
                .rgb.mul(0.6)
                .add(
                  below2
                    .sample(screenUV.sub(jg.mul(1.7)))
                    .level(lod.add(1.2))
                    .rgb.mul(0.4),
                )
            : vec3(0.0);
          const fr = pow(float(1.0).sub(sat(V.y)), 4.0)
              .mul(0.75)
              .add(0.05),
            occ = float(1.0).sub(
              exp(max(r.sub(5.7), 0.0).mul(-0.9))
                .mul(0.72)
                .mul(step(5.6, r)),
            );
          const o = A.mul(D.mul(occ).add(uKeyC.mul(max(uKeyD.y, 0.0)).mul(lit0).mul(0.9))).add(
            m.mul(fr).mul(float(1.0).sub(pt.mul(0.4))),
          );
          c.assign(mix(o, vec3(0.014, 0.02, 0.029).mul(uRoom).mul(uOn).add(L.uWallC.mul(0.02).mul(uWall)), fog));
        });
      }
    }
    return vec4(chip ? min(c, vec3(1.0)) : c, cov); // 漆片貼在字旁邊，不要帶光暈
  });
  return makeNodeMat({
    vertexNode: vert(),
    fragmentNode: frag(),
    uniforms: G,
    side: THREE.DoubleSide,
    ...(chip && { transparent: true, depthTest: false, depthWrite: false }),
  });
}

/** 噴漆的霧、蒸氣、尾焰：每粒一張面向鏡頭的圓片 */
export function createPuffMat() {
  const aP = attribute('aP', 'vec4'),
    aC = attribute('aC', 'vec4');
  const vC = varying(vec4(0.0), 'vC'),
    vQ = varying(vec2(0.0), 'vQ');
  const vert = Fn(() => {
    vC.assign(aC);
    vQ.assign(positionLocal.xy);
    const w = cameraViewMatrix.mul(vec4(aP.xyz, 1.0)).toVar();
    w.xy.addAssign(positionLocal.xy.mul(aP.w).mul(0.5));
    return cameraProjectionMatrix.mul(w);
  });
  const frag = Fn(() => {
    const d = sat(float(1.0).sub(dot(vQ, vQ))),
      a = d.mul(d).mul(vC.a);
    return vec4(vC.rgb.mul(a), a.mul(0.55));
  });
  // 顏色在上面就乘過透明度了，不要開 premultipliedAlpha：引擎會再乘一次
  return makeNodeMat({
    vertexNode: vert(),
    fragmentNode: frag(),
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
}

/** 介面後面壓暗，字才讀得到。畫在漆片之前，漆片不受影響 */
export function createDeckShade(G: { uTall: any; uDeck: any }) {
  const uTall = refU(G.uTall, 'float'),
    uDeck = refU(G.uDeck, 'float');
  const frag = Fn(() => {
    const p = screenUV,
      a = select(uTall.greaterThan(0.5), smoothstep(0.56, 0.88, p.y).mul(0.66), smoothstep(0.5, 0.62, p.x).mul(0.975));
    return vec4(0.0, 0.0, 0.0, min(uDeck.mul(a), 0.985));
  });
  return makePassMat(frag(), G, {
    vertexNode: vec4(positionLocal.xy, 0.0, 1.0),
    transparent: true,
    blending: THREE.NormalBlending,
  });
}

/** 最後一道：光暈、邊角壓暗、色調 */
export function createDockFinal(G: { t: any; b: any; uFlash: any; uDim: any; uAsp: any; uTime: any }) {
  const t = refTex2D(G.t),
    b = refTex2D(G.b),
    uFlash = refU(G.uFlash, 'float'),
    uDim = refU(G.uDim, 'float'),
    uAsp = refU(G.uAsp, 'float'),
    uTime = refU(G.uTime, 'float');
  const frag = Fn(() => {
    const p = passUV(),
      q = p.sub(0.5).mul(vec2(min(uAsp, 1.0), min(float(1.0).div(uAsp), 1.0)));
    const c = t.sample(p).level(0.0).rgb.add(b.sample(p).level(0.0).rgb.mul(0.22));
    const o = agxToneMap(
      c
        .mul(float(1.0).sub(dot(q, q).mul(1.1)))
        .mul(uDim)
        .add(uFlash),
    );
    const g = fract(sin(dot(screenCoordinate.xy.add(fract(uTime).mul(61.0)), vec2(12.9898, 78.233))).mul(43758.5453));
    return vec4(sat(o).add(g.sub(0.5).mul(0.014)), 1.0);
  });
  return makePassMat(frag(), G);
}
