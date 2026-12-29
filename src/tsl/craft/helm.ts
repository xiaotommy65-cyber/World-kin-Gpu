/* ───────────── 機甲頭盔內部顯示（M3 TSL 轉譯：helm.vert + helm.frag） ───────────── */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { makeNodeMat, refArr, refU } from '../helpers';

const {
  Fn,
  If,
  Discard,
  float,
  int,
  vec2,
  vec3,
  vec4,
  floor,
  fract,
  mod,
  abs,
  sqrt,
  exp,
  sin,
  cos,
  asin,
  atan,
  length,
  min,
  max,
  clamp,
  mix,
  step,
  smoothstep,
  select,
  attribute,
  positionLocal,
  screenCoordinate,
  fwidth,
  varying,
} = TSL as any;

const TAU = 6.2831853;

const helmHash: any = /*@__PURE__*/ Fn(([x]: any) => fract(sin(x.mul(91.7).add(3.1)).mul(4375.85))).setLayout({
  name: 'wk_helmHash',
  type: 'float',
  inputs: [{ name: 'x', type: 'float' }],
});

export function createHelmMat(U: Record<string, any>) {
  const aB = attribute('aB', 'vec4');
  const aK = attribute('aK', 'vec4');
  const aP = attribute('aP', 'vec4');
  const aE = attribute('aE', 'vec4');

  const uG = refArr(U.uG, 'vec4');
  const uR = refArr(U.uR, 'vec4');
  const uH = refArr(U.uH, 'float');
  const uV = refArr(U.uV, 'float');
  const uJ = refU(U.uJ, 'float');
  const uTime = refU(U.uTime, 'float');
  const uS = refU(U.uS, 'vec2');
  const uMid = refU(U.uMid, 'vec2');
  const uDp = refU(U.uDp, 'float');
  const uVP = refU(U.uVP, 'mat4');
  const uM = refArr(U.uM, 'mat3');

  const vP = varying(vec2(0.0), 'vP');
  const vK = varying(vec4(0.0), 'vK');
  const vA = varying(vec4(0.0), 'vA');
  const vE = varying(vec4(0.0), 'vE');
  const vO = varying(float(0.0), 'vO');
  const vF = varying(float(0.0), 'vF');
  const vT = varying(float(0.0), 'vT');
  const vB = varying(float(0.0), 'vB');
  const vS = varying(float(0.0), 'vS');
  const vH = varying(float(0.0), 'vH');

  const vert = Fn(() => {
    const g = int(aK.w.add(0.5));
    const G = uG.element(g);
    const R = uR.element(g);
    vK.assign(aK);
    vA.assign(aP);
    vE.assign(aE);
    const vf = select(aK.z.lessThan(-0.5), float(1.0), uV.element(int(max(aK.z, 0.0).add(0.5))));
    const vt = select(aE.z.lessThan(-0.5), float(0.0), uV.element(int(max(aE.z, 0.0).add(0.5))));
    const vb = clamp(R.w.mul(1.6).sub(aE.w).div(0.6), 0.0, 1.0);
    vF.assign(vf);
    vT.assign(vt);
    vO.assign(G.w);
    vS.assign(G.z);
    vH.assign(uH.element(g));
    vB.assign(vb);
    const vp = aB.xy.add(positionLocal.xy.mul(aB.zw)).toVar();
    vP.assign(vp);

    const clipOut = vec4(2.0, 2.0, 2.0, 1.0).toVar();
    const skip = G.w.lessThan(0.004)
      .or(vb.lessThanEqual(0.0))
      .or(aK.x.greaterThan(4.5).and(aK.x.lessThan(5.5)).and(vf.lessThanEqual(0.0).or(vf.greaterThanEqual(1.0))));

    If(skip.not(), () => {
      If(aK.x.greaterThan(6.5), () => {
        const a = aB.x;
        const s = positionLocal.y.mul(aB.w);
        vP.assign(vec2(a, s));
        const dir = uM.element(int(max(aE.x, 0.0).add(0.5))).mul(vec3(cos(a).mul(cos(s)), sin(s), sin(a).mul(cos(s))));
        const pr = uVP.mul(vec4(dir, 1.0));
        clipOut.assign(vec4(pr.x, pr.y, 0.0, pr.w));
      }).Else(() => {
        const q = vec3(vp.mul(G.z).add(positionLocal.xy.mul(8.0)), 0.0).toVar();
        vP.assign(q.xy.div(G.z));
        // 繞 Z：GLSL mat2(c, s, -s, c) * q.xy = vec2(c*x - s*y, s*x + c*y)
        const cz = cos(R.z);
        const sz = sin(R.z);
        q.assign(vec3(q.x.mul(cz).sub(q.y.mul(sz)), q.x.mul(sz).add(q.y.mul(cz)), q.z));
        const cy = cos(R.y);
        const sy = sin(R.y);
        q.assign(vec3(q.x.mul(cy), q.y, q.x.mul(sy)));
        const cx = cos(R.x);
        const sx = sin(R.x);
        q.assign(vec3(q.x, q.y.mul(cx).sub(q.z.mul(sx)), q.y.mul(sx).add(q.z.mul(cx))));
        const w = float(1.0).sub(q.z.div(900.0));
        const p = G.xy.add(q.xy.div(w)).toVar();
        p.x.addAssign(
          uJ
            .mul(26.0)
            .mul(fract(sin(floor(p.y.div(17.0)).mul(12.9).add(floor(uTime.mul(24.0)).mul(7.1))).mul(437.5)).sub(0.5)),
        );
        const n = vec2(p.x.div(uS.x).mul(2.0).sub(1.0), float(1.0).sub(p.y.div(uS.y).mul(2.0)));
        clipOut.assign(vec4(n.mul(w), 0.0, w));
      });
    });

    return clipOut;
  });

  const frag = Fn(() => {
    const t = floor(vK.x.add(0.5));
    const AA = float(0.75).div(uDp);
    const p = vP.mul(vS);
    const q = length(p);
    const a = atan(p.y, p.x);

    // 預先於 uniform control flow 計算 t==5 與 t==7 所需的 fwidth
    const r5 = q.div(max(vS, 1e-5));
    const n5 = vec3(p.div(max(vS, 1e-5)), sqrt(max(float(1.0).sub(r5.mul(r5)), 0.0)));
    const c5 = cos(uTime.mul(0.35));
    const s5 = sin(uTime.mul(0.35));
    const g5 = vec2(
      atan(n5.x.mul(c5).add(n5.z.mul(s5)), n5.z.mul(c5).sub(n5.x.mul(s5))),
      asin(clamp(n5.y.mul(0.95).add(n5.z.mul(0.3)), -1.0, 1.0)),
    ).mul(TAU * 0.9549);
    const w5 = max(fwidth(g5), vec2(1e-4));

    const A7 = vP.x.mul(57.29578);
    const S7 = vP.y;
    const f7 = max(fwidth(S7).mul(uDp), 1e-6);
    const fx7 = max(fwidth(A7), 1e-5).mul(uDp);

    const out = vec4(0.0).toVar();
    const done = float(0.0).toVar();
    const d = float(1e3).toVar();
    const b = float(1.0).toVar();

    If(t.equal(6.0), () => {
      const r = abs(p.y).div(uS.y);
      const R = vF
        .mul(vF)
        .mul(1.02)
        .sub(helmHash(floor(p.x.div(5.0))).mul(0.05).mul(float(1.0).sub(vF)))
        .sub(0.004);
      If(r.lessThan(R), () => {
        Discard();
      });
      const e = exp(r.sub(R).mul(-70.0)).mul(0.5).add(exp(r.sub(R).mul(uS.y).mul(-0.5)).mul(1.3)).mul(step(0.01, vF));
      out.assign(vec4(vec3(0.62, 0.84, 1.0).mul(e).add(vec3(0.003, 0.008, 0.016).mul(float(0.7).add(sin(p.y.mul(2.2)).mul(0.3)))), 1.0));
      done.assign(1.0);
    })
      .ElseIf(t.equal(0.0), () => {
        const A = mod(a.sub(vA.z), TAU);
        const w = vA.w.mul(vB);
        const D = select(A.greaterThan(w), min(A.sub(w), float(TAU).sub(A)), float(0.0));
        const r = abs(q.sub(vA.x.mul(vS))).sub(vA.y.mul(0.5));
        d.assign(length(max(vec2(r, D.mul(q)), vec2(0.0))).add(min(r, 0.0)));
        const u = select(vE.y.lessThan(0.0), float(1.0).sub(clamp(A.div(vA.w), 0.0, 1.0)), clamp(A.div(vA.w), 0.0, 1.0));
        b.assign(select(u.lessThan(vF), float(1.0), float(0.2)));
      })
      .ElseIf(t.equal(1.0), () => {
        const c = float(TAU).div(vE.x);
        const A = mod(a.sub(vA.z), TAU);
        const w = vA.w.mul(vB);
        const z = a.sub(vT);
        const i = floor(z.div(c));
        const L = vA.y.toVar();
        const h = vE.y.mul(c).mul(0.5).toVar();
        If(vE.y.equal(0.0), () => {
          h.assign(float(0.55).div(q));
          If(mod(i, 5.0).lessThan(0.5), () => {
            L.mulAssign(1.9);
          });
        });
        const n = fract(vK.y).mul(100.0);
        If(abs(floor(A.div(vA.w).mul(floor(n.add(0.5)))).sub(floor(vK.y))).greaterThan(0.5), () => {
          Discard();
        });
        const r = q.sub(vA.x.mul(vS));
        d.assign(max(max(r.negate(), r.sub(L)), abs(mod(z, c).sub(c.mul(0.5))).sub(h).mul(q)));
        const f = select(w.greaterThan(6.2), float(1.0), smoothstep(0.0, 0.1, A).mul(smoothstep(w, w.sub(0.1), A)));
        b.assign(f.mul(select(A.div(vA.w).lessThan(vF), float(1.0), float(0.22))));
      })
      .ElseIf(t.equal(2.0), () => {
        const h = vec2(vA.x.mul(vB), vA.y);
        const e = abs(p.sub(vA.zw).add(vec2(vA.x.sub(h.x), 0.0))).sub(h);
        d.assign(length(max(e, vec2(0.0))).add(min(max(e.x, e.y), 0.0)));
        b.assign(select(p.x.sub(vA.z).add(vA.x).div(vA.x.mul(2.0)).lessThan(vF), float(1.0), float(0.2)));
      })
      .ElseIf(t.equal(4.0), () => {
        const s = vA.z;
        const y = p.y.add(vT.mul(s));
        const i = floor(y.div(s).add(0.5));
        const L = select(mod(i, 5.0).lessThan(0.5), float(2.0), float(1.0));
        const x = select(vA.w.greaterThan(0.0), p.x.add(vA.x), vA.x.sub(p.x));
        d.assign(max(abs(y.sub(i.mul(s))).sub(0.55), max(x.negate(), x.sub(L.mul(vA.x)))));
        const z = abs(p.y).div(vA.y.mul(max(vB, 0.01)));
        b.assign(smoothstep(1.0, 0.55, z).mul(select(L.greaterThan(1.5), float(0.95), float(0.55))));
      })
      .ElseIf(t.equal(5.0), () => {
        If(r5.greaterThan(1.0), () => {
          Discard();
        });
        const y = vF.mul(2.5).sub(1.25);
        const e5 = abs(fract(g5.sub(0.5)).sub(0.5)).div(w5);
        const d5 = select(w5.x.greaterThan(1.0), e5.y.div(uDp).sub(0.3), min(e5.x, e5.y).div(uDp).sub(0.3));
        const k5 = y.sub(n5.y);
        const b5 = select(k5.greaterThan(0.0), exp(k5.mul(-3.2)), float(0.0)).mul(smoothstep(0.0, 0.12, n5.z)).mul(0.75);
        const l5 = exp(abs(k5).mul(-70.0));
        const col5 = vec3(0.62, 0.86, 1.0)
          .mul(l5)
          .mul(0.8)
          .add(vec3(0.1, 0.36, 0.8).mul(select(k5.greaterThan(0.0), exp(k5.mul(-7.0)), float(0.0))).mul(0.16))
          .add(vec3(0.55, 0.82, 1.0).mul(float(1.0).sub(smoothstep(AA.negate(), AA, d5))).mul(b5));
        out.assign(vec4(col5.mul(vO), 0.0));
        done.assign(1.0);
      })
      .ElseIf(t.equal(7.0), () => {
        const y = S7.div(f7);
        const i = floor(A7.add(0.5));
        const L = select(mod(i, 10.0).lessThan(0.5), float(15.0), select(mod(i, 5.0).lessThan(0.5), float(9.0), float(4.5)));
        d.assign(min(abs(y).sub(0.4), max(max(y.negate(), y.sub(L)), abs(A7.sub(i)).div(fx7).sub(0.45))));
        // screenCoordinate 在 WebGPU 與 WebGL2 均為頂部向下（與 uMid 同方向，無須翻轉 Y）
        const m = screenCoordinate.div(uDp).sub(uMid);
        b.assign(smoothstep(0.12, 0.52, length(m).div(min(uS.x, uS.y))));
        If(b.lessThan(0.01), () => {
          Discard();
        });
      });

    If(done.lessThan(0.5), () => {
      const c = float(1.0).sub(smoothstep(AA.negate(), AA, d));
      const D = max(d, 0.0);
      const z = select(t.equal(1.0), float(0.45), float(1.0));
      const g = exp(D.negate().div(3.2)).mul(0.42).mul(z);
      const s = exp(D.negate().div(3.0)).mul(0.42).mul(z);
      If(vB.lessThan(1.0), () => {
        b.mulAssign(float(0.55).add(step(0.4, fract(vB.mul(5.0))).mul(0.45)));
      });
      const k = floor(fract(vK.x.add(0.05)).mul(10.0));
      const W0 = select(
        k.lessThan(0.5),
        vec3(1.0, 0.975, 0.93),
        select(
          k.lessThan(1.5),
          vec3(0.42, 0.76, 1.0),
          select(k.lessThan(2.5), vec3(1.0, 0.74, 0.38), select(k.lessThan(3.5), vec3(0.8, 0.74, 0.64), vec3(1.0, 0.5, 0.22))),
        ),
      );
      const H0 = select(
        k.lessThan(0.5),
        vec3(0.2, 0.21, 0.22),
        select(
          k.lessThan(1.5),
          vec3(0.03, 0.32, 0.82),
          select(k.lessThan(2.5), vec3(0.52, 0.24, 0.04), select(k.lessThan(3.5), vec3(0.13, 0.12, 0.1), vec3(0.95, 0.22, 0.03))),
        ),
      );
      const W = mix(W0, vec3(1.0, 0.54, 0.36), vH);
      const H = mix(H0, vec3(1.0, 0.2, 0.05), vH);
      out.assign(
        vec4(W.mul(c).add(H.mul(g)).mul(b), max(c.mul(0.85).mul(b), s.mul(float(0.3).add(b.mul(0.7))).mul(step(0.02, b)))).mul(vO),
      );
    });

    return out;
  });

  return makeNodeMat({
    vertexNode: vert(),
    fragmentNode: frag(),
    uniforms: U,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
}
