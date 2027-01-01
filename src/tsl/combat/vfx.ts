/* ───────────── 粒子、碎岩、電漿帶、32K 碎屑群與星球崩解（M4 TSL 轉譯） ───────────── */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { makeNodeMat, modelWorldMatrix, positionLocal, refArr, refTex2D, refU } from '../helpers';
import { aaaU } from '../../js/aaa';
import { fbm, vn } from '../lib/noise';
import { hot } from '../lib/ramp';
import { plasma } from '../lib/plasma';

const {
  Fn,
  If,
  Discard,
  float,
  int,
  uint,
  uvec3,
  vec2,
  vec3,
  vec4,
  mat3,
  floor,
  fract,
  mod,
  abs,
  sqrt,
  pow,
  exp,
  log,
  log2,
  sin,
  cos,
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
  bitXor,
  shiftRight,
  attribute,
  instanceIndex,
  cameraPosition,
  cameraViewMatrix,
  cameraProjectionMatrix,
  modelViewMatrix,
  dFdx,
  dFdy,
  fwidth,
  varying,
} = TSL as any;

const tintPlasma = (t: any) => select(t.lessThan(0.0), hot(clamp(t.negate().mul(0.36), 0.0, 1.25)).mul(1.5), plasma(t));

/** 1. 通用粒子系統（fx.ts parts：particle.vert + particle.frag） */
export function createParticleMat(U: Record<string, any>) {
  const aA = attribute('aA', 'vec4');
  const aB = attribute('aB', 'vec4');
  const aC = attribute('aC', 'vec4');
  const tB = refTex2D(U.tB);
  const uAAA = refU(aaaU.uAAA, 'float');

  const q = varying(vec2(0.0), 'q');
  const vC = varying(vec4(0.0), 'vC');
  const vA = varying(float(0.0), 'vA');
  const vS = varying(float(0.0), 'vS');
  const vSoft = varying(float(1.0), 'vSoft');

  const vert = Fn(() => {
    const k = aC.w;
    const t = aA.w;
    const m = cameraViewMatrix.mul(vec4(aA.xyz, 1.0)).toVar();
    const v = mat3(cameraViewMatrix).mul(aB.xyz);
    const zScale = select(
      k.lessThan(0.5),
      float(1.0).sub(t.mul(0.6)),
      select(
        k.lessThan(1.5),
        float(0.45).add(t.mul(1.5)),
        select(k.lessThan(2.5), float(0.5).add(t.mul(2.3)), select(k.lessThan(3.5), float(1.0).sub(t.mul(0.25)), float(1.0))),
      ),
    );
    const D = max(m.z.negate(), 1e-4).toVar();
    const zCap = select(k.lessThan(0.5).or(k.greaterThan(3.5)), float(0.012), select(k.lessThan(2.5), float(0.16), float(0.5)));
    const z = min(aB.w.mul(zScale), D.mul(zCap)).toVar();
    const d0 = v.xy;
    const s = length(d0);
    const d = select(s.greaterThan(1e-4), d0.div(s), vec2(1.0, 0.0));
    const st = select(
      k.lessThan(0.5).or(k.greaterThan(3.5)),
      float(1.0).add(min(s.mul(5.5), 10.0).mul(smoothstep(0.02, 0.5, D.add(0.12)))),
      float(1.0),
    );
    m.xy.addAssign(d.mul(positionLocal.x).mul(z).mul(st).add(vec2(d.y.negate(), d.x).mul(positionLocal.y).mul(z)));
    If(k.greaterThan(0.5).and(k.lessThan(3.5)), () => {
      m.z.addAssign(min(z.mul(0.6), 0.3));
    });
    q.assign(positionLocal.xy);
    const rgb = select(k.lessThan(2.5), aC.rgb.mul(smoothstep(0.015, 0.14, D)), aC.rgb);
    vC.assign(vec4(rgb, aC.w));
    vA.assign(t);
    vS.assign(fract(aB.w.mul(913.7)).mul(40.0));
    // Phase 2E #2：火焰與煙霧粒子貼近地表或鏡頭時柔和羽化，消除硬切穿插邊界
    const altR = length(aA.xyz);
    const surfSoft = select(k.greaterThan(0.5).and(k.lessThan(2.5)), smoothstep(0.996, 1.018, altR), float(1.0));
    const camSoft = smoothstep(0.025, 0.14, D);
    vSoft.assign(mix(float(1.0), surfSoft.mul(camSoft), uAAA));
    return cameraProjectionMatrix.mul(m);
  });

  const frag = Fn(() => {
    const r = dot(q, q);
    const k = vC.w;
    const f = float(1.0).sub(vA);

    // 預先於 uniform control flow 計算 fwidth / dFdx / dFdy
    const pFw = fwidth(q.y);
    const F = select(k.lessThan(1.5), float(3.0).add(sqrt(max(vA, 0.0)).mul(20.0)), float(13.0).add(vA.mul(18.0)));
    const iF = floor(F);
    const A = vS.mul(1.7);
    const cA = cos(A);
    const sA = sin(A);
    const wx0 = q.x.mul(cA).sub(q.y.mul(sA));
    const wy0 = q.x.mul(sA).add(q.y.mul(cA));
    const wRot = vec2(select(fract(vS.mul(3.7)).greaterThan(0.5), wx0.negate(), wx0), wy0);
    const u = clamp(vec2(0.5).add(wRot.mul(mix(0.24, 0.48, F.div(31.0)))), vec2(0.006), vec2(0.994));
    const L = clamp(log2(max(max(length(dFdx(u)), length(dFdy(u))).mul(192.0), 1e-6)), 0.0, 4.0);

    If(r.greaterThan(1.0), () => {
      Discard();
    });

    const c = vC.rgb.toVar();
    const cold = c.b.greaterThan(c.r.mul(2.0)).and(c.g.greaterThan(c.r.mul(1.2))).toVar();
    const out = vec4(0.0).toVar();

    If(k.lessThan(0.5).or(k.greaterThan(4.5)).and(c.b.greaterThan(c.r.mul(1.2))), () => {
      const qx2 = float(1.0).sub(q.x.mul(q.x));
      const d = q.y.mul(q.y);
      const w = max(qx2.mul(qx2).mul(0.16), pFw.mul(0.6));
      const g = exp(d.negate().div(w.mul(w))).mul(qx2);
      const col = c
        .mul(g)
        .mul(1.1)
        .add(vec3(0.9, 1.0, 1.15).mul(g).mul(g).mul(g).mul(f))
        .add(c.mul(exp(r.mul(-6.0)).sub(0.0025)).mul(0.2))
        .mul(mix(vec3(1.0), vec3(0.12, 0.42, 1.0), vA))
        .mul(f);
      out.assign(vec4(col, 0.0));
    })
      .ElseIf(k.lessThan(0.5).or(k.greaterThan(3.5)), () => {
        const a = exp(r.mul(-4.5)).sub(0.011);
        If(k.lessThan(0.5).or(k.greaterThan(4.5)), () => {
          const tgt = select(cold, vec3(0.14, 0.34, 0.8), select(k.lessThan(0.5), vec3(1.0, 0.32, 0.08), vec3(0.8, 0.12, 0.02)));
          c.mulAssign(mix(vec3(1.0), tgt, select(k.lessThan(0.5), vA, sqrt(max(vA, 0.0)))));
        });
        out.assign(vec4(c.mul(a).mul(f), 0.0));
      })
      .ElseIf(k.greaterThan(2.5), () => {
        const a = float(1.0).sub(sqrt(r));
        out.assign(vec4(c.mul(a).mul(a).mul(a).mul(f).mul(f), 0.0));
      })
      .Else(() => {
        const cell = (n: any) => tB.sample(vec2(mod(n, 8.0).add(u.x).div(8.0), float(1.0).sub(float(4.0).add(floor(n.div(8.0))).add(u.y).div(8.0)))).level(L).rgb;
        const b = cell(iF).toVar();
        If(k.greaterThan(1.5), () => {
          b.assign(mix(b, cell(min(iF.add(1.0), 31.0)), F.sub(iF)));
        });
        If(b.g.lessThan(0.01), () => {
          Discard();
        });
        const a = b.g.mul(smoothstep(1.0, 0.7, r)).toVar();
        If(k.lessThan(1.5), () => {
          const h = clamp(b.r.mul(1.1).add(b.g.mul(0.55)).mul(float(1.25).sub(vA.mul(1.2))), 0.0, 1.25);
          const z0 = mix(
            vec3(0.1, 0.035, 0.02),
            mix(vec3(1.05, 0.26, 0.045), vec3(1.25, 0.95, 0.62), smoothstep(0.55, 1.15, h)),
            smoothstep(0.08, 0.55, h),
          );
          const z = select(cold, vec3(z0.b, mix(z0.g, z0.r, 0.4), z0.r), z0);
          out.assign(vec4(c.mul(z).mul(float(0.2).add(h.mul(h).mul(1.5))).mul(a).mul(f).mul(0.8), a.mul(f).mul(0.7)));
        }).Else(() => {
          a.mulAssign(f.mul(min(vA.mul(8.0), 1.0)).mul(0.48));
          out.assign(vec4(c.mul(float(0.45).add(b.b.mul(b.b).mul(3.2))).mul(a), a));
        });
      });

    return out.mul(vSoft);
  });

  return makeNodeMat({
    vertexNode: vert(),
    fragmentNode: frag(),
    uniforms: U,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
}

/** 2. 噴發碎岩（fx.ts rocks InstancedMesh） */
export function createRockMat(U: Record<string, any>) {
  const aH = attribute('aH', 'float');
  const uSunW = refU(U.uSunW, 'vec3');
  const vH = varying(float(0.0), 'vH');
  const vW = varying(vec3(0.0), 'vW');
  const vO = varying(vec3(0.0), 'vO');

  const vert = Fn(() => {
    vH.assign(aH);
    vO.assign(positionLocal);
    const w = modelWorldMatrix.mul(vec4(positionLocal, 1.0));
    vW.assign(w.xyz);
    return cameraProjectionMatrix.mul(cameraViewMatrix.mul(w));
  });

  const frag = Fn(() => {
    const H = abs(vH);
    const n = normalize(cross(dFdx(vW), dFdy(vW)));
    const k = vn(vO.mul(4.0));
    const lit = vec3(0.11, 0.09, 0.08).mul(float(0.06).add(max(dot(n, uSunW), 0.0).mul(1.7)));
    const glow = select(
      vH.lessThan(0.0),
      plasma(H.mul(1.5).sub(k.mul(0.8))).mul(smoothstep(0.25, 0.9, H.sub(k.mul(0.45)))).mul(1.1),
      hot(H.mul(0.82).sub(k.mul(float(1.0).sub(H.mul(0.6))).mul(0.6))),
    );
    return vec4(lit.add(glow), 1.0);
  });

  return makeNodeMat({
    vertexNode: vert(),
    fragmentNode: frag(),
    uniforms: U,
  });
}

/** 3. 通用電漿／噴發雲／音爆環／閃電帶（plasma.ts：plasma.vert + plasma.frag） */
export function createPlasmaMat(U: Record<string, any>) {
  const aP = attribute('aP', 'vec4');
  const aT = attribute('aT', 'vec3');
  const aQ = attribute('aQ', 'vec3');

  const uR = refArr(U.uR, 'vec4');
  const uX = refArr(U.uX, 'vec4');
  const uK = refArr(U.uK, 'float');
  const uT = refU(U.uT, 'float');
  const uSunV = refU(U.uSunV, 'vec3');
  const tF = refTex2D(U.tF);
  const tB = refTex2D(U.tB);

  const vR = varying(vec4(0.0), 'vR');
  const vK = varying(vec3(0.0), 'vK');
  const q = varying(vec2(0.0), 'q');

  const vert = Fn(() => {
    const i = int(aQ.z.add(0.5));
    const R = uR.element(i);
    const X = uX.element(i);
    vR.assign(R);
    vK.assign(vec3(uK.element(i), X.w, X.x));
    q.assign(aQ.xy);
    const k = R.x;
    const p0 = aP.xyz;
    const v = cameraPosition.sub(p0);
    const s0 = select(
      k.greaterThan(7.5).and(k.lessThan(8.5)),
      cross(aT, v),
      select(dot(X.xyz, X.xyz).greaterThan(0.5), cross(aT, X.xyz), cross(aT, select(k.greaterThan(2.5).and(k.lessThan(3.5)), p0, v))),
    );
    const D = length(v);
    const s = s0.div(max(length(s0), 1e-7));
    const wCap = select(
      k.lessThan(0.5).or(k.greaterThan(4.5).and(k.lessThan(5.5))),
      float(0.07),
      select(k.lessThan(6.5), float(0.12), float(0.7)),
    );
    const p = p0.add(s.mul(aQ.y).mul(min(aP.w, D.mul(wCap))));
    const clip = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(p, 1.0))).toVar();
    If(k.greaterThan(2.5).and(k.lessThan(3.5)).or(k.greaterThan(7.5)), () => {
      const pull = select(k.lessThan(3.5).or(k.greaterThan(10.5)), float(0.03), float(0.12));
      const zClip = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(p.add(v.mul(min(pull.div(max(D, 1e-5)), 0.5))), 1.0)));
      clip.assign(vec4(clip.x, clip.y, zClip.z.div(zClip.w).mul(clip.w), clip.w));
    });
    return clip;
  });

  const F = (u: any) => tF.sample(u).level(0.0).rgb;

  const frag = Fn(() => {
    const k = vR.x;
    const h = vR.w;
    const s = q.x;
    const y = q.y;
    const t = vR.z.toVar();
    const L = vK.x;
    const e = max(float(1.0).sub(y.mul(y)), 0.0);
    const a = float(1.0).toVar();
    const al = float(0.0).toVar();
    // 預先於 uniform control flow 計算 fwidth / dFdx / dFdy
    const px = max(fwidth(y), 1e-4);
    const u8 = clamp(vec2(y.mul(0.5).add(0.5), float(1.0).sub(s)), vec2(0.006), vec2(0.994));
    const dx8 = dFdx(u8).div(8.0);
    const dy8 = dFdy(u8).div(8.0);
    const gx8 = vec2(dx8.x, dx8.y.negate());
    const gy8 = vec2(dy8.x, dy8.y.negate());

    const c = vec3(0.0).toVar();
    const o = vec2(h.mul(0.37), h.mul(0.61));

    If(k.lessThan(0.5).or(k.greaterThan(4.5).and(k.lessThan(6.5))), () => {
      const w = select(k.lessThan(0.5), float(0.022), select(k.lessThan(5.5), float(0.05), float(0.03)));
      const z = select(k.greaterThan(5.5), float(-1.0), float(1.0));
      const u = vec2(s.mul(L).mul(w).sub(uT.mul(z).mul(select(k.lessThan(0.5), float(0.4), float(0.6)))), y.mul(select(k.lessThan(0.5), float(0.24), float(0.2)))).add(o);
      const g = F(u.mul(0.55));
      const f = F(u.add(vec2(0.0, g.g.sub(0.5).mul(0.22))));
      const v = f.r.mul(float(0.45).add(g.g.mul(1.1)));
      const m = smoothstep(0.12, 0.75, e.mul(float(0.42).add(g.g.mul(0.85))).add(f.r.mul(0.25)).sub(0.12));
      a.assign(
        select(
          k.lessThan(0.5),
          smoothstep(0.0, 0.35, s).mul(smoothstep(1.0, 0.93, s)),
          select(k.lessThan(5.5), smoothstep(0.0, 0.35, s).mul(smoothstep(1.0, 0.93, s)).mul(float(0.35).add(s.mul(s).mul(0.9))), s.mul(s)),
        ),
      );
      If(k.greaterThan(4.5).and(k.lessThan(5.5)), () => {
        t.mulAssign(float(0.55).add(s.mul(0.6)));
      });
      c.assign(
        tintPlasma(select(t.lessThan(0.0), t, min(t.mul(0.4).add(v.mul(v).mul(1.1)), 2.0)))
          .mul(v.mul(v).mul(v))
          .mul(1.9)
          .add(tintPlasma(t.mul(0.2)).mul(float(0.05).add(g.g.mul(0.22))).mul(e))
          .mul(m),
      );
      If(k.greaterThan(4.5), () => {
        c.addAssign(tintPlasma(t).mul(exp(y.mul(y).mul(-40.0))).mul(float(0.1).add(v.mul(v).mul(1.1))).mul(select(k.greaterThan(5.5), float(1.2), float(0.35))));
      });
    })
      .ElseIf(k.lessThan(1.5), () => {
        const v = uT.mul(2.6);
        const g = F(vec2(s.mul(L).mul(0.02).sub(v.mul(0.8)), y.mul(0.22)).add(o));
        const f = F(vec2(s.mul(L).mul(0.045).sub(v.mul(1.5)), y.mul(0.42).add(g.g.sub(0.5).mul(0.12))).add(o));
        const z = abs(y).mul(float(1.0).add(g.g.sub(0.5).mul(0.6)));
        const r = f.r.mul(float(0.5).add(g.g));
        a.assign(smoothstep(1.0, 0.1, s).mul(smoothstep(0.0, 0.01, s)));
        c.assign(
          tintPlasma(t)
            .mul(smoothstep(0.17, 0.07, z.add(f.r.sub(0.5).mul(0.09))))
            .mul(float(1.0).add(f.r.mul(0.5)))
            .add(tintPlasma(t.mul(0.35).add(r.mul(0.7))).mul(pow(max(r, 0.0), 2.4)).mul(exp(z.mul(z).mul(-9.0))).mul(e).mul(2.1))
            .add(tintPlasma(t.mul(0.45)).mul(exp(z.mul(z).mul(-30.0))).mul(0.3))
            .add(tintPlasma(t.mul(0.08)).mul(e).mul(e).mul(e).mul(float(0.05).add(g.g.mul(g.g).mul(0.34)))),
        );
      })
      .ElseIf(k.lessThan(2.5), () => {
        const r = floor(max(L.mul(0.05), 1.0).add(0.5));
        const g = F(vec2(s.mul(r).mul(2.0), y.mul(0.1).sub(uT.mul(0.08))).add(o));
        const f = F(vec2(s.mul(r).mul(2.0).add(g.g.sub(0.5).mul(0.03)), y.mul(0.035)).add(o.mul(1.7)));
        const b = y.add(1.0).mul(0.5);
        const yw = y.sub(0.78).sub(g.g.sub(0.5).mul(0.3)).div(max(0.035, px.mul(1.2)));
        c.assign(
          tintPlasma(t)
            .mul(0.5)
            .add(0.2)
            .mul(
              exp(yw.mul(yw).negate())
                .mul(smoothstep(0.42, 0.85, g.g))
                .mul(0.4)
                .add(b.mul(b).mul(b).mul(smoothstep(0.98, 0.6, y)).mul(float(0.1).add(f.r.mul(0.5))).mul(g.g).mul(g.g).mul(0.6)),
            ),
        );
      })
      .ElseIf(k.lessThan(3.5), () => {
        const g = F(vec2(s.mul(L).mul(0.06), y.mul(0.1)).add(o));
        const f = F(vec2(s.mul(L).mul(0.21), y.mul(0.3)).add(o));
        const z = y.add(g.g.sub(0.5).mul(0.55)).add(f.g.sub(0.5).mul(0.32));
        a.assign(smoothstep(1.0, 0.45, s));
        c.assign(
          plasma(2.0)
            .mul(exp(z.mul(z).negate().div(max(float(0.0016).mul(float(1.15).sub(s)), px.mul(px).mul(0.35)))))
            .mul(float(0.3).add(t.mul(0.7)))
            .mul(smoothstep(0.25, 0.75, f.g.add(float(1.0).sub(s).mul(0.25))))
            .mul(1.3)
            .add(plasma(1.2).mul(g.b).mul(exp(y.mul(y).mul(-6.0))).mul(e).mul(0.8).mul(t))
            .add(plasma(0.6).mul(exp(y.mul(y).mul(-14.0))).mul(e).mul(0.3).mul(t).mul(float(0.3).add(g.r)))
            .add(plasma(0.1).mul(e).mul(e).mul(e).mul(0.35)),
        );
      })
      .ElseIf(k.lessThan(4.5), () => {
        const x = abs(s.mul(2.0).sub(1.0));
        const omx = max(float(1.0).sub(x), 0.0);
        const v = omx.mul(omx).mul(omx);
        c.assign(
          plasma(2.0)
            .mul(exp(y.mul(y).negate().div(max(0.012, px.mul(px)))))
            .mul(v)
            .mul(1.1)
            .add(plasma(1.0).mul(exp(y.mul(y).mul(-22.0))).mul(e).mul(v).mul(0.5))
            .add(plasma(0.15).mul(exp(y.mul(y).mul(-9.0))).mul(e).mul(pow(omx, 1.4)).mul(0.5)),
        );
      })
      .ElseIf(k.lessThan(7.5), () => {
        const b = y.add(1.0).mul(0.5);
        const om = float(0.5).div(pow(float(0.25).add(b), 1.5));
        const sp = log(b.add(0.12)).mul(0.42);
        const v = float(0.0).toVar();
        const G = float(0.0).toVar();
        for (let ii = 0; ii < 2; ii++) {
          const p = fract(vK.y.mul(0.35).add(ii * 0.5));
          const w = float(1.0).sub(abs(p.mul(2.0).sub(1.0)));
          const u = vec2(s.mul(2.0).add(sp).add(om.mul(p).mul(1.6)).add(ii * 0.37), b.mul(0.34));
          const g = F(u.mul(vec2(1.0, 0.8)).add(o));
          const f = F(u.add(vec2(0.0, g.g.sub(0.5).mul(0.16))).add(o));
          v.addAssign(mix(f.g, f.r, 0.38).mul(w));
          G.addAssign(g.g.mul(w));
        }
        const d = smoothstep(0.0, 0.1, b).mul(pow(max(float(1.0).sub(b), 0.0), 1.5)).mul(smoothstep(0.3, 0.95, G.add(float(1.0).sub(b).mul(0.5))));
        const sd = float(1.0).add(cos(s.add(0.1).mul(6.2832)).mul(0.55));
        const bRing = b.sub(0.09).div(0.04);
        c.assign(
          tintPlasma(min(t.mul(float(1.35).sub(b)).add(v.mul(0.5)), 2.0))
            .mul(d)
            .mul(pow(max(v, 0.0), 2.6).mul(2.3).add(0.05))
            .mul(sd)
            .add(tintPlasma(min(t.add(0.5), 2.0)).mul(exp(bRing.mul(bRing).negate())).mul(0.35).mul(sd)),
        );
      })
      .ElseIf(k.lessThan(8.5), () => {
        const f = clamp(vK.y, 0.0, 0.999).mul(31.0);
        const iF = floor(f);
        const T = select(vK.z.greaterThan(0.5), float(4.0), float(0.0));
        const cell = (n: any) =>
          tB.sample(vec2(mod(n, 8.0).add(u8.x).div(8.0), float(1.0).sub(T.add(floor(n.div(8.0))).add(u8.y).div(8.0)))).grad(gx8, gy8).rgb;
        const b = mix(cell(iF), cell(min(iF.add(1.0), 31.0)), f.sub(iF));
        If(max(b.r, b.g).lessThan(0.012), () => {
          Discard();
        });
        const n = F(u8.mul(1.1).add(o).sub(vec2(0.0, uT.mul(0.02))));
        const m = F(u8.mul(3.1).add(o.mul(1.3)).add(n.g.sub(0.5).mul(0.12)));
        const w = n.g.mul(0.5).add(m.g.mul(0.4)).add(m.r.mul(0.1));
        const H = max(b.r.mul(1.25).sub(float(1.0).sub(w).mul(0.45).mul(float(1.0).sub(b.r))), 0.0);
        al.assign(smoothstep(0.1, 0.95, b.g.mul(1.35).sub(float(1.0).sub(w).mul(0.55).mul(float(1.0).sub(b.g.mul(0.6))))));
        const lit = b.b.mul(float(0.55).add(w.mul(0.9)));
        c.assign(
          tintPlasma(select(t.lessThan(0.0), t.mul(float(0.3).add(H)), min(t.mul(float(0.05).add(H.mul(H))), 2.0)))
            .mul(H)
            .mul(H)
            .mul(float(0.2).add(w.mul(w).mul(1.5)))
            .mul(1.15)
            .mul(smoothstep(-0.05, 0.35, abs(t))),
        );
        const sm = mix(vec3(0.035, 0.042, 0.055), vec3(0.52, 0.5, 0.49), clamp(lit.mul(lit).mul(2.2), 0.0, 1.0));
        c.addAssign(sm.mul(al).mul(float(0.25).add(uSunV.x.mul(0.75))));
        al.mulAssign(vR.y);
        If(vK.z.lessThan(0.5), () => {
          const g = smoothstep(0.0, 0.05, s);
          c.mulAssign(g);
          al.mulAssign(g);
        });
      })
      .ElseIf(k.lessThan(9.5), () => {
        const r = floor(max(L.mul(0.06), 1.0).add(0.5));
        const b = y.add(1.0).mul(0.5);
        const g = F(vec2(s.mul(r), y.mul(0.14).sub(vK.y.mul(0.12))).add(o));
        const f = F(vec2(s.mul(r).mul(2.0), y.mul(0.27).add(g.g.sub(0.5).mul(0.12)).sub(vK.y.mul(0.2))).add(o.mul(2.0)));
        const w = g.g.mul(0.55).add(f.g.mul(0.38)).add(f.r.mul(0.07));
        al.assign(
          smoothstep(0.12, 0.62, w.mul(1.1).add(b.mul(b).mul(0.4)).sub(0.2))
            .mul(smoothstep(0.0, 0.5, b))
            .mul(smoothstep(1.0, 0.7, b.add(g.g.sub(0.5).mul(0.35))))
            .mul(0.9),
        );
        c.assign(
          mix(vec3(0.05, 0.055, 0.065), vec3(0.42, 0.4, 0.38), clamp(w.mul(1.5).sub(0.35), 0.0, 1.0).mul(uSunV.x))
            .mul(al)
            .add(tintPlasma(t).mul(al).mul(w).mul(w).mul(w).mul(2.0).mul(abs(t))),
        );
        al.mulAssign(vR.y);
      })
      .ElseIf(k.lessThan(10.5), () => {
        const p = vec2(s.mul(2.0).sub(1.0), y);
        const r = length(p);
        const g = F(p.mul(0.12).add(o).add(uT.mul(0.05)));
        const f = F(p.mul(float(0.3).mul(float(1.0).add(r.mul(r).mul(0.4)))).add(o).sub(uT.mul(0.08)).add(g.g.sub(0.5).mul(0.1)));
        const d = smoothstep(0.4, 0.34, r.add(g.g.sub(0.5).mul(0.06)));
        const omr = max(float(1.0).sub(r), 0.0);
        c.assign(
          tintPlasma(min(t.mul(0.6).add(f.r.mul(0.8)), 2.0))
            .mul(d)
            .mul(float(0.35).add(f.r.mul(1.1)))
            .add(tintPlasma(t.mul(0.5)).mul(exp(r.mul(r).mul(-9.0))).mul(max(float(1.0).sub(r.mul(r)), 0.0)).mul(float(0.12).add(f.r.mul(g.g).mul(0.8))))
            .add(tintPlasma(t.mul(0.15)).mul(omr.mul(omr).mul(omr)).mul(0.3)),
        );
      })
      .Else(() => {
        const T = floor(uT.mul(22.0));
        const f = F(vec2(s.mul(L).mul(0.011).add(T.mul(0.137)), h.mul(0.31)));
        const g = F(vec2(s.mul(L).mul(0.035).sub(uT.mul(0.6)), y.mul(0.12)).add(o));
        const m = float(1.0).sub(vK.y.mul(s));
        const z = y.add(f.g.sub(0.5).mul(0.36)).add(f.r.sub(0.5).mul(0.14)).div(max(m, 0.2));
        const z2 = z.mul(z);
        c.assign(
          plasma(2.0)
            .mul(exp(z2.negate().div(max(0.0011, px.mul(px).mul(0.55)))))
            .mul(float(0.55).add(f.r.mul(1.5)))
            .add(plasma(0.9).mul(exp(z2.mul(-110.0))).mul(float(0.22).add(g.r.mul(0.5))))
            .add(plasma(float(0.12).add(t.mul(0.2))).mul(pow(e, 2.5)).mul(float(0.05).add(g.g.mul(g.r).mul(0.22)).add(exp(z2.mul(-14.0)).mul(0.12)))),
        );
        a.assign(smoothstep(0.0, 0.012, s).mul(mix(1.0, smoothstep(1.0, 0.55, s), vK.y)).mul(m));
      });

    return vec4(c.mul(a).mul(vR.y), al);
  });

  return makeNodeMat({
    vertexNode: vert(),
    fragmentNode: frag(),
    uniforms: U,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    side: THREE.DoubleSide,
  });
}

