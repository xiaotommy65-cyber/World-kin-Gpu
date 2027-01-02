/* ───────────── 遠方的行星與軌道線 ───────────── */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { makeNodeMat, modelWorldMatrix, positionLocal, refArr, refTex2D, refTexArray, refU } from '../helpers';
import { fbm, vn } from '../lib/noise';
import { hot } from '../lib/ramp';
import { mulTransposeMat3, GLOW_OPTS } from './dirs';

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
  sign,
  sqrt,
  pow,
  exp,
  sin,
  cos,
  dot,
  cross,
  length,
  normalize,
  min,
  max,
  mix,
  smoothstep,
  select,
  attribute,
  uv,
  cameraPosition,
  cameraViewMatrix,
  cameraWorldMatrix,
  cameraProjectionMatrix,
  varying,
} = TSL as any;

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
        vUv.x
          .add(
            vn(q.add(vec3(uTime.mul(0.05), 0.0, 0.0)))
              .sub(0.5)
              .mul(0.012),
          )
          .add(
            vn(q.mul(3.1).sub(vec3(uTime.mul(0.09), 0.0, 0.0)))
              .sub(0.5)
              .mul(0.004),
          ),
        vUv.y.add(
          vn(q.mul(1.7).add(vec3(0.0, uTime.mul(0.04), 9.0)))
            .sub(0.5)
            .mul(0.003),
        ),
      );
      const kv = tH.sample(v).level(0.0).rgb;
      const f = vn(q.mul(vec3(5.0, 6.0, 5.0)).add(kv.mul(6.0)))
        .mul(0.6)
        .add(vn(q.mul(vec3(13.0, 16.0, 13.0)).add(kv.mul(9.0))).mul(0.4));
      al.assign(
        pow(max(kv.mul(kv).mul(float(1.0).add(f.sub(0.5).mul(0.34))), 0.0), vec3(uHo.z))
          .mul(uHo.y)
          .mul(1.12),
      );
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
      .add(
        uCi
          .mul(b.r)
          .mul(float(0.15).add(vn2.mul(vn2).mul(11.0)))
          .mul(smoothstep(0.1, -0.16, d))
          .mul(1.6)
          .mul(uOn)
          .mul(float(1.0).sub(uFr)),
      )
      .add(
        uLava
          .mul(uOn)
          .mul(hot(b.g.mul(0.55)))
          .mul(0.8),
      )
      .add(
        vec3(1.5, 0.5, 0.1)
          .mul(float(1.0).sub(smoothstep(0.0, 0.1, b.a)))
          .mul(uFr)
          .mul(uOn),
      )
      .toVar();
    c.assign(
      mix(
        c,
        uAt.mul(smoothstep(-0.2, 0.5, d)),
        pow(max(float(1.0).sub(max(dot(n, normalize(vV)), 0.0)), 0.0), 2.6).mul(0.75),
      ),
    );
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
    return uX
      .element(i)
      .xyz.mul(s.negate().mul(sin(e)))
      .add(uY.element(i).xyz.mul(s.mul(cos(e))));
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
        out.assign(
          cameraProjectionMatrix.mul(cameraViewMatrix).mul(
            vec4(
              czLoc(
                w.mul(d).mul(
                  float(1.0).sub(
                    float(1.0)
                      .sub(big)
                      .mul(min(n.mul(1.3), 0.5)),
                  ),
                ),
              ),
              1.0,
            ),
          ),
        );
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
          const t0 = e.xy
            .div(e.w)
            .sub(c.xy.div(c.w))
            .mul(uRes)
            .mul(sign(aA.z.sub(aA.y)));
          const l = length(t0);
          const t = select(l.greaterThan(1e-5), t0.div(max(l, 1e-5)), vec2(1.0, 0.0));
          c.xy.addAssign(vec2(t.y.negate(), t.x).mul(aA.w).mul(1.5).mul(uPx).mul(2.0).div(uRes).mul(c.w));
          out.assign(c);
          vD.assign(aA.y);
          const w0 = select(
            aA.y.lessThan(0.0),
            float(0.2).add(exp(aA.y.mul(1.15)).mul(0.8)),
            float(0.2).add(exp(aA.y.negate().mul(5.0)).mul(0.35)),
          );
          const pn = normalize(cross(uX.element(i).xyz, uY.element(i).xyz));
          const w = w0.mul(
            mix(
              exp(abs(aA.y).negate().mul(14.0)).mul(0.16),
              1.0,
              smoothstep(0.05, 0.42, abs(dot(pn, a)).div(max(length(a), 1e-4))),
            ),
          );
          vC.assign(
            uC
              .element(i)
              .rgb.mul(al)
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
            exp(e.negate().mul(4.5))
              .mul(float(1.0).sub(e))
              .mul(smoothstep(-0.25, 0.6, dot(vQ.div(max(r, 1e-3)), vS)))
              .mul(0.34),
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
