/* ───────────── 天空、銀河、星場與太空塵 ─────────────
   恆星在 sun.ts、特殊恆星在 exo.ts、遠方行星與軌道線在 far-planet.ts。 */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { GFX } from '../../js/core';
import { SLIM, aaaU } from '../../js/aaa';
import {
  makeNodeMat,
  makePassMat,
  passUV,
  positionLocal,
  refArr,
  refTex2D,
  refTex3D,
  refTexCube,
  refU,
} from '../helpers';
import { makeGrainLib } from '../lib/grain';
import { makeHeavenLib } from '../lib/heaven';
import { makeNebulaLib, vn3 } from '../lib/nebula';
import { fbm, glMat3, h31, h33, rdg, vn } from '../lib/noise';
import { makeAb, GLOW_OPTS } from './dirs';

const {
  Fn,
  If,
  Loop,
  Discard,
  float,
  int,
  vec2,
  vec3,
  vec4,
  mat3,
  floor,
  fract,
  abs,
  sqrt,
  pow,
  exp,
  log,
  sin,
  cos,
  atan,
  dot,
  length,
  normalize,
  min,
  max,
  clamp,
  mix,
  step,
  smoothstep,
  select,
  attribute,
  cameraViewMatrix,
  cameraProjectionMatrix,
  screenCoordinate,
  varying,
} = TSL as any;

