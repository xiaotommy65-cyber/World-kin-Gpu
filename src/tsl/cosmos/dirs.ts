/* ───────────── 天空與天體著色器共用的小工具：方向換算、加亮疊色的設定 ───────────── */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';

const { float, vec3, sqrt, dot, length, normalize, max, select, cameraPosition } = TSL as any;

export const GLOW_OPTS = {
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
};

/** 輔助：將 mat3 轉置後右乘向量（對應 GLSL 行向量乘矩陣 `v * M`） */
export const mulTransposeMat3 = (m: any, v: any) =>
  vec3(dot(m.element(0), v), dot(m.element(1), v), dot(m.element(2), v));

/** 輔助：光行差 ab(n)（對應 glsl.ts AB） */
export const makeAb = (uV: any, uB: any) => (n: any) => {
  const c = dot(n, uV);
  const k = float(1.0).add(uB.mul(c));
  return normalize(
    uV.mul(c.add(uB).div(k)).add(n.sub(uV.mul(c)).mul(sqrt(max(float(1.0).sub(uB.mul(uB)), 0.0)).div(k))),
  );
};

/** 輔助：遠距離壓縮 cz(p)（對應 space.ts CZ） */
export const makeCz = (uEye: any, uUn: any) => (pIn: any) => {
  const p = pIn.sub(uEye).div(uUn);
  const d = max(length(p), 1e-4);
  return cameraPosition.add(p.mul(select(d.lessThan(100.0), d, float(200.0).sub(float(1e4).div(d))).div(d)));
};
