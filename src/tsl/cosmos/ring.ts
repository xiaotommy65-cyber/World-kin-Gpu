/* ───────────── 行星環著色器（ring.frag 原味 TSL 轉譯，支援近距與 FAR 實體化遠方行星環） ───────────── */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { aaaU } from '../../js/aaa';
import { makeNodeMat, refU } from '../helpers';
import { h31, vn } from '../lib/noise';

const {
  Fn,
  If,
  Discard,
  float,
  vec3,
  vec4,
  mat3,
  floor,
  abs,
  pow,
  atan,
  dot,
  length,
  normalize,
  max,
  mix,
  step,
  smoothstep,
  select,
  fwidth,
  positionLocal,
  modelWorldMatrix,
  cameraViewMatrix,
  cameraProjectionMatrix,
  cameraPosition,
  attribute,
  varying,
} = TSL as any;

export function createRingMat(uniforms: Record<string, any>, defines: Record<string, any> = {}) {
  const FAR = !!defines.FAR;
  const uFade = refU(uniforms.uFade, 'float');
  const uSunC = refU(uniforms.uSunC, 'vec3');
  const uSunWUniform = !FAR ? refU(uniforms.uSunW, 'vec3') : null;
  const uCamUniform = !FAR ? refU(uniforms.uCam, 'vec3') : null;
  const uAAA = refU(aaaU.uAAA, 'float');

  const vP = varying(vec3(0.0), 'vRingP');
  const vSunW = FAR ? varying(vec3(0.0), 'vRingSun') : null;
  const vCm = FAR ? varying(vec3(0.0), 'vRingCam') : null;

  const vert = Fn(() => {
    const pos = positionLocal;
    if (FAR) {
      const M = modelWorldMatrix;
      const m3 = mat3(M);
      const scaleLen = length(m3.element(0));
      vP.assign(m3.mul(pos).div(scaleLen));
      vSunW.assign(attribute('aSun', 'vec3'));
      vCm.assign(cameraPosition.sub(M.element(3).xyz).div(scaleLen));
      return cameraProjectionMatrix.mul(cameraViewMatrix).mul(M).mul(vec4(pos, 1.0));
    }
    const M = modelWorldMatrix;
    const m3 = mat3(M);
    const scaleLen = length(m3.element(0));
    vP.assign(m3.mul(pos).div(scaleLen));
    return cameraProjectionMatrix.mul(cameraViewMatrix).mul(M).mul(vec4(pos, 1.0));
  })();

  const frag = Fn(() => {
    const r = length(vP);
    const x = r.sub(1.34).div(0.91);
    const fw = fwidth(r);
    const b = float(0.5)
      .mul(mix(vn(vec3(r.mul(26.0), 1.0, 2.0)), 0.5, smoothstep(0.25, 0.9, fw.mul(26.0))))
      .add(float(0.35).mul(mix(vn(vec3(r.mul(90.0), 4.0, 2.0)), 0.5, smoothstep(0.25, 0.9, fw.mul(90.0)))))
      .add(float(0.25).mul(mix(vn(vec3(r.mul(300.0), 4.0, 9.0)), 0.5, smoothstep(0.25, 0.9, fw.mul(300.0)))));
    const gap = smoothstep(0.0, 0.03, abs(x.sub(0.56)).sub(0.022));
    const a = smoothstep(0.0, 0.06, x)
      .mul(smoothstep(1.0, 0.86, x))
      .mul(gap)
      .mul(smoothstep(0.22, 0.75, b))
      .mul(float(0.9).add(vn(vec3(atan(vP.z, vP.x).mul(40.0), r.mul(8.0), 1.0)).mul(0.1)));
    If(a.mul(uFade).lessThan(0.03), () => {
      Discard();
    });
    const sunW = FAR ? vSunW : uSunWUniform;
    const cam = FAR ? vCm : uCamUniform;
    const t = dot(vP, sunW);
    const sh = select(t.lessThan(0.0), smoothstep(0.96, 1.05, length(vP.sub(sunW.mul(t)))), float(1.0));
    const V = normalize(cam.sub(vP));
    const fs = pow(max(dot(V, sunW).negate(), 0.0), 6.0);
    const gl = step(0.985, h31(floor(vec3(vP.x.mul(340.0), vP.z.mul(340.0), 1.0)))).mul(smoothstep(3.2, 1.6, length(cam.sub(vP))));
    // AAA 強化行星環冰晶閃爍、逆光前向散射與深邃本影對比
    const col = mix(vec3(0.4, 0.64, 0.8), vec3(0.92, 0.83, 0.7), smoothstep(0.3, 0.72, b))
      .mul(uSunC)
      .mul(
        mix(0.02, 0.008, uAAA).add(
          sh.mul(float(0.44).add(fs.mul(mix(1.5, 2.6, uAAA))).add(gl.mul(mix(1.4, 2.8, uAAA)))).mul(mix(1.0, 1.18, uAAA)),
        ),
      );
    return vec4(col, a.mul(mix(0.66, 0.76, uAAA)).mul(uFade));
  })();

  return makeNodeMat({
    vertexNode: vert,
    fragmentNode: frag,
    uniforms,
    defines,
    side: THREE.DoubleSide,
    transparent: true,
  });
}
