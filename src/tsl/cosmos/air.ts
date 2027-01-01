/* ───────────── 星球共用上下文 + 大氣／天邊／衝擊波／餘光（air-bake, atmosphere, limb, blow, halo 轉譯） ───────────── */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { GFX } from '../../js/core';
import { aaaU } from '../../js/aaa';
import { DENSE, GRID, RELIEF } from '../../js/glsl';
import { makeNodeMat, makePassMat, passUV, positionLocal, refArr, refTex2D, refTex3D, refU } from '../helpers';
import { hot } from '../lib/ramp';

const {
  Fn,
  If,
  Loop,
  float,
  int,
  vec2,
  vec3,
  vec4,
  floor,
  abs,
  sign,
  sqrt,
  pow,
  exp,
  log2,
  sin,
  cos,
  asin,
  acos,
  atan,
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
  modelViewMatrix,
  cameraProjectionMatrix,
  varying,
  dFdx,
  dFdy,
} = TSL as any;

export const AIR_RT = GFX.real ? 1.07 : 1.1;
export const AIR_H = GFX.real ? 0.0105 : 0.017;
export const AIR_SX = 2.6;
export const AIR_RG = GFX.real ? 1.002 : 1.0;
export const SKW = 256.0;
export const SKH = 64.0;

/** 為星球相關著色器建立共用的 TSL Uniform / 貼圖綁定與輔助函式（對應 UNI + LIFT + AIR + SKY + EMBER + TRI） */
export function bindPlanetU(U: Record<string, any>) {
  const tA = refTex2D(U.tA);
  const tB = refTex2D(U.tB);
  const tC = refTex2D(U.tC);
  const tD = refTex2D(U.tD);
  const tH = refTex2D(U.tH);
  const tG = refTex2D(U.tG);
  const tAir = refTex2D(U.tAir);
  const tSky = refTex2D(U.tSky);
  const tHalo = refTex2D(U.tHalo);
  const tBlow = refTex2D(U.tBlow);
  const tN = refTex3D(U.tN);
  const tPuff = U.tPuff ? refTex2D(U.tPuff) : null;

  const uSun = refU(U.uSun, 'vec3');
  const uCam = refU(U.uCam, 'vec3');
  const uAtm = refU(U.uAtm, 'vec3');
  const uCity = refU(U.uCity, 'vec3');
  const uSunC = refU(U.uSunC, 'vec3');
  const uSkyN = refU(U.uSkyN, 'vec3');
  const uSkyS = refU(U.uSkyS, 'vec3');

  const uTime = refU(U.uTime, 'float');
  const uCloudRot = refU(U.uCloudRot, 'float');
  const uFrac = refU(U.uFrac, 'float');
  const uCrit = refU(U.uCrit, 'float');
  const uHeal = refU(U.uHeal, 'float');
  const uLava = refU(U.uLava, 'float');
  const uCloud = refU(U.uCloud, 'float');
  const uIce = refU(U.uIce, 'float');
  const uAir = refU(U.uAir, 'float');
  const uRing = refU(U.uRing, 'float');
  const uHurt = refU(U.uHurt, 'float');
  const uHot = refU(U.uHot, 'float');
  const uDet = refU(U.uDet, 'float');
  const uPit = refU(U.uPit, 'float');
  const uWear = refU(U.uWear, 'float');
  const uThru = refU(U.uThru, 'float');
  const uFilm = refU(U.uFilm, 'float');
  const uVol = refU(U.uVol, 'float');

  const uLook = refU(U.uLook, 'vec4');
  const uAny = refU(U.uAny, 'vec4');

  const uWA = refArr(U.uWA, 'vec4');
  const uWB = refArr(U.uWB, 'vec4');
  const uLA = refArr(U.uLA, 'vec4');
  const uLB = refArr(U.uLB, 'vec3');
  const uBH = refArr(U.uBH, 'vec4');
  const uBore = refArr(U.uBore, 'vec4');
  const uBoreD = refArr(U.uBoreD, 'vec2');
  const uFz = refArr(U.uFz, 'vec4');

  const fy: any = Fn(([u]: any) => vec2(u.x, float(1.0).sub(u.y)));

  const uvAt: any = Fn(([n]: any) =>
    vec2(atan(n.z, n.x.negate()).mul(0.15915494), float(0.5).add(asin(clamp(n.y, -1.0, 1.0)).mul(0.31830989))),
  );

  const dent: any = Fn(([u]: any) => {
    const out = vec3(0.0).toVar();
    If(uHurt.greaterThan(0.0), () => {
      out.assign(tD.sample(fy(u)).level(0.0).rgb);
    });
    return out;
  });

  const glow: any = Fn(([u]: any) => {
    const out = vec2(0.0).toVar();
    If(uHurt.greaterThan(0.0), () => {
      out.assign(tH.sample(fy(u)).level(0.0).rg);
    });
    return out;
  });

  const airUV: any = Fn(([R, c]: any) =>
    vec2(
      float(0.5).add(float(0.5).mul(sign(c)).mul(sqrt(abs(c)))),
      sqrt(clamp(R.sub(1.0).div(AIR_RT - 1.0), 0.0, 1.0)),
    )
      .mul(vec2(63.0 / 64.0, 31.0 / 32.0))
      .add(vec2(0.5 / 64.0, 0.5 / 32.0)),
  );

  const airB: any = Fn(() => {
    const t = mix(uAtm, vec3(0.55, 0.38, 0.26), uFrac.mul(0.55));
    if (GFX.real) {
      const gasMul = select(abs(uLook.w.sub(4.0)).lessThan(0.5), float(0.3), float(1.0));
      return pow(max(t, 0.0), vec3(1.4))
        .mul(uAir)
        .mul(gasMul)
        .mul(float(0.105).add(uFrac.mul(0.12)))
        .div(AIR_H);
    }
    return t.mul(t).mul(uAir).mul(float(0.085).add(uFrac.mul(0.12))).div(AIR_H);
  });

  const sunT: any = Fn(([R, c]: any) => exp(airB().negate().mul(tAir.sample(airUV(R, c)).level(0.0).a).mul(AIR_SX)));

  const skySample: any = Fn(([q]: any) => {
    // 後面會原地改寫 v：先把要用舊 v 算的值存成變數，TSL 才不會拖到改寫之後才算
    const v = q.sub(uCam).toVar();
    const c = dot(uCam, uCam).toVar();
    const l = float(1.0).div(length(v)).toVar();
    const rr = length(cross(uCam, q)).mul(l).toVar();
    const b = dot(uCam, v).mul(l).toVar();
    v.mulAssign(l);
    const uCoord = float(0.0).toVar();
    If(rr.lessThan(AIR_RG).and(b.lessThan(0.0)), () => {
      uCoord.assign(
        sqrt(max(float(1.0).sub(rr.div(AIR_RG)), 0.0))
          .mul(SKW * 0.5 - 1.0)
          .add(0.5)
          .div(SKW),
      );
    }).Else(() => {
      const sqrtC = sqrt(c);
      const x = select(
        c.greaterThan(AIR_RT * AIR_RT),
        rr.sub(AIR_RG).div(AIR_RT - AIR_RG),
        acos(clamp(b.negate().div(sqrtC), -1.0, 1.0))
          .sub(asin(min(float(AIR_RG).div(sqrtC), 1.0)))
          .div(float(3.14159265).sub(asin(min(float(AIR_RG).div(sqrtC), 1.0)))),
      );
      uCoord.assign(
        sqrt(clamp(x, 0.0, 1.0))
          .mul(SKW * 0.5 - 1.0)
          .add(0.5)
          .div(SKW)
          .add(0.5),
      );
    });
    v.subAssign(uSkyN.mul(dot(v, uSkyN)));
    const f = acos(clamp(dot(v, uSkyS).div(max(length(v), 1e-6)), -1.0, 1.0)).mul(0.31830989);
    return tSky.sample(vec2(uCoord, f.mul(SKH - 1.0).add(0.5).div(SKH))).level(0.0);
  });

  const ember: any = Fn(([u]: any) => tHalo.sample(u).level(0.0).rgb);

  const capOf: any = (d: any) => acos(float(1.0).div(max(d, 1.004))).add(0.24);

  const lift: any = Fn(([u]: any) => {
    const d = length(uCam);
    const gridMix = mix(float(GRID[0]), float(GRID[1]), smoothstep(1.2, DENSE, d));
    const lod = log2(capOf(d).mul(GFX.map / Math.PI).div(gridMix)).add(0.4);
    const amp = select(uWear.greaterThan(0.0), float(RELIEF), float(0.022));
    return tA.sample(u).level(lod).a.sub(0.3).mul(amp);
  });

  const foot: any = Fn(([p]: any) => {
    const dx = dFdx(p);
    const dy = dFdy(p);
    return log2(max(dot(dx, dx).mul(dot(dy, dy)), 1e-24)).mul(0.25).add(9.2);
  });

  // 回傳 { gradHeight: vec4(gx, gy, gz, h), mask: float } 取代 GLSL out float m
  const trl: any = (p: any, qIn: any, fVal: any, ft: any) => {
    const w = p.mul(p).toVar();
    w.assign(w.mul(w));
    w.assign(w.mul(w));
    w.divAssign(w.x.add(w.y).add(w.z));
    w.assign(max(w.sub(0.05), 0.0));
    w.divAssign(w.x.add(w.y).add(w.z));
    const q = qIn.mul(fVal);
    const l = max(ft.add(log2(float(fVal))), 0.0);
    const a = vec4(0.5).toVar();
    const b = vec4(0.5).toVar();
    const c = vec4(0.5).toVar();
    If(w.x.greaterThan(0.0), () => {
      a.assign(tG.sample(q.yz).level(l));
    });
    If(w.y.greaterThan(0.0), () => {
      b.assign(tG.sample(q.zx.add(0.37)).level(l));
    });
    If(w.z.greaterThan(0.0), () => {
      c.assign(tG.sample(q.xy.add(0.71)).level(l));
    });
    const m = a.a.mul(w.x).add(b.a.mul(w.y)).add(c.a.mul(w.z));
    const gx = a.gb.sub(0.5).mul(w.x);
    const gy = b.gb.sub(0.5).mul(w.y);
    const gz = c.gb.sub(0.5).mul(w.z);
    const res = vec4(
      vec3(gy.y.add(gz.x), gx.x.add(gz.y), gx.y.add(gy.x)).mul(20.0),
      a.r.mul(w.x).add(b.r.mul(w.y)).add(c.r.mul(w.z)),
    );
    return { v: res, m };
  };

  return {
    tA, tB, tC, tD, tH, tG, tAir, tSky, tHalo, tBlow, tN, tPuff,
    uSun, uCam, uAtm, uCity, uSunC, uSkyN, uSkyS,
    uTime, uCloudRot, uFrac, uCrit, uHeal, uLava, uCloud, uIce, uAir, uRing, uHurt, uHot, uDet, uPit, uWear, uThru, uFilm, uVol,
    uLook, uAny,
    uWA, uWB, uLA, uLB, uBH, uBore, uBoreD, uFz,
    fy, uvAt, dent, glow, airUV, airB, sunT, skySample, ember, capOf, lift, foot, trl,
  };
}

