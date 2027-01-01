/* ───────────── 自由飛行：掠地氣流與躍遷航道光條（M3 TSL 轉譯：flight.ts） ───────────── */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { makeNodeMat, positionLocal, refU } from '../helpers';

const {
  Fn,
  If,
  float,
  vec2,
  vec3,
  vec4,
  fract,
  sin,
  cos,
  dot,
  length,
  normalize,
  mix,
  max,
  pow,
  sqrt,
  smoothstep,
  select,
  attribute,
  cameraPosition,
  cameraViewMatrix,
  cameraProjectionMatrix,
  varying,
} = TSL as any;

/** 1. 掠地氣流（flight.ts gust） */
export function createGustMat(U: Record<string, any>) {
  const aA = attribute('aA', 'vec4');
  const uO = refU(U.uO, 'vec3');
  const uV = refU(U.uV, 'vec3');
  const uS = refU(U.uS, 'float');
  const uA = refU(U.uA, 'float');
  const uC = refU(U.uC, 'vec3');

  const q = varying(vec2(0.0), 'q');
  const vK = varying(float(0.0), 'vK');

  const vert = Fn(() => {
    q.assign(positionLocal.xy);
    const r = fract(aA.xyz.sub(uO.div(uS))).sub(0.5).mul(uS);
    const D = length(r).div(uS);
    const a = cameraViewMatrix.mul(vec4(cameraPosition.add(r).sub(uV.mul(0.5)), 1.0)).xyz;
    const b = cameraViewMatrix.mul(vec4(cameraPosition.add(r).add(uV.mul(0.5)), 1.0)).xyz;
    const vk = uA
      .mul(smoothstep(0.5, 0.3, D))
      .mul(smoothstep(0.12, 0.28, D))
      .mul(float(0.35).add(aA.w.mul(0.65)))
      .mul(smoothstep(0.02, -0.2, dot(r, normalize(cameraPosition)).div(uS)));
    vK.assign(vk);

    const clipOut = vec4(2.0, 2.0, 2.0, 1.0).toVar();
    const minZ = uS.mul(-0.004);
    If(vk.greaterThanEqual(0.004).and(a.z.lessThanEqual(minZ)).and(b.z.lessThanEqual(minZ)), () => {
      const c = mix(a, b, positionLocal.x.mul(0.5).add(0.5)).toVar();
      const t0 = b.xy.div(b.z.negate()).sub(a.xy.div(a.z.negate()));
      const t = select(length(t0).greaterThan(1e-5), normalize(t0), vec2(1.0, 0.0));
      c.xy.addAssign(vec2(t.y.negate(), t.x).mul(positionLocal.y).mul(uS).mul(D).mul(float(0.0016).add(aA.w.mul(aA.w).mul(0.0026))));
      clipOut.assign(cameraProjectionMatrix.mul(vec4(c, 1.0)));
    });
    return clipOut;
  });

  const frag = Fn(() => {
    const x = q.x.mul(q.x);
    const y = q.y.mul(q.y);
    return vec4(uC.mul(float(1.0).sub(x)).mul(float(1.0).sub(y)).mul(vK), 1.0);
  });

  return makeNodeMat({
    vertexNode: vert(),
    fragmentNode: frag(),
    uniforms: U,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/** 2. 躍遷與衝刺航道光條（flight.ts lane） */
export function createLaneMat(U: Record<string, any>) {
  const aA = attribute('aA', 'vec4');
  const uX = refU(U.uX, 'vec3');
  const uY = refU(U.uY, 'vec3');
  const uZ = refU(U.uZ, 'vec3');
  const uO = refU(U.uO, 'vec2');
  const uT = refU(U.uT, 'float');
  const uLen = refU(U.uLen, 'float');
  const uRes = refU(U.uRes, 'vec2');
  const uA = refU(U.uA, 'float');

  const q = varying(vec2(0.0), 'q');
  const vC = varying(vec3(0.0), 'vC');

  const vert = Fn(() => {
    q.assign(positionLocal.xy);
    const r = float(0.55).add(aA.y.mul(2.6));
    const z = fract(aA.z.sub(uT.mul(float(0.6).add(aA.w.mul(0.8))))).sub(0.12).mul(26.0);
    const l = uLen.mul(float(0.5).add(aA.w));
    const o = vec2(cos(aA.x), sin(aA.x)).mul(r).sub(uO);
    const b = uX.mul(o.x).add(uY.mul(o.y));
    const p0 = b.add(uZ.mul(z.sub(l.mul(0.5))));
    const p1 = b.add(uZ.mul(z.add(l.mul(0.5))));
    const A = cameraViewMatrix.mul(vec4(cameraPosition.add(p0), 1.0)).xyz.toVar();
    const B = cameraViewMatrix.mul(vec4(cameraPosition.add(p1), 1.0)).xyz;

    const clipOut = vec4(2.0, 2.0, 2.0, 1.0).toVar();
    If(B.z.lessThanEqual(-0.15), () => {
      If(A.z.greaterThan(-0.15), () => {
        A.assign(mix(B, A, B.z.add(0.15).div(B.z.sub(A.z))));
      });
      const c = mix(A, B, positionLocal.x.mul(0.5).add(0.5)).toVar();
      const t0 = B.xy.div(B.z.negate()).sub(A.xy.div(A.z.negate()));
      const t = select(length(t0).greaterThan(1e-5), normalize(t0), vec2(1.0, 0.0));
      const w2 = aA.w.mul(aA.w).toVar();
      const w = float(0.0026).add(c.z.negate().mul(0.0011)).mul(float(0.35).add(w2.mul(aA.w).mul(1.1))).toVar();
      // 比兩個像素細的畫成兩個像素、變暗，才不會斷成虛線
      const m = max(w, c.z.negate().mul(3.2).div(cameraProjectionMatrix.element(1).y.mul(uRes.y))).toVar();
      c.xy.addAssign(vec2(t.y.negate(), t.x).mul(positionLocal.y).mul(m));
      const f = smoothstep(22.0, 9.0, c.z.negate()).mul(smoothstep(0.1, 1.2, c.z.negate()));
      vC.assign(
        mix(vec3(0.1, 0.34, 0.95), vec3(0.72, 0.95, 1.25), w2)
          .mul(sqrt(w.div(m)))
          .mul(uA)
          .mul(f)
          .mul(float(0.28).add(w2.mul(aA.w).mul(1.9))),
      );
      clipOut.assign(cameraProjectionMatrix.mul(vec4(c, 1.0)));
    });
    return clipOut;
  });

  const frag = Fn(() => {
    // 頭亮尾細的光絲：中心一道白、外緣是本色，頭端收圓
    const h = float(0.5).sub(q.x.mul(0.5)).toVar();
    const c = max(float(1.0).sub(q.y.mul(q.y).div(float(0.15).add(h.mul(0.85)))), 0.0).toVar();
    const core = vec3(0.9, 1.0, 1.1).mul(dot(vC, vec3(0.3))).mul(c.mul(c).mul(c)).mul(h);
    return vec4(vC.add(core).mul(c.mul(c)).mul(h.mul(h)).mul(float(1.0).sub(pow(max(h, 0.0), 18.0))), 1.0);
  });

  return makeNodeMat({
    vertexNode: vert(),
    fragmentNode: frag(),
    uniforms: U,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}
