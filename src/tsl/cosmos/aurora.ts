/* ───────────── B2：行星兩極體積極光帷幕與磁層光帶（精準層殼步進強化版） ─────────────
   以獨立透明球殼（R = 1.074, BackSide, AdditiveBlending）包覆行星極區高空電離層，
   於片元內精準求交雙球殼 [R_in=1.016, R_out=1.072] 並執行 10 步垂直磁力線帷幕步進，
   在晨昏線與夜側呈現高辨識度、通透而不刺眼的翠綠青→電青藍→電光紫紅極光絲帶。 */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { SLIM, aaaU } from '../../js/aaa';
import { makeNodeMat, positionLocal, refTex3D, refU } from '../helpers';
import { makeGrainLib } from '../lib/grain';
import { fbm, vn } from '../lib/noise';

const {
  Fn,
  If,
  Loop,
  float,
  int,
  vec2,
  vec3,
  vec4,
  abs,
  sqrt,
  pow,
  exp,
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
  smoothstep,
  fract,
  modelViewMatrix,
  cameraProjectionMatrix,
  screenCoordinate,
  varying,
  uniform,
} = TSL as any;

const uOne: any = uniform(1.0, 'float');

export function createAuroraMat(U: Record<string, any>) {
  const uCam = refU(U.uCam, 'vec3');
  const uSun = refU(U.uSun, 'vec3');
  const uTime = refU(U.uTime, 'float');
  const uAir = refU(U.uAir, 'float');
  const uCrit = refU(U.uCrit, 'float');
  const uHot = refU(U.uHot, 'float');
  const uAAA = refU(aaaU.uAAA, 'float');
  // 手機：同一種雜訊改從貼圖取（地表本來就備著那張），不必每一步現算四十個亂數
  const { vnG, fbmG } = makeGrainLib(refTex3D(U.tN));
  const noise = SLIM ? vnG : vn;

  const vLocal = varying(vec3(0.0), 'vAurP');

  const vert = Fn(() => {
    vLocal.assign(positionLocal);
    return cameraProjectionMatrix.mul(modelViewMatrix).mul(vec4(positionLocal, 1.0));
  })();

  const frag = Fn(() => {
    const out = vec4(0.0, 0.0, 0.0, 1.0).toVar();

    If(uAAA.greaterThan(0.5).and(uAir.greaterThan(0.12)).and(uCrit.lessThan(0.95)), () => {
      const ro = uCam;
      const rd = normalize(vLocal.sub(ro));

      const R_OUT = float(1.072);
      const R_IN = float(1.016);
      const R_PLANET = float(1.002);

      const b = dot(ro, rd);
      const rr = dot(ro, ro);
      const dOut = b.mul(b).sub(rr).add(R_OUT.mul(R_OUT));

      If(dOut.greaterThan(0.0), () => {
        const sOut = sqrt(dOut);
        const tEnter = max(b.negate().sub(sOut), 0.0);
        const tExit = b.negate().add(sOut).toVar();

        const dPl = b.mul(b).sub(rr).add(R_PLANET.mul(R_PLANET));
        If(dPl.greaterThan(0.0), () => {
          const tPl = b.negate().sub(sqrt(dPl));
          If(tPl.greaterThan(0.0), () => {
            tExit.assign(min(tExit, tPl));
          });
        });

        If(tExit.greaterThan(tEnter.add(0.004)), () => {
          const pA = normalize(ro.add(rd.mul(tEnter)));
          const pB = normalize(ro.add(rd.mul(tExit)));
          const pM = normalize(ro.add(rd.mul(tEnter.add(tExit).mul(0.5))));
          const maxAbsY = max(abs(pM.y), max(abs(pA.y), abs(pB.y)));

          If(maxAbsY.greaterThan(0.52), () => {
            const STEPS = 10;
            const span = min(tExit.sub(tEnter), float(0.68));
            const dt = span.div(float(STEPS));
            const jitter = fract(float(52.9829189).mul(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715)))));
            const acc = vec3(0.0).toVar();
            const tFlow = uTime.mul(0.18);
            const stormBoost = float(1.0).add(uHot.mul(0.45));
            const stepLim = int(STEPS).add(int(uOne).sub(int(1))).toVar();

            Loop({ start: int(0), end: stepLim, type: 'int', name: 'i' }, ({ i }: any) => {
              const t = tEnter.add(float(i).add(jitter).mul(dt));
              const p = ro.add(rd.mul(t));
              const r = length(p);

              If(r.greaterThan(R_IN).and(r.lessThan(R_OUT)), () => {
                const n = p.div(r);
                const h = clamp(r.sub(R_IN).div(R_OUT.sub(R_IN)), 0.0, 1.0);

                // 南北極光卵帶（|y| ≈ 0.815 → 緯度 55°–78°），軌道與夜面皆能清晰看見流動極光環
                const lon = atan(n.z, n.x);
                const ovalCenter = float(0.815)
                  .add(sin(lon.mul(2.0).add(tFlow.mul(0.7))).mul(0.042))
                  .add(cos(lon.mul(3.0).sub(tFlow.mul(1.1))).mul(0.022));
                const bandDist = abs(abs(n.y).sub(ovalCenter));
                const ovalMask = exp(bandDist.mul(bandDist).negate().mul(72.0));

                // 手機：白晝那一側只剩 6% 的淡光，看不出來，不算
                const sunDot = dot(n, uSun);
                If(SLIM ? ovalMask.greaterThan(0.015).and(sunDot.lessThan(0.17)) : ovalMask.greaterThan(0.015), () => {
                  const q = n.mul(vec3(6.2, 1.3, 6.2)).add(vec3(cos(tFlow).mul(0.55), 0.0, sin(tFlow).mul(0.55)));
                  const ribbon = SLIM ? fbmG(q, int(3)) : fbm(q, int(3));
                  // 形成真實有機斷續絲帶（而非均勻一圈光環）
                  const arcGap = smoothstep(0.28, 0.76, noise(n.mul(3.4).add(vec3(tFlow.mul(0.4), 0.0, tFlow.mul(-0.3)))));
                  const curtain = pow(smoothstep(0.22, 0.94, float(1.0).sub(abs(ribbon.mul(2.0).sub(1.0)))), 2.1).mul(arcGap);
                  const rays = float(0.45).add(
                    pow(noise(vec3(n.x.mul(22.0).add(tFlow.mul(1.4)), n.z.mul(22.0).sub(tFlow), h.mul(0.6))), 1.9).mul(1.35),
                  );

                  const vProfile = smoothstep(0.0, 0.14, h).mul(exp(h.negate().mul(2.7)));
                  // 夜側與晨昏線燦爛綻放，白晝正午收斂為極淡的 6% 高空光絲不干擾白雲
                  const nightWeight = mix(float(0.06), float(1.0), smoothstep(0.18, -0.18, sunDot));

                  const cLow = vec3(0.08, 1.18, 0.62);
                  const cMid = vec3(0.12, 0.72, 1.14);
                  const cHigh = vec3(0.72, 0.18, 1.15);
                  const specCol = mix(mix(cLow, cMid, smoothstep(0.08, 0.45, h)), cHigh, smoothstep(0.38, 0.86, h));

                  const energy = ovalMask.mul(curtain).mul(rays).mul(vProfile).mul(nightWeight).mul(stormBoost);
                  acc.addAssign(specCol.mul(energy).mul(dt).mul(30.0));
                });
              });
            });

            const airFade = smoothstep(0.12, 0.52, uAir).mul(float(1.0).sub(uCrit));
            out.assign(vec4(min(acc.mul(airFade), vec3(1.55)), 1.0));
          });
        });
      });
    });

    return out;
  })();

  return makeNodeMat({
    vertexNode: vert,
    fragmentNode: frag,
    uniforms: U,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
  });
}