/** air-bake.frag（64×32 大氣多重散射＋Chapman 光程查表） */
export function createAirBakeMat(U: Record<string, any>) {
  const ctx = bindPlanetU(U);

  const chap: any = Fn(([x, c]: any) => {
    const k = sqrt(float(1.5708).mul(x));
    const s = sqrt(max(float(1.0).sub(c.mul(c)), 0.0));
    const y = max(x.mul(s), 1.0);
    const negRes = float(2.0)
      .mul(sqrt(float(1.5708).mul(y)))
      .mul(exp(min(x.sub(y), 40.0)))
      .sub(k.div(k.sub(1.0).mul(c.negate()).add(1.0)));
    const posRes = k.div(k.sub(1.0).mul(c).add(1.0));
    return select(c.greaterThanEqual(0.0), posRes, negRes);
  });

  const sunOD: any = Fn(([R, c]: any) =>
    min(exp(max(R, 1.0).sub(1.0).negate().div(AIR_H)).mul(AIR_H).mul(chap(R.div(AIR_H), c)), 9.0),
  );

  const frag = Fn(() => {
    const u = passUV()
      .sub(vec2(0.5 / 64.0, 0.5 / 32.0))
      .div(vec2(63.0 / 64.0, 31.0 / 32.0));
    const x = u.x.mul(2.0).sub(1.0);
    const c = sign(x).mul(x).mul(x);
    const R = float(1.0).add(float(AIR_RT - 1.0).mul(u.y).mul(u.y));
    const B = ctx.airB();
    const p = vec3(0.0, R, 0.0);
    const S = vec3(sqrt(max(float(1.0).sub(c.mul(c)), 0.0)), c, 0.0);
    const L = vec3(0.0).toVar();
    const F = vec3(0.0).toVar();

    Loop(32, ({ i }: any) => {
      const fi = float(i);
      const f = fi.add(0.5).div(32.0);
      const y = float(1.0).sub(f.mul(2.0));
      const a = fi.mul(2.39996);
      const s = sqrt(max(float(1.0).sub(y.mul(y)), 0.0));
      const d = vec3(s.mul(cos(a)), y, s.mul(sin(a)));
      const b = dot(p, d);
      const g = b.mul(b).sub(R.mul(R)).add(1.0);
      const hit = g.greaterThan(0.0).and(b.lessThan(0.0));
      const t1 = select(
        hit,
        b.negate().sub(sqrt(max(g, 0.0))),
        b.negate().add(sqrt(max(b.mul(b).sub(R.mul(R)).add(AIR_RT * AIR_RT), 0.0))),
      );
      const ds = t1.div(10.0);
      const od = float(0.0).toVar();
      Loop({ start: 0, end: 10, type: 'int', name: 'j' }, ({ j }: any) => {
        const q = p.add(d.mul(ds).mul(float(j).add(0.5)));
        const r = length(q);
        const rho = exp(max(r, 1.0).sub(1.0).negate().div(AIR_H));
        od.addAssign(rho.mul(ds).mul(0.5));
        const T = exp(B.negate().mul(od)).mul(rho).mul(ds).mul(B);
        F.addAssign(T);
        L.addAssign(T.mul(exp(B.negate().mul(sunOD(r, dot(q, S).div(r))))));
        od.addAssign(rho.mul(ds).mul(0.5));
      });
      If(hit, () => {
        const q = normalize(p.add(d.mul(t1)));
        L.addAssign(
          float(0.9)
            .mul(max(dot(q, S), 0.0))
            .mul(exp(B.negate().mul(od.add(sunOD(float(1.0), dot(q, S)))))),
        );
      });
    });

    L.divAssign(32.0);
    F.divAssign(32.0);
    return vec4(L.div(vec3(1.0).sub(min(F, 0.92))), sunOD(R, c));
  })();

  return makePassMat(frag, U);
}