/** 1. sky-bake.frag（銀河全景與星雲烘焙；plate=true 時為無人機特寫底片） */
export function createSkyBakeMat(U: Record<string, any>, isPlate = false) {
  const uPos = refU(U.uPos, 'vec3');
  const uW = refU(U.uW, 'mat3');
  const uX = isPlate ? refU(U.uX, 'vec3') : null;
  const uY = isPlate ? refU(U.uY, 'vec3') : null;
  const uZ = isPlate ? refU(U.uZ, 'vec3') : null;
  const nebLib = isPlate ? null : makeNebulaLib(U);

  const steps = GFX.sky < 1000 ? 26 : 52;

  const frag = Fn(() => {
    const vUv = passUV();
    const w = isPlate
      ? normalize(uZ.add(uX.mul(vUv.x.mul(2.0).sub(1.0))).add(uY.mul(vUv.y.mul(2.0).sub(1.0))))
      : (() => {
          const t = float(3.14159265).mul(float(1.0).sub(vUv.y));
          const p = vUv.x.mul(6.2831853);
          return vec3(cos(p).negate().mul(sin(t)), cos(t), sin(p).mul(sin(t)));
        })();
    const d = uW.mul(w);
    const o = uPos;
    const H = float(2.8);
    const iy = float(1.0).div(select(abs(d.y).lessThan(1e-4), float(1e-4), d.y));
    const ta = H.negate().sub(o.y).mul(iy);
    const tb = H.sub(o.y).mul(iy);
    const t0 = max(min(ta, tb), 0.0).toVar();
    const t1 = max(ta, tb).toVar();
    const A = dot(d.xz, d.xz).add(1e-9);
    const B = dot(o.xz, d.xz);
    const C = dot(o.xz, o.xz).sub(3364.0);
    const Q0 = B.mul(B).sub(A.mul(C));
    const c = vec3(0.0).toVar();
    const T = vec3(1.0).toVar();

    If(Q0.greaterThan(0.0), () => {
      const Q = sqrt(Q0);
      t0.assign(max(t0, B.negate().sub(Q).div(A)));
      t1.assign(min(t1, B.negate().add(Q).div(A)));
      If(t1.greaterThan(t0), () => {
        const ins = t0.lessThan(0.001);
        const jt = h31(vec3(screenCoordinate.xy, 3.0));
        const Ln = log(t1.div(0.03).add(1.0));
        const stepLim = int(steps)
          .add(select(uPos.x.greaterThan(1e9), int(1), int(0)))
          .toVar();
        Loop({ start: int(0), end: stepLim, type: 'int', name: 'i' }, ({ i }: any) => {
          const f = float(i).add(jt).div(float(steps));
          const expFL = exp(f.mul(Ln));
          const t = select(ins, float(0.03).mul(expFL.sub(1.0)), mix(t0, t1, f));
          const dt = select(ins, float(0.03).mul(expFL).mul(Ln), t1.sub(t0)).div(float(steps));
          const p = o.add(d.mul(t));
          const r = length(p.xz);
          const h = abs(p.y);
          const a = atan(p.z, p.x).sub(log(max(r, 0.6).div(4.0)).div(0.2236));
          const c1 = float(0.5).add(cos(a.mul(2.0)).mul(0.5));
          const a1 = c1.mul(c1).mul(c1);
          const c2 = float(0.5).add(cos(a.mul(4.0).add(1.3)).mul(0.5));
          const a2 = c2.mul(c2).mul(c2).mul(c2);
          const fl = exp(r.negate().div(9.5)).mul(smoothstep(58.0, 42.0, r));
          const n = fbm(p.mul(vec3(0.75, 2.2, 0.75)).add(5.0), int(4));
          const disk = fl
            .mul(exp(h.negate().div(float(0.3).add(r.mul(0.008)))))
            .mul(float(0.22).add(a1.mul(0.95)).add(a2.mul(0.45)))
            .mul(float(0.35).add(n.mul(1.3)));
          const bul = exp(r.mul(r).add(h.mul(h).mul(2.4)).negate().div(6.5));
          const cd = float(0.5).add(cos(a.mul(2.0).add(0.75)).mul(0.5));
          const du = fl
            .mul(exp(h.negate().div(0.11)))
            .mul(float(0.3).add(cd.mul(cd)))
            .mul(smoothstep(0.42, 0.72, fbm(p.mul(vec3(1.4, 5.0, 1.4)).add(31.0), int(4))))
            .mul(22.0);
          const e = disk
            .mul(mix(vec3(1.0, 0.74, 0.5), vec3(0.52, 0.72, 1.0), clamp(a1.mul(1.1).add(0.15), 0.0, 1.0)))
            .add(
              vec3(1.25, 0.3, 0.42)
                .mul(fl)
                .mul(a1)
                .mul(exp(h.negate().div(0.12)))
                .mul(smoothstep(0.62, 0.8, n))
                .mul(0.9),
            )
            .add(bul.mul(vec3(1.0, 0.72, 0.44)).mul(0.55));
          c.addAssign(T.mul(e).mul(dt));
          T.mulAssign(
            exp(
              du
                .mul(dt)
                .negate()
                .mul(vec3(0.86, 1.0, 1.16)),
            ),
          );
        });
      });
    });

    c.mulAssign(0.5);
    c.assign(c.div(vec3(1.0).add(c.mul(0.55))));
    c.mulAssign(float(0.86).add(vn(w.mul(230.0)).mul(0.28)));
    const bgF = fbm(w.mul(1.7).add(20.0), int(4));
    const bgF2 = bgF.mul(bgF);
    c.addAssign(
      vec3(0.012, 0.05, 0.058)
        .mul(bgF2.mul(bgF2))
        .add(vec3(0.0012, 0.0018, 0.0028)),
    );
    c.assign(max(mix(vec3(dot(c, vec3(0.3, 0.5, 0.2))), c, 1.3), 0.0));
    const a = float(0.0).toVar();

    if (GFX.real) {
      c.assign(max(mix(vec3(dot(c, vec3(0.3, 0.5, 0.2))), c, 0.85), 0.0));
      c.mulAssign(float(0.68).add(fbm(w.mul(46.0), int(5)).mul(0.64)));
      const l = dot(c, vec3(0.3, 0.5, 0.2));
      c.mulAssign(smoothstep(0.02, 0.26, l).mul(float(0.25).add(float(0.95).div(float(1.0).add(l.mul(1.6))))));
    } else {
      c.assign(pow(max(c, 0.0), vec3(1.32)).mul(0.95));
    }

    if (nebLib) {
      nebLib.applyNebulae(d, float(0.3).add(h31(vec3(screenCoordinate.xy, 7.0)).mul(0.4)), c, a);
    }

    return vec4(c, a);
  })();

  return makePassMat(frag, U, { defines: isPlate ? { PLATE: 1 } : { BAKE: 1 } });
}

