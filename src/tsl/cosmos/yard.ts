/* ───────────── 軌道浮塢與撤離船 ───────────── */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { makeNodeMat, modelWorldMatrix, normalLocal, positionLocal, refU } from '../helpers';
import { vn } from '../lib/noise';

const {
  Fn,
  If,
  Discard,
  float,
  vec2,
  vec3,
  vec4,
  mat3,
  floor,
  ceil,
  fract,
  abs,
  sqrt,
  pow,
  exp,
  exp2,
  log2,
  sin,
  cos,
  dot,
  length,
  normalize,
  min,
  max,
  clamp,
  mix,
  step,
  smoothstep,
  select,
  fwidth,
  attribute,
  cameraPosition,
  cameraViewMatrix,
  cameraProjectionMatrix,
  modelViewMatrix,
  varying,
} = TSL as any;

/** 3. 軌道浮塢（yard.frag） */
export function createYardMat(U: Record<string, any>) {
  const uSun = refU(U.uSun, 'vec3');
  const uSunC = refU(U.uSunC, 'vec3');
  const uAirC = refU(U.uAirC, 'vec3');
  const uLit = refU(U.uLit, 'float');
  const uK = refU(U.uK, 'float');
  const uTime = refU(U.uTime, 'float');

  const aW = attribute('aW', 'vec4');
  const vW = varying(vec4(0.0), 'vYdW');
  const vN = varying(vec3(0.0), 'vYdN');
  const vP = varying(vec3(0.0), 'vYdP');
  const vO = varying(vec3(0.0), 'vYdO');

  const vert = Fn(() => {
    vW.assign(aW);
    vO.assign(positionLocal);
    vN.assign(normalize(mat3(modelWorldMatrix).mul(normalLocal)));
    const w = modelWorldMatrix.mul(vec4(positionLocal, 1.0));
    vP.assign(w.xyz);
    return cameraProjectionMatrix.mul(cameraViewMatrix).mul(w);
  })();

  const h1 = (p: any) => fract(sin(dot(p, vec3(127.1, 311.7, 74.7))).mul(43758.5453));

  const frag = Fn(() => {
    // 預先於統一控制流計算 fwidth（WGSL 規範）
    const wFw = fwidth(vW.xy.mul(vec2(150.0, 105.0)));

    const N = normalize(vN);
    const V = normalize(cameraPosition.sub(vP));
    const Uv = normalize(vP);
    const b = dot(vP, uSun);
    const q = length(vP.sub(uSun.mul(b)));
    const day = select(b.greaterThan(0.0), float(1.0), smoothstep(0.992, 1.018, q));
    const nd = max(dot(N, uSun), 0.0);
    const plate = float(0.55).add(h1(vec3(floor(vW.xy.mul(34.0)), vW.w)).mul(0.45));
    const al = vec3(0.085, 0.083, 0.082).mul(plate);
    const c = al.mul(uSunC).mul(nd).mul(day).mul(2.4).toVar();
    const rim = pow(max(float(1.0).sub(max(dot(N, V), 0.0)), 0.0), 3.0).mul(pow(max(dot(V.negate(), uSun), 0.0), 3.0));
    c.addAssign(uSunC.mul(rim).mul(day).mul(0.9));
    c.addAssign(
      al
        .mul(uAirC)
        .mul(float(0.1).add(max(dot(N, Uv.negate()), 0.0).mul(0.3)))
        .mul(float(0.25).add(day.mul(0.75))),
    );

    If(vW.z.greaterThan(0.5), () => {
      const z = exp2(ceil(log2(max(max(wFw.x, wFw.y).mul(3.2), 1.0))));
      const g = vW.xy.mul(vec2(150.0, 105.0)).div(z);
      const i = floor(g);
      const f = abs(fract(g).sub(0.5));
      const wz = wFw.div(z);
      const r = h1(vec3(i, vW.w.add(z)));
      const win = smoothstep(0.36, float(0.36).sub(wz.x).sub(0.02), f.x)
        .mul(smoothstep(0.27, float(0.27).sub(wz.y).sub(0.02), f.y))
        .mul(step(0.66, r));
      const tint = mix(vec3(1.0, 0.7, 0.4), vec3(0.72, 0.88, 1.0), step(0.93, r));
      c.addAssign(
        tint
          .mul(win)
          .mul(uLit)
          .mul(float(0.25).add(fract(r.mul(37.0)).mul(1.6))),
      );
    });

    const k = length(vO.sub(vec3(-1.36, 0.79, 0.0)));
    c.addAssign(
      vec3(3.0, 0.25, 0.12)
        .mul(smoothstep(0.03, 0.0, k))
        .mul(float(0.25).add(step(0.5, fract(uTime.mul(0.6))).mul(0.75))),
    );
    return vec4(c.mul(uK), 1.0);
  })();

  return makeNodeMat({ vertexNode: vert, fragmentNode: frag, uniforms: U });
}