/** 4. 32,768 無狀態 GPU 碎屑群（swarm.ts：swarm.vert + swarm.frag） */
export function createSwarmMat(U: Record<string, any>, SLOTS: number, KS: number) {
  const uO = refArr(U.uO, 'vec4');
  const uN = refArr(U.uN, 'vec4');
  const uC = refArr(U.uC, 'vec4');
  const uNum = refArr(U.uNum, 'float');
  const uSeed = refU(U.uSeed, 'float');
  const uT = refU(U.uT, 'float');
  const uNova = refU(U.uNova, 'float');
  const uCut = refU(U.uCut, 'float');
  const uPer = refU(U.uPer, 'float');
  const uKa = refArr(U.uKa, 'vec3');
  const uKb = refArr(U.uKb, 'vec4');
  const uKc = refArr(U.uKc, 'vec2');
  const uBody = refU(U.uBody, 'mat4');
  const uR1 = refU(U.uR1, 'vec3');
  const uR2 = refU(U.uR2, 'vec3');
  const uSunW = refU(U.uSunW, 'vec3');
  const uSunC = refU(U.uSunC, 'vec3');
  const uRes = refU(U.uRes, 'vec2');
  const uSolid = refU(U.uSolid, 'float');

  const q = varying(vec2(0.0), 'q');
  const vC = varying(vec4(0.0), 'vC');

  const rnd3: any = /*@__PURE__*/ Fn(([n, s]: any) => {
    const uN0 = uint(n);
    const v = uvec3(uN0, uint(s.mul(65535.0)), uN0.mul(uint(7)).add(uint(3))).mul(uint(1664525)).add(uint(1013904223)).toVar();
    v.x.addAssign(v.y.mul(v.z));
    v.y.addAssign(v.z.mul(v.x));
    v.z.addAssign(v.x.mul(v.y));
    v.assign(bitXor(v, shiftRight(v, uvec3(16)) /* WGSL 規定兩邊都要是向量，寫純量在 WebGPU 會編不過 */));
    v.x.addAssign(v.y.mul(v.z));
    v.y.addAssign(v.z.mul(v.x));
    v.z.addAssign(v.x.mul(v.y));
    return vec3(shiftRight(v, uvec3(8))).div(16777216.0);
  }).setLayout({
    name: 'wk_swarmRnd3',
    type: 'vec3',
    inputs: [
      { name: 'n', type: 'int' },
      { name: 's', type: 'float' },
    ],
  });

  const abc: any = /*@__PURE__*/ Fn(([p]: any) =>
    vec3(sin(p.z).add(cos(p.y)), sin(p.x).add(cos(p.z)), sin(p.y).add(cos(p.x))),
  ).setLayout({
    name: 'wk_swarmAbc',
    type: 'vec3',
    inputs: [{ name: 'p', type: 'vec3' }],
  });

  const heat: any = /*@__PURE__*/ Fn(([h]: any) =>
    mix(mix(vec3(0.55, 0.05, 0.008), vec3(1.5, 0.42, 0.06), smoothstep(0.05, 0.45, h)), vec3(1.7, 1.3, 0.8), smoothstep(0.5, 1.0, h)),
  ).setLayout({
    name: 'wk_swarmHeat',
    type: 'vec3',
    inputs: [{ name: 'h', type: 'float' }],
  });

  const chunk = (i: any, TIn: any) => {
    const a = uKa.element(i);
    const r = uKb.element(i);
    const kc = uKc.element(i);
    const T = max(0.0, TIn.sub(kc.y.mul(0.42)));
    const r2 = r.z.mul(r.z);
    const r5 = r2.mul(r2).mul(r.z);
    return a
      .mul(0.82)
      .add(
        normalize(a.add(r.xyz.sub(0.5).mul(0.6))).mul(
          float(1.0)
            .sub(exp(T.negate().mul(float(0.5).add(r.x.mul(0.8)))))
            .mul(float(0.22).add(r.y.mul(1.25)).add(r5.mul(1.7)))
            .add(T.mul(0.016).mul(float(0.5).add(r.x)))
            .mul(kc.x),
        ),
      );
  };

  const vert = Fn(() => {
    const id = int(instanceIndex);
    const P = vec3(0.0).toVar();
    const V = vec3(0.0).toVar();
    const c = vec4(0.0).toVar();
    const z = float(0.0).toVar();
    const alive = float(0.0).toVar();
    q.assign(positionLocal.xy);

    If(uNova.greaterThan(0.5), () => {
      const s0 = uSeed;
      const t = uT;
      const a = rnd3(id, s0);
      const b = rnd3(id.add(int(1048576)), s0);
      const cz = a.x.mul(2.0).sub(1.0);
      const an = a.y.mul(6.2831853);
      const rad = sqrt(max(float(1.0).sub(cz.mul(cz)), 0.0));
      const d = vec3(rad.mul(cos(an)), cz, rad.mul(sin(an)));
      const sd = vec3(s0.mul(31.0), s0.mul(17.0), s0.mul(53.0));

      If(b.x.lessThan(0.36), () => {
        const d2 = normalize(d.add(abc(d.mul(2.7).add(sd)).mul(0.24)));
        const g = abc(d2.mul(4.7).add(sd.yzx));
        const f = smoothstep(-1.4, 2.2, g.x.add(abc(d2.zxy.mul(9.0).add(sd)).y.mul(0.45)));
        const v = mix(0.2, 1.0, sqrt(a.z)).mul(float(0.5).add(f.mul(f).mul(3.4)));
        const e = exp(t.mul(-0.5));
        P.assign(d.mul(float(0.45).add(b.y.mul(0.5))).add(d2.mul(v).mul(float(1.0).sub(e)).div(0.5)));
        V.assign(d2.mul(v).mul(e));
        P.addAssign(abc(P.mul(1.7).add(sd).add(t.mul(0.2))).mul(0.045).mul(v).mul(float(1.0).sub(e)));
        const L = select(b.z.greaterThan(0.6), float(8.0).add(a.z.mul(17.0)), float(1.6).add(b.z.mul(4.5)));
        const x = t.div(L);
        If(x.lessThan(1.0), () => {
          const h = exp(t.negate().mul(float(0.1).add(b.y.mul(0.42))));
          c.assign(vec4(heat(h).mul(float(1.0).sub(x)).mul(float(0.55).add(h.mul(2.2))), 0.0));
          z.assign(mix(0.0038, 0.0105, a.z.mul(a.z)));
          alive.assign(1.0);
        });
      })
        .ElseIf(b.x.lessThan(0.66), () => {
          const i = int(min(a.x.mul(float(KS)), float(KS - 1)));
          const te = b.y.mul(b.y).mul(b.y).mul(7.0);
          const g = t.sub(te);
          const L = float(0.9).add(b.z.mul(b.z).mul(3.2));
          const x = g.div(L);
          If(g.greaterThanEqual(0.0).and(x.lessThan(1.0)), () => {
            const p0 = chunk(i, te);
            const p1 = chunk(i, te.add(0.05));
            const j = vec3(sin(an).mul(cz), cos(an), a.z.sub(0.5)).mul(float(0.3).add(a.z.mul(0.7)));
            const v0 = p1.sub(p0).mul(20.0);
            const eg = exp(g.mul(-1.2));
            const P0 = p0.add(j.mul(float(0.05).add(g.mul(0.045)))).add(v0.mul(0.45).mul(float(1.0).sub(eg)).div(1.2));
            V.assign(v0.mul(0.45).add(j.mul(0.05)).mul(eg));
            const P1 = P0.add(abc(P0.mul(4.0).add(sd)).mul(0.022).mul(g));
            P.assign(uBody.mul(vec4(P1, 1.0)).xyz);
            const h = exp(g.negate().mul(float(0.5).add(b.z.mul(0.8)))).mul(exp(te.mul(-0.12)));
            c.assign(vec4(heat(h).mul(float(1.0).sub(x)).mul(float(0.4).add(h.mul(2.0))), 0.0));
            z.assign(mix(0.0035, 0.0095, a.z.mul(a.z)));
            alive.assign(1.0);
          });
        })
        .ElseIf(b.x.lessThan(0.78), () => {
          const x = t.div(float(1.6).add(b.z.mul(4.0)));
          If(x.lessThan(1.0), () => {
            const R = float(1.0).sub(exp(t.mul(-1.1)));
            // 遠近平均散開、每個方向快慢不同：都擠在最外緣會變成一圈清楚的環
            const lag = float(1.0).sub(a.x.mul(0.78)).mul(sin(an.mul(5.0).add(s0.mul(7.0))).mul(0.16).add(sin(an.mul(11.0).sub(s0.mul(5.0))).mul(0.1)).add(0.78)).toVar();
            const r = float(0.6).add(R.mul(4.0).mul(lag));
            const w = an.add(sin(an.mul(7.0).add(s0.mul(9.0))).mul(0.05));
            const e = uR1.mul(cos(w)).add(uR2.mul(sin(w)));
            const up = cross(uR1, uR2);
            P.assign(e.mul(r).add(up.mul(b.y.sub(0.5)).mul(float(0.05).add(R.mul(a.x).mul(0.16)))));
            V.assign(e.mul(4.4).mul(exp(t.mul(-1.1))).mul(lag));
            const h = exp(t.mul(-0.7));
            c.assign(vec4(mix(heat(h.mul(0.8)), vec3(1.5, 1.2, 0.92), h.mul(0.75)).mul(float(1.0).sub(x)).mul(float(0.5).add(h.mul(1.6))), 0.0));
            z.assign(0.0062);
            alive.assign(1.0);
          });
        })
        .Else(() => {
          const x = t.div(float(6.0).add(b.z.mul(16.0)));
          If(x.lessThan(1.0), () => {
            const d2 = normalize(d.add(abc(d.mul(2.1).add(sd)).mul(0.42)));
            const v = float(0.12).add(a.z.mul(0.95).mul(smoothstep(-1.8, 2.0, abc(d2.mul(3.3).add(sd.zxy)).x)));
            const e = exp(t.mul(-0.32));
            const P0 = d.mul(float(0.35).add(b.y.mul(0.6))).add(d2.mul(v).mul(float(1.0).sub(e)).div(0.32));
            P.assign(P0.add(abc(P0.mul(1.5).add(sd).sub(t.mul(0.1))).mul(0.12).mul(v).mul(float(1.0).sub(e))));
            V.assign(vec3(0.0));
            const o = smoothstep(0.05, 0.9, t).mul(float(1.0).sub(x));
            const w = float(0.5).add(dot(normalize(P), uSunW).mul(0.5));
            const h = exp(dot(P, P).mul(-0.55).sub(t.mul(0.3)));
            c.assign(vec4(vec3(0.17, 0.13, 0.11).mul(uSunC).mul(float(0.25).add(w.mul(w).mul(1.6))).add(vec3(1.5, 0.42, 0.09).mul(h)).mul(o), o.mul(0.7)));
            z.assign(float(0.0045).add(b.y.mul(b.y).mul(0.014)));
            alive.assign(1.0);
          });
        });
    }).Else(() => {
      const perI = max(int(uPer), int(1));
      const j = id.div(perI);
      If(j.lessThan(int(SLOTS)), () => {
        const n = float(id.sub(j.mul(perI)));
        const O = uO.element(j);
        const t = O.w;
        If(t.greaterThanEqual(0.0).and(n.lessThan(uNum.element(j).mul(uCut))), () => {
          const Nj = uN.element(j);
          const Cj = uC.element(j);
          const s0 = Nj.w;
          const a = rnd3(id, s0);
          const b = rnd3(id.add(int(1048576)), s0);
          const N = Nj.xyz;
          const X = normalize(cross(N, select(abs(N.y).lessThan(0.9), vec3(0.0, 1.0, 0.0), vec3(1.0, 0.0, 0.0))));
          const Y = cross(N, X);
          const s = Cj.w;
          const an0 = a.x.mul(6.2831853);
          const an = an0.add(sin(an0.mul(5.0).add(s0.mul(40.0))).mul(0.32)).add(sin(an0.mul(11.0).add(s0.mul(90.0))).mul(0.16));
          const L = float(0.5).add(b.z.mul(b.z).mul(2.1)).mul(float(0.8).add(s.mul(0.2)));
          const x = t.div(L);
          If(x.lessThan(1.0), () => {
            const cu = b.x.lessThan(0.45);
            const el = select(cu, float(0.72).add(b.y.mul(0.22)), mix(0.25, 1.5, b.y));
            const v0 = select(cu, mix(0.55, 1.05, sqrt(a.z)), mix(0.2, 1.75, a.z.mul(a.z)));
            const v = v0.mul(length(O.xyz)).mul(float(0.55).add(s.mul(0.3)));
            const d = X.mul(cos(an)).add(Y.mul(sin(an))).mul(cos(el)).add(N.mul(sin(el)));
            const k = 0.7;
            const e = exp(t.mul(-k));
            const G = uSolid.mul(1.7);
            const P0 = O.xyz.add(d.mul(v).mul(float(1.0).sub(e)).div(k)).sub(N.mul(G).mul(t.div(k).sub(float(1.0).sub(e).div(k * k))));
            P.assign(P0.add(abc(P0.mul(9.0).add(s0.mul(50.0))).mul(0.012).mul(s).mul(float(1.0).sub(e))));
            V.assign(d.mul(v).mul(e).sub(N.mul(G).mul(float(1.0).sub(e)).div(k)));
            const inside = uSolid.greaterThan(0.5).and(dot(P, P).lessThan(0.99));
            If(inside.not(), () => {
              c.assign(vec4(Cj.rgb.mul(mix(vec3(1.0), vec3(1.0, 0.32, 0.08), x)).mul(float(1.0).sub(x)).mul(0.62), 0.0));
              z.assign(mix(0.0016, 0.0042, a.z.mul(a.z)).mul(s));
              alive.assign(1.0);
            });
          });
        });
      });
    });

    const clipOut = vec4(2.0, 2.0, 2.0, 1.0).toVar();
    If(alive.greaterThan(0.5), () => {
      const m = cameraViewMatrix.mul(vec4(P, 1.0)).toVar();
      const D = m.z.negate();
      If(D.greaterThanEqual(0.012), () => {
        const v2 = mat3(cameraViewMatrix).mul(V).xy;
        const zAdj = z.div(float(1.0).add(pow(max(z.div(D.mul(0.0048)), 0.0), 1.5)));
        const px = D.div(cameraProjectionMatrix.element(1).y.mul(uRes.y));
        const w = max(zAdj, px.mul(1.1));
        c.mulAssign(min(1.0, zAdj.div(w).mul(1.25)).mul(smoothstep(0.015, 0.2, D)));
        const l = length(v2);
        const e = select(l.greaterThan(1e-4), v2.div(l), vec2(1.0, 0.0));
        const st = select(c.a.greaterThan(0.0), float(1.0), float(1.0).add(min(l.mul(5.0), 9.0).mul(smoothstep(-0.1, 0.4, D))));
        m.xy.addAssign(e.mul(positionLocal.x).mul(w).mul(st).add(vec2(e.y.negate(), e.x).mul(positionLocal.y).mul(w)));
        vC.assign(c);
        clipOut.assign(cameraProjectionMatrix.mul(m));
      });
    });
    return clipOut;
  });

  const frag = Fn(() => {
    const r = dot(q, q);
    If(r.greaterThan(1.0), () => {
      Discard();
    });
    return vC.mul(exp(r.mul(-4.0)).sub(0.018));
  });

  return makeNodeMat({
    vertexNode: vert(),
    fragmentNode: frag(),
    uniforms: U,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
}

/** 5. 星球崩解碎塊（ruin.ts crust & cores：ruin.vert + ruin.frag） */
export function createRuinChunkMat(U: Record<string, any>) {
  // ruin.ts 所有幾何緩衝都是 4 分量 normalized 整數（snorm16x4 / unorm8x4）
  const pos = attribute('position', 'vec4').xyz;
  const aC = attribute('aC', 'vec4').xyz;
  const aR = attribute('aR', 'vec4');
  const aL = attribute('aL', 'vec4').xyz;

  const uT = refU(U.uT, 'float');
  const uCore = refU(U.uCore, 'float');
  const uCam = refU(U.uCam, 'vec3');
  const uSun = refU(U.uSun, 'vec3');
  const uSunC = refU(U.uSunC, 'vec3');
  const tA = refTex2D(U.tA);
  const tB = refTex2D(U.tB);
  const tD = refTex2D(U.tD);

  const vO = varying(vec3(0.0), 'vO');
  const vP = varying(vec3(0.0), 'vP');
  const vL = varying(float(0.0), 'vL');

  const vert = Fn(() => {
    const T = max(0.0, uT.sub(aL.z.mul(0.42)));
    vO.assign(pos);
    vL.assign(aL.x);
    const k = float(1.0).sub(exp(T.negate().mul(float(0.5).add(aR.x.mul(0.8)))));
    const r2 = aR.z.mul(aR.z);
    const r5 = r2.mul(r2).mul(aR.z);
    const far = k
      .mul(mix(float(0.22).add(aR.y.mul(1.25)).add(r5.mul(1.7)), float(0.12).add(aR.y.mul(0.75)), uCore))
      .add(T.mul(0.016).mul(float(0.5).add(aR.x)))
      .mul(aL.y.mul(2.0));
    const d = normalize(aC.add(aR.xyz.sub(0.5).mul(0.6).mul(mix(1.0, 0.5, uCore))));
    const c = aC.mul(0.82);
    const ang = float(1.0).sub(exp(T.mul(-0.55))).mul(aR.w.sub(0.5)).mul(3.4).add(T.mul(0.12).mul(aR.x.sub(0.5)));
    // Rodrigues 旋轉：與 ruin.vert rot(a, t) 完全等價
    const ax = normalize(aR.zxy.sub(0.5));
    const v = pos.sub(c);
    const ca = cos(ang);
    const sa = sin(ang);
    const rotV = v.mul(ca).add(cross(ax, v).mul(sa)).add(ax.mul(dot(ax, v)).mul(float(1.0).sub(ca)));
    const q = rotV.mul(float(1.0).sub(k.mul(0.1))).add(c).add(d.mul(far));
    vP.assign(q);
    return cameraProjectionMatrix.mul(modelViewMatrix.mul(vec4(q, 1.0)));
  });

  const frag = Fn(() => {
    const n0 = normalize(cross(dFdx(vP), dFdy(vP)));
    const V = normalize(uCam.sub(vP));
    const n = select(dot(n0, V).lessThan(0.0), n0.negate(), n0);
    const p = normalize(vO);
    const nz = fbm(vO.mul(7.0), int(5));
    const in1 = smoothstep(0.0, 0.035, vL);
    const cool = exp(uT.mul(-0.55));
    const c0 = exp(dot(vP, vP).mul(-0.5));
    const u = vec2(fract(atan(p.z, p.x.negate()).div(6.2831853).add(1.0)), float(1.0).sub(acos(clamp(p.y, -1.0, 1.0)).div(3.14159265)));
    const a = tA.sample(u).level(0.0);
    const b = tB.sample(u).level(0.0);
    const d = tD.sample(vec2(u.x, float(1.0).sub(u.y))).level(0.0).rgb;
    const al0 = mix(a.rgb.mul(a.rgb), vec3(0.03, 0.026, 0.025).mul(float(0.5).add(nz)), max(smoothstep(0.04, 0.5, d.r), 0.45));
    const rock = vec3(0.055, 0.042, 0.038).mul(float(0.4).add(nz.mul(1.2)));
    const al = mix(al0, rock, max(in1, uCore));
    const c = al
      .mul(vec3(1.5, 1.4, 1.3).mul(uSunC).mul(max(dot(n, uSun), 0.0)).mul(1.8).add(vec3(0.01, 0.013, 0.02)))
      .add(al.add(0.03).mul(vec3(3.4, 1.3, 0.4)).mul(max(dot(n, normalize(vP).negate()), 0.0)).mul(c0).mul(float(0.3).add(cool)))
      .toVar();
    const T0 = in1.mul(mix(0.34, 0.66, cool)).mul(float(0.7).add(vL.mul(0.5))).sub(abs(nz.sub(0.5)).mul(mix(2.6, 1.7, cool)));
    const T1 = max(T0, float(1.0).sub(smoothstep(0.0, float(0.05).add(cool.mul(0.14)), b.a)).mul(float(0.3).add(cool.mul(0.45))).mul(float(1.0).sub(in1)));
    const T = mix(T1, float(0.6).add(cool.mul(0.36)).sub(abs(nz.sub(0.5)).mul(2.6).mul(float(1.0).sub(cool.mul(0.6)))), uCore);
    c.addAssign(hot(T).mul(float(0.8).add(cool.mul(0.3))));
    c.addAssign(vec3(1.5, 1.75, 2.2).mul(uCore).mul(exp(uT.mul(-0.9))).mul(float(0.35).add(nz.mul(1.3)))); // 熔核先是白熱
    return vec4(c, 1.0);
  });

  return makeNodeMat({
    vertexNode: vert(),
    fragmentNode: frag(),
    uniforms: U,
    side: THREE.DoubleSide,
  });
}

/** 6. 崩解餘燼核心光球（ruin.ts ember） */
export function createEmberMat(U: Record<string, any>) {
  const uT = refU(U.uT, 'float');
  const uTime = refU(U.uTime, 'float');
  const q = varying(vec2(0.0), 'q');

  const vert = Fn(() => {
    q.assign(positionLocal.xy);
    return cameraProjectionMatrix.mul(modelViewMatrix.mul(vec4(positionLocal, 1.0)));
  });

  const frag = Fn(() => {
    const r = length(q);
    const n = fbm(vec3(q.mul(2.4), uTime.mul(0.25)), int(5));
    const e = float(0.28).add(exp(uT.mul(-0.5)));
    const g = exp(r.mul(r).negate().mul(float(16.0).add(uT.mul(1.5)))).mul(1.5).add(exp(r.mul(-3.8)).mul(smoothstep(1.0, 0.3, r)).mul(float(0.25).add(n.mul(0.9))).mul(0.8));
    // 剛炸開是純白帶藍，一兩秒內冷成金橘
    const w = exp(uT.mul(-1.5)).toVar();
    const flash = exp(r.mul(r).mul(-22.0)).mul(2.6).add(exp(r.mul(-5.0)).mul(smoothstep(1.0, 0.3, r)).mul(0.5));
    return vec4(mix(vec3(1.7, 0.72, 0.24), vec3(1.9, 2.1, 2.5), w).mul(g).mul(e).add(vec3(1.5, 1.8, 2.4).mul(w).mul(flash)), 1.0);
  });

  return makeNodeMat({
    vertexNode: vert(),
    fragmentNode: frag(),
    uniforms: U,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/** 7. 崩解新星衝擊環（ruin.ts novaRing） */
export function createNovaRingMat(U: Record<string, any>) {
  const uT = refU(U.uT, 'float');
  const q = varying(vec2(0.0), 'q');

  const vert = Fn(() => {
    q.assign(positionLocal.xy);
    return cameraProjectionMatrix.mul(modelViewMatrix.mul(vec4(positionLocal, 1.0)));
  });

  const frag = Fn(() => {
    const r = length(q);
    const R = float(1.0).sub(exp(uT.mul(-1.1)));
    // 攤開的一片餘燼塵：前緣是鬆散的，越往裡越淡，被風扯成放射狀的絲。不畫清楚的一圈，那會像貼上去的光環
    const g = vn(vec3(normalize(q).mul(5.0), uT.mul(0.4))).toVar();
    const s = vn(vec3(normalize(q).mul(46.0), r.mul(5.0).sub(uT.mul(1.6)))).toVar();
    const front = R.mul(float(0.72).add(g.mul(0.3))).toVar();
    const a = float(1.0).sub(smoothstep(front.mul(0.55), front.add(0.02), r)).mul(smoothstep(0.0, front.mul(0.8).add(0.02), r));
    const col = mix(vec3(1.5, 1.3, 1.1), vec3(1.05, 0.4, 0.13), smoothstep(0.1, 1.3, uT));
    return vec4(col.mul(a).mul(float(0.06).add(g.mul(s).mul(s).mul(1.5))).mul(exp(uT.mul(-1.05))), 1.0);
  });

  return makeNodeMat({
    vertexNode: vert(),
    fragmentNode: frag(),
    uniforms: U,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}
