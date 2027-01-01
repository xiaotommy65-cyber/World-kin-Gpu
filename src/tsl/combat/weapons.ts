/* ───────────── 17 種武器彈體、傳送門、衝擊球、黑洞吸積盤、機砲曳光、日冕導流繩、獵機、光刃與準星（M4 TSL 轉譯） ───────────── */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { makeNodeMat, modelWorldMatrix, normalLocal, positionLocal, refArr, refTex2D, refTex3D, refU } from '../helpers';
import { fbm, vn } from '../lib/noise';
import { makeGrainLib } from '../lib/grain';
import { hot } from '../lib/ramp';

const {
  Fn,
  If,
  Discard,
  float,
  int,
  vec2,
  vec3,
  vec4,
  mat3,
  fract,
  abs,
  pow,
  exp,
  log,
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
  attribute,
  uv,
  cameraPosition,
  cameraViewMatrix,
  cameraProjectionMatrix,
  modelViewMatrix,
  frontFacing,
  dFdx,
  dFdy,
  fwidth,
  varying,
} = TSL as any;

/** 1. 金屬彈體 Crowd（飛彈、反物質彈核／雙環、穿甲棒、抓鉤爪／鏈節：weapons.ts metals） */
export function createMetalProjectileMat(U: Record<string, any>) {
  const aP = attribute('aP', 'float');
  const aK = attribute('aK', 'vec3');
  const uC = refArr(U.uC, 'vec3');
  const uG = refArr(U.uG, 'vec3');
  const uSunW = refU(U.uSunW, 'vec3');

  const vN = varying(vec3(0.0), 'vN');
  const vW = varying(vec3(0.0), 'vW');
  const vCol = varying(vec3(0.0), 'vCol').setInterpolation('flat');
  const vGlow = varying(vec3(0.0), 'vGlow').setInterpolation('flat');

  const vert = Fn(() => {
    const clipOut = vec4(2.0, 2.0, 2.0, 1.0).toVar();
    If(abs(aP.sub(aK.x)).lessThanEqual(0.5), () => {
      const k = int(aP.add(0.5));
      vCol.assign(uC.element(k));
      vGlow.assign(uG.element(k));
      const w = modelWorldMatrix.mul(vec4(positionLocal, 1.0));
      vN.assign(mat3(modelWorldMatrix).mul(normalLocal));
      vW.assign(w.xyz);
      clipOut.assign(cameraProjectionMatrix.mul(cameraViewMatrix.mul(w)));
    });
    return clipOut;
  });

  const frag = Fn(() => {
    const n = normalize(vN);
    const f0 = float(1.0).sub(abs(dot(n, normalize(cameraPosition.sub(vW)))));
    const f = f0.mul(f0);
    return vec4(vCol.mul(float(0.08).add(max(dot(n, uSunW), 0.0).mul(1.7))).add(vGlow.mul(float(0.15).add(f))), 1.0);
  });

  return makeNodeMat({
    vertexNode: vert(),
    fragmentNode: frag(),
    uniforms: U,
  });
}

/** 2. 投擲小行星本體（weapons.ts asteroids） */
export function createAsteroidMat(U: Record<string, any>) {
  const uSunW = refU(U.uSunW, 'vec3');
  const uD = refU(U.uD, 'vec3');
  const uC = refU(U.uC, 'vec3');
  const uG = refU(U.uG, 'vec3');
  const uK = refU(U.uK, 'float');

  const vW = varying(vec3(0.0), 'vW');
  const vO = varying(vec3(0.0), 'vO');

  const vert = Fn(() => {
    vO.assign(positionLocal);
    const w = modelWorldMatrix.mul(vec4(positionLocal, 1.0));
    vW.assign(w.xyz);
    return cameraProjectionMatrix.mul(cameraViewMatrix.mul(w));
  });

  const frag = Fn(() => {
    const n = normalize(cross(dFdx(vW), dFdy(vW)));
    const k = fbm(vO.mul(3.0), int(4));
    const f = max(dot(n, uD), 0.0);
    const cr = float(1.0).sub(smoothstep(0.0, 0.12, abs(k.sub(0.5))));
    const col = uC
      .mul(float(0.3).add(k))
      .mul(float(0.06).add(max(dot(n, uSunW), 0.0).mul(1.8)))
      .add(hot(f.mul(1.05).add(cr.mul(0.38).mul(uK))))
      .add(uG.mul(cr).mul(cr));
    return vec4(col, 1.0);
  });

  return makeNodeMat({
    vertexNode: vert(),
    fragmentNode: frag(),
    uniforms: U,
  });
}