/** 2. sky-detail.frag（6 面天空細節立方體貼圖） */
export function createSkyDetailMat(U: Record<string, any>) {
  const uFace = refU(U.uFace, 'int');
  const uW = refU(U.uW, 'mat3');
  const uGL = refU(U.uGL, 'float');

  const v3: any = Fn(([p]: any) => vec3(vn(p), vn(p.zxy.add(17.3)), vn(p.yzx.add(41.7))).sub(0.5));

  const dots: any = Fn(([pIn, s, k]: any) => {
    const p = pIn.mul(s).add(s);
    const i = floor(p.sub(0.5));
    const w = float(1.5 / GFX.star).mul(s);
    const invW2 = float(1.0).div(w.mul(w));
    const o = float(0.0).toVar();
    const aLim = int(8)
      .add(select(uFace.greaterThan(int(99)), int(1), int(0)))
      .toVar();
    Loop({ start: int(0), end: aLim, type: 'int', name: 'a' }, ({ a }: any) => {
      const ox = float(a.bitAnd(1));
      const oy = float(a.shiftRight(1).bitAnd(1));
      const oz = float(a.shiftRight(2));
      const c = i.add(vec3(ox, oy, oz));
      const h = h33(c.add(7.0));
      const e = p.sub(c).sub(h);
      If(h31(c.add(31.0)).lessThan(k), () => {
        const hx = h33(c.add(61.0)).x;
        const hx3 = hx.mul(hx).mul(hx);
        o.assign(max(o, exp(dot(e, e).negate().mul(invW2)).mul(float(0.05).add(hx3.mul(hx3).mul(0.95)))));
      });
    });
    return o;
  });

  const R = glMat3(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6);

  const frag = Fn(() => {
    // 立方體的面：WebGL 存的列是從下往上；WebGPU 取樣時引擎會把左右對調，這裡先反過來
    const q0 = passUV().mul(2.0).sub(1.0);
    const q = vec2(q0.x, q0.y.mul(mix(1.0, -1.0, uGL)));
    const w0 = select(
      uFace.equal(int(0)),
      vec3(1.0, q.y.negate(), q.x.negate()),
      select(
        uFace.equal(int(1)),
        vec3(-1.0, q.y.negate(), q.x),
        select(
          uFace.equal(int(2)),
          vec3(q.x, 1.0, q.y),
          select(
            uFace.equal(int(3)),
            vec3(q.x, -1.0, q.y.negate()),
            select(uFace.equal(int(4)), vec3(q.x, q.y.negate(), 1.0), vec3(q.x.negate(), q.y.negate(), -1.0)),
          ),
        ),
      ),
    );
    const w = normalize(w0.mul(vec3(mix(-1.0, 1.0, uGL), 1.0, 1.0)));
    const d = uW.mul(w).mul(vec3(1.0, 2.1, 1.0));
    const a = v3(d.mul(3.1));
    const b = v3(d.mul(8.0).add(a.mul(2.2)));
    const c = v3(d.mul(21.0).add(b.mul(2.4)));
    const m = a.mul(0.5).add(b.mul(0.34)).add(c.mul(0.2));
    const p = d.mul(6.5).add(a.mul(1.5)).add(b.mul(0.9));
    const n = fbm(p, int(7));
    const r = rdg(p.mul(1.35).add(9.0), int(6));
    const f = clamp(float(0.5).add(n.sub(0.5).mul(1.9)).sub(r.sub(0.42).mul(0.75)), 0.0, 1.0);
    const t = R.mul(w);
    const s = dots(t, 170.0, 0.34)
      .add(dots(t.yzx, 110.0, 0.26))
      .add(dots(t.zxy, 70.0, 0.16).mul(1.3));
    return vec4(min(s, 1.0), clamp(m.xy.add(0.5), 0.0, 1.0), f);
  })();

  return makePassMat(frag, U, { defines: { BAKE: 1 } });
}

/** 2b. 最近的一座超新星殘骸，單獨烤一張：天空底圖一格三分之一度，細絲畫不出來，會糊成紅藍棉花。
    從飛船看過去是一顆空心的殼：迎著視線的邊緣最厚所以最亮；絲是被往外扯長的氣體，近的一面與遠的一面各一層 */