/** atmosphere.frag（256×64 鏡頭大氣視角表，支援一般與 REAL=1 極致畫質） */
export function createAtmoViewMat(U: Record<string, any>) {
  const ctx = bindPlanetU(U);

  const frag = Fn(() => {
    const vUv = passUV();
    const u = clamp(vUv.mul(vec2(SKW, SKH)).sub(0.5).div(vec2(SKW * 0.5 - 1.0, SKH - 1.0)), 0.0, 2.0).toVar();
    const hit = vUv.x.lessThan(0.5);
    If(hit.not(), () => {
      u.x.assign(clamp(vUv.x.mul(SKW).sub(SKW * 0.5 + 0.5).div(SKW * 0.5 - 1.0), 0.0, 1.0));
    });
    const d = max(length(ctx.uCam), 1.0001);
    const x = u.x.mul(u.x);
    const th = asin(min(float(AIR_RG).div(d), 1.0));
    const A = select(
      hit,
      asin(min(float(AIR_RG).mul(float(1.0).sub(x)).div(d), 1.0)),
      select(
        d.greaterThan(AIR_RT),
        asin(mix(float(AIR_RG), float(AIR_RT), x).div(d)),
        mix(th, float(3.14159265), x),
      ),
    );
    const rr = select(hit, float(AIR_RG).mul(float(1.0).sub(x)), d.mul(sin(A)));
    const r = ctx.uSkyN
      .mul(cos(A))
      .add(ctx.uSkyS.mul(cos(u.y.mul(3.14159265))).add(cross(ctx.uSkyN, ctx.uSkyS).mul(sin(u.y.mul(3.14159265)))).mul(sin(A)));

    const b = d.negate().mul(cos(A));
    const c = d.mul(d);
    const g = select(hit, max(float(AIR_RG * AIR_RG).sub(rr.mul(rr)), 1e-6), float(-1e-6));
    const q = sqrt(max(float(AIR_RT * AIR_RT).sub(rr.mul(rr)), 0.0));
    const t0 = max(b.negate().sub(q), 0.0);
    const t1 = max(b.negate().add(q), t0.add(1e-6)).toVar();

    if (GFX.real) {
      If(hit, () => {
        t1.assign(max(min(t1, b.negate().sub(sqrt(max(g, 0.0)))), t0.add(1e-6)));
      });
      const B = ctx.airB();
      const S = vec3(0.0).toVar();
      const M = vec3(0.0).toVar();
      const W = vec3(0.0).toVar();
      const O = vec3(0.0).toVar();
      const Bm = float(0.016).mul(ctx.uAir).div(AIR_H);
      const mu = dot(r, ctx.uSun);
      const od = float(0.0).toVar();
      const tm = select(hit, t1, clamp(b.negate(), t0, t1));
      const w0 = tm.sub(t0);
      const w1 = t1.sub(tm);
      const nAir = GFX.air;
      const nHit = Math.max(1, Math.floor(nAir / 3));
      const n = select(hit, int(nHit), int(nAir));
      const dn = float(1.0).div(float(n));

      Loop(nAir, ({ i }: any) => {
        If(i.lessThan(n), () => {
          const f0 = float(i).mul(dn);
          const f1 = f0.add(dn);
          const f = f0.add(dn.mul(0.5));
          const F = vec3(f0, f, f1).toVar();
          If(hit, () => {
            const omF = vec3(1.0).sub(F);
            F.assign(vec3(1.0).sub(omF.mul(omF)));
          }).Else(() => {
            F.assign(F.mul(2.0).sub(1.0));
            F.assign(F.mul(abs(F)));
          });
          const T = select(
            hit,
            vec3(t0).add(F.mul(w0)),
            vec3(tm).add(
              vec3(
                select(F.x.lessThan(0.0), F.x.mul(w0), F.x.mul(w1)),
                select(F.y.lessThan(0.0), F.y.mul(w0), F.y.mul(w1)),
                select(F.z.lessThan(0.0), F.z.mul(w0), F.z.mul(w1)),
              ),
            ),
          );
          const ds = T.z.sub(T.x);
          const p = ctx.uCam.add(r.mul(T.y));
          const R = length(p);
          const h = max(R, 1.0).sub(1.0);
          const rho = exp(h.negate().div(AIR_H));
          const rm = rho.mul(rho).mul(sqrt(rho));
          const e = B.mul(rho).add(Bm.mul(rm)).mul(ds);
          O.addAssign(e.mul(0.5));
          const a = ctx.tAir.sample(ctx.airUV(R, dot(p, ctx.uSun).div(R))).level(0.0);
          const V = exp(O.negate().mul(1.15)).mul(ds);
          const L = V.mul(exp(B.negate().mul(a.a).mul(AIR_SX)));
          S.addAssign(L.mul(rho));
          M.addAssign(L.mul(rm));
          W.addAssign(V.mul(rho).mul(a.rgb));
          O.addAssign(e.mul(0.5));
          od.addAssign(rho.mul(ds));
        });
      });

      const ph = float(0.75).mul(float(1.0).add(mu.mul(mu)));
      const mie = float(0.4224).div(pow(max(float(1.5776).sub(mu.mul(1.52)), 0.01), 1.5));
      const hitFade = select(hit, mix(0.62, 1.0, smoothstep(0.45, 0.1, sqrt(max(g, 0.0)))), float(1.0));
      const col = S.mul(ph)
        .mul(B)
        .add(W.mul(B).mul(1.1))
        .add(M.mul(Bm).mul(min(mie, 14.0)).mul(0.8))
        .mul(ctx.uSunC)
        .mul(1.12)
        .mul(hitFade)
        .add(vec3(1.6, 0.6, 0.2).mul(ctx.uCrit).mul(float(1.0).sub(exp(od.negate().mul(22.0)))).mul(1.4));
      return vec4(col, float(1.0).sub(dot(exp(O.negate()), vec3(0.333))).mul(float(1.0).sub(ctx.uCrit)));
    }

    // 標準／省電／精緻路徑
    const k = float(1.0).toVar();
    const low = smoothstep(1.5, 1.15, c);
    If(hit, () => {
      t1.assign(max(min(t1, b.negate().sub(sqrt(max(g, 0.0)))), t0.add(1e-6)));
      k.assign(
        mix(
          1.0,
          mix(0.42, mix(0.07, 0.84, smoothstep(0.16, 0.9, t1)), low),
          smoothstep(0.0, mix(0.35, 0.12, low), g),
        ),
      );
    });
    const B = ctx.airB();
    const S = vec3(0.0).toVar();
    const M = vec3(0.0).toVar();
    const W = vec3(0.0).toVar();
    const ds = t1.sub(t0).div(float(GFX.air));
    const od = float(0.0).toVar();
    const mu = dot(r, ctx.uSun);

    Loop(GFX.air, ({ i }: any) => {
      const p = ctx.uCam.add(r.mul(t0.add(float(i).add(0.5).mul(ds))));
      const R = length(p);
      const rho = exp(max(R, 1.0).sub(1.0).negate().div(AIR_H));
      od.addAssign(rho.mul(ds).mul(0.5));
      const a = ctx.tAir.sample(ctx.airUV(R, dot(p, ctx.uSun).div(R))).level(0.0);
      const V = exp(B.negate().mul(od)).mul(rho).mul(ds);
      const T = V.mul(exp(B.negate().mul(a.a)));
      S.addAssign(T);
      M.addAssign(T.mul(rho));
      W.addAssign(V.mul(a.rgb));
      od.addAssign(rho.mul(ds).mul(0.5));
    });

    S.mulAssign(
      mix(
        vec3(1.0),
        vec3(1.7, 0.62, 0.35),
        smoothstep(0.22, -0.1, dot(normalize(ctx.uCam.add(r.mul(t1))), ctx.uSun))
          .mul(float(1.0).sub(k))
          .mul(1.2)
          .mul(float(1.0).sub(low.mul(0.6))),
      ),
    );
    const ph = float(0.75).mul(float(1.0).add(mu.mul(mu)));
    const mie = float(0.09).mul(pow(max(float(1.45).sub(mu.mul(1.2)), 0.05), -1.5)).mul(4.0);
    const col = S.mul(ph)
      .add(W.mul(0.85))
      .mul(B)
      .add(M.mul(mie).mul(B.ggg).mul(0.5))
      .mul(ctx.uSunC)
      .mul(1.75)
      .mul(k)
      .toVar();
    const tr = exp(B.negate().mul(od).mul(0.8));
    const fog = float(1.0).sub(exp(od.negate().mul(22.0)));
    col.addAssign(vec3(1.6, 0.6, 0.2).mul(ctx.uCrit).mul(fog).mul(1.4));
    // B4 AAA 低空平流層深邃漸層：壓實原本泛灰白的低空天穹，拉出深鈷藍太空過渡與清爽地平線，不增加泛白霧氣
    const uLook = refU(aaaU.uLook, 'float');
    const skyCurve = select(hit, float(0.0), low.mul(uLook));
    const zenithDeep = mix(vec3(0.74, 0.82, 1.06), vec3(0.2, 0.34, 0.78), smoothstep(0.01, 0.28, x));
    col.assign(mix(col, col.mul(zenithDeep), skyCurve));
    const alpha = float(1.0)
      .sub(dot(tr, vec3(0.333)))
      .mul(0.72)
      .mul(mix(0.5, 1.0, k))
      .mul(mix(1.0, k, low))
      .mul(mix(float(1.0), float(0.76), skyCurve))
      .mul(float(1.0).sub(ctx.uCrit));
    return vec4(col, alpha);
  })();

  return makePassMat(frag, U);
}

