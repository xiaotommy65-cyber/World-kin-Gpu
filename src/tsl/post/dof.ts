/* ───────────── 景深遮罩與 22 點黃金角模糊（M4 TSL 轉譯：dof.ts / dof.frag） ───────────── */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { makeNodeMat, makePassMat, passUV, refArr, refTex2D, refU } from '../helpers';

const {
  Fn,
  Loop,
  float,
  int,
  vec2,
  vec3,
  vec4,
  fract,
  sqrt,
  sin,
  cos,
  dot,
  min,
  select,
  attribute,
  positionLocal,
  cameraViewMatrix,
  cameraProjectionMatrix,
  modelWorldMatrix,
  screenCoordinate,
  uniform,
} = TSL as any;

const uOne: any = uniform(1.0, 'float');

/** 1. 46 骨機體／長槍輪廓遮罩（寫入半解析度 RT） */
export function createDofMaskMat(U: Record<string, any>) {
  const aM = attribute('aM', 'float');
  const aB = attribute('aB', 'float');
  const uB = refArr(U.uB, 'mat4');

  const vert = Fn(() => {
    const p = select(aM.greaterThan(7.5).and(aM.lessThan(8.5)), vec3(0.0), positionLocal);
    return cameraProjectionMatrix.mul(cameraViewMatrix.mul(modelWorldMatrix.mul(uB.element(int(aB.add(0.5))).mul(vec4(p, 1.0)))));
  });

  return makeNodeMat({
    vertexNode: vert(),
    fragmentNode: vec4(1.0, 1.0, 1.0, 1.0),
    uniforms: U,
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
  });
}

/** 2. 雙層遮罩景深模糊（dof.frag，使用 passUV 對齊雙後端 RenderTarget 方向） */
export function createDofBlurMat(U: Record<string, any>) {
  const t = refTex2D(U.t);
  const m = refTex2D(U.m);
  const uD = refU(U.uD, 'vec3');

  const frag = Fn(() => {
    const vUv = passUV();
    const h = fract(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.9829189)).mul(6.2832);
    const W = float(0.0).toVar();
    const A = float(0.0).toVar();
    const S = vec3(0.0).toVar();
    const k = vec2(uD.x.div(uD.z), uD.x);
    const lim = int(22).add(int(uOne).sub(int(1))).toVar();

    Loop({ start: int(0), end: lim, type: 'int', name: 'i' }, ({ i }: any) => {
      const fi = float(i);
      const r = sqrt(fi.add(0.5).div(22.0));
      const a = h.add(fi.mul(2.39996));
      const u = vUv.add(vec2(cos(a), sin(a)).mul(r).mul(k));
      const q = m.sample(u).level(0.0).r;
      const w = select(uD.y.greaterThan(0.5), float(1.0).sub(q), q);
      S.addAssign(min(t.sample(u).level(0.0).rgb, vec3(9.0)).mul(w));
      W.addAssign(w);
      A.addAssign(q);
    });

    const farOut = select(W.greaterThan(0.4), vec4(S.div(W), m.sample(vUv).level(0.0).r), vec4(t.sample(vUv).level(0.0).rgb, 1.0));
    const nearOut = vec4(S, A).div(22.0);
    return select(uD.y.greaterThan(0.5), farOut, nearOut);
  });

  return makePassMat(frag(), U);
}