export function createSkyHuskMat(U: Record<string, any>) {
  const uX = refU(U.uX, 'vec3');
  const uY = refU(U.uY, 'vec3');
  const uD = refU(U.uD, 'vec3');
  const uS = refU(U.uS, 'vec3');
  const uCa = refU(U.uCa, 'vec3');
  const uCb = refU(U.uCb, 'vec3');
  const uF = refU(U.uF, 'float');

  const line = (q: any, w: number, k: number) =>
    pow(max(float(1.0).sub(abs(fbm(q, int(6)).sub(0.5)).mul(w)), 0.0), k).toVar();
  const face = (h: any, rim: any) => {
    const q = h.mul(uF).add(uS).toVar();
    const w = vn3(q.mul(0.8)).toVar();
    const v = vn3(q.mul(2.1).add(w.mul(2.2))).toVar();
    const u = vn3(q.mul(6.5).add(v.mul(3.0))).toVar();
    const pat = smoothstep(-0.2, 0.24, w.z.add(v.x.mul(0.35)));
    const gap = smoothstep(-0.06, 0.26, w.x.add(v.y.mul(0.55))).toVar();
    const gp = smoothstep(0.0, 0.24, w.y.add(v.z.mul(0.5))).toVar();
    const a = line(q.mul(2.2).add(w.mul(2.6)).add(v.mul(1.1)).add(u.mul(0.3)), 30.0, 1.6);
    const b = line(q.mul(3.1).add(v.mul(2.1)).add(w).add(u.mul(0.36)).add(30.0), 26.0, 1.6);
    const c = line(q.mul(6.2).add(v.mul(3.2)).add(u.mul(0.9)).add(60.0), 16.0, 2.0);
    return mix(uCb, vec3(0.8, 0.92, 1.0), 0.55)
      .mul(a)
      .mul(gap)
      .mul(1.5)
      .add(
        uCa
          .mul(vec3(0.72, 1.05, 1.15))
          .mul(b)
          .mul(gp)
          .mul(0.95),
      )
      .add(
        mix(uCa.mul(vec3(0.5, 0.8, 0.9)), uCb, pat)
          .mul(c)
          .mul(gap.add(gp))
          .mul(0.35),
      )
      .mul(float(0.1).add(rim.mul(1.25)))
      .add(
        uCb
          .mul(vec3(0.5, 0.62, 0.9))
          .mul(float(0.006).add(rim.mul(0.05)))
          .mul(float(0.2).add(gap)),
      );
  };

  const frag = Fn(() => {
    const p = passUV().mul(2.0).sub(1.0).mul(1.06).toVar();
    const r0 = length(p);
    // 外緣被吹得不圓、參差不齊
    const s = vec3(p.div(max(r0, 0.01)), 0.0)
      .mul(1.9)
      .add(uS);
    const t = vec3(p, 0.0).mul(7.0).add(uS);
    const r = r0
      .mul(
        float(1.02)
          .add(fbm(s, int(3)).sub(0.5).mul(0.34))
          .add(fbm(t, int(4)).sub(0.5).mul(0.14)),
      )
      .toVar();
    const c = vec3(0.0).toVar();
    If(r.lessThan(1.0), () => {
      const z = uD.mul(sqrt(max(float(1.0).sub(r.mul(r)), 0.0))).toVar();
      const rim = smoothstep(0.42, 0.9, r)
        .mul(float(1.0).sub(smoothstep(0.86, 1.0, r)))
        .toVar();
      const a = uX.mul(p.x).add(uY.mul(p.y)).toVar();
      c.assign(face(a.sub(z), rim).add(face(a.add(z), rim).mul(0.5)));
      c.mulAssign(float(1.0).sub(smoothstep(0.9, 1.0, r)));
    });
    return vec4(sqrt(max(c, 0.0).div(c.mul(0.5).add(1.0))), 1.0);
  })();

  return makePassMat(frag, U, { defines: { BAKE: 1 } });
}

