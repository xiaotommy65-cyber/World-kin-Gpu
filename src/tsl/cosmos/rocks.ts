/* ───────────── 碎石、彗星與小行星帶 ───────────── */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { aaaU } from '../../js/aaa';
import { makeNodeMat, modelWorldMatrix, positionLocal, refU, square } from '../helpers';
import { fbm, h33, vn } from '../lib/noise';
import { GLOW_OPTS } from './dirs';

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
  sign,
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
  clamp,
  mix,
  smoothstep,
  select,
  BRDF_EON,
  dFdx,
  dFdy,
  fwidth,
  attribute,
  instanceIndex,
  cameraPosition,
  cameraViewMatrix,
  cameraProjectionMatrix,
  varying,
} = TSL as any;

/** 4. 逆光碎石與薄霧（scree.frag） */
export function createScreeMat(U: Record<string, any>, isDust: boolean) {
  const uSun = refU(U.uSun, 'vec3');
  const uSunC = refU(U.uSunC, 'vec3');
  const uK = refU(U.uK, 'float');
  const uRise = refU(U.uRise, 'float');

  const h1s: any = Fn(([pIn]: any) => {
    const p = fract(pIn.mul(0.1031)).toVar();
    p.addAssign(dot(p, p.zyx.add(31.32)));
    return fract(p.x.add(p.y).mul(p.z));
  });

  const vns: any = Fn(([p]: any) => {
    const i = floor(p);
    const f0 = fract(p);
    const f = f0.mul(f0).mul(float(3.0).sub(f0.mul(2.0)));
    return mix(
      mix(
        mix(h1s(i), h1s(i.add(vec3(1, 0, 0))), f.x),
        mix(h1s(i.add(vec3(0, 1, 0))), h1s(i.add(vec3(1, 1, 0))), f.x),
        f.y,
      ),
      mix(
        mix(h1s(i.add(vec3(0, 0, 1))), h1s(i.add(vec3(1, 0, 1))), f.x),
        mix(h1s(i.add(vec3(0, 1, 1))), h1s(i.add(vec3(1, 1, 1))), f.x),
        f.y,
      ),
      f.z,
    );
  });

  const vP = varying(vec3(0.0), isDust ? 'vSdP' : 'vSrP');

  if (isDust) {
    const vert = Fn(() => {
      const w = modelWorldMatrix.mul(vec4(positionLocal, 1.0));
      vP.assign(w.xyz);
      return cameraProjectionMatrix.mul(cameraViewMatrix).mul(w);
    })();

    const frag = Fn(() => {
      const V = normalize(vP.sub(cameraPosition));
      const mu = max(dot(V, uSun), 0.0);
      const s = float(0.0).toVar();
      Loop(3, ({ i }: any) => {
        const p = cameraPosition.add(V.mul(float(0.38).add(float(i).mul(0.42))));
        const b = dot(p, uSun);
        const q = length(p.sub(uSun.mul(b)));
        const day = select(b.greaterThan(0.0), float(1.0), smoothstep(0.985, 1.06, q));
        const w = vns(p.mul(5.0).add(3.0));
        const n = vns(p.mul(vec3(7.0, 13.0, 7.0)).add(w.mul(2.5)))
          .mul(0.55)
          .add(vns(p.mul(23.0).add(w.mul(3.0))).mul(0.3))
          .add(vns(p.mul(61.0)).mul(0.15));
        s.addAssign(day.mul(smoothstep(0.42, 0.8, n)).mul(float(0.35).add(w)));
      });
      const ph = pow(mu, 18.0).mul(0.42).add(pow(mu, 70.0).mul(0.7));
      const edge = smoothstep(0.775, 0.93, mu);
      return vec4(
        uSunC
          .mul(vec3(1.0, 0.93, 0.84))
          .mul(s)
          .mul(ph)
          .mul(edge)
          .mul(uK)
          .mul(uRise)
          .mul(0.105),
        1.0,
      );
    })();

    return makeNodeMat({ vertexNode: vert, fragmentNode: frag, uniforms: U, defines: { DUST: 1 }, ...GLOW_OPTS });
  }

  const vO = varying(vec3(0.0), 'vSrO');
  const vS = varying(float(0.0), 'vSrS');

  const vert = Fn(() => {
    vO.assign(positionLocal);
    vS.assign(fract(float(instanceIndex).mul(0.618)));
    const w = modelWorldMatrix.mul(vec4(positionLocal, 1.0));
    vP.assign(w.xyz);
    return cameraProjectionMatrix.mul(cameraViewMatrix).mul(w);
  })();

  const frag = Fn(() => {
    const px = dFdx(vP);
    const py = dFdy(vP);
    const N0 = normalize(cross(px, py));
    const V = normalize(cameraPosition.sub(vP));
    const N1 = select(dot(N0, V).lessThan(0.0), N0.negate(), N0);
    const o = vO.mul(3.4).add(vS.mul(40.0));
    const n0 = vns(o).add(vns(o.mul(2.7)).mul(0.5));
    const lod = smoothstep(0.05, 0.0, length(fwidth(vO)));
    const g = cross(py, N1)
      .mul(dFdx(n0))
      .add(cross(N1, px).mul(dFdy(n0)));
    const det = dot(px, cross(py, N1));
    const N = normalize(
      abs(det)
        .mul(N1)
        .sub(
          sign(det)
            .mul(g)
            .mul(length(px))
            .div(max(length(dFdx(vO)), 1e-6))
            .mul(0.16)
            .mul(lod),
        ),
    );
    const b = dot(vP, uSun);
    const q = length(vP.sub(uSun.mul(b)));
    const day = select(b.greaterThan(0.0), float(1.0), smoothstep(0.985, 1.05, q));
    const mu = max(dot(V.negate(), uSun), 0.0);
    const d = length(cameraPosition.sub(vP));
    const al = vec3(0.12, 0.108, 0.098)
      .mul(float(0.6).add(vS.mul(0.4)))
      .mul(float(0.5).add(n0.mul(0.5)));
    const c0 = al
      .mul(uSunC)
      .mul(max(dot(N, uSun), 0.0))
      .mul(day)
      .mul(0.95);
    const T = uSun.sub(V.mul(dot(uSun, V)));
    const c1 = c0.add(
      uSunC
        .mul(square(max(float(1.0).sub(max(dot(N, V), 0.0)), 0.0)))
        .mul(smoothstep(0.15, 0.95, dot(N, normalize(T.add(1e-5)))))
        .mul(pow(mu, 4.0))
        .mul(day)
        .mul(1.1),
    );
    const c = mix(
      c1,
      uSunC.mul(pow(mu, 14.0).mul(0.07).add(0.002)).mul(uRise).mul(day),
      smoothstep(0.5, 2.0, d).mul(0.75),
    );
    return vec4(c, 1.0);
  })();

  return makeNodeMat({ vertexNode: vert, fragmentNode: frag, uniforms: U });
}