/** 3. 窯門傳送環（weapons.ts gates：gate.frag） */
export function createGateMat(U: Record<string, any>) {
  const uA = refU(U.uA, 'float');
  const uTime = refU(U.uTime, 'float');
  const q = varying(vec2(0.0), 'q');

  const vert = Fn(() => {
    q.assign(positionLocal.xy);
    return cameraProjectionMatrix.mul(modelViewMatrix.mul(vec4(positionLocal, 1.0)));
  });

  const frag = Fn(() => {
    const r = length(q);
    const a = atan(q.y, q.x);
    const ang = a.add(uTime.mul(3.0)).add(r.mul(5.0));
    const c = vec2(cos(ang), sin(ang));
    const n = fbm(vec3(c.mul(2.2), uTime.mul(1.5)), int(4));
    const x = r.sub(0.72).div(float(0.05).add(n.mul(0.09)));
    const e = exp(x.mul(x).negate()).add(exp(abs(r.sub(0.72)).mul(-9.0)).mul(n).mul(0.35));
    const in1 = smoothstep(0.74, 0.66, r);
    const k = mix(vec3(1.7, 0.62, 0.14), vec3(0.35, 1.3, 1.1), smoothstep(0.35, 0.7, n));
    const col = k
      .mul(e)
      .mul(1.15)
      .add(vec3(0.02, 0.09, 0.08).mul(in1).mul(float(0.4).add(n)))
      .mul(uA)
      .mul(smoothstep(1.0, 0.86, r));
    return vec4(col, in1.mul(0.85).mul(uA));
  });

  return makeNodeMat({
    vertexNode: vert(),
    fragmentNode: frag(),
    uniforms: U,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
}

/** 4. 發光薄殼 Crowd（衝擊球、切割環、火焰尾：weapons.ts blasts） */
export function createBlastShellMat(U: Record<string, any>) {
  const aP = attribute('aP', 'float');
  const aK = attribute('aK', 'vec3');
  const uTime = refU(U.uTime, 'float');
  const c1 = refArr(U.c1, 'vec3');
  const c2 = refArr(U.c2, 'vec3');
  const { vnG, fbmG } = makeGrainLib(refTex3D(U.tN));

  const vN = varying(vec3(0.0), 'vN');
  const vV = varying(vec3(0.0), 'vV');
  const vO = varying(vec3(0.0), 'vO');
  const vA = varying(float(0.0), 'vA');
  const vB = varying(float(0.0), 'vB');
  const vF = varying(float(0.0), 'vF');
  const vK = varying(int(0), 'vK').setInterpolation('flat');

  const vert = Fn(() => {
    const clipOut = vec4(2.0, 2.0, 2.0, 1.0).toVar();
    If(abs(aP.sub(aK.x)).lessThanEqual(0.5), () => {
      const k = int(aK.x.add(0.5));
      vK.assign(k);
      vA.assign(aK.y);
      vB.assign(aK.z);
      vF.assign(0.0);
      vO.assign(positionLocal);
      const q = positionLocal.toVar();
      If(k.equal(int(2)), () => {
        const t = max(q.z.negate(), 0.0);
        const sxy = mix(1.32, 0.12, pow(t, 0.8));
        q.assign(vec3(q.x.mul(sxy), q.y.mul(sxy), select(q.z.greaterThan(0.0), q.z.mul(1.25), q.z.mul(8.5))));
      });
      const w = modelWorldMatrix.mul(vec4(q, 1.0));
      const m3 = mat3(modelWorldMatrix);
      vN.assign(normalize(m3.mul(normalLocal)));
      const vv = normalize(cameraPosition.sub(w.xyz));
      vV.assign(vv);
      If(k.equal(int(2)), () => {
        vF.assign(abs(dot(normalize(m3.mul(vec3(positionLocal.xy, positionLocal.z.mul(0.1).add(0.001)))), vv)));
      });
      clipOut.assign(cameraProjectionMatrix.mul(cameraViewMatrix.mul(w)));
    });
    return clipOut;
  });

  const frag = Fn(() => {
    const d = abs(dot(normalize(vN), normalize(vV)));
    const e = fwidth(d);
    If(vK.greaterThan(int(0)).and(frontFacing.not()), () => {
      Discard();
    });

    const out = vec4(0.0, 0.0, 0.0, 1.0).toVar();
    If(vK.equal(int(2)), () => {
      const t = clamp(vO.z.negate(), 0.0, 1.0);
      const n = fbmG(vec3(vO.xy.mul(2.6), vO.z.mul(3.4).add(uTime.mul(7.0))), int(4));
      const a = smoothstep(float(0.12).add(t.mul(0.38)), 0.95, n.add(float(1.0).sub(t).mul(0.42)))
        .mul(vF)
        .mul(vF)
        .mul(float(1.0).sub(t));
      out.assign(vec4(mix(vec3(1.9, 1.1, 0.4), vec3(1.3, 0.22, 0.03), t).mul(a).mul(1.5).mul(vA), 1.0));
    })
      .ElseIf(vK.equal(int(1)), () => {
        const a = abs(atan(vO.y, vO.x));
        const n = vnG(vec3(vO.xy.mul(26.0), uTime.mul(9.0)));
        const h = exp(abs(a.sub(vB)).mul(-16.0));
        const col = vec3(0.25, 1.25, 0.95)
          .mul(float(0.35).add(d.mul(d).mul(1.5)))
          .mul(float(0.55).add(n.mul(0.8)))
          .add(vec3(2.6, 3.2, 2.8).mul(h).mul(d))
          .mul(vA);
        out.assign(vec4(col, 1.0));
      })
      .ElseIf(vK.equal(int(3)), () => {
        // 星球炸開的衝擊波：只有迎著視線看過去最厚的那一圈看得見，外緣一道白、往內很快退成湛藍，中間是空的，才看得到裡面的碎塊
        const f = max(float(1.0).sub(d), 0.0).toVar();
        const n = fbmG(vO.mul(3.2).add(7.0), int(4)).toVar();
        const m = smoothstep(0.46, 0.84, n.add(fbmG(vO.mul(vec3(11.0, 5.0, 11.0)).add(n.mul(3.0)), int(3)).mul(0.3))).toVar();
        const m2 = m.mul(m);
        const rim = pow(f, 18.0).mul(min(1.0, d.div(e.mul(1.5).add(1e-5))));
        const col = vec3(1.2, 1.5, 2.0)
          .mul(rim)
          .mul(float(0.03).add(m2.mul(1.5)))
          .add(vec3(0.03, 0.17, 0.62).mul(pow(f, 7.0)).mul(float(0.05).add(m2.mul(0.95))))
          .mul(pow(max(float(1.0).sub(vA), 0.0), 1.8))
          .mul(1.5);
        out.assign(vec4(col, 1.0));
      })
      .Else(() => {
        const k = int(vB.add(0.5));
        const uT = vA;
        const f = float(1.0).sub(d);
        const n = fbmG(vO.mul(4.0).add(uT.mul(2.0)), int(5));
        const w = smoothstep(0.52, 0.6, n).mul(smoothstep(0.7, 0.6, n));
        const a = pow(max(f, 0.0), 2.4).mul(1.3).add(w.mul(0.8)).add(0.08).mul(min(1.0, d.div(e.mul(1.5).add(1e-5))));
        const o = pow(max(float(1.0).sub(uT), 0.0), 1.7);
        const col = mix(c1.element(k), c2.element(k), clamp(f.add(uT.mul(0.5)), 0.0, 1.0))
          .mul(a)
          .mul(o)
          .add(vec3(1.0).mul(pow(max(float(1.0).sub(uT), 0.0), 18.0)).mul(0.9));
        out.assign(vec4(col, 1.0));
      });
    return out;
  });

  return makeNodeMat({
    vertexNode: vert(),
    fragmentNode: frag(),
    uniforms: U,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

/** 5. 微型黑洞事件視界 Crowd（weapons.ts horizons） */
export function createHorizonMat() {
  const aP = attribute('aP', 'float');
  const aK = attribute('aK', 'vec3');

  const vert = Fn(() => {
    const clipOut = vec4(2.0, 2.0, 2.0, 1.0).toVar();
    If(abs(aP.sub(aK.x)).lessThanEqual(0.5), () => {
      clipOut.assign(cameraProjectionMatrix.mul(cameraViewMatrix.mul(modelWorldMatrix.mul(vec4(positionLocal, 1.0)))));
    });
    return clipOut;
  });

  return makeNodeMat({
    vertexNode: vert(),
    fragmentNode: vec4(0.0, 0.0, 0.0, 1.0),
    transparent: true,
  });
}

/** 6. 微型黑洞光環與吸積盤 Crowd（weapons.ts disks：accretion.frag） */
export function createAccretionMat(U: Record<string, any>) {
  const aP = attribute('aP', 'float');
  const aK = attribute('aK', 'vec3');
  const uTime = refU(U.uTime, 'float');

  const vO = varying(vec3(0.0), 'vO');
  const vD = varying(float(0.0), 'vD');
  const vA = varying(float(0.0), 'vA');
  const q = varying(vec2(0.0), 'q');
  const vK = varying(int(0), 'vK').setInterpolation('flat');

  const vert = Fn(() => {
    const clipOut = vec4(2.0, 2.0, 2.0, 1.0).toVar();
    If(abs(aP.sub(aK.x)).lessThanEqual(0.5), () => {
      vA.assign(aK.y);
      vK.assign(int(aP.add(0.5)));
      q.assign(uv().mul(2.0).sub(1.0));
      vO.assign(positionLocal);
      const M = cameraViewMatrix.mul(modelWorldMatrix);
      const m = M.mul(vec4(positionLocal, 1.0));
      const t = normalize(mat3(M).mul(vec3(positionLocal.y.negate(), positionLocal.x, 0.0)));
      vD.assign(dot(t, normalize(m.xyz.negate())));
      clipOut.assign(cameraProjectionMatrix.mul(m));
    });
    return clipOut;
  });

  const frag = Fn(() => {
    const uA = vA;
    const out = vec4(0.0).toVar();
    If(vK.equal(int(0)), () => {
      const r = length(q).mul(0.15);
      const e1 = r.sub(0.0535).div(0.0028);
      const e2 = r.sub(0.058).div(0.012);
      const e = exp(e1.mul(e1).negate()).mul(3.4).add(exp(e2.mul(e2).negate()).mul(0.5));
      out.assign(vec4(vec3(1.0, 0.78, 0.6).mul(e).mul(0.6).mul(uA), 0.0));
    }).Else(() => {
      const r = max(length(vO.xy), 1e-5);
      const x = r.sub(0.058).div(0.157);
      const a = atan(vO.y, vO.x).add(uTime.mul(float(2.6).div(float(0.25).add(x)))).add(log(r).mul(5.0));
      const c = vec2(cos(a), sin(a));
      const n = fbm(vec3(c.mul(float(1.4).add(x.mul(2.0))), x.mul(9.0)), int(5));
      const dp = float(0.5).add(vD.mul(0.5));
      const d = smoothstep(0.28, 0.7, n.add(float(1.0).sub(x).mul(0.32)))
        .mul(smoothstep(0.0, 0.06, x))
        .mul(pow(max(float(1.0).sub(x), 0.0), 1.25))
        .mul(float(0.55).add(dp.mul(dp).mul(0.9)));
      const k = mix(vec3(2.0, 1.75, 1.6), mix(vec3(2.2, 0.85, 0.22), vec3(0.75, 0.12, 0.35), smoothstep(0.3, 1.0, x)), smoothstep(0.0, 0.35, x));
      out.assign(vec4(k.mul(d).mul(0.5).mul(uA), clamp(d.mul(1.1), 0.0, 0.97).mul(min(uA, 1.0))));
    });
    return out;
  });

  return makeNodeMat({
    vertexNode: vert(),
    fragmentNode: frag(),
    uniforms: U,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
}

/** 7. 旋管機砲與自律獵機曳光彈（arms.ts tracers InstancedMesh） */
export function createTracerMat() {
  const t = varying(float(0.0), 't');
  const vN = varying(vec3(0.0), 'vN');
  const vV = varying(vec3(0.0), 'vV');

  const vert = Fn(() => {
    t.assign(positionLocal.y.add(1.0));
    const w = modelWorldMatrix.mul(vec4(positionLocal, 1.0));
    vN.assign(normalize(mat3(modelWorldMatrix).mul(vec3(normalLocal.x, 0.0, normalLocal.z))));
    vV.assign(normalize(cameraPosition.sub(w.xyz)));
    return cameraProjectionMatrix.mul(cameraViewMatrix.mul(w));
  });

  const frag = Fn(() => {
    const f = pow(abs(dot(normalize(vN), normalize(vV))), 1.5);
    return vec4(hot(float(0.3).add(t.mul(t).mul(0.75))).mul(f).mul(t).mul(t).mul(1.1), 1.0);
  });

  return makeNodeMat({
    vertexNode: vert(),
    fragmentNode: frag(),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/** 8. 日冕導流錨太陽耀斑繩（arms.ts ropes） */
export function createRopeMat(U: Record<string, any>) {
  const aI = attribute('aI', 'float');
  const uS = refU(U.uS, 'vec3');
  const uH = refU(U.uH, 'vec3');
  const uM = refU(U.uM, 'vec3');
  const uR = refU(U.uR, 'float');
  const uF = refU(U.uF, 'float');
  const uZ = refU(U.uZ, 'float');
  const uHead = refU(U.uHead, 'float');
  const uTail = refU(U.uTail, 'float');
  const uN = refU(U.uN, 'float');
  const uTime = refU(U.uTime, 'float');
  const tF = refTex2D(U.tF);

  const q = varying(vec2(0.0), 'q');
  const vD = varying(float(0.0), 'vD');
  const vI = varying(float(0.0), 'vI');

  const path = (t: any) => {
    const omt = max(float(1.0).sub(t), 0.0);
    const e = float(1.0).sub(pow(omt, 2.2));
    const r = uR.add(uF.sub(uR).mul(pow(omt, 1.9)));
    return normalize(mix(uS, uH, e).add(uM.mul(4.0).mul(e).mul(float(1.0).sub(e)).mul(float(1.0).add(sin(uTime.mul(1.7).add(t.mul(6.0))).mul(0.12))))).mul(r);
  };

  const vert = Fn(() => {
    const t = positionLocal.y;
    const p0 = path(t);
    const n = normalize(path(t.add(0.004)).sub(path(t.sub(0.004))));
    const e = normalize(cross(n, vec3(0.31, 0.93, 0.19)));
    const f = cross(n, e);
    const k = fract(aI.mul(0.618).add(0.13));
    const o = step(7.5, aI);
    const h = aI.mul(2.399).add(t.mul(mix(15.0, 7.0, o)).mul(float(1.0).add(k.mul(0.3)))).sub(uTime.mul(mix(3.4, 1.6, o)));
    const fat = pow(max(sin(clamp(t, 0.02, 1.0).mul(3.14159)), 0.0), 0.7);
    const R = uZ
      .mul(select(aI.lessThan(0.5), float(0.0), mix(float(0.03).add(k.mul(0.05)), float(0.12).add(k.mul(0.1)), o)))
      .mul(fat.add(0.1))
      .mul(float(1.0).add(sin(t.mul(23.0).add(uTime.mul(2.0)).add(aI.mul(4.0))).mul(0.35)));
    const p = p0.add(e.mul(cos(h)).add(f.mul(sin(h))).mul(R));
    const v = cameraPosition.sub(p);
    const vd = length(v);
    vD.assign(vd);
    vI.assign(aI);
    const w0 = uZ.mul(select(aI.lessThan(0.5), float(0.3), mix(float(0.034).add(k.mul(0.03)), float(0.022), o))).mul(float(0.3).add(fat.mul(0.7)));
    const w = max(w0, vd.mul(0.0016));
    q.assign(vec2(positionLocal.x.mul(2.0), t));
    return cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(p.add(normalize(cross(n, v)).mul(positionLocal.x).mul(w)), 1.0)));
  });

  const frag = Fn(() => {
    const x = abs(q.x);
    const t = q.y;
    const n = tF.sample(vec2(t.mul(3.4).sub(uTime.mul(0.5)), q.x.mul(0.1).add(vI.mul(0.37)))).level(0.0).g;
    const m = tF.sample(vec2(t.mul(9.0).sub(uTime.mul(1.1)), q.x.mul(0.16).add(vI.mul(0.61)).add(n.sub(0.5).mul(0.1)))).level(0.0).r;
    const a = smoothstep(uHead, uHead.sub(0.05), t.add(n.sub(0.5).mul(0.05)))
      .mul(smoothstep(uTail.sub(0.02), uTail.add(0.06), t.add(n.sub(0.5).mul(0.08))))
      .mul(smoothstep(uN.mul(0.16), uN.mul(0.75), vD))
      .mul(smoothstep(0.0, 0.08, t));
    If(a.lessThan(0.004), () => {
      Discard();
    });
    const coreOut = vec4(hot(0.3).mul(exp(x.mul(x).mul(-5.0))).mul(smoothstep(1.0, 0.7, x)).mul(0.055).mul(float(0.4).add(n)).mul(a), 1.0);
    const gap = smoothstep(0.26, 0.6, n.mul(0.65).add(m.mul(0.35)));
    const c = exp(x.mul(x).negate().mul(float(4.0).add(m.mul(5.0)))).mul(gap);
    const T = float(0.24).add(c.mul(0.62).mul(float(0.55).add(m.mul(0.6)))).add(smoothstep(0.86, 1.0, t).mul(0.16));
    const strandOut = vec4(hot(T).mul(c).mul(select(vI.greaterThan(7.5), float(0.42), float(0.62))).mul(smoothstep(1.0, 0.75, x)).mul(a), 1.0);
    return select(vI.lessThan(0.5), coreOut, strandOut);
  });

  return makeNodeMat({
    vertexNode: vert(),
    fragmentNode: frag(),
    uniforms: U,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

/** 9. 地殼震盪樁與自律獵機外殼 Crowd（arms.ts hulls：ARM_F） */
export function createArmHullMat(U: Record<string, any>) {
  const aP = attribute('aP', 'float');
  const aK = attribute('aK', 'vec3');
  const aM = attribute('aM', 'float');
  const uSunW = refU(U.uSunW, 'vec3');
  const uSunC = refU(U.uSunC, 'vec3');

  const vW = varying(vec3(0.0), 'vW');
  const vM = varying(float(0.0), 'vM');

  const vert = Fn(() => {
    const clipOut = vec4(2.0, 2.0, 2.0, 1.0).toVar();
    If(abs(aP.sub(aK.x)).lessThanEqual(0.5), () => {
      vM.assign(aM);
      const w = modelWorldMatrix.mul(vec4(positionLocal, 1.0));
      vW.assign(w.xyz);
      clipOut.assign(cameraProjectionMatrix.mul(cameraViewMatrix.mul(w)));
    });
    return clipOut;
  });

  const frag = Fn(() => {
    const n = normalize(cross(dFdx(vW), dFdy(vW)));
    const v = normalize(cameraPosition.sub(vW));
    const u = normalize(vW);
    const m = int(vM.add(0.5));
    const c = select(
      m.equal(int(0)),
      vec3(0.56, 0.555, 0.525),
      select(
        m.equal(int(1)),
        vec3(0.05, 0.075, 0.07),
        select(m.equal(int(2)), vec3(0.3, 0.305, 0.31), select(m.equal(int(3)), vec3(0.7, 0.165, 0.018), vec3(0.06, 0.34, 0.27))),
      ),
    );
    const d = max(dot(n, uSunW), 0.0);
    const b = max(dot(n, u).negate(), 0.0);
    const h = pow(max(dot(n, normalize(uSunW.add(v))), 0.0), select(m.equal(int(2)), float(60.0), float(26.0)));
    const omnv = float(1.0).sub(max(dot(n, v), 0.0));
    const f = omnv.mul(omnv).mul(omnv);
    const lit = c
      .mul(uSunC.mul(d).mul(1.55).add(0.1).add(vec3(0.2, 0.24, 0.28).mul(b)).add(max(dot(n, v), 0.0).mul(0.1)))
      .add(uSunC.mul(h).mul(select(m.equal(int(2)), float(1.1), float(0.32))).mul(step(0.0, dot(n, uSunW))))
      .add(vec3(0.1, 0.13, 0.15).mul(f));
    return select(m.equal(int(4)), vec4(hot(0.86).mul(0.55), 1.0), select(m.equal(int(5)), vec4(0.55, 1.5, 1.7, 1.0), vec4(lit, 1.0)));
  });

  return makeNodeMat({
    vertexNode: vert(),
    fragmentNode: frag(),
    uniforms: U,
    side: THREE.DoubleSide,
  });
}

/** 10. 光刃地表弧形斬痕（blade.ts crescent） */
export function createCrescentMat(U: Record<string, any>) {
  const W = refU(U.W, 'vec3');
  const E1 = refU(U.E1, 'vec3');
  const E2 = refU(U.E2, 'vec3');
  const uH = refU(U.uH, 'float');
  const uHead = refU(U.uHead, 'float');
  const uA = refU(U.uA, 'float');
  const uTime = refU(U.uTime, 'float');

  const q = varying(vec2(0.0), 'q');

  const vert = Fn(() => {
    q.assign(positionLocal.xy);
    const f = mix(uH.negate(), uH, positionLocal.x);
    const t = pow(max(sin(positionLocal.x.mul(3.14159)), 0.0), 0.7);
    const p = normalize(W.mul(cos(f)).add(E1.mul(sin(f))).add(E2.mul(0.7).mul(float(1.0).sub(cos(f)))))
      .mul(float(1.012).add(positionLocal.y.mul(t).mul(0.17)))
      .sub(E2.mul(positionLocal.y).mul(t).mul(0.3).mul(uH.add(0.35)));
    return cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(p, 1.0)));
  });

  const frag = Fn(() => {
    const b = uHead.sub(q.x);
    const a = step(0.0, b).mul(exp(max(b, 0.0).mul(-2.6)));
    const n = vn(vec3(q.x.mul(9.0).sub(uTime.mul(3.0)), q.y.mul(26.0), uTime.mul(2.0)));
    const e = exp(q.y.mul(-9.0));
    const c = vec3(1.7, 2.7, 2.5)
      .mul(e)
      .add(vec3(0.25, 1.9, 1.6).mul(pow(max(float(1.0).sub(q.y), 0.0), 1.6)).mul(float(0.15).add(n.mul(0.6))))
      .add(vec3(2.0, 2.6, 2.4).mul(exp(abs(b).mul(-42.0))).mul(float(1.0).sub(q.y)));
    return vec4(c.mul(a).mul(uA).mul(0.62), 1.0);
  });

  return makeNodeMat({
    vertexNode: vert(),
    fragmentNode: frag(),
    uniforms: U,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

/** 11. 光刃揮動殘影帶（blade.ts swoosh） */
export function createSwooshMat(U: Record<string, any>) {
  const aA = attribute('aA', 'float');
  const aS = attribute('aS', 'float');
  const uK = refU(U.uK, 'float');

  const a = varying(float(0.0), 'a');
  const s = varying(float(0.0), 's');

  const vert = Fn(() => {
    a.assign(aA);
    s.assign(aS);
    return cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(positionLocal.add(cameraPosition), 1.0)));
  });

  const frag = Fn(() => {
    const k = max(a, 0.0);
    const e = smoothstep(0.86, 1.0, s).mul(float(1.0).sub(smoothstep(0.985, 1.0, s).mul(0.4)));
    const col = vec3(0.1, 0.95, 0.82).mul(s).mul(s).mul(0.55).mul(k).add(vec3(1.3, 2.3, 2.1).mul(e).mul(k)).mul(k).mul(uK);
    return vec4(col, 1.0);
  });

  return makeNodeMat({
    vertexNode: vert(),
    fragmentNode: frag(),
    uniforms: U,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

/** 12. 3D 空間準星（input.ts reticle） */
export function createReticleMat(U: Record<string, any>) {
  const uTime = refU(U.uTime, 'float');
  const uA = refU(U.uA, 'float');
  const q = varying(vec2(0.0), 'q');

  const vert = Fn(() => {
    q.assign(positionLocal.xy);
    return cameraProjectionMatrix.mul(modelViewMatrix.mul(vec4(positionLocal, 1.0)));
  });

  const frag = Fn(() => {
    const r = length(q);
    const a = atan(q.y, q.x).add(uTime.mul(0.5));
    const w = fwidth(r);
    const c = smoothstep(w.mul(1.6), 0.0, abs(r.sub(0.86)))
      .mul(step(0.3, abs(sin(a.mul(1.5)))))
      .add(smoothstep(w.mul(2.2), 0.0, abs(r.sub(0.02))).mul(0.9));
    return vec4(0.75, 1.0, 0.9, c.mul(uA).mul(0.85));
  });

  return makeNodeMat({
    vertexNode: vert(),
    fragmentNode: frag(),
    uniforms: U,
    transparent: true,
    depthWrite: false,
    depthTest: false,
  });
}