/** 3. sky.frag（球形背景天空，深度鎖在最遠處） */
export function createSkyMat(U: Record<string, any>) {
  const tK = refTexCube(U.tK);
  const t0 = refTex2D(U.t0);
  const t1 = refTex2D(U.t1);
  const uDeep = refU(U.uDeep, 'float');
  const uMix = refU(U.uMix, 'float');
  const uB = refU(U.uB, 'float');
  const uV = refU(U.uV, 'vec3');
  const uAAA = refU(aaaU.uAAA, 'float');
  const { heaven } = makeHeavenLib(tK, uDeep, U);
  const dust = SLIM ? makeGrainLib(refTex3D(U.tN)).vnG : vn; // 手機：同一種雜訊改從貼圖取，不必每個點現算
  const vD = varying(vec3(0.0), 'vSkyD');

  const vert = Fn(() => {
    vD.assign(positionLocal);
    const p = cameraProjectionMatrix.mul(vec4(mat3(cameraViewMatrix).mul(positionLocal), 1.0));
    return vec4(p.x, p.y, p.w, p.w);
  })();

  // 解析度無關的原生像素級微星層（徹底解決 38° 窄 FOV 放大 1024/2048 天空貼圖導致深空模糊的問題）
  const pinStars = (dir: any, sc: number, dens: number, sharpK: number, amp: number) => {
    const p = dir.mul(sc);
    const cell = floor(p);
    const f = p.sub(cell);
    const h = h33(cell.add(13.7));
    const dVec = f.sub(h.mul(0.66).add(0.17));
    const d2 = dot(dVec, dVec);
    const st = exp(d2.mul(-sharpK)).mul(step(h31(cell.add(47.3)), dens));
    const br = h.x.mul(h.x).mul(h.x).mul(amp);
    const tint = mix(vec3(1.0, 0.85, 0.7), vec3(0.76, 0.9, 1.08), h.y);
    return tint.mul(st).mul(br);
  };

  const frag = Fn(() => {
    const n0 = normalize(vD);
    const c = dot(n0, uV);
    const k = c.sub(uB).div(float(1.0).sub(uB.mul(c)));
    const n = uV
      .mul(k)
      .add(
        n0
          .sub(uV.mul(c))
          .mul(sqrt(max(float(1.0).sub(k.mul(k)), 0.0)).div(max(sqrt(max(float(1.0).sub(c.mul(c)), 0.0)), 1e-4))),
      );
    const dp = sqrt(max(float(1.0).sub(uB.mul(uB)), 0.0)).div(float(1.0).sub(uB.mul(c)));
    const s = heaven(n, t0, t1, uMix).toVar();
    If(uAAA.greaterThan(0.5), () => {
      // 在 38° 望遠視野下疊加原生像素級銳利銀河微塵紋理與雙層針尖微星（0 額外記憶體、0 烘焙延遲）
      const lumSky = dot(s, vec3(0.3, 0.5, 0.2));
      const microDust = float(0.86)
        .add(dust(n.mul(135.0)).mul(0.2))
        .add(dust(n.mul(320.0)).mul(0.11));
      s.mulAssign(mix(float(1.0), microDust, smoothstep(0.012, 0.22, lumSky)));
      const fine = pinStars(n, 265.0, 0.14, 96.0, 0.95).add(pinStars(n.yzx, 450.0, 0.11, 72.0, 0.55));
      s.addAssign(fine.mul(float(0.62).add(smoothstep(0.015, 0.28, lumSky).mul(0.95))));
    });
    const shift = mix(
      vec3(1.0),
      pow(max(dp, 1e-4), 1.6).mul(mix(vec3(1.3, 0.66, 0.4), vec3(0.66, 0.88, 1.4), clamp(dp.mul(0.5), 0.0, 1.0))),
      min(uB.mul(4.0), 1.0),
    );
    return vec4(s.mul(shift), 1.0);
  })();

  return makeNodeMat({
    vertexNode: vert,
    fragmentNode: frag,
    uniforms: U,
    side: THREE.BackSide,
    depthWrite: false,
  });
}