/** 5. 彗星（comet.vert + comet.frag） */
export function createCometMat(U: Record<string, any>) {
  const uP = refU(U.uP, 'vec3');
  const uD = refU(U.uD, 'vec3');
  const uB = refU(U.uB, 'vec3');
  const uL = refU(U.uL, 'vec4');
  const uUn = refU(U.uUn, 'float');
  const uPx = refU(U.uPx, 'float');
  const uRes = refU(U.uRes, 'vec2');
  const uIon = refU(U.uIon, 'vec3');
  const uDust = refU(U.uDust, 'vec3');
  const uTime = refU(U.uTime, 'float');
  const uK = refU(U.uK, 'float');
  const uSeed = refU(U.uSeed, 'float');

  const aA = attribute('aA', 'vec4');
  const vS = varying(vec3(0.0), 'vCmS');
  const vK = varying(float(0.0), 'vCmK');
  const vF = varying(float(0.0), 'vCmF');
  const vW = varying(float(1.0), 'vCmW');

  const czLoc = (pIn: any) => {
    const p = pIn.div(uUn);
    const d = max(length(p), 1e-4);
    return cameraPosition.add(p.mul(select(d.lessThan(100.0), d, float(200.0).sub(float(1e4).div(d))).div(d)));
  };

  const path = (u: any) =>
    select(
      aA.z.lessThan(1.5),
      uD.mul(uL.y).mul(u),
      uD
        .mul(uL.z)
        .mul(u)
        .mul(float(1.0).sub(u.mul(0.18)))
        .add(uB.mul(uL.z).mul(u).mul(u).mul(0.34)),
    );

  const vert = Fn(() => {
    vK.assign(aA.z);
    vW.assign(1.0);
    const d = length(uP);
    const projY = cameraProjectionMatrix.element(1).y;
    const pix = d.div(projY.mul(uRes.y).mul(0.5)).mul(uPx);
    const out = vec4(0.0, 0.0, 0.0, 1.0).toVar();

    If(aA.z.lessThan(0.5), () => {
      const z = uP.div(max(d, 1e-6));
      const x = normalize(cross(z, vec3(0.0, 1.0, 0.0)));
      const y = cross(x, z);
      const r = max(uL.x, pix.mul(7.0));
      vS.assign(vec3(aA.xy, uL.x.div(r)));
      vF.assign(smoothstep(0.3, 7.0, d.div(uL.x)).mul(0.94).add(0.06));
      out.assign(
        cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(czLoc(uP.add(x.mul(aA.x).add(y.mul(aA.y)).mul(r))), 1.0)),
      );
    }).Else(() => {
      const u = aA.x.mul(aA.x);
      const P = uP.add(path(u));
      const t = normalize(path(u.add(0.01)).sub(path(max(u.sub(0.01), 0.0))));
      const e0 = cross(t, normalize(P));
      const l = length(e0);
      const e = e0.div(max(l, 1e-4));
      const w0 = select(
        aA.z.lessThan(1.5),
        uL.x.mul(0.5).add(uL.y.mul(0.045).mul(pow(max(u, 1e-6), 0.8))),
        uL.x.mul(0.7).add(uL.z.mul(0.17).mul(pow(max(u, 1e-6), 0.75))),
      );
      const w = max(w0, length(P).div(projY.mul(uRes.y).mul(0.5)).mul(uPx).mul(1.4));
      vW.assign(w);
      vS.assign(vec3(u, aA.y.mul(w), l));
      vF.assign(
        smoothstep(0.0, 0.35, l)
          .mul(smoothstep(0.4, 3.0, length(P).div(w)))
          .mul(smoothstep(0.0, 2.5, length(P.sub(uP)).div(uL.x).add(d.div(uL.x).mul(0.02)))),
      );
      out.assign(cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(czLoc(P.add(e.mul(aA.y).mul(w))), 1.0)));
    });
    return out;
  })();

  const frag = Fn(() => {
    const v = vS.toVar();
    If(vK.greaterThan(0.5), () => {
      v.y.divAssign(vW);
    });
    const y = v.y.mul(v.y);
    const c = vec3(0.0).toVar();

    If(vK.lessThan(0.5), () => {
      const r = length(vS.xy);
      If(r.greaterThan(1.0), () => {
        Discard();
      });
      const s = r.div(max(vS.z, 1e-5));
      c.assign(
        uDust
          .mul(
            exp(r.mul(r).negate().mul(26.0))
              .mul(1.6)
              .mul(vS.z)
              .add(exp(r.negate().mul(5.0)).mul(0.55)),
          )
          .mul(float(1.0).sub(r))
          .add(
            uIon
              .mul(exp(r.negate().mul(3.2)))
              .mul(0.22)
              .mul(float(1.0).sub(r)),
          )
          .add(
            exp(
              r
                .mul(r)
                .negate()
                .mul(select(s.greaterThan(r), float(42.0), float(90.0))),
            ).mul(vec3(0.9)),
          ),
      );
    })
      .ElseIf(vK.lessThan(1.5), () => {
        const n = fbm(vec3(v.y.mul(5.0).add(uSeed), v.x.mul(5.0).sub(uTime.mul(0.05)), uSeed), int(4));
        const k = fbm(vec3(v.y.mul(17.0), v.x.mul(2.2).sub(uTime.mul(0.03)), uSeed.add(9.0)), int(3));
        c.assign(
          uIon
            .mul(
              exp(y.negate().mul(30.0))
                .mul(0.5)
                .add(
                  exp(y.negate().mul(4.0))
                    .mul(0.55)
                    .mul(smoothstep(0.3, 0.72, n.mul(0.5).add(k.mul(0.5))))
                    .mul(1.9),
                ),
            )
            .mul(pow(max(float(1.0).sub(vS.x), 0.0), 1.5))
            .mul(float(1.0).sub(y))
            .mul(0.62),
        );
      })
      .Else(() => {
        const k = vn(vec3(v.y.mul(9.0).add(v.x.mul(4.0)), v.x.mul(3.0), uSeed));
        const n = fbm(vec3(v.y.mul(2.0).add(uSeed), v.x.mul(4.0).sub(uTime.mul(0.01)), 2.0), int(3));
        c.assign(
          uDust
            .mul(exp(y.negate().mul(3.2)))
            .mul(float(1.0).sub(y))
            .mul(pow(max(float(1.0).sub(vS.x), 0.0), 1.9))
            .mul(
              float(0.3)
                .add(n.mul(0.34))
                .add(k.mul(0.22).mul(smoothstep(0.1, 0.6, vS.x))),
            ),
        );
      });
    return vec4(c.mul(vF).mul(uK), 1.0);
  })();

  return makeNodeMat({ vertexNode: vert, fragmentNode: frag, uniforms: U, ...GLOW_OPTS, side: THREE.DoubleSide });
}

