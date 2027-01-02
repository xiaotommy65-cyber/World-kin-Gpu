/* ───────────── 天空／銀河／星場／恆星／黑洞／奇特天體／遠方行星／軌道弧線（M2-2 TSL 轉譯） ───────────── */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { GFX } from '../../js/core';
import { SLIM, aaaU } from '../../js/aaa';
import * as Sim from '../../sim/index';
import { makeNodeMat, makePassMat, modelWorldMatrix, passUV, positionLocal, refArr, refTex2D, refTex3D, refTexArray, refTexCube, refU, square } from '../helpers';
import { makeGrainLib } from '../lib/grain';
import { makeHeavenLib } from '../lib/heaven';
import { makeNebulaLib, vn3 } from '../lib/nebula';
import { fbm, glMat3, h31, h33, rdg, vn } from '../lib/noise';
import { hot } from '../lib/ramp';

const {
  Fn,
  If,
  Loop,
  Break,
  Discard,
  float,
  int,
  ivec2,
  vec2,
  vec3,
  vec4,
  mat3,
  floor,
  fract,
  abs,
  sign,
  sqrt,
  inverseSqrt,
  pow,
  exp,
  log,
  sin,
  cos,
  asin,
  atan,
  dot,
  cross,
  length,
  distance,
  normalize,
  min,
  max,
  clamp,
  mix,
  step,
  smoothstep,
  select,
  attribute,
  uv,
  cameraPosition,
  cameraViewMatrix,
  cameraWorldMatrix,
  cameraProjectionMatrix,
  modelViewMatrix,
  screenCoordinate,
  varying,
} = TSL as any;

const GLOW_OPTS = {
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
};

/** 輔助：將 mat3 轉置後右乘向量（對應 GLSL 行向量乘矩陣 `v * M`） */
const mulTransposeMat3 = (m: any, v: any) =>
  vec3(dot(m.element(0), v), dot(m.element(1), v), dot(m.element(2), v));

/** 輔助：光行差 ab(n)（對應 glsl.ts AB） */
const makeAb = (uV: any, uB: any) => (n: any) => {
  const c = dot(n, uV);
  const k = float(1.0).add(uB.mul(c));
  return normalize(
    uV
      .mul(c.add(uB).div(k))
      .add(n.sub(uV.mul(c)).mul(sqrt(max(float(1.0).sub(uB.mul(uB)), 0.0)).div(k))),
  );
};