/** 4. stars.vert + 星點片元（8 層實例星場，光行差與速度拖尾） */
export function createStarsMat(U: Record<string, any>) {
  const uAn = refArr(U.uAn, 'vec4');
  const uG = refU(U.uG, 'mat3');
  const uMv = refU(U.uMv, 'vec3');
  const uRes = refU(U.uRes, 'vec2');
  const uPx = refU(U.uPx, 'float');
  const uV = refU(U.uV, 'vec3');
  const uB = refU(U.uB, 'float');
  const ab = makeAb(uV, uB);

  const aA = attribute('aA', 'vec4');
  const aC = attribute('aC', 'vec4');
  const vQ = varying(vec2(0.0), 'vStQ');
  const vC = varying(vec3(0.0), 'vStC');
  const vL = varying(float(0.0), 'vStL'); // 拉成光絲的程度

  const vert = Fn(() => {
    const out = vec4(2.0, 2.0, 2.0, 1.0).toVar();
    vQ.assign(positionLocal.xy);
    vC.assign(vec3(0.0));
    vL.assign(0.0);
    const an = uAn.element(int(aC.w.add(0.5)));
    const r = aA.xyz.add(an.xyz);
    const D = dot(r, r);
    const br = aA.w.div(max(D, 1e-9)).mul(an.w);
    If(br.greaterThanEqual(0.02), () => {
      const d0 = ab(uG.mul(normalize(r)));
      const d1 = ab(uG.mul(normalize(r.add(uMv))));
      const dop = sqrt(max(float(1.0).sub(uB.mul(uB)), 0.0)).div(float(1.0).sub(uB.mul(dot(d0, uV))));
      const sz = float(1.05)
        .add(min(sqrt(br).mul(0.62), 3.1))
        .mul(uPx);
      const P0 = cameraProjectionMatrix.mul(vec4(mat3(cameraViewMatrix).mul(d0), 1.0));
      const P1 = cameraProjectionMatrix.mul(vec4(mat3(cameraViewMatrix).mul(d1), 1.0));
      If(P0.w.greaterThanEqual(0.05).and(P1.w.greaterThanEqual(0.05)), () => {
        const a = P0.xy.div(P0.w).mul(uRes);
        const b = P1.xy.div(P1.w).mul(uRes);
        const dl = a.sub(b);
        const L = length(dl);
        const e = select(L.greaterThan(0.5), dl.div(max(L, 1e-5)), vec2(1.0, 0.0));
        const q = positionLocal.xy;
        const s = mix(b, a, q.x.mul(0.5).add(0.5))
          .add(e.mul(q.x).mul(sz))
          .add(vec2(e.y.negate(), e.x).mul(q.y).mul(sz));
        out.assign(vec4(s.div(uRes), 0.99999, 1.0));
        vL.assign(smoothstep(6.0, 90.0, L.div(uPx)));
        vC.assign(
          aC.rgb
            .mul(min(br.mul(float(0.35).add(min(br, 2.0).mul(0.5))), 9.0))
            .mul(
              float(0.35).add(
                float(0.65)
                  .mul(sz)
                  .div(sz.add(L.mul(0.12))),
              ),
            )
            .mul(pow(max(dop, 1e-4), 1.5))
            .mul(
              mix(
                vec3(1.0),
                mix(vec3(1.3, 0.66, 0.42), vec3(0.66, 0.9, 1.4), clamp(dop.mul(0.5), 0.0, 1.0)),
                min(uB.mul(3.0), 1.0),
              ),
            ),
        );
      });
    });
    return out;
  })();

  const frag = Fn(() => {
    const r = dot(vQ, vQ);
    If(r.greaterThan(1.0), () => {
      Discard();
    });
    const c = vC.mul(exp(r.negate().mul(4.0)).sub(0.018)).toVar();
    If(vL.greaterThan(0.0), () => {
      // 高速時是一根細絲：整根一樣亮、兩端淡掉，沒有亮頭，才不會像一顆顆飛過來的珠子
      const y = vQ.y.div(0.3).toVar();
      const l = dot(vC, vec3(0.3, 0.5, 0.2));
      const line = mix(vec3(l), vC, 0.35)
        .mul(vec3(0.72, 0.88, 1.15))
        .mul(exp(y.mul(y).negate()))
        .mul(float(1.0).sub(vQ.x.mul(vQ.x)))
        .mul(0.6);
      c.assign(mix(c, line, vL));
    });
    return vec4(c, 1.0);
  })();

  return makeNodeMat({ vertexNode: vert, fragmentNode: frag, uniforms: U, ...GLOW_OPTS });
}