/** 8. 地表航班與撤離船（exodus.vert + exodus.frag） */
export function createExodusMat(U: Record<string, any>) {
  const uT = refU(U.uT, 'float');
  const uRes = refU(U.uRes, 'vec2');
  const uSun = refU(U.uSun, 'vec3');
  const uSunC = refU(U.uSunC, 'vec3');

  const aN = attribute('aN', 'vec4');
  const aT = attribute('aT', 'vec4');
  const aK = attribute('aK', 'vec4');

  const vQ = varying(vec2(0.0), 'vExQ');
  const vK = varying(vec4(0.0), 'vExK');
  const vH = varying(float(0.0), 'vExH');
  const vA = varying(float(0.0), 'vExA');

  const at = (s: any) => {
    const isEv = aK.w.lessThan(0.5);
    const a = select(isEv, aK.x.mul(s).mul(s), aK.x.mul(s));
    const h = select(
      isEv,
      aK.y.mul(pow(max(s, 0.0), 1.6)).add(float(3.2).mul(pow(max(s.sub(0.52), 0.0), 2.2))),
      aK.y.mul(4.0).mul(s).mul(float(1.0).sub(s)),
    );
    return aN.xyz
      .mul(cos(a))
      .add(aT.xyz.mul(sin(a)))
      .mul(float(1.0012).add(h));
  };

  const vert = Fn(() => {
    const out = vec4(2.0, 2.0, 2.0, 1.0).toVar();
    const life = aT.w;
    const age = uT.sub(aN.w);
    const ev = float(1.0).sub(aK.w);
    const W = mix(3.2, life.mul(0.42), ev);
    const x = positionLocal.x;
    vQ.assign(positionLocal.xy);
    vA.assign(0.0);
    vH.assign(0.0);
    vK.assign(vec4(0.0));

    If(age.greaterThanEqual(0.0).and(age.lessThanEqual(life.add(W))), () => {
      const isHead = positionLocal.z.greaterThan(0.5);
      const e = select(isHead, age, age.sub(x.mul(x).mul(W)));
      const s = clamp(e.div(max(life, 1e-5)), 0.0, 1.0);
      const p = at(s);
      const v = modelViewMatrix.mul(vec4(p, 1.0)).xyz.toVar();
      If(v.z.lessThanEqual(-0.012), () => {
        const r = length(p);
        const big = float(0.75).add(float(1.5).mul(aK.z).mul(aK.z).mul(aK.z));
        const projY = cameraProjectionMatrix.element(1).y;
        const px = float(2.0).mul(v.z.negate()).div(projY.mul(uRes.y)).toVar();
        const day = dot(p.div(max(r, 1e-5)), uSun);
        const lit = smoothstep(-0.1, 0.06, day.add(sqrt(max(float(1.0).sub(float(1.0).div(r.mul(r))), 0.0))));
        vH.assign(r.sub(1.0));
        vK.assign(vec4(lit, aK.z, positionLocal.z, ev));
        const vaBase = smoothstep(0.0, 0.25, age).mul(select(age.greaterThan(life), float(0.0), float(1.0)));
        If(isHead, () => {
          const w0 = max(
            float(0.0011)
              .mul(big)
              .mul(mix(0.6, 1.0, ev)),
            px.mul(select(ev.greaterThan(0.5), float(1.25).add(big.mul(0.75)), float(1.5))),
          );
          const w = min(w0, px.mul(22.0));
          v.xy.addAssign(
            vec2(x, positionLocal.y)
              .mul(w)
              .mul(select(ev.greaterThan(0.5), float(2.1), float(1.6))),
          );
          vA.assign(vaBase.mul(float(1.0).sub(smoothstep(0.86, 1.0, s))));
        }).Else(() => {
          const q = modelViewMatrix.mul(
            vec4(at(clamp(e.add(life.mul(0.06 / 8.0)).div(max(life, 1e-5)), 0.0, 1.02)), 1.0),
          ).xyz;
          const t0 = q.xy.div(q.z.negate()).sub(v.xy.div(v.z.negate()));
          const l = length(t0);
          const t = select(l.greaterThan(1e-6), t0.div(max(l, 1e-6)), vec2(0.0, 1.0));
          const w0 = select(
            ev.greaterThan(0.5),
            big.mul(float(0.001).add(x.mul(float(0.0055).add(r.sub(1.0).mul(0.05))))),
            float(0.0006).add(x.mul(0.0012)),
          );
          const f = px.mul(select(ev.greaterThan(0.5), float(0.62).add(big.mul(0.32)), float(0.62)));
          vA.assign(
            float(1.0)
              .sub(smoothstep(life.mul(0.92), life.add(W), age))
              .mul(min(1.0, w0.div(max(f, 1e-6))))
              .mul(select(e.lessThan(0.0), float(0.0), float(1.0))),
          );
          const w = min(max(w0, f), px.mul(70.0));
          v.xy.addAssign(vec2(t.y.negate(), t.x).mul(positionLocal.y).mul(w));
        });
        out.assign(cameraProjectionMatrix.mul(vec4(v, 1.0)));
      });
    });
    return out;
  })();

  const frag = Fn(() => {
    const K = clamp(vK, 0.0, 1.0);
    const A = clamp(vA, 0.0, 1.0);
    const H = clamp(vH, 0.0, 9.0);
    If(A.lessThanEqual(0.0), () => {
      Discard();
    });
    const ev = K.w;
    const out = vec4(0.0).toVar();
    If(K.z.greaterThan(0.5), () => {
      const d = length(vQ);
      const c = exp(d.mul(d).negate().mul(13.0))
        .add(exp(d.mul(d).negate().mul(3.0)).mul(0.1))
        .mul(float(1.0).sub(smoothstep(0.75, 1.0, d)));
      const k = mix(
        vec3(2.3, 2.0, 1.5),
        vec3(3.3, 2.3, 1.35).mul(float(0.85).add(sin(uT.mul(31.0).add(K.y.mul(90.0))).mul(0.15))),
        ev,
      );
      out.assign(vec4(k.mul(c).mul(A), 0.0));
    }).Else(() => {
      const x = clamp(vQ.x, 0.0, 1.0);
      const y = clamp(vQ.y, -1.0, 1.0);
      const n = select(
        ev.greaterThan(0.5),
        vn(vec3(x.mul(x).mul(26.0).add(K.y.mul(50.0)), y.mul(1.6), K.y.mul(9.0))),
        float(0.6),
      );
      const b0 = float(1.0).sub(y.mul(y));
      const b = b0.mul(b0);
      const a0 = select(
        ev.greaterThan(0.5),
        float(0.42)
          .add(n.mul(0.58))
          .mul(pow(max(float(1.0).sub(x), 0.0), 1.05))
          .mul(exp(H.negate().mul(1.7))),
        float(0.2).mul(float(1.0).sub(x)),
      );
      const a = a0.mul(b).mul(A);
      const c = uSunC
        .mul(float(0.045).add(K.x.mul(0.8)))
        .mul(mix(vec3(0.8, 0.86, 0.95), vec3(1.0), n))
        .add(vec3(0.01, 0.014, 0.022));
      const f = ev
        .mul(exp(x.negate().mul(17.0)))
        .mul(b)
        .mul(A);
      out.assign(
        vec4(
          c
            .mul(a)
            .add(vec3(3.4, 1.35, 0.38).mul(f))
            .add(
              float(1.0)
                .sub(ev)
                .mul(vec3(0.95, 0.72, 0.42))
                .mul(a)
                .mul(float(1.0).sub(K.x.mul(0.7))),
            ),
          a,
        ),
      );
    });
    return out;
  })();

  return makeNodeMat({
    vertexNode: vert,
    fragmentNode: frag,
    uniforms: U,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
}