/** 6. 小行星帶實體石頭（belt.ts ROCKF，也給彗核共用） */
export function createBeltRockMat(U: Record<string, any>) {
  const uSunW = refU(U.uSunW, 'vec3');
  const uSunC = refU(U.uSunC, 'vec3');
  const uAAA = refU(aaaU.uAAA, 'float');

  const aS = attribute('aS', 'float');
  const vO = varying(vec3(0.0), 'vBrO');
  const vW = varying(vec3(0.0), 'vBrW');
  const vS = varying(float(0.0), 'vBrS');
  const vE = varying(float(0.0), 'vBrE');

  const vert = Fn(() => {
    const o = vec3(aS.mul(61.0), aS.mul(17.0), aS.mul(37.0));
    const r = min(
      1.0,
      float(0.64)
        .add(fbm(positionLocal.mul(1.05).add(o), int(3)).mul(0.6))
        .sub(smoothstep(0.62, 0.8, vn(positionLocal.mul(1.7).sub(o))).mul(0.12)),
    );
    const p = positionLocal.mul(r);
    vO.assign(p);
    vS.assign(aS);
    vE.assign(length(mat3(modelWorldMatrix).mul(vec3(1.0, 0.0, 0.0))));
    const w = modelWorldMatrix.mul(vec4(p, 1.0));
    vW.assign(w.xyz);
    return cameraProjectionMatrix.mul(cameraViewMatrix).mul(w);
  })();

  const pit: any = Fn(([p, sVal]: any) => {
    const i = floor(p);
    const f = p.sub(i);
    const h = float(0.0).toVar();
    Loop({ start: 0, end: 2, type: 'int', name: 'a' }, ({ a }: any) => {
      Loop({ start: 0, end: 2, type: 'int', name: 'b' }, ({ b }: any) => {
        Loop({ start: 0, end: 2, type: 'int', name: 'c' }, ({ c }: any) => {
          const g = vec3(float(a), float(b), float(c));
          const k = h33(i.add(g).add(sVal));
          const R = float(0.2).add(k.y.mul(k.y).mul(0.42));
          const d = length(g.add(k.sub(0.5).mul(0.5)).sub(f)).div(R);
          h.addAssign(
            select(
              d.lessThan(1.0),
              d
                .mul(d)
                .sub(1.0)
                .mul(R)
                .mul(0.8)
                .add(R.mul(0.22).mul(smoothstep(0.6, 1.0, d))),
              R.mul(0.22).mul(exp(float(1.0).sub(d).mul(5.0))),
            ),
          );
        });
      });
    });
    return h;
  });

  const hgt: any = Fn(([o, sVal]: any) => {
    const q = o.add(sVal.mul(7.0));
    return pit(q.mul(1.7), sVal)
      .mul(0.34)
      .add(pit(q.mul(4.3), sVal).mul(0.13))
      .add(fbm(q.mul(2.1), int(4)).sub(0.5).mul(0.22))
      .add(
        vn(q.mul(19.0))
          .mul(0.6)
          .add(vn(q.mul(47.0)).mul(0.4))
          .sub(0.5)
          .mul(0.032),
      );
  });

  const frag = Fn(() => {
    const fx = dFdx(vW);
    const fy = dFdy(vW);
    const n0 = normalize(cross(fx, fy));
    const v = normalize(cameraPosition.sub(vW));
    const n1 = select(dot(n0, v).lessThan(0.0), n0.negate(), n0);
    const gl = dot(n1, uSunW);
    const q = vO.add(vS.mul(7.0));
    const a = fbm(q.mul(2.1), int(4));
    const b = vn(q.mul(19.0))
      .mul(0.6)
      .add(vn(q.mul(47.0)).mul(0.4));
    const h = hgt(vO, vS);
    const r1 = cross(fy, n1);
    const r2 = cross(n1, fx);
    const det = dot(fx, r1);
    const gr0 = sign(det).mul(
      hgt(vO.add(dFdx(vO)), vS)
        .sub(h)
        .mul(r1)
        .add(
          hgt(vO.add(dFdy(vO)), vS)
            .sub(h)
            .mul(r2),
        ),
    );
    const ln = length(gr0);
    const lim = abs(det).mul(1.6);
    const gr = select(ln.greaterThan(lim), gr0.mul(lim.div(max(ln, 1e-6))), gr0);
    const n = normalize(abs(det).mul(n1).sub(gr.mul(vE)));
    const c0 = select(
      vS.lessThan(0.5),
      mix(vec3(0.075, 0.07, 0.066), vec3(0.16, 0.145, 0.13), a),
      select(
        vS.lessThan(0.86),
        mix(vec3(0.15, 0.085, 0.055), vec3(0.27, 0.18, 0.125), a),
        mix(vec3(0.17, 0.185, 0.2), vec3(0.33, 0.36, 0.385), smoothstep(0.35, 0.7, a)),
      ),
    );
    const c = c0.mul(float(0.62).add(b.mul(0.75))).mul(float(1.0).add(clamp(h.mul(1.5), -0.45, 0.5)));
    const nd = max(dot(n, uSunW), 0.0).mul(smoothstep(-0.12, 0.38, gl));
    const sp = pow(max(dot(normalize(uSunW.add(v)), n), 0.0), 24.0).mul(
      select(vS.lessThan(0.5), float(0.05), select(vS.lessThan(0.86), float(0.1), float(0.26))),
    );
    // Phase 2E #1：小行星帶岩石採用 EON 能量守恆粉塵粗糙漫反射（鉗制防掠射奇異值）
    const eonRaw = BRDF_EON({
      lightDirection: uSunW,
      diffuseColor: clamp(c, vec3(0.0), vec3(1.0)),
      roughness: float(0.92),
      normalView: n,
      viewDirection: v,
    }).mul(3.14159265);
    const cSun = mix(c, min(eonRaw, c.mul(1.28)), uAAA.mul(smoothstep(0.02, 0.22, nd)));
    const l = cSun
      .mul(uSunC.mul(nd).mul(2.15))
      .add(
        c.mul(
          vec3(0.026, 0.03, 0.04)
            .mul(float(1.4).add(n.y))
            .add(uSunC.mul(0.03).mul(max(dot(n, v), 0.0))),
        ),
      )
      .add(uSunC.mul(sp).mul(nd));
    return vec4(l, 1.0);
  })();

  return makeNodeMat({ vertexNode: vert, fragmentNode: frag, uniforms: U });
}

