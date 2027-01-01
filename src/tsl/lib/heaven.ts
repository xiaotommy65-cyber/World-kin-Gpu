/* ───────────── 天空細節上色與銀河底圖取樣（src/shaders/lib-heaven.glsl 原味 TSL 轉譯） ───────────── */
import * as TSL from 'three/tsl';
import { refTex2D, refU } from '../helpers';

const { Fn, If, float, vec2, vec3, acos, atan, cameraProjectionMatrix, dot, clamp, length, log2, max, mix, normalize, smoothstep } =
  TSL as any;

export const skyUv: any = /*@__PURE__*/ Fn(([n]: any) =>
  vec2(atan(n.z, n.x.negate()).div(6.2831853), float(1.0).sub(acos(clamp(n.y, -1.0, 1.0)).div(3.14159265))),
);

export function makeHeavenLib(tK: any, uDeep: any, U: Record<string, any>) {
  // 最近的超新星殘骸（createSkyHuskMat 烤的那張）：貼圖、方向、左右與上下、多清楚
  const tHk = refTex2D(U.tHk);
  const uHd = refU(U.uHd, 'vec3');
  const uHx = refU(U.uHx, 'vec3');
  const uHy = refU(U.uHy, 'vec3');
  const uHa = refU(U.uHa, 'float');
  const uRes = refU(U.uRes, 'vec2');

  const husk: any = (n: any) => {
    const out = vec3(0.0).toVar();
    const c = dot(n, uHd).toVar();
    If(uHa.greaterThan(0.0).and(c.greaterThan(0.1)), () => {
      const q = vec2(dot(n, uHx), dot(n, uHy)).div(c).toVar();
      If(dot(q, q).lessThan(1.12), () => {
        // 該讀多粗的一層由畫面一個像素佔多大的角度直接算：這裡在分支裡，WebGPU 不准用相鄰像素的差
        const lod = log2(length(uHx).mul((768 / 2.12) * 2).div(cameraProjectionMatrix.element(1).y.mul(uRes.y)));
        const t = tHk.sample(q.div(2.12).add(0.5)).level(max(lod, 0.0)).rgb;
        out.assign(t.mul(t).mul(uHa));
      });
    });
    return out;
  };

  const deep: any = Fn(([c]: any) => {
    const l = dot(c, vec3(0.3, 0.5, 0.2));
    const sat = mix(0.52, 1.15, max(smoothstep(0.03, 0.16, l), clamp(c.r.sub(c.b).mul(2.5).div(l.add(0.004)), 0.0, 1.0)));
    return mix(vec3(l), c, sat)
      .mul(smoothstep(-0.025, float(0.03).add(uDeep.mul(0.09)), l))
      .mul(float(0.7).add(smoothstep(0.04, 0.4, l).mul(1.05)));
  });

  const heaven: any = (n: any, t0: any, t1: any, k: any) => {
    const D = tK.sample(n).level(0.0);
    const e = D.gb.sub(0.5);
    const u = skyUv(normalize(n.add(vec3(e.x, e.y, e.x.negate().sub(e.y)).mul(0.026))));
    const S = mix(t0.sample(u).level(0.0), t1.sample(u).level(0.0), k);
    const l = dot(S.rgb, vec3(0.3, 0.5, 0.2));
    const h = smoothstep(0.0, 0.22, S.a);
    const v = float(1.0).sub(S.a);
    const da2 = D.a.mul(D.a);
    const base = mix(
      deep(S.rgb)
        .mul(float(0.18).add(da2.mul(1.9)).add(D.a.mul(0.5)))
        .add(vec3(0.0032, 0.0046, 0.0078).mul(max(float(2.0).sub(uDeep), 0.0)).mul(float(0.3).add(da2.mul(1.8)))),
      S.rgb.mul(float(0.42).add(da2.mul(1.7)).add(D.a.mul(0.4))),
      h,
    );
    return husk(n).add(base).add(vec3(0.82, 0.91, 1.0).mul(D.r).mul(float(0.012).add(l.mul(l).mul(2.4)).add(l.mul(0.4))).mul(v));
  };

  return { deep, skyUv, heaven };
}