/** 輔助：遠距離壓縮 cz(p)（對應 space.ts CZ） */
const makeCz = (uEye: any, uUn: any) => (pIn: any) => {
  const p = pIn.sub(uEye).div(uUn);
  const d = max(length(p), 1e-4);
  return cameraPosition.add(p.mul(select(d.lessThan(100.0), d, float(200.0).sub(float(1e4).div(d))).div(d)));
};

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
        const stepLim = int(steps).add(select(uPos.x.greaterThan(1e9), int(1), int(0))).toVar();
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
            .add(vec3(1.25, 0.3, 0.42).mul(fl).mul(a1).mul(exp(h.negate().div(0.12))).mul(smoothstep(0.62, 0.8, n)).mul(0.9))
            .add(bul.mul(vec3(1.0, 0.72, 0.44)).mul(0.55));
          c.addAssign(T.mul(e).mul(dt));
          T.mulAssign(exp(du.mul(dt).negate().mul(vec3(0.86, 1.0, 1.16))));
        });
      });
    });

    c.mulAssign(0.5);
    c.assign(c.div(vec3(1.0).add(c.mul(0.55))));
    c.mulAssign(float(0.86).add(vn(w.mul(230.0)).mul(0.28)));
    const bgF = fbm(w.mul(1.7).add(20.0), int(4));
    const bgF2 = bgF.mul(bgF);
    c.addAssign(vec3(0.012, 0.05, 0.058).mul(bgF2.mul(bgF2)).add(vec3(0.0012, 0.0018, 0.0028)));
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
    const aLim = int(8).add(select(uFace.greaterThan(int(99)), int(1), int(0))).toVar();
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
    const s = dots(t, 170.0, 0.34).add(dots(t.yzx, 110.0, 0.26)).add(dots(t.zxy, 70.0, 0.16).mul(1.3));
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

  const line = (q: any, w: number, k: number) => pow(max(float(1.0).sub(abs(fbm(q, int(6)).sub(0.5)).mul(w)), 0.0), k).toVar();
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
      .add(uCa.mul(vec3(0.72, 1.05, 1.15)).mul(b).mul(gp).mul(0.95))
      .add(mix(uCa.mul(vec3(0.5, 0.8, 0.9)), uCb, pat).mul(c).mul(gap.add(gp)).mul(0.35))
      .mul(float(0.1).add(rim.mul(1.25)))
      .add(uCb.mul(vec3(0.5, 0.62, 0.9)).mul(float(0.006).add(rim.mul(0.05))).mul(float(0.2).add(gap)));
  };

  const frag = Fn(() => {
    const p = passUV().mul(2.0).sub(1.0).mul(1.06).toVar();
    const r0 = length(p);
    // 外緣被吹得不圓、參差不齊
    const s = vec3(p.div(max(r0, 0.01)), 0.0).mul(1.9).add(uS);
    const t = vec3(p, 0.0).mul(7.0).add(uS);
    const r = r0
      .mul(float(1.02).add(fbm(s, int(3)).sub(0.5).mul(0.34)).add(fbm(t, int(4)).sub(0.5).mul(0.14)))
      .toVar();
    const c = vec3(0.0).toVar();
    If(r.lessThan(1.0), () => {
      const z = uD.mul(sqrt(max(float(1.0).sub(r.mul(r)), 0.0))).toVar();
      const rim = smoothstep(0.42, 0.9, r).mul(float(1.0).sub(smoothstep(0.86, 1.0, r))).toVar();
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
  // 手機：同一種雜訊改從貼圖取，整片天空不必每個點現算十六個亂數
  const dust = SLIM ? makeGrainLib(refTex3D(U.tN)).vnG : vn;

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
    const n = uV.mul(k).add(n0.sub(uV.mul(c)).mul(sqrt(max(float(1.0).sub(k.mul(k)), 0.0)).div(max(sqrt(max(float(1.0).sub(c.mul(c)), 0.0)), 1e-4))));
    const dp = sqrt(max(float(1.0).sub(uB.mul(uB)), 0.0)).div(float(1.0).sub(uB.mul(c)));
    const s = heaven(n, t0, t1, uMix).toVar();
    If(uAAA.greaterThan(0.5), () => {
      // 在 38° 望遠視野下疊加原生像素級銳利銀河微塵紋理與雙層針尖微星（0 額外記憶體、0 烘焙延遲）
      const lumSky = dot(s, vec3(0.3, 0.5, 0.2));
      const microDust = float(0.86).add(dust(n.mul(135.0)).mul(0.2)).add(dust(n.mul(320.0)).mul(0.11));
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
      const sz = float(1.05).add(min(sqrt(br).mul(0.62), 3.1)).mul(uPx);
      const P0 = cameraProjectionMatrix.mul(vec4(mat3(cameraViewMatrix).mul(d0), 1.0));
      const P1 = cameraProjectionMatrix.mul(vec4(mat3(cameraViewMatrix).mul(d1), 1.0));
      If(P0.w.greaterThanEqual(0.05).and(P1.w.greaterThanEqual(0.05)), () => {
        const a = P0.xy.div(P0.w).mul(uRes);
        const b = P1.xy.div(P1.w).mul(uRes);
        const dl = a.sub(b);
        const L = length(dl);
        const e = select(L.greaterThan(0.5), dl.div(max(L, 1e-5)), vec2(1.0, 0.0));
        const q = positionLocal.xy;
        const s = mix(b, a, q.x.mul(0.5).add(0.5)).add(e.mul(q.x).mul(sz)).add(vec2(e.y.negate(), e.x).mul(q.y).mul(sz));
        out.assign(vec4(s.div(uRes), 0.99999, 1.0));
        vL.assign(smoothstep(6.0, 90.0, L.div(uPx)));
        vC.assign(
          aC.rgb
            .mul(min(br.mul(float(0.35).add(min(br, 2.0).mul(0.5))), 9.0))
            .mul(float(0.35).add(float(0.65).mul(sz).div(sz.add(L.mul(0.12)))))
            .mul(pow(max(dop, 1e-4), 1.5))
            .mul(mix(vec3(1.0), mix(vec3(1.3, 0.66, 0.42), vec3(0.66, 0.9, 1.4), clamp(dop.mul(0.5), 0.0, 1.0)), min(uB.mul(3.0), 1.0))),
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
      const line = mix(vec3(l), vC, 0.35).mul(vec3(0.72, 0.88, 1.15)).mul(exp(y.mul(y).negate())).mul(float(1.0).sub(vQ.x.mul(vQ.x))).mul(0.6);
      c.assign(mix(c, line, vL));
    });
    return vec4(c, 1.0);
  })();

  return makeNodeMat({ vertexNode: vert, fragmentNode: frag, uniforms: U, ...GLOW_OPTS });
}

/** 5. 無尺度太空塵（universe.ts dust） */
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
    const k = uAl.element(l).mul(smoothstep(0.5, 0.34, D)).mul(smoothstep(0.015, 0.06, D));
    If(k.greaterThanEqual(0.01), () => {
      const d0 = ab(r.div(max(D, 1e-5)));
      const d1 = ab(normalize(r.add(uS.element(l))));
      const sz = float(0.55).add(float(0.05).div(max(D, 1e-5))).mul(uPx);
      const P0 = cameraProjectionMatrix.mul(vec4(mat3(cameraViewMatrix).mul(d0), 1.0));
      const P1 = cameraProjectionMatrix.mul(vec4(mat3(cameraViewMatrix).mul(d1), 1.0));
      If(P0.w.greaterThanEqual(0.05).and(P1.w.greaterThanEqual(0.05)), () => {
        const a = P0.xy.div(P0.w).mul(uRes);
        const b = P1.xy.div(P1.w).mul(uRes);
        const dl = a.sub(b);
        const L = length(dl);
        const e = select(L.greaterThan(0.5), dl.div(max(L, 1e-5)), vec2(1.0, 0.0));
        const q = positionLocal.xy;
        const s = mix(b, a, q.x.mul(0.5).add(0.5)).add(e.mul(q.x).mul(sz)).add(vec2(e.y.negate(), e.x).mul(q.y).mul(sz));
        out.assign(vec4(s.div(uRes), 0.99999, 1.0));
        vC.assign(vec3(0.5, 0.66, 0.78).mul(k).mul(float(0.55).add(uB.mul(1.6))).mul(sz).div(sz.add(L.mul(0.06))));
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

/** 7. sun.frag（恆星本體：主序星、紅巨星、白矮星、磁星） */
export function createSunBallMat(U: Record<string, any>) {
  const uC = refU(U.uC, 'vec3');
  const uTime = refU(U.uTime, 'float');
  const uNr = refU(U.uNr, 'float');
  const uFl = refU(U.uFl, 'float');
  const uK = refU(U.uK, 'int');

  const vO = varying(vec3(0.0), 'vSunO');
  const vN = varying(vec3(0.0), 'vSunN');
  const vV = varying(vec3(0.0), 'vSunV');

  const vert = Fn(() => {
    vO.assign(positionLocal);
    const q = positionLocal.toVar();
    If(uK.equal(int(1)), () => {
      q.mulAssign(float(1.0).add(float(0.075).mul(fbm(positionLocal.mul(1.7).add(vec3(0.0, uTime.mul(0.006), 3.0)), int(3)).sub(0.5))));
    });
    const w = modelWorldMatrix.mul(vec4(q, 1.0));
    vN.assign(normalize(mat3(modelWorldMatrix).mul(positionLocal)));
    vV.assign(normalize(cameraPosition.sub(w.xyz)));
    return cameraProjectionMatrix.mul(cameraViewMatrix).mul(w);
  })();

  const heat: any = Fn(([t]: any) => {
    const pExp = mix(17.0, 3.2, smoothstep(0.0, 1.05, t)).mul(mix(1.0, 0.34, smoothstep(0.0, 0.25, uC.b.sub(uC.r))));
    return pow(max(uC, 0.0), vec3(pExp)).mul(mix(0.1, 1.55, t.mul(t)));
  });

  const sunCell: any = Fn(([p, T]: any) => {
    const i = floor(p);
    const f = p.sub(i);
    const a = float(9.0).toVar();
    const b = float(9.0).toVar();
    const k = float(0.0).toVar();
    Loop({ start: -1, end: 2, type: 'int', name: 'x' }, ({ x }: any) => {
      Loop({ start: -1, end: 2, type: 'int', name: 'y' }, ({ y }: any) => {
        Loop({ start: -1, end: 2, type: 'int', name: 'z' }, ({ z }: any) => {
          const g = vec3(float(x), float(y), float(z));
          const h = h33(i.add(g).add(0.5));
          const r = g.add(0.5).add(sin(T.mul(float(0.6).add(h.z)).add(h.mul(6.28))).mul(0.38)).sub(f);
          const d = dot(r, r);
          If(d.lessThan(a), () => {
            b.assign(a);
            a.assign(d);
            k.assign(h.x);
          }).ElseIf(d.lessThan(b), () => {
            b.assign(d);
          });
        });
      });
    });
    return vec3(sqrt(a), sqrt(b).sub(sqrt(a)), k);
  });

  const frag = Fn(() => {
    const m = max(dot(normalize(vN), normalize(vV)), 0.0);
    const T = uTime;
    const out = vec3(0.0).toVar();

    If(uNr.lessThan(0.01), () => {
      out.assign(uC.mul(float(0.35).add(pow(m, 0.6).mul(0.65))).mul(4.0));
    }).ElseIf(uK.equal(int(1)), () => {
      const w = vO
        .add(vec3(vn(vO.mul(3.0).add(T.mul(0.02))), vn(vO.mul(3.0).add(9.0).sub(T.mul(0.017))), vn(vO.mul(3.0).add(21.0))).sub(0.5).mul(0.34))
        .add(vec3(vn(vO.mul(9.0)), vn(vO.mul(9.0).add(5.0)), vn(vO.mul(9.0).sub(5.0))).sub(0.5).mul(0.09));
      const c1 = sunCell(w.mul(2.3), T.mul(0.045));
      const c2 = sunCell(w.mul(7.5).add(4.0), T.mul(0.1));
      const wall = smoothstep(0.0, 0.26, c1.y);
      const up = smoothstep(0.75, 0.05, c1.x).mul(wall);
      const big = fbm(vO.mul(1.3).add(vec3(0.0, T.mul(0.004), 7.0)), int(4));
      const fil = rdg(w.mul(6.0).add(T.mul(0.01)), int(5));
      const t = float(0.1)
        .add(up.mul(0.46).mul(float(0.35).add(c1.z.mul(0.9))))
        .add(big.sub(0.36).mul(0.62))
        .mul(mix(0.36, 1.0, wall))
        .add(smoothstep(0.55, 0.0, c2.x).mul(0.17).sub(smoothstep(0.3, 0.0, c2.y).mul(0.07)).mul(float(0.35).add(up)))
        .add(fil.sub(0.42).mul(0.2))
        .add(rdg(w.mul(19.0).sub(T.mul(0.02)), int(4)).sub(0.42).mul(0.2))
        .add(vn(w.mul(70.0)).sub(0.5).mul(0.1));
      const tCl = clamp(t, 0.0, 1.2).mul(mix(0.3, 1.0, pow(m, 0.75)));
      const c0 = mix(vec3(0.085, 0.007, 0.002), vec3(0.62, 0.085, 0.016), smoothstep(0.0, 0.42, tCl));
      const c1m = mix(c0, vec3(1.35, 0.42, 0.085), smoothstep(0.34, 0.8, tCl));
      const c2m = mix(c1m, vec3(2.1, 1.15, 0.46), smoothstep(0.78, 1.15, tCl)).add(
        vec3(0.55, 0.06, 0.014).mul(pow(max(float(1.0).sub(m), 0.0), 2.2)).mul(float(0.4).add(fil.mul(0.9))),
      );
      out.assign(mix(uC.mul(float(0.35).add(pow(m, 0.6).mul(0.65))).mul(3.0), c2m, uNr));
    }).ElseIf(uK.equal(int(2)), () => {
      const b = fbm(vO.mul(2.6).add(vec3(0.0, T.mul(0.03), 0.0)), int(4));
      const g = float(1.0).sub(abs(vn(vO.mul(26.0).add(T.mul(0.15))).mul(2.0).sub(1.0)));
      const c = mix(
        vec3(0.1, 0.24, 0.8),
        vec3(0.86, 1.12, 1.6),
        clamp(pow(m, 0.7).mul(float(0.42).add(smoothstep(0.25, 0.72, b).mul(0.48).mul(float(0.45).add(g.mul(0.55)))).add(g.mul(0.22))), 0.0, 1.0),
      ).mul(mix(0.22, 0.55, pow(m, 0.6)));
      out.assign(mix(uC.mul(4.0), c, uNr));
    }).ElseIf(uK.equal(int(3)), () => {
      const w = vO.add(vec3(vn(vO.mul(5.0)), vn(vO.mul(5.0).add(9.0)), vn(vO.mul(5.0).sub(9.0))).sub(0.5).mul(0.4));
      const e = sunCell(w.mul(2.7), float(0.0));
      const e2 = sunCell(w.mul(7.0), float(0.0));
      const ck = smoothstep(0.1, 0.0, e.y).add(smoothstep(0.09, 0.0, e2.y).mul(0.55));
      const pl = fbm(w.mul(9.0), int(4));
      const p = float(0.55).add(sin(T.mul(1.7).add(e.z.mul(6.28))).mul(0.45));
      const c = mix(vec3(0.035, 0.075, 0.062), vec3(0.17, 0.3, 0.24), pl)
        .mul(float(0.25).add(m.mul(0.75)))
        .mul(float(0.7).add(e.z.mul(0.6)))
        .add(mix(vec3(0.55, 1.75, 1.05), vec3(3.2, 0.75, 0.62), clamp(uFl, 0.0, 1.0)).mul(ck).mul(float(0.35).add(p.mul(0.5)).add(uFl.mul(1.3))))
        .add(vec3(0.5, 0.95, 0.7).mul(smoothstep(0.8, 0.97, abs(vO.y))).mul(float(0.7).add(pl.mul(0.6))))
        .add(vec3(0.25, 0.8, 0.5).mul(pow(max(float(1.0).sub(m), 0.0), 3.0)));
      out.assign(mix(uC.mul(4.0), c, uNr));
    }).Else(() => {
      const a = vec3(vn(vO.mul(4.0).add(T.mul(0.03))), vn(vO.mul(4.0).add(9.0).sub(T.mul(0.025))), vn(vO.mul(4.0).add(21.0))).sub(0.5);
      const w = vO
        .add(a.mul(0.3))
        .add(vec3(vn(vO.mul(13.0).add(T.mul(0.06))), vn(vO.mul(13.0).add(5.0)), vn(vO.mul(13.0).sub(T.mul(0.05)))).sub(0.5).mul(0.07));
      const cell = float(1.0).sub(abs(vn(w.mul(30.0).add(vec3(0.0, T.mul(0.22), 0.0))).mul(2.0).sub(1.0)));
      const fine = float(1.0).sub(abs(vn(w.mul(82.0).sub(vec3(T.mul(0.4), 0.0, 0.0))).mul(2.0).sub(1.0)));
      const big = fbm(w.mul(3.2).add(vec3(T.mul(0.02), 0.0, T.negate().mul(0.015))), int(5));
      const str = rdg(vec3(w.x.mul(9.0), w.y.mul(21.0), w.z.mul(9.0)).add(a.mul(7.0)).add(T.mul(0.02)), int(4));
      const belt = smoothstep(0.62, 0.38, abs(vO.y)).mul(smoothstep(0.05, 0.16, abs(vO.y)));
      const sp = fbm(w.mul(7.5).add(vec3(3.0, 0.0, T.mul(0.006))), int(4)).mul(0.72).add(belt.mul(0.3));
      const pen = smoothstep(0.7, 0.775, sp);
      const um = smoothstep(0.775, 0.815, sp);
      const act = smoothstep(0.55, 0.72, sp).mul(float(1.0).sub(pen));
      const t = float(0.3)
        .add(big.mul(0.5))
        .add(cell.mul(cell).mul(0.2))
        .add(fine.mul(0.1))
        .add(str.sub(0.42).mul(0.24))
        .add(act.mul(0.42).mul(pow(max(str, 0.0), 1.5)).mul(1.6))
        .toVar();
      t.assign(mix(t, float(0.34).add(str.mul(0.3)), pen.mul(0.85)));
      t.assign(mix(t, 0.05, um));
      t.mulAssign(mix(0.5, 1.0, pow(m, 0.55)));
      const fil = smoothstep(0.955, 1.0, float(1.0).sub(abs(vn(vO.mul(3.1).add(40.0).add(T.mul(0.006)).add(a.mul(0.8))).mul(2.0).sub(1.0)))).mul(
        smoothstep(0.5, 0.62, vn(vO.mul(2.0).add(3.0))),
      );
      t.mulAssign(float(1.0).sub(fil.mul(0.55)));
      const c = heat(clamp(t, 0.0, 1.25)).add(pow(max(uC, 0.0), vec3(9.0)).mul(pow(max(float(1.0).sub(m), 0.0), 4.0)).mul(0.9));
      out.assign(mix(uC.mul(float(0.35).add(pow(m, 0.6).mul(0.65))).mul(float(0.7).add(big.mul(0.4))).mul(4.0), c, uNr));
    });

    return vec4(out, 1.0);
  })();

  return makeNodeMat({ vertexNode: vert, fragmentNode: frag, uniforms: U });
}

/** 8. sun-glow.frag（恆星日冕、日珥與眩光） */
export function createSunGlowMat(U: Record<string, any>) {
  const uC = refU(U.uC, 'vec3');
  const uI = refU(U.uI, 'float');
  const uCo = refU(U.uCo, 'float');
  const uTime = refU(U.uTime, 'float');
  const uNr = refU(U.uNr, 'float');
  const uSz = refU(U.uSz, 'float');
  const uK = refU(U.uK, 'int');

  const vQ = varying(vec2(0.0), 'vSgQ');

  const vert = Fn(() => {
    const q = positionLocal.xy;
    vQ.assign(q);
    const m = modelViewMatrix.mul(vec4(0.0, 0.0, 0.0, 1.0)).toVar();
    m.xy.addAssign(q.mul(uSz));
    return cameraProjectionMatrix.mul(m);
  })();

  const frag = Fn(() => {
    const r = length(vQ);
    If(r.greaterThan(1.0), () => {
      Discard();
    });
    const hh = r.div(uCo).sub(1.0);
    const out = vec3(0.0).toVar();

    If(uK.equal(int(1)), () => {
      const u = vQ.div(max(r, 1e-4));
      const n = fbm(vec3(u.mul(1.7), uTime.mul(0.006)), int(4));
      const z = rdg(vec3(u.mul(3.2), hh.mul(1.6).sub(uTime.mul(0.008))), int(4));
      const e = max(hh, 0.0);
      const ex = smoothstep(0.0, 0.05, hh);
      const c = vec3(1.0, 0.17, 0.045)
        .mul(exp(e.negate().mul(float(26.0).sub(n.mul(14.0)))).mul(0.55).add(exp(e.negate().mul(float(5.2).sub(n.mul(2.6)))).mul(0.2).mul(float(0.35).add(z.mul(1.1))).mul(ex)))
        .add(vec3(0.8, 0.26, 0.1).mul(exp(e.negate().mul(1.7))).mul(0.055));
      out.assign(
        mix(
          vec3(1.0).mul(smoothstep(uCo.mul(1.25), uCo.mul(0.8), r)).mul(4.0).mul(uC).add(uC.mul(exp(max(r.sub(uCo), 0.0).negate().mul(9.0))).mul(0.8)),
          c,
          uNr,
        )
          .mul(smoothstep(1.0, 0.45, r))
          .mul(uI)
          .mul(1.2),
      );
    }).Else(() => {
      const pr = float(0.0).toVar();
      If(uNr.greaterThan(0.0).and(uK.equal(int(0))).and(hh.greaterThan(-0.05)), () => {
        const u = vQ.div(max(r, 1e-4));
        const n = fbm(vec3(u.mul(3.2), uTime.mul(0.012)), int(4));
        const l = float(0.03).add(smoothstep(0.5, 0.72, n).mul(0.34));
        const z = rdg(vec3(u.mul(5.5), hh.mul(4.5).sub(uTime.mul(0.03))), int(4));
        pr.assign(pow(max(z, 0.0), 2.4).mul(smoothstep(l, l.mul(0.2), hh)).mul(smoothstep(-0.03, 0.005, hh)).mul(smoothstep(0.47, 0.56, n)).mul(uNr));
      });
      const e = max(r.sub(uCo), 0.0);
      const g = uCo.mul(uCo).div(r.mul(r).add(uCo.mul(uCo).mul(0.6)));
      const rim = select(uK.equal(int(0)), vec3(1.4, 0.3, 0.1), vec3(1.0));
      const farTerm = mix(vec3(1.0), uC, 0.35)
        .mul(exp(e.negate().mul(26.0)).mul(2.2).add(g.mul(0.9)))
        .add(uC.mul(exp(e.negate().mul(7.0))).mul(0.16))
        .add(vec3(0.35, 0.62, 1.0).mul(exp(abs(vQ.y).negate().mul(110.0)).mul(exp(abs(vQ.x).negate().mul(2.6))).mul(0.9).add(exp(e.negate().mul(3.2)).mul(0.035))));
      const nearTerm = uC.mul(exp(e.negate().mul(15.0))).mul(0.42).add(uC.mul(uC).mul(uC).mul(exp(e.negate().mul(4.5))).mul(0.09));
      out.assign(
        vec3(1.0)
          .mul(smoothstep(uCo.mul(1.25), uCo.mul(0.8), r))
          .mul(6.0)
          .mul(float(1.0).sub(uNr))
          .add(pow(max(uC, 0.0), vec3(3.0)).mul(vec3(3.4, 0.92, 0.26)).mul(pr).mul(2.4))
          .add(rim.mul(uC).mul(exp(max(hh, 0.0).negate().mul(60.0))).mul(uNr).mul(0.5))
          .add(mix(farTerm, nearTerm, uNr))
          .mul(smoothstep(1.0, 0.35, r))
          .mul(uI),
      );
    });
    return vec4(out, 1.0);
  })();

  return makeNodeMat({ vertexNode: vert, fragmentNode: frag, uniforms: U, ...GLOW_OPTS });
}

/** 9. 奇特恆星（blackhole / pulsar / dwarf / magnetar） */
export function createExoMat(kind: 'hole' | 'pulsar' | 'dwarf' | 'magnetar', U: Record<string, any>) {
  const uSz = refU(U.uSz, 'float');
  const uO = refU(U.uO, 'vec3');
  const uAx = refU(U.uAx, 'vec3');
  const uTime = refU(U.uTime, 'float');
  const uX = refU(U.uX, 'vec4');

  const vR = varying(vec3(0.0), 'vExoR');

  const vert = Fn(() => {
    const m = modelViewMatrix.mul(vec4(0.0, 0.0, 0.0, 1.0)).toVar();
    m.xy.addAssign(positionLocal.xy.mul(uSz));
    vR.assign(mat3(cameraWorldMatrix).mul(m.xyz));
    return cameraProjectionMatrix.mul(m);
  })();

  let frag: any;

  if (kind === 'hole') {
    const tK = refTexCube(U.tK);
    const t0 = refTex2D(U.t0);
    const t1 = refTex2D(U.t1);
    const uDeep = refU(U.uDeep, 'float');
    const uMix = refU(U.uMix, 'float');
    const uPath = refTex2D(U.uPath);
    const uTurn = refTex2D(U.uTurn);
    const { heaven } = makeHeavenLib(tK, uDeep, U);

    const FAR = 15.0;
    const EDGE = 2.5980762;
    const WB = 15.5264;
    const COLS = Sim.COLS;
    const ROWS = Sim.ROWS;

    const rowOf: any = Fn(([B]: any) => {
      const d = B.sub(EDGE);
      return float(0.5).add(
        float(0.5)
          .mul(sign(d))
          .mul(pow(abs(d).div(select(d.lessThan(0.0), float(EDGE), float(WB - EDGE))), 0.33333333)),
      );
    });

    const at: any = Fn(([s, x]: any) => {
      const z = vec2(COLS, ROWS);
      return uPath.sample(vec2(clamp(x, 0.0, 1.0), s).mul(z.sub(1.0)).add(0.5).div(z)).level(0.0).rg;
    });

    frag = Fn(() => {
      const v = normalize(vR);
      const p = uO.toVar();
      const b = dot(p, v).toVar();
      const q0 = b.mul(b).sub(dot(p, p)).add(FAR * FAR);
      If(q0.lessThan(0.0), () => {
        Discard();
      });
      const sq = sqrt(max(q0, 0.0)).toVar();
      const en = b.negate().sub(sq);
      const ins = en.lessThanEqual(0.0).toVar();
      If(ins.not(), () => {
        p.addAssign(v.mul(en));
      }).ElseIf(b.negate().add(sq).lessThan(0.0), () => {
        Discard();
      });

      const imp = length(uO.sub(v.mul(b)));
      const r = length(p);
      const u = float(1.0).div(r);
      const B = inverseSqrt(max(float(1.0).div(max(imp.mul(imp), 1e-6)).sub(u.mul(u).mul(u)), 1.0 / (WB * WB)));
      const s = rowOf(B);
      const k = s.mul(ROWS - 1);
      const i0 = int(min(k, float(ROWS - 2)));
      const fall = B.lessThan(EDGE).toVar();

      const a0 = uTurn.load(ivec2(i0, int(0))).r.toVar();
      const a1 = uTurn.load(ivec2(i0.add(int(1)), int(0))).r.toVar();
      const mid = float(Math.floor(ROWS / 2) - 0.5);
      If(float(i0).lessThan(mid).and(float(i0.add(int(1))).greaterThan(mid)), () => {
        If(fall, () => {
          a1.assign(a0);
        }).Else(() => {
          a0.assign(a1);
        });
      });

      const T0 = atan(sqrt(max(float(1.0).div(B.mul(B)).sub(1.0 / (FAR * FAR)).add(1.0 / (FAR * FAR * FAR)), 0.0)), float(1.0 / FAR));
      const E = mix(a0, a1, k.sub(float(i0))).add(select(fall, float(0.0), T0.mul(2.0))).toVar();
      const f0 = float(0.0).toVar();
      const dir = float(1.0).toVar();
      const end = E.toVar();

      const X = p.mul(u);
      const Y0 = v.sub(X.mul(dot(v, X)));
      const Y = Y0.mul(inverseSqrt(max(dot(Y0, Y0), 1e-12)));

      If(ins, () => {
        const t = atan(dot(v, X).negate(), dot(v, Y));
        const lo = float(0.0).toVar();
        const hi = float(1.0).toVar();
        const back = fall.and(t.lessThan(0.0));
        Loop(8, () => {
          const m = lo.add(hi).mul(0.5).toVar();
          const av = at(s, m);
          If(select(fall, av.x.lessThan(u), av.y.greaterThan(t)), () => {
            lo.assign(m);
          }).Else(() => {
            hi.assign(m);
          });
        });
        const aLo = at(s, lo);
        const cHi = at(s, hi);
        const g = select(fall, u.sub(aLo.x).div(max(cHi.x.sub(aLo.x), 1e-6)), aLo.y.sub(t).div(max(aLo.y.sub(cHi.y), 1e-6)));
        f0.assign(mix(lo, hi, clamp(g, 0.0, 1.0)).mul(E));
        If(back, () => {
          dir.assign(-1.0);
          end.assign(f0);
          fall.assign(false);
        }).Else(() => {
          end.assign(E.sub(f0));
        });
      });

      const col = vec3(0.0).toVar();
      const e1 = normalize(cross(uAx, vec3(0.0, 0.0, 1.0)));
      const e2 = cross(uAx, e1);
      const T = float(1.0).toVar();
      const cr = float(1.0).toVar();
      const h = atan(dot(X, uAx).negate(), dot(Y, uAx)).toVar();
      If(h.lessThan(0.0), () => {
        h.addAssign(3.14159265);
      });

      Loop(2, () => {
        If(h.greaterThan(end), () => {
          Break();
        });
        const av = at(s, f0.add(dir.mul(h)).div(max(E, 1e-6)));
        const R = float(1.0).div(max(av.x, 1e-5));
        const n = X.mul(cos(h)).add(Y.mul(sin(h)));
        const t = Y.mul(cos(h)).sub(X.mul(sin(h)));
        const c = n.mul(R);
        const w = t.mul(cos(av.y)).sub(n.mul(dir).mul(sin(av.y)));
        If(R.greaterThan(2.3).and(R.lessThan(8.0)), () => {
          const x = clamp(R.sub(2.3).div(5.7), 0.0, 1.0);
          const ang = atan(dot(c, e2), dot(c, e1)).add(uTime.mul(5.0).div(pow(R, 1.5)));
          const kv = vec2(cos(ang), sin(ang));
          const nn = fbm(vec3(kv.mul(R).mul(0.9), R.mul(2.6)), int(4)).mul(0.65).add(vn(vec3(kv.mul(1.5), R.mul(7.0))).mul(0.35));
          const d = smoothstep(0.0, 0.07, x)
            .mul(float(1.0).sub(x))
            .mul(sqrt(max(float(1.0).sub(x), 0.0)))
            .mul(smoothstep(0.18, 0.75, nn.add(float(1.0).sub(x).mul(0.25))));
          const be = float(0.62).div(sqrt(max(R.sub(1.0), 0.3)));
          const dp = float(1.0).div(float(1.0).add(be.mul(dot(normalize(cross(uAx, c)), w))));
          const cl = mix(
            vec3(1.7, 1.5, 1.35),
            mix(vec3(2.0, 0.86, 0.28), vec3(0.8, 0.14, 0.05), smoothstep(0.3, 1.0, x)),
            smoothstep(0.0, 0.32, x),
          );
          col.addAssign(T.mul(cr).mul(cl).mul(d).mul(0.5).mul(dp.mul(dp).mul(dp)).mul(sqrt(max(float(1.0).sub(float(1.0).div(R)), 0.0))));
          T.mulAssign(float(1.0).sub(min(d.mul(1.15), 0.96)));
        });
        cr.assign(smoothstep(0.06, 0.42, abs(imp.sub(2.6))).mul(0.9));
        h.addAssign(3.14159265);
      });

      const ed = smoothstep(14.6, 9.0, imp);
      const al = float(1.0).toVar();
      If(fall.not(), () => {
        const g = end.add(1.5707963).sub(T0);
        const n = X.mul(cos(g)).add(Y.mul(sin(g)));
        col.addAssign(T.mul(heaven(n, t0, t1, uMix)).mul(ed).mul(smoothstep(2.6, 2.95, imp)));
        al.assign(float(1.0).sub(T.mul(float(1.0).sub(ed))));
      });
      // B3 銀河黑洞臨界愛因斯坦光子環銳化（AAA 模式下增強 2.61Rs 處白金多普勒細環）
      const photonRing = exp(square(imp.sub(2.62).mul(13.0)).negate()).mul(refU(aaaU.uAAA, 'float'));
      col.addAssign(vec3(1.55, 1.32, 0.96).mul(photonRing).mul(0.85));
      If(dot(col, col).lessThan(1e6).not(), () => {
        col.assign(vec3(0.0));
      });
      return vec4(col, al);
    })();
  } else if (kind === 'pulsar') {
    frag = Fn(() => {
      const d = normalize(vR);
      const e1 = normalize(cross(uAx, vec3(0.0, 0.0, 1.0)));
      const e2 = cross(uAx, e1);
      const w = uTime.mul(2.4);
      const b = normalize(uAx.mul(0.72).add(e1.mul(cos(w)).add(e2.mul(sin(w))).mul(0.7)));
      const ob = dot(uO, b);
      const od = dot(uO, d);
      const a = dot(b, d);
      const q = max(float(1.0).sub(a.mul(a)), 0.02);
      const t = max(a.mul(ob).sub(od).div(q), 0.0);
      const s = ob.add(a.mul(t));
      const z = length(uO.add(d.mul(t)).sub(b.mul(s)));
      const W = float(0.34).add(abs(s).mul(0.022));
      const n = float(0.7).add(vn(vec3(abs(s).mul(0.5).sub(uTime.mul(9.0)), z.mul(2.0), 1.0)).mul(0.6));
      const f = exp(z.mul(z).negate().div(W.mul(W))).div(sqrt(q)).mul(exp(abs(s).negate().div(26.0))).mul(smoothstep(0.6, 2.0, abs(s))).mul(n);
      const c = vec3(0.42, 0.72, 1.5)
        .mul(f)
        .mul(0.75)
        .add(vec3(0.6, 0.8, 1.2).mul(exp(z.mul(z).negate().div(W.mul(W).mul(0.08)))).mul(exp(abs(s).negate().div(18.0))).mul(smoothstep(0.6, 2.0, abs(s))).mul(1.6))
        .toVar();
      const P = uO.sub(d.mul(od));
      const im = length(P);
      const eq = abs(dot(P, uAx));
      c.addAssign(
        vec3(0.25, 0.4, 1.0)
          .mul(exp(im.negate().mul(0.42)))
          .mul(0.4)
          .add(
            vec3(0.35, 0.3, 1.0)
              .mul(exp(im.sub(9.0).div(3.5).mul(im.sub(9.0).div(3.5)).negate()))
              .mul(exp(eq.negate().mul(0.5)))
              .mul(0.35)
              .mul(float(0.4).add(vn(P.mul(0.7).add(uTime.mul(0.6))))),
          ),
      );
      const cb = dot(P, b).div(max(im, 0.01));
      const L = im.div(max(float(1.0).sub(cb.mul(cb)), 0.02));
      const g = float(0.0).toVar();
      Loop(4, ({ i }: any) => {
        const fi = float(i);
        const r = float(3.4).add(fi.mul(2.7)).add(fi.mul(fi).mul(0.55));
        const wd = r.mul(0.05).add(im.mul(0.02));
        const arg = L.sub(r).div(wd);
        g.addAssign(exp(arg.mul(arg).negate()).mul(exp(fi.negate().mul(0.42))));
      });
      c.addAssign(
        vec3(0.3, 0.5, 1.35)
          .mul(g)
          .mul(smoothstep(1.1, 2.4, im))
          .mul(smoothstep(26.0, 9.0, im))
          .mul(float(0.55).add(vn(P.mul(0.8).sub(uTime.mul(1.4))).mul(0.55)))
          .mul(0.42),
      );
      return vec4(c.mul(smoothstep(62.0, 30.0, im)).mul(mix(0.42, 1.0, smoothstep(12.0, 45.0, length(uO)))), 0.0);
    })();
  } else if (kind === 'dwarf') {
    frag = Fn(() => {
      const d = normalize(vR);
      const c = vec3(0.0).toVar();
      const od = dot(uO, d);
      const al = float(0.0).toVar();
      const im2 = max(dot(uO, uO).sub(od.mul(od)), 0.0);
      const ts = select(im2.lessThan(1.0).and(od.lessThan(0.0)), od.negate().sub(sqrt(max(float(1.0).sub(im2), 0.0))), float(1e9));
      const im = sqrt(im2);
      const e1 = normalize(cross(uAx, vec3(0.0, 0.0, 1.0)));
      const e2 = cross(uAx, e1);

      const dn = dot(d, uAx);
      const t = dot(uO, uAx).negate().div(select(abs(dn).lessThan(1e-4), float(1e-4), dn));
      If(t.greaterThan(0.0).and(t.lessThan(ts)), () => {
        const P = uO.add(d.mul(t));
        const R = length(P);
        If(R.greaterThan(11.0).and(R.lessThan(64.0)), () => {
          const x = R.sub(11.0).div(53.0);
          const A = atan(dot(P, e2), dot(P, e1));
          const w = float(9.0).div(pow(R, 1.5));
          const dens = float(0.0).toVar();
          const cl = float(0.0).toVar();
          Loop(2, ({ i }: any) => {
            const fi = float(i);
            const ph = fract(uTime.div(40.0).add(fi.mul(0.5)));
            const ang = A.sub(w.mul(ph.sub(0.5)).mul(40.0));
            const k = vec2(cos(ang), sin(ang));
            const n = fbm(vec3(k.mul(R).mul(0.16), R.mul(1.1).add(fi.mul(9.0))), int(5)).mul(0.62).add(vn(vec3(k.mul(2.2), R.mul(3.1))).mul(0.38));
            dens.addAssign(n.mul(float(1.0).sub(abs(ph.mul(2.0).sub(1.0)))));
          });
          const gr = float(0.55).add(vn(vec3(R.mul(1.9), 3.0, 1.0)).mul(0.45));
          const gap = smoothstep(0.02, 0.05, abs(x.sub(0.34))).mul(smoothstep(0.01, 0.03, abs(x.sub(0.62))));
          dens.assign(smoothstep(0.3, 0.72, dens).mul(gr).mul(gap).mul(smoothstep(0.0, 0.05, x)).mul(smoothstep(1.0, 0.62, x)));
          Loop(4, ({ i }: any) => {
            const fi = float(i);
            const r0 = float(20.0).add(fi.mul(8.7));
            const a0 = A.sub(uTime.mul(9.0).div(pow(r0, 1.5))).sub(fi.mul(2.1));
            const a = a0.sub(float(6.2831853).mul(floor(a0.div(6.2831853))));
            const a2 = select(a.greaterThan(5.6), float(0.0), a);
            const tl = select(a.greaterThan(5.6), exp(float(6.2831853).sub(a).negate().mul(40.0)), exp(a.negate().mul(2.1)));
            const z = R.sub(r0).sub(sin(a2.mul(3.0)).mul(a2).mul(0.25)).div(float(0.35).add(a2.mul(0.55)));
            cl.addAssign(tl.mul(exp(z.mul(z).negate())).mul(float(0.5).add(vn(vec3(a.mul(13.0), R.mul(2.5), fi)).mul(0.8))));
          });
          const o = clamp(dens.mul(0.85).add(cl).mul(min(float(1.0).div(max(abs(dn), 0.12)), 3.0)), 0.0, 1.0);
          const lit = mix(vec3(0.66, 0.5, 0.37), vec3(0.46, 0.54, 0.68), smoothstep(0.1, 0.8, x))
            .mul(float(0.3).add(pow(max(dot(d, normalize(P).negate()), 0.0), 3.0).mul(1.1)).add(exp(x.negate().mul(3.0)).mul(0.5)))
            .mul(float(18.0).div(R.mul(0.55).add(9.0)));
          c.addAssign(lit.mul(o).mul(float(0.55).add(dens.mul(0.6)).add(cl.mul(1.1))));
          al.assign(o.mul(0.82));
        });
      });

      Loop({ start: 0, end: 2, type: 'int', name: 'k' }, ({ k }: any) => {
        const is0 = k.equal(int(0));
        const r = uX.x.mul(select(is0, float(1.0), float(0.66)));
        const sq = select(is0, float(0.8), float(0.62));
        const ax = select(is0, uAx, normalize(uAx.add(vec3(0.5, -0.1, 0.3))));
        const o0 = uO.div(max(r, 1e-4));
        const o = o0.add(ax.mul(dot(o0, ax)).mul(sq.sub(1.0)));
        const v = d.add(ax.mul(dot(d, ax)).mul(sq.sub(1.0)));
        const a = dot(v, v);
        const b = dot(o, v);
        const g0 = b.mul(b).sub(a.mul(dot(o, o).sub(1.0)));
        If(g0.greaterThan(0.0), () => {
          const g = sqrt(g0);
          const pe = o.sub(v.mul(b).div(a));
          const bi = length(pe);
          const fk = float(k).mul(7.0);
          const ur = pe.div(max(bi, 0.02));
          const ray = fbm(ur.mul(4.6).add(fk), int(4));
          const ray2 = vn(ur.mul(21.0).add(fk));
          const ins = select(dot(o, o).lessThan(1.0), float(0.55), float(1.0));
          Loop({ start: 0, end: 2, type: 'int', name: 's' }, ({ s }: any) => {
            const tt = b.negate().add(select(s.equal(int(0)), g.negate(), g)).div(a);
            If(tt.greaterThan(0.0).and(tt.mul(r).lessThanEqual(ts)), () => {
              const P = o.add(v.mul(tt));
              const Q = P.mul(1.7).add(vec3(vn(P.mul(2.6).add(fk)), vn(P.mul(2.6).add(7.0)), vn(P.mul(2.6).sub(7.0))).sub(0.5).mul(0.9));
              const f = fbm(Q.add(fk), int(5));
              const z = rdg(Q.mul(1.6).add(fk), int(5));
              const bb = bi.mul(float(1.02).add(f.mul(0.34).mul(float(0.5).add(ray))));
              const lim = smoothstep(1.0, 0.75, bi).mul(0.05).add(smoothstep(0.18, 0.74, bb).mul(smoothstep(1.0, 0.7, bb)));
              const e = smoothstep(0.22, 0.75, f).mul(float(0.35).add(z.mul(z).mul(1.1))).mul(float(0.45).add(ray.mul(0.9)).add(ray2.mul(0.35)));
              const colA = select(is0, vec3(0.95, 0.13, 0.12), vec3(0.06, 0.46, 0.5));
              const colB = select(is0, vec3(1.0, 0.5, 0.24), vec3(0.34, 0.86, 0.78));
              c.addAssign(
                mix(colA, colB, clamp(z.mul(1.3).mul(float(1.2).sub(bb)), 0.0, 1.0))
                  .mul(e)
                  .mul(lim)
                  .mul(select(is0, float(0.62), float(0.7)))
                  .mul(ins)
                  .mul(float(1.0).sub(al)),
              );
            });
          });
        });
      });

      c.addAssign(
        vec3(0.55, 0.75, 1.15)
          .mul(exp(im.negate().mul(0.8)).mul(0.45).add(float(0.05).div(float(1.0).add(im.mul(0.35)))))
          .mul(select(ts.lessThan(1e8), float(0.25), float(1.0)))
          .mul(smoothstep(60.0, 20.0, im)),
      );
      If(dot(c, c).lessThan(1e6).not(), () => {
        c.assign(vec3(0.0));
      });
      return vec4(c, al);
    })();
  } else {
    // magnetar
    frag = Fn(() => {
      const d = normalize(vR);
      const od = dot(uO, d);
      const P = uO.sub(d.mul(od));
      const im = length(P);
      const fl = uX.z;
      const ag = uX.y;
      const c = vec3(0.3, 0.95, 0.6).mul(exp(im.negate().mul(0.9)).mul(0.32).add(exp(im.negate().mul(0.22)).mul(0.06))).toVar();
      const u = P.div(max(im, 1e-3));
      const n = fbm(u.mul(2.6).add(vec3(0.0, ag.mul(0.5), 0.0)), int(4));
      c.addAssign(vec3(1.35, 0.3, 0.3).mul(exp(im.negate().div(float(1.2).add(fl.mul(1.9))))).mul(fl).mul(float(0.25).add(n.mul(n).mul(1.3))));
      const rw = float(1.2).add(ag.mul(11.0).mul(exp(ag.negate().mul(0.1))));
      const wd = rw.mul(0.1).add(0.35);
      const z = im.sub(rw).div(wd);
      const fd = exp(ag.negate().mul(0.75)).mul(step(ag, 8.0));
      c.addAssign(
        vec3(1.25, 0.38, 0.36)
          .mul(exp(z.mul(z).negate()).mul(float(0.35).add(smoothstep(0.35, 0.75, n).mul(1.2))).add(exp(z.mul(z).negate().mul(22.0)).mul(0.55)))
          .mul(fd),
      );
      c.addAssign(vec3(0.9, 0.25, 0.22).mul(fd).mul(0.2).mul(smoothstep(rw, rw.mul(0.3), im)).mul(float(0.4).add(n)));
      If(od.greaterThan(0.0), () => {
        c.assign(vec3(0.0));
      });
      return vec4(c.mul(smoothstep(44.0, 24.0, im)), 0.0);
    })();
  }

  return makeNodeMat({
    vertexNode: vert,
    fragmentNode: frag,
    uniforms: U,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
}

/** 10. 雙星氣流（universe.ts flow） */
export function createFlowMat(U: Record<string, any>) {
  const uEye = refU(U.uEye, 'vec3');
  const uUn = refU(U.uUn, 'float');
  const uP = refU(U.uP, 'vec3');
  const uQ = refU(U.uQ, 'vec3');
  const uN = refU(U.uN, 'vec3');
  const uRp = refU(U.uRp, 'float');
  const uRq = refU(U.uRq, 'float');
  const uCp = refU(U.uCp, 'vec3');
  const uCq = refU(U.uCq, 'vec3');
  const uTime = refU(U.uTime, 'float');
  const uA = refU(U.uA, 'float');
  const cz = makeCz(uEye, uUn);

  const vS = varying(vec2(0.0), 'vFlS');
  const vF = varying(float(0.0), 'vFlF');
  const vO = varying(vec3(0.0), 'vFlO');

  const pathAt: any = Fn(([u]: any) => {
    const x = normalize(uQ.sub(uP));
    const y = cross(uN, x);
    const a = uP.add(x.mul(uRp).mul(0.8));
    const w = float(2.35).add(max(u, 0.42).sub(0.42).div(0.58).mul(7.4));
    const r = uRq.mul(mix(1.95, 1.03, smoothstep(0.42, 1.0, u)));
    const hi = uQ.add(x.mul(cos(w)).sub(y.mul(sin(w))).mul(r));
    const b = uQ.add(x.mul(Math.cos(2.35)).sub(y.mul(Math.sin(2.35))).mul(uRq).mul(1.95));
    const t = normalize(x.mul(-Math.sin(2.35)).sub(y.mul(Math.cos(2.35))));
    const c = b.sub(t.mul(distance(a, b)).mul(0.55));
    const s = clamp(u.div(0.42), 0.0, 1.0);
    const lo = mix(mix(a, c, s), mix(c, b, s), s);
    return select(u.greaterThan(0.42), hi, lo);
  });

  const vert = Fn(() => {
    const uUv = uv();
    const u = uUv.x;
    const g = uUv.y.mul(6.2831853);
    const p0 = pathAt(u);
    const t = normalize(pathAt(min(u.add(0.004), 1.0)).sub(pathAt(max(u.sub(0.004), 0.0))));
    const s = normalize(cross(t, uN));
    const r = mix(uRp.mul(0.4), uRq.mul(0.13), smoothstep(0.0, 0.36, u));
    const k = vec2(cos(g), sin(g));
    const n = s.mul(k.x).add(uN.mul(k.y));
    const p = p0.add(s.mul(k.x).add(uN.mul(k.y).mul(mix(1.0, 0.5, smoothstep(0.2, 0.6, u)))).mul(r));
    vS.assign(uUv);
    vO.assign(vec3(u.mul(9.0), k.mul(1.4)));
    vF.assign(abs(dot(n, normalize(uEye.sub(p)))));
    return cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(cz(p), 1.0));
  })();

  const frag = Fn(() => {
    const n = fbm(vec3(vO.x.mul(1.3).sub(uTime.mul(0.55)), vO.yz.mul(1.7)), int(4));
    const z = rdg(vec3(vO.x.mul(0.7).sub(uTime.mul(0.35)), vO.yz.mul(3.6)), int(4));
    const a = pow(max(vF, 0.0), 1.6)
      .mul(smoothstep(0.22, 0.72, n.mul(0.55).add(z.mul(0.55))))
      .mul(smoothstep(0.0, 0.05, vS.x))
      .mul(smoothstep(1.0, 0.84, vS.x));
    const col = mix(pow(max(uCp, 0.0), vec3(3.0)).mul(1.1), uCq.mul(1.2), smoothstep(0.15, 0.85, vS.x))
      .mul(a)
      .mul(float(1.0).add(vS.x.mul(0.9)))
      .mul(uA);
    return vec4(col, 1.0);
  })();

  return makeNodeMat({ vertexNode: vert, fragmentNode: frag, uniforms: U, ...GLOW_OPTS, side: THREE.DoubleSide });
}

/** 11. 磁星磁力線（universe.ts coils） */
export function createCoilsMat(U: Record<string, any>) {
  const uEye = refU(U.uEye, 'vec3');
  const uUn = refU(U.uUn, 'float');
  const uR = refU(U.uR, 'float');
  const uTw = refU(U.uTw, 'float');
  const uFl = refU(U.uFl, 'float');
  const uTime = refU(U.uTime, 'float');
  const uPxv = refU(U.uPxv, 'float');
  const uA = refU(U.uA, 'float');
  const uB1 = refU(U.uB1, 'mat3');
  const cz = makeCz(uEye, uUn);

  const aL = attribute('aL', 'vec4');
  const vS = varying(vec2(0.0), 'vCoS');
  const vK = varying(float(0.0), 'vCoK');
  const vH = varying(float(0.0), 'vCoH');
  const vC = varying(vec3(0.0), 'vCoC');

  const lineAt = (u: any) => {
    const L = aL.x;
    const s0 = asin(sqrt(float(1.0).div(L)));
    const th = mix(s0, float(3.14159265).sub(s0), u);
    const s = sin(th);
    const q = s.mul(s);
    const puff = float(1.0).add(uTw.mul(0.1).add(uFl.mul(0.22)).mul(q).mul(q));
    const r = L.mul(q).mul(puff);
    const twK = select(aL.w.lessThan(0.5), float(1.25), select(aL.w.lessThan(1.5), float(0.85), float(0.5)));
    const f = aL.y
      .add(uTw.mul(twK).mul(cos(th)).mul(float(0.8).add(aL.z.mul(0.4))))
      .add(uFl.mul(0.3).mul(sin(u.mul(17.0).add(aL.z.mul(40.0)))).mul(q));
    return uB1.mul(vec3(cos(f).mul(s).mul(r), cos(th).mul(r), sin(f).mul(s).mul(r))).mul(uR);
  };

  const vert = Fn(() => {
    const out = vec4(2.0, 2.0, 2.0, 1.0).toVar();
    const uUv = uv();
    const u = clamp(uUv.x, 0.001, 0.999);
    const P = lineAt(u);
    const a = cz(lineAt(max(u.sub(0.006), 0.0)));
    const b = cz(lineAt(min(u.add(0.006), 1.0)));
    const c = cz(P);
    const A = cameraViewMatrix.mul(vec4(a, 1.0));
    const B = cameraViewMatrix.mul(vec4(b, 1.0));
    const C = cameraViewMatrix.mul(vec4(c, 1.0)).toVar();
    vS.assign(vec2(u, uUv.y.mul(2.0).sub(1.0)));
    vH.assign(aL.z);
    vK.assign(0.0);
    vC.assign(vec3(0.0));
    If(C.z.lessThanEqual(-0.05), () => {
      const t0 = B.xy.div(B.z.negate()).sub(A.xy.div(A.z.negate()));
      const t = select(length(t0).greaterThan(1e-7), normalize(t0), vec2(1.0, 0.0));
      const r0 = uR
        .mul(float(0.05).add(aL.z.mul(0.055)))
        .mul(float(1.0).add(uFl.mul(1.2)))
        .div(uUn)
        .mul(length(c.sub(cameraPosition)))
        .div(max(length(P.sub(uEye).div(uUn)), 1e-4));
      const w = max(r0, C.z.negate().mul(uPxv).mul(1.6)).toVar();
      C.xy.addAssign(vec2(t.y.negate(), t.x).mul(uUv.y.mul(2.0).sub(1.0)).mul(w).mul(2.6));
      const layerK = select(aL.w.lessThan(0.5), float(1.0), select(aL.w.lessThan(1.5), float(0.62), float(0.34)));
      vK.assign(
        layerK
          .mul(min(1.0, r0.div(C.z.negate().mul(uPxv).mul(1.6)).mul(1.5).add(0.25)))
          .mul(smoothstep(0.15, 1.2, C.z.negate()))
          .mul(min(1.0, float(0.012).div(max(w.div(C.z.negate()), 1e-6)))),
      );
      vC.assign(mix(vec3(0.24, 0.92, 0.56), vec3(0.75, 1.25, 0.98), aL.z.mul(0.6)));
      out.assign(cameraProjectionMatrix.mul(C));
    });
    return out;
  })();

  const frag = Fn(() => {
    const y = vS.y.mul(vS.y);
    const g = exp(y.negate().mul(26.0)).mul(1.25).add(exp(y.negate().mul(4.2)).mul(0.22)).sub(0.004);
    const s = select(vH.greaterThan(0.5), float(1.0), float(-1.0));
    const p = fract(vS.x.mul(1.5).mul(s).sub(uTime.mul(float(0.22).add(vH.mul(0.2)))).add(vH.mul(7.0)));
    const pl = exp(p.negate().mul(7.0)).mul(smoothstep(0.0, 0.05, p)).mul(1.3).add(0.3);
    const e1 = abs(vS.x.mul(2.0).sub(1.0));
    const e2 = e1.mul(e1);
    const ends = float(0.55).add(e2.mul(e2).mul(0.55));
    const c = mix(vC, vec3(2.3, 0.55, 0.5), clamp(uFl.mul(0.8).add(smoothstep(1.5, 2.6, uTw).mul(0.42)), 0.0, 1.0));
    return vec4(max(c.mul(g).mul(pl.mul(ends).mul(float(0.75).add(uTw.mul(0.35))).add(uFl.mul(0.9))).mul(vK).mul(uA), 0.0), 1.0);
  })();

  return makeNodeMat({ vertexNode: vert, fragmentNode: frag, uniforms: U, ...GLOW_OPTS, side: THREE.DoubleSide });
}

/** 12. far-planet.frag（12 層遠方行星與伴星巨行星） */
export function createFarPlanetMat(U: Record<string, any>) {
  const tA = refTexArray(U.tA);
  const tB = refTexArray(U.tB);
  const tH = refTex2D(U.tH);
  const uSc = refU(U.uSc, 'vec3');
  const uHo = refU(U.uHo, 'vec4');
  const uTime = refU(U.uTime, 'float');
  const uSun = refArr(U.uSun, 'vec4');
  const uAtL = refArr(U.uAtL, 'vec4');
  const uCiF = refArr(U.uCiF, 'vec4');
  const uDd = refArr(U.uDd, 'float');

  const aSeat = attribute('aSeat', 'float');
  const vUv = varying(vec2(0.0), 'vFpUv');
  const vN = varying(vec3(0.0), 'vFpN');
  const vV = varying(vec3(0.0), 'vFpV');
  const vO = varying(vec3(0.0), 'vFpO');
  const vS = varying(vec3(0.0), 'vFpS');
  const vK = varying(float(0.0), 'vFpK');

  const vert = Fn(() => {
    const k = int(aSeat.add(0.5));
    vK.assign(aSeat);
    vUv.assign(uv());
    vO.assign(positionLocal);
    const m3 = mat3(modelWorldMatrix);
    vN.assign(normalize(m3.mul(positionLocal)));
    vS.assign(normalize(mulTransposeMat3(m3, uSun.element(k).xyz)));
    const w = modelWorldMatrix.mul(vec4(positionLocal, 1.0));
    vV.assign(normalize(cameraPosition.sub(w.xyz)));
    return cameraProjectionMatrix.mul(cameraViewMatrix).mul(w);
  })();

  const frag = Fn(() => {
    const k = int(vK.add(0.5));
    const uSunK = uSun.element(k);
    const uAtLK = uAtL.element(k);
    const uCiFK = uCiF.element(k);
    const uDead = uDd.element(k);
    const uS = uSunK.xyz;
    const uAt = uAtLK.rgb;
    const uCi = uCiFK.rgb;
    const uOn = uSunK.w;
    const uLava = uAtLK.w;
    const uFr = uCiFK.w;

    const n = normalize(vN);
    const d = dot(n, uS);
    const l = max(d, 0.0).toVar();
    const a = tA.sample(vUv).depth(k);
    const b = tB.sample(vUv).depth(k);
    const al = mix(uAt.mul(0.35), a.rgb.mul(a.rgb), uOn).toVar();
    const sh = float(1.0).toVar();

    If(abs(uHo.x.sub(float(k))).lessThan(0.5), () => {
      const q = vO.mul(vec3(5.0, 16.0, 5.0));
      const v = vec2(
        vUv.x.add(vn(q.add(vec3(uTime.mul(0.05), 0.0, 0.0))).sub(0.5).mul(0.012)).add(vn(q.mul(3.1).sub(vec3(uTime.mul(0.09), 0.0, 0.0))).sub(0.5).mul(0.004)),
        vUv.y.add(vn(q.mul(1.7).add(vec3(0.0, uTime.mul(0.04), 9.0))).sub(0.5).mul(0.003)),
      );
      const kv = tH.sample(v).level(0.0).rgb;
      const f = vn(q.mul(vec3(5.0, 6.0, 5.0)).add(kv.mul(6.0))).mul(0.6).add(vn(q.mul(vec3(13.0, 16.0, 13.0)).add(kv.mul(9.0))).mul(0.4));
      al.assign(pow(max(kv.mul(kv).mul(float(1.0).add(f.sub(0.5).mul(0.34))), 0.0), vec3(uHo.z)).mul(uHo.y).mul(1.12));
      l.mulAssign(smoothstep(-0.06, 0.16, d));
      If(uHo.w.greaterThan(0.0).and(vS.y.mul(vO.y).lessThan(0.0)), () => {
        const r = length(vO.sub(vS.mul(vO.y.div(vS.y))).xz);
        const x = r.sub(1.34).div(0.91);
        sh.assign(
          float(1.0).sub(
            float(0.78)
              .mul(smoothstep(0.0, 0.06, x))
              .mul(smoothstep(1.0, 0.86, x))
              .mul(smoothstep(0.0, 0.03, abs(x.sub(0.56)).sub(0.022)))
              .mul(float(0.55).add(vn(vec3(r.mul(26.0), 1.0, 2.0)).mul(0.45))),
          ),
        );
      });
    });

    const vn110 = vn(vO.mul(110.0));
    const vn2 = vn110.mul(vn110);
    const c = al
      .mul(uSc)
      .mul(l)
      .mul(sh)
      .mul(2.6)
      .add(uCi.mul(b.r).mul(float(0.15).add(vn2.mul(vn2).mul(11.0))).mul(smoothstep(0.1, -0.16, d)).mul(1.6).mul(uOn).mul(float(1.0).sub(uFr)))
      .add(uLava.mul(uOn).mul(hot(b.g.mul(0.55))).mul(0.8))
      .add(vec3(1.5, 0.5, 0.1).mul(float(1.0).sub(smoothstep(0.0, 0.1, b.a))).mul(uFr).mul(uOn))
      .toVar();
    c.assign(mix(c, uAt.mul(smoothstep(-0.2, 0.5, d)), pow(max(float(1.0).sub(max(dot(n, normalize(vV)), 0.0)), 0.0), 2.6).mul(0.75)));
    If(uDead.greaterThan(0.5), () => {
      c.assign(hot(float(0.75).sub(abs(fbm(vO.mul(4.0), int(4)).sub(0.5)).mul(3.0))));
    });
    return vec4(c, 1.0);
  })();

  return makeNodeMat({ vertexNode: vert, fragmentNode: frag, uniforms: U });
}

/** 13. tracks.vert + tracks.frag（軌道弧線與遠方星球光暈） */
export function createTracksMat(U: Record<string, any>) {
  const uP = refArr(U.uP, 'vec4');
  const uX = refArr(U.uX, 'vec4');
  const uY = refArr(U.uY, 'vec4');
  const uC = refArr(U.uC, 'vec4');
  const uUn = refU(U.uUn, 'float');
  const uPx = refU(U.uPx, 'float');
  const uOn = refU(U.uOn, 'float');
  const uEye = refU(U.uEye, 'vec3');
  const uRes = refU(U.uRes, 'vec2');
  const uTime = refU(U.uTime, 'float');

  const aA = attribute('aA', 'vec4');
  const vQ = varying(vec2(0.0), 'vTrQ');
  const vS = varying(vec2(0.0), 'vTrS');
  const vC = varying(vec3(0.0), 'vTrC');
  const vD = varying(float(0.0), 'vTrD');
  const vK = varying(float(0.0), 'vTrK');

  const czLoc = (pIn: any) => {
    const p = pIn.div(uUn);
    const d = max(length(p), 1e-4);
    return cameraPosition.add(p.mul(select(d.lessThan(100.0), d, float(200.0).sub(float(1e4).div(d))).div(d)));
  };

  const go = (i: any, h: any) => {
    const s = sin(h).mul(2.0);
    const e = uX.element(i).w.add(h);
    return uX.element(i).xyz.mul(s.negate().mul(sin(e))).add(uY.element(i).xyz.mul(s.mul(cos(e))));
  };

  const vert = Fn(() => {
    const i = int(aA.x.add(0.5));
    const out = vec4(2.0, 2.0, 2.0, 1.0).toVar();
    vQ.assign(vec2(0.0, aA.w));
    vC.assign(vec3(0.0));
    vS.assign(vec2(0.0));
    vD.assign(0.0);
    vK.assign(0.0);
    const P = uP.element(i).xyz;
    const R = uY.element(i).w;
    const projY = cameraProjectionMatrix.element(1).y;

    If(aA.y.greaterThan(8.0), () => {
      const uc = uC.element(i);
      If(uc.w.greaterThan(0.0), () => {
        const d = length(P);
        const n = min(R.div(max(d, 1e-6)), 0.95);
        const r = n.mul(projY).mul(uRes.y).mul(0.5).div(uPx);
        const big = smoothstep(10.0, 30.0, r);
        const vm3 = mat3(cameraViewMatrix);
        const C = vm3.mul(P).div(max(d, 1e-6));
        const X = normalize(cross(C, vec3(0.0, 1.0, 0.0)));
        const Y = cross(X, C);
        const S = vm3.mul(normalize(P.add(uEye)).negate());
        const t = n.div(sqrt(max(float(1.0).sub(n.mul(n)), 1e-6)));
        const z = mix(max(uPx.mul(6.5).div(projY.mul(uRes.y).mul(0.5)), t.mul(1.7)), t.mul(1.12), big);
        vQ.assign(aA.zw);
        vK.assign(float(1.0).add(big));
        vD.assign(t.div(max(z, 1e-6)));
        vS.assign(vec2(dot(S, X), dot(S, Y)));
        vC.assign(uc.rgb.mul(uc.w));
        const v = C.add(X.mul(aA.z).add(Y.mul(aA.w)).mul(z));
        const w = mat3(cameraWorldMatrix).mul(v);
        out.assign(cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(czLoc(w.mul(d).mul(float(1.0).sub(float(1.0).sub(big).mul(min(n.mul(1.3), 0.5))))), 1.0)));
      });
    }).Else(() => {
      const al = uP.element(i).w.mul(uOn);
      If(al.greaterThan(0.002), () => {
        const o = go(i, aA.y.mul(0.5));
        const a = P.add(o);
        const b = P.add(go(i, aA.z.mul(0.5)));
        const A = cameraViewMatrix.mul(vec4(czLoc(a), 1.0)).toVar();
        const B = cameraViewMatrix.mul(vec4(czLoc(b), 1.0)).toVar();
        const nearZ = float(-0.02);
        If(A.z.greaterThan(nearZ).and(B.z.greaterThan(nearZ)).not(), () => {
          If(A.z.greaterThan(nearZ), () => {
            A.assign(mix(B, A, nearZ.sub(B.z).div(A.z.sub(B.z))));
          }).ElseIf(B.z.greaterThan(nearZ), () => {
            B.assign(mix(A, B, nearZ.sub(A.z).div(B.z.sub(A.z))));
          });
          const c = cameraProjectionMatrix.mul(A).toVar();
          const e = cameraProjectionMatrix.mul(B);
          const t0 = e.xy.div(e.w).sub(c.xy.div(c.w)).mul(uRes).mul(sign(aA.z.sub(aA.y)));
          const l = length(t0);
          const t = select(l.greaterThan(1e-5), t0.div(max(l, 1e-5)), vec2(1.0, 0.0));
          c.xy.addAssign(vec2(t.y.negate(), t.x).mul(aA.w).mul(1.5).mul(uPx).mul(2.0).div(uRes).mul(c.w));
          out.assign(c);
          vD.assign(aA.y);
          const w0 = select(aA.y.lessThan(0.0), float(0.2).add(exp(aA.y.mul(1.15)).mul(0.8)), float(0.2).add(exp(aA.y.negate().mul(5.0)).mul(0.35)));
          const pn = normalize(cross(uX.element(i).xyz, uY.element(i).xyz));
          const w = w0.mul(mix(exp(abs(aA.y).negate().mul(14.0)).mul(0.16), 1.0, smoothstep(0.05, 0.42, abs(dot(pn, a)).div(max(length(a), 1e-4)))));
          vC.assign(
            uC.element(i).rgb
              .mul(al)
              .mul(w)
              .mul(smoothstep(1.0, 5.0, length(o).div(max(R.mul(1.5), length(uX.element(i).xyz).mul(0.002)))))
              .mul(smoothstep(0.5, 2.5, length(a).div(uUn))),
          );
        });
      });
    });
    return out;
  })();

  const frag = Fn(() => {
    const out = vec3(0.0).toVar();
    If(vK.greaterThan(0.5), () => {
      const r = length(vQ);
      If(r.greaterThan(1.0), () => {
        Discard();
      });
      const b = vK.sub(1.0);
      const e = max(r.sub(vD), 0.0).div(max(float(1.0).sub(vD), 1e-5));
      out.assign(
        vC.mul(
          mix(
            exp(r.mul(r).negate().mul(5.0)).sub(0.0067),
            exp(e.negate().mul(4.5)).mul(float(1.0).sub(e)).mul(smoothstep(-0.25, 0.6, dot(vQ.div(max(r, 1e-3)), vS))).mul(0.34),
            b,
          ),
        ),
      );
    }).Else(() => {
      const p = fract(vD.mul(1.9099).sub(uTime.mul(0.12)));
      const g = smoothstep(0.86, 1.0, p).mul(smoothstep(1.0, 0.985, p));
      out.assign(vC.mul(exp(vQ.y.mul(vQ.y).negate().mul(3.5))).mul(float(1.0).add(g.mul(1.6))));
    });
    return vec4(out, 1.0);
  })();

  return makeNodeMat({ vertexNode: vert, fragmentNode: frag, uniforms: U, ...GLOW_OPTS, side: THREE.DoubleSide });
}