/** 7. 小行星帶遠景光點帶（belt.ts far） */
export function createBeltFarMat(U: Record<string, any>) {
  const uEye = refU(U.uEye, 'vec3');
  const uUn = refU(U.uUn, 'float');
  const uB = refU(U.uB, 'vec4');
  const uRes = refU(U.uRes, 'vec2');
  const uPx = refU(U.uPx, 'float');
  const uK = refU(U.uK, 'float');
  const uTime = refU(U.uTime, 'float');
  const uC = refU(U.uC, 'vec3');

  const aA = attribute('aA', 'vec4');
  const vQ = varying(vec2(0.0), 'vBfQ');
  const vC = varying(vec3(0.0), 'vBfC');

  const cz = (pIn: any) => {
    const p = pIn.sub(uEye).div(uUn);
    const d = max(length(p), 1e-4);
    return cameraPosition.add(p.mul(select(d.lessThan(100.0), d, float(200.0).sub(float(1e4).div(d))).div(d)));
  };

  const vert = Fn(() => {
    vQ.assign(positionLocal.xy);
    vC.assign(vec3(0.0));
    const a = aA.x.add(uB.w);
    const R = uB.x.mul(float(1.0).add(aA.y.mul(uB.y)));
    const P = vec3(cos(a).mul(R), aA.z.mul(uB.z), sin(a).negate().mul(R));
    const e = P.sub(uEye);
    const d = length(e);
    const aw2 = aA.w.mul(aA.w);
    const big = aw2.mul(aw2);
    const s = float(0.95).add(big.mul(1.5)).mul(uPx);
    const c = cameraProjectionMatrix
      .mul(cameraViewMatrix)
      .mul(vec4(cz(P), 1.0))
      .toVar();
    const out = vec4(2.0, 2.0, 2.0, 1.0).toVar();
    If(c.w.greaterThanEqual(0.05), () => {
      c.xy.addAssign(positionLocal.xy.mul(s).div(uRes).mul(c.w));
      out.assign(c);
      const ph = float(0.45).add(max(dot(normalize(P), e.div(max(d, 1e-5))), 0.0).mul(0.55));
      const tw = float(0.75).add(sin(uTime.mul(float(0.5).add(aA.w.mul(2.0))).add(aA.x.mul(40.0))).mul(0.25));
      vC.assign(
        uC
          .mul(vec3(0.95, 0.86, 0.74))
          .mul(ph)
          .mul(tw)
          .mul(float(0.34).add(big.mul(1.7)))
          .mul(uK)
          .mul(smoothstep(30.0, 400.0, d))
          .mul(clamp(uB.x.mul(0.35).div(max(d, 1e-5)), 0.42, 1.0)),
      );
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