/** limb.vert + limb.frag（星球外緣那一圈大氣光環） */
export function createLimbMat(U: Record<string, any>) {
  const ctx = bindPlanetU(U);
  const vP = varying(vec3(0.0), 'vLimbP');

  const vert = Fn(() => {
    const pos = positionLocal;
    const d = max(length(ctx.uCam), 1.0001);
    const th = asin(float(1.0).div(d));
    const A = select(
      d.greaterThan(AIR_RT),
      mix(asin(float(0.96).div(d)), asin(min(float(AIR_RT + 0.002).div(d), 1.0)), pos.x),
      mix(th.sub(0.12), float(3.14159265), pos.x),
    );
    const r = ctx.uSkyN
      .mul(cos(A))
      .add(ctx.uSkyS.mul(cos(pos.y)).add(cross(ctx.uSkyN, ctx.uSkyS).mul(sin(pos.y))).mul(sin(A)));
    const p = ctx.uCam.add(r.mul(max(d.mul(cos(th)), 0.07)));
    vP.assign(p);
    return cameraProjectionMatrix.mul(modelViewMatrix).mul(vec4(p, 1.0));
  })();

  const frag = Fn(() => {
    const out = ctx.skySample(vP).toVar();
    If(ctx.uHot.greaterThan(0.0), () => {
      const v = normalize(vP.sub(ctx.uCam));
      const q = ctx.uCam.add(v.mul(max(dot(ctx.uCam, v).negate(), 0.0)));
      const R = length(q);
      out.rgb.addAssign(
        ctx
          .ember(ctx.uvAt(q.div(R)))
          .mul(exp(max(R.sub(1.0), 0.0).negate().mul(1.4 / AIR_H)))
          .mul(min(ctx.uAir, 1.2))
          .mul(float(1.0).sub(ctx.uCrit))
          .mul(0.55),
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
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    side: THREE.DoubleSide,
  });
}

/** blow.frag（256×8 衝擊波推雲查表） */
export function createBlowMat(U: Record<string, any>) {
  const ctx = bindPlanetU(U);

  const frag = Fn(() => {
    const pUv = passUV();
    // 以 uv 換算列編號與橫軸，完全不受 WebGPU / WebGL2 gl_FragCoord.y 方向差異影響
    const i = int(clamp(floor(pUv.y.mul(8.0)), 0.0, 7.0));
    const wa = ctx.uWA.element(i);
    const wb = ctx.uWB.element(i);
    const out = vec4(1.0, 1.0, 1.0, 1.0).toVar();
    If(wb.w.greaterThan(0.0), () => {
      const R = max(wa.w, 0.01);
      const w = max(wb.w, 0.004);
      const I = min(length(wb.rgb).mul(0.72), 1.0);
      const th = max(pUv.x.mul(256.0).sub(0.5).div(255.0).mul(R.add(w.mul(4.0))), 1e-4);
      const ro = float(1.0).div(R.add(w));
      const qr = max(float(1.0).sub(th.mul(ro)), -2.0);
      const qh = sqrt(qr.mul(qr).add(0.0064));
      const q = qr.add(qh).mul(0.5);
      const s = float(1.0).div(float(1.0).add(exp(clamp(th.sub(R).mul(1.6).div(w).add(2.0), -10.0, 10.0).negate())));
      const f = s.mul(s);
      const df = float(3.2).mul(f).mul(float(1.0).sub(s)).div(w);
      const g = clamp(
        float(1.0).sub(R.mul(R).mul(0.071)).sub(min(w.div(R), 0.5).mul(3.36)),
        0.25,
        1.4,
      )
        .mul(I)
        .mul(float(0.636).add(I.mul(0.819)))
        .div(float(1.0).sub(I.mul(0.56)));
      const k = float(1.0).div(float(1.0).sub(float(0.92).sub(I.mul(0.338)).mul(min(q, 1.0))));
      const cav = exp(g.negate().mul(q).mul(k.add(q.mul(0.4))));
      const uVal = float(1.0).sub(float(1.0).sub(f).mul(float(1.0).sub(cav)));
      const z = uVal.add(
        th.mul(
          df
            .mul(float(1.0).sub(cav))
            .add(
              float(1.0)
                .sub(f)
                .mul(g)
                .mul(k.mul(k).add(q.mul(0.8)))
                .mul(cav)
                .mul(0.5)
                .mul(float(1.0).add(qr.div(qh)))
                .mul(ro),
            ),
        ),
      );
      const J = sin(min(uVal.mul(th), 3.1415)).div(max(sin(min(th, 3.13)), 0.01)).mul(z);
      out.assign(vec4(uVal, clamp(J, 0.02, 2.4).mul(smoothstep(0.3, 0.85, uVal)), s, z));
    });
    return out;
  })();

  return makePassMat(frag, U);
}

/** halo.frag（256×128 岩漿餘光暈染表） */
export function createHaloMat(U: Record<string, any>) {
  const ctx = bindPlanetU(U);

  const frag = Fn(() => {
    const vUv = passUV();
    const a = vUv.x.mul(6.2831853);
    const b = vUv.y.sub(0.5).mul(3.14159265);
    const p = vec3(cos(a).negate().mul(cos(b)), sin(b), sin(a).mul(cos(b)));
    const up = select(abs(p.y).lessThan(0.9), vec3(0.0, 1.0, 0.0), vec3(1.0, 0.0, 0.0));
    const x = normalize(cross(up, p));
    const y = cross(p, x);
    const n0 = ctx.glow(vUv);
    const f = n0.mul(0.1).toVar();
    const n = n0.mul(0.2).toVar();

    Loop(28, ({ i }: any) => {
      const k = float(i);
      const r = select(i.lessThan(6), float(0.022), select(i.lessThan(14), float(0.05), select(i.lessThan(21), float(0.1), float(0.17))));
      const t = k.mul(2.39996).add(r.mul(40.0));
      const h = ctx.glow(ctx.uvAt(normalize(p.add(x.mul(cos(t)).add(y.mul(sin(t))).mul(r)))));
      If(i.lessThan(14), () => {
        n.addAssign(h.mul(select(i.lessThan(6), float(0.08), float(0.04))));
      });
      f.addAssign(
        h.mul(select(i.lessThan(6), float(0.045), select(i.lessThan(14), float(0.034), select(i.lessThan(21), float(0.028), float(0.024))))),
      );
    });

    const col = mix(
      hot(float(0.3).add(min(n.x.mul(1.6), 1.0).mul(0.55))).mul(f.x),
      vec3(0.34, 0.3, 1.25).mul(f.x),
      clamp(f.y.div(max(f.x, 1e-3)).mul(1.4), 0.0, 0.9),
    );
    return vec4(col, 1.0);
  })();

  return makePassMat(frag, U);
}