/** 5. 無尺度太空塵（stars.ts dust） */
export function createDustMat(U: Record<string, any>) {
  const uO = refArr(U.uO, 'vec3');
  const uS = refArr(U.uS, 'vec3');
  const uAl = refArr(U.uAl, 'float');
  const uRes = refU(U.uRes, 'vec2');
  const uPx = refU(U.uPx, 'float');
  const uV = refU(U.uV, 'vec3');
  const uB = refU(U.uB, 'float');
  const ab = makeAb(uV, uB);

  const aA = attribute('aA', 'vec4');
  const vQ = varying(vec2(0.0), 'vDuQ');
  const vC = varying(vec3(0.0), 'vDuC');

  const vert = Fn(() => {
    const out = vec4(2.0, 2.0, 2.0, 1.0).toVar();
    vQ.assign(positionLocal.xy);
    vC.assign(vec3(0.0));
    const l = int(aA.w.add(0.5));
    const r = fract(aA.xyz.sub(uO.element(l))).sub(0.5);
    const D = length(r);
    const k = uAl
      .element(l)
      .mul(smoothstep(0.5, 0.34, D))
      .mul(smoothstep(0.015, 0.06, D));
    If(k.greaterThanEqual(0.01), () => {
      const d0 = ab(r.div(max(D, 1e-5)));
      const d1 = ab(normalize(r.add(uS.element(l))));
      const sz = float(0.55)
        .add(float(0.05).div(max(D, 1e-5)))
        .mul(uPx);
      const P0 = cameraProjectionMatrix.mul(vec4(mat3(cameraViewMatrix).mul(d0), 1.0));
      const P1 = cameraProjectionMatrix.mul(vec4(mat3(cameraViewMatrix).mul(d1), 1.0));
      If(P0.w.greaterThanEqual(0.05).and(P1.w.greaterThanEqual(0.05)), () => {
        const a = P0.xy.div(P0.w).mul(uRes);
        const b = P1.xy.div(P1.w).mul(uRes);
        const dl = a.sub(b);
        const L = length(dl);
        const e = select(L.greaterThan(0.5), dl.div(max(L, 1e-5)), vec2(1.0, 0.0));
        const q = positionLocal.xy;
        const s = mix(b, a, q.x.mul(0.5).add(0.5))
          .add(e.mul(q.x).mul(sz))
          .add(vec2(e.y.negate(), e.x).mul(q.y).mul(sz));
        out.assign(vec4(s.div(uRes), 0.99999, 1.0));
        vC.assign(
          vec3(0.5, 0.66, 0.78)
            .mul(k)
            .mul(float(0.55).add(uB.mul(1.6)))
            .mul(sz)
            .div(sz.add(L.mul(0.06))),
        );
      });
    });
    return out;
  })();

  const frag = Fn(() => {
    const r = dot(vQ, vQ);
    If(r.greaterThan(1.0), () => {
      Discard();
    });
    return vec4(vC.mul(float(1.0).sub(r)), 1.0);
  })();

  return makeNodeMat({ vertexNode: vert, fragmentNode: frag, uniforms: U, ...GLOW_OPTS });
}

/** 6. 無人機銀河特寫底片（drone.ts plate.mesh） */
export function createPlateMat(U: Record<string, any>) {
  const t = refTex2D(U.t);
  const uA = refU(U.uA, 'float');
  const uS = refU(U.uS, 'float');
  const uG = refU(U.uG, 'float');
  const uX = refU(U.uX, 'vec3');
  const uY = refU(U.uY, 'vec3');
  const uZ = refU(U.uZ, 'vec3');

  const vQ = varying(vec2(0.0), 'vPltQ');

  const vert = Fn(() => {
    const q = positionLocal.xy;
    vQ.assign(q);
    const dir = uZ.add(uX.mul(q.x).add(uY.mul(q.y)).mul(uS));
    const p = cameraProjectionMatrix.mul(vec4(mat3(cameraViewMatrix).mul(dir), 1.0));
    return vec4(p.x, p.y, p.w, p.w);
  })();

  const frag = Fn(() => {
    const e = smoothstep(vec2(1.0), vec2(0.8), abs(vQ));
    return vec4(t.sample(vQ.mul(0.5).add(0.5)).level(0.0).rgb.mul(uG), uA.mul(e.x).mul(e.y));
  })();

  return makeNodeMat({
    vertexNode: vert,
    fragmentNode: frag,
    uniforms: U,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}
