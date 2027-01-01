/* ───────────── 雲層著色器（clouds.frag + clouds-real.frag + lib-volume + lib-blast-clouds 轉譯） ───────────── */
import * as TSL from 'three/tsl';
import { aaaU } from '../../js/aaa';
import { GFX } from '../../js/core';
import { NL, NW } from '../../js/glsl';
import { makeNodeMat, positionLocal, refArr, refTex3D, refU } from '../helpers';
import { makeGrainLib } from '../lib/grain';
import { seep } from '../lib/ramp';
import { AIR_H, bindPlanetU } from './air';

const {
  Fn,
  If,
  Loop,
  Break,
  Continue,
  Discard,
  float,
  vec2,
  vec3,
  vec4,
  floor,
  abs,
  sqrt,
  pow,
  exp,
  log2,
  sin,
  cos,
  acos,
  dot,
  cross,
  length,
  normalize,
  min,
  max,
  clamp,
  mix,
  step,
  smoothstep,
  select,
  dFdx,
  dFdy,
  fwidth,
  uv,
  modelViewMatrix,
  cameraProjectionMatrix,
  varying,
} = TSL as any;

export function createCloudMat(U: Record<string, any>, volSteps: number) {
  const VOL = volSteps > 0;
  const REAL = !!GFX.real;
  const ctx = bindPlanetU(U);
  const uAAA = refU(aaaU.uAAA, 'float');
  const uLook = refU(aaaU.uLook, 'float');
  const tCloud3D = refTex3D(aaaU.tCloud3D);
  const uCloud3D = refU(aaaU.uCloud3D, 'float');
  const uXLA = refArr(aaaU.uXLA, 'vec4');
  const uXLB = refArr(aaaU.uXLB, 'vec3');
  const uXLCount = refU(aaaU.uXLCount, 'float');
  const { vn4, vnG } = makeGrainLib(ctx.tN);

  const vUv = varying(vec2(0.0), 'vClUv');
  const vP = varying(vec3(0.0), 'vClP');

  const vert = Fn(() => {
    vUv.assign(uv());
    const q = positionLocal.toVar();
    Loop(3, ({ i }: any) => {
      const bh = ctx.uBH.element(i);
      If(bh.w.greaterThan(0.0), () => {
        const dv = bh.xyz.sub(q);
        const l = length(dv);
        q.addAssign(dv.div(max(l, 1e-5)).mul(bh.w).mul(0.09).mul(exp(l.mul(l).negate().mul(9.0))));
      });
    });
    if (VOL) {
      q.mulAssign(float(1.0).add(ctx.uVol.mul(0.0148)));
    }
    vP.assign(q);
    return cameraProjectionMatrix.mul(modelViewMatrix).mul(vec4(q, 1.0));
  })();

  const frag = Fn(() => {
    // 預先於統一控制流內計算導數
    const dxP = dFdx(vP);
    const dyP = dFdy(vP);
    const lc = log2(max(dot(dxP, dxP).mul(dot(dyP, dyP)), 1e-24)).mul(0.25);
    const gx0 = dFdx(vUv);
    const gy0 = dFdy(vUv);
    const loReal = max(log2(max(length(fwidth(normalize(vP))).mul(GFX.map / 6.3), 1e-6)), 0.0);
    const ftBase = ctx.foot(normalize(vP));

    const p = normalize(vP).toVar();
    const vu = vUv.toVar();
    const V = normalize(ctx.uCam.sub(vP));
    const vr = V.negate();

    const va = float(0.0).toVar();
    const vh = float(0.0).toVar();
    const vl = float(1.0).toVar();
    const vk = (VOL ? ctx.uVol : float(0.0)).toVar();
    const lodOffset = GFX.map > 2048 ? 10.4 : 9.4;

    const tx2 = (u: any) => ctx.tC.sample(u).level(max(lc.add(lodOffset), 0.0));

    const puff = (pp: any, f: any) => {
      const w = pp.mul(pp).toVar();
      w.assign(w.mul(w));
      w.assign(w.mul(w));
      w.divAssign(w.x.add(w.y).add(w.z));
      w.assign(max(w.sub(0.05), 0.0));
      w.divAssign(w.x.add(w.y).add(w.z));
      const q = pp.mul(f).add(vec3(ctx.uTime.mul(0.0025), 0.0, ctx.uTime.mul(0.0014)));
      const l = max(lc.add(log2(float(f))).add(9.0), 0.0);
      const a = vec2(0.0).toVar();
      if (ctx.tPuff) {
        If(w.x.greaterThan(0.0), () => {
          a.addAssign(ctx.tPuff.sample(q.yz).level(l).rg.mul(w.x));
        });
        If(w.y.greaterThan(0.0), () => {
          a.addAssign(ctx.tPuff.sample(q.zx.add(0.37)).level(l).rg.mul(w.y));
        });
        If(w.z.greaterThan(0.0), () => {
          a.addAssign(ctx.tPuff.sample(q.xy.add(0.71)).level(l).rg.mul(w.z));
        });
      }
      return a;
    };

    // 低空立體雲步進（VOL > 0）
    if (VOL) {
      If(ctx.uVol.greaterThan(0.0), () => {
        const du0 = vUv.sub(ctx.uvAt(p));
        const dr = vec2(du0.x.sub(floor(du0.x.add(0.5))), du0.y).toVar();
        const du = vec2(dr.x.add(ctx.uCloudRot), dr.y);

        const deepVol = (qIn: any) => {
          const R = length(qIn);
          const h0 = R.sub(float(1.0175).sub(ctx.uVol.mul(0.0075))).div(ctx.uVol.mul(0.022));
          const qn = qIn.div(R);
          const t = ctx.tC.sample(ctx.uvAt(qn).add(du)).level(max(lc.add(lodOffset), 0.0));
          const c = t.r.mul(float(0.62).add(t.g.mul(0.6)));
          const k = float(0.0).toVar();
          If(c.greaterThan(0.012), () => {
            const x = puff(qn.add(h0.mul(0.003)), 7.0).r.toVar();
            // D3 WebGPU Compute 3D 體積雲密場：花椰菜狀積雲塔＋平底凝結層＋頂層高空捲雲纖維
            If(uAAA.greaterThan(0.5).and(uCloud3D.greaterThan(0.5)), () => {
              const drift3 = vec3(ctx.uTime.mul(0.0022), float(0.0), ctx.uTime.mul(0.0013));
              const c3 = tCloud3D.sample(qn.mul(5.4).add(drift3).add(vec3(0.0, h0.mul(0.32), 0.0))).level(0.0);
              const anvil = smoothstep(float(0.06), float(0.24), h0).mul(smoothstep(float(0.98), float(0.45), h0));
              const eroded = c3.r.sub(float(1.0).sub(c3.g).mul(float(0.38).add(h0.mul(0.28))));
              x.assign(mix(x, clamp(eroded.mul(1.35).mul(anvil).add(c3.b.mul(smoothstep(0.6, 0.9, h0)).mul(0.35)), float(0.0), float(1.0)), float(0.82)));
            });
            k.assign(smoothstep(0.28, 1.02, c.mul(0.86).add(x.mul(min(float(0.56), c.mul(9.0).sub(0.108))))).mul(float(0.32).add(x.mul(0.82))));
          });
          const h = h0.sub(0.2);
          return k.mul(0.85).sub(select(h.greaterThan(0.0), h, h.negate().mul(3.0))).sub(0.04);
        };

        const b = dot(ctx.uCam, vr);
        const c = b.mul(b).sub(dot(ctx.uCam, ctx.uCam));
        const Rt = float(1.0175).add(ctx.uVol.mul(0.0145));
        const Rb = float(1.0175).sub(ctx.uVol.mul(0.0075));
        const q = c.add(Rt.mul(Rt));
        If(q.lessThanEqual(0.0), () => {
          Discard();
        });
        const sq = sqrt(max(q, 0.0));
        const a = max(b.negate().sub(sq), 0.0);
        const e = c.add(Rb.mul(Rb));
        const z = select(e.greaterThan(0.0), b.negate().sub(sqrt(max(e, 0.0))), b.negate().add(sq));
        const ds = z.sub(a).div(float(volSteps));
        const s0 = deepVol(ctx.uCam.add(vr.mul(a))).toVar();
        const T = float(1.0).toVar();
        const w = float(0.0).toVar();
        const m = float(0.0).toVar();
        Loop({ start: 1, end: volSteps + 1, type: 'int', name: 'i' }, ({ i }: any) => {
          const x = a.add(ds.mul(float(i)));
          const s1 = deepVol(ctx.uCam.add(vr.mul(x)));
          const uPos = max(s0, 0.0);
          const vPos = max(s1, 0.0);
          const g = select(
            s0.mul(s1).lessThan(0.0),
            uPos.add(vPos).mul(uPos.add(vPos)).mul(0.5).div(max(abs(s0.sub(s1)), 1e-5)),
            uPos.add(vPos).mul(0.5),
          );
          const o = float(1.0).sub(exp(g.negate().mul(ds).mul(620.0)));
          const e0 = select(s0.lessThan(0.0).and(s1.greaterThan(0.0)), s0.div(s0.sub(s1)), float(0.0));
          const e1 = select(s1.lessThan(0.0).and(s0.greaterThan(0.0)), s0.div(s0.sub(s1)), float(1.0));
          const at = x.sub(ds).add(ds.mul(mix(e0, e1, float(0.5).sub(o.mul(0.28)))));
          m.addAssign(T.mul(o).mul(at));
          w.addAssign(T.mul(o));
          T.mulAssign(float(1.0).sub(o));
          s0.assign(s1);
          If(T.lessThan(0.02), () => {
            Break();
          });
        });
        va.assign(w);
        const P = ctx.uCam.add(vr.mul(select(w.greaterThan(0.001), m.div(w), a)));
        const R = length(P);
        vh.assign(clamp(R.sub(Rb).div(Rt.sub(Rb)), 0.0, 1.0));
        p.assign(P.div(R));
        If(w.greaterThan(0.01), () => {
          const tau1 = max(deepVol(P.add(ctx.uSun.mul(0.005))), 0.0);
          const tau2 = max(deepVol(P.add(ctx.uSun.mul(0.014))), 0.0);
          const tau3 = select(uAAA.greaterThan(0.5).and(uCloud3D.greaterThan(0.5)), max(deepVol(P.add(ctx.uSun.mul(0.026))), 0.0), float(0.0));
          const tau = tau1.mul(4.0).add(tau2.mul(3.0)).add(tau3.mul(2.0));
          // Beer-Powder 多散射讓雲頂層次更澎鬆明亮，背光雲底深邃立體
          const beerV = exp(tau.negate());
          const powderV = float(1.0).sub(exp(tau.mul(-2.0))).mul(0.65).add(0.35);
          vl.assign(mix(beerV, beerV.mul(powderV).mul(1.38), uAAA.mul(uCloud3D)));
        });
        vu.assign(ctx.uvAt(p).add(dr));
      });
    }

    // 衝擊波推雲（lib-blast-clouds.glsl）
    const bPull = vec3(0.0).toVar();
    const bTilt = vec3(0.0).toVar();
    const bFire = vec3(0.0).toVar();
    const bMass = float(1.0).toVar();
    const bRim = float(0.0).toVar();
    const bSq = float(1.0).toVar();

    If(ctx.uAny.z.greaterThan(0.5), () => {
      const n = vn4(p.mul(11.0));
      const m = vn4(p.mul(31.0));
      const rag = n.r.sub(0.5).mul(1.8).add(m.r.sub(0.5).mul(1.1));
      const lump = float(1.0).add(float(0.5).sub(vn4(p.mul(3.3)).r).mul(0.3));
      Loop(NW, ({ i }: any) => {
        If(float(i).greaterThanEqual(ctx.uAny.z), () => {
          Break();
        });
        const W = ctx.uWB.element(i);
        If(W.w.lessThanEqual(0.0), () => {
          Continue();
        });
        const WA = ctx.uWA.element(i);
        const c = clamp(dot(p, WA.xyz), -1.0, 1.0);
        const th = acos(c);
        const x = th.mul(lump).add(rag.mul(W.w)).div(WA.w.add(W.w.mul(4.0)));
        If(x.greaterThanEqual(1.0), () => {
          Continue();
        });
        const k = ctx.tBlow.sample(vec2(max(x, 0.0).mul(255.0).add(0.5).div(256.0), float(i).add(0.5).div(8.0))).level(0.0);
        const r = float(6.75).mul(k.b).mul(k.b).mul(float(1.0).sub(k.b)).mul(min(length(W.rgb).mul(0.72), 1.0));
        const e = p.mul(c).sub(WA.xyz).div(sqrt(max(float(1.0).sub(c.mul(c)), 0.0)).add(1e-4));
        bPull.addAssign(e.mul(th).mul(float(1.0).sub(k.r)));
        bMass.mulAssign(k.g);
        bSq.assign(max(bSq, k.a));
        bTilt.addAssign(e.mul(r).mul(float(2.0).sub(k.b.mul(3.0))));
        bRim.addAssign(r);
        bFire.addAssign(W.rgb.mul(W.rgb).div(length(W.rgb).add(0.1)).mul(r).mul(float(1.0).sub(k.b)));
      });
      bMass.mulAssign(
        smoothstep(0.05, 0.9, bMass).mul(mix(1.0, smoothstep(0.22, 0.72, n.g.mul(0.55).add(m.g.mul(0.45))).mul(1.5), min(length(bPull).mul(9.0), 1.0))),
      );
    });

    const gx = gx0.mul(bSq.mul(1.5));
    const gy = gy0.mul(bSq.mul(1.5));
    if (VOL) {
      bPull.mulAssign(float(1.0).sub(vk));
      bTilt.mulAssign(float(1.0).sub(vk.mul(0.7)));
      bMass.assign(min(bMass, mix(9.0, 1.35, vk)));
      If(bMass.notEqual(1.0), () => {
        va.assign(float(1.0).sub(pow(max(float(1.0).sub(min(va, 0.995)), 1e-6), bMass)));
      });
    }

    const aLen = length(bPull);
    const bl = vec2(0.0).toVar();
    If(aLen.greaterThanEqual(1e-4), () => {
      const dUv = ctx.uvAt(normalize(p.mul(cos(aLen)).sub(bPull.mul(sin(aLen).div(aLen))))).sub(ctx.uvAt(p));
      bl.assign(vec2(dUv.x.sub(floor(dUv.x.add(0.5))), dUv.y));
    });

    const keep = float(1.0).sub(smoothstep(ctx.uHeal.sub(0.01), ctx.uHeal.add(0.01), p.y));
    const d = ctx.dent(vu).mul(keep);
    const h = ctx.glow(vu).r.mul(keep);
    const s = max(sqrt(max(float(1.0).sub(p.y.mul(p.y)), 0.0)), 0.03);
    const E = vec3(p.z, 0.0, p.x.negate()).div(s);
    const No = cross(p, E);
    const camLen = length(ctx.uCam);
    const sd = dot(p, ctx.uSun);

    const cu = vu.add(vec2(ctx.uCloudRot, 0.0)).add(bl).toVar();
    const nv = max(dot(p, V), 0.0);

    if (REAL) {
      const k = vec2(float(0.15915494).div(s), 0.31830989);
      const tPre = select(aLen.lessThan(1e-4), tx2(cu), ctx.tC.sample(cu).grad(gx, gy));
      cu.subAssign(vec2(dot(V, E), dot(V, No)).mul(k).div(nv.add(0.35)).mul(tPre.r.add(bRim.mul(0.8))).mul(0.0055).mul(float(1.0).sub(vk)));
    }
    const t = select(aLen.lessThan(1e-4), tx2(cu), ctx.tC.sample(cu).grad(gx, gy));

    const out = vec4(0.0).toVar();

    if (!REAL) {
      const hasCloud = t.r.mul(ctx.uCloud).mul(step(0.004, bMass)).greaterThan(0.0).or(d.b.greaterThan(0.2)).or(va.greaterThan(0.0));
      If(hasCloud, () => {
        const cov = t.r.mul(float(0.62).add(t.g.mul(0.6))).toVar();
        const nr = ctx.uLook.z.mul(smoothstep(2.7, 1.5, camLen));
        const tx = float(0.5).toVar();
        If(nr.greaterThan(0.01), () => {
          If(vk.greaterThan(0.0), () => {
            If(va.greaterThan(0.01), () => {
              tx.assign(puff(p, 7.0).r.mul(0.5).add(puff(p.zxy, 31.0).r.mul(0.5)));
            });
          }).Else(() => {
            const q = p.add(vec3(ctx.uTime.mul(0.00022), 0.0, ctx.uTime.mul(0.00012)));
            const a = ctx.trl(p, q, 16.0, ftBase).v.w;
            const b = ctx.trl(p.zxy, q.zxy, 58.0, ftBase).v.w;
            tx.assign(a.mul(0.58).add(b.mul(0.42)));
          });
          cov.mulAssign(mix(1.0, smoothstep(0.24, 0.6, tx.mul(0.8).add(cov.mul(0.42))), nr));
        });
        cov.assign(min(cov.mul(bMass).add(bRim.mul(0.22).mul(smoothstep(0.42, 0.75, t.g)).mul(t.r)), 1.15));
        if (VOL) cov.assign(mix(cov, va.mul(1.08), vk));

        If(ctx.uAny.x.greaterThan(0.5), () => {
          Loop(8, ({ i }: any) => {
            If(float(i).greaterThanEqual(ctx.uAny.x), () => {
              Break();
            });
            const o = ctx.uBore.element(i);
            If(o.w.greaterThan(0.0), () => {
              const bd = ctx.uBoreD.element(i);
              const cc = select(bd.x.greaterThanEqual(1.0), abs(dot(p, o.xyz)), dot(p, o.xyz));
              cov.mulAssign(smoothstep(o.w.mul(1.4), o.w.mul(4.0), acos(clamp(cc, -1.0, 1.0)).add(t.g.sub(0.5).mul(0.03))));
            });
          });
        });
        cov.mulAssign(float(1.0).sub(smoothstep(0.15, 0.8, d.b).mul(0.8)));
        const ash = smoothstep(0.45, 0.75, t.g.add(vnG(p.mul(9.0).add(ctx.uTime.mul(0.05))).mul(0.15)))
          .mul(smoothstep(0.2, 0.9, d.b))
          .mul(0.55)
          .mul(float(1.0).sub(smoothstep(0.05, 0.35, h)));
        cov.mulAssign(float(1.0).sub(smoothstep(0.02, 0.25, h)));

        const sunOff = vec2(dot(ctx.uSun, E).div(float(6.2831853).mul(s)), dot(ctx.uSun, No).div(3.14159265)).mul(0.016);
        const difLegacy = smoothstep(-0.12, 0.5, sd).mul(clamp(float(0.86).add(t.r.sub(tx2(cu.add(sunOff)).r).mul(1.7)), 0.32, 1.25));
        const dif = difLegacy.toVar();

        // AAA 5 步立體積雲自陰影光線步進＋Beer-Powder 糖霜效應＋Henyey-Greenstein 前向銀邊散射
        const silverRim = float(0.0).toVar();
        const cloudSkyFill = vec3(0.0).toVar();
        If(uAAA.greaterThan(0.5), () => {
          const kCloud = vec2(float(0.15915494).div(s), 0.31830989);
          const so = vec2(dot(ctx.uSun, E), dot(ctx.uSun, No)).mul(kCloud);
          const c3Orb = select(
            uCloud3D.greaterThan(0.5),
            tCloud3D.sample(p.mul(6.8).add(vec3(ctx.uTime.mul(0.002), 0.0, ctx.uTime.mul(0.0012)))).level(0.0).r,
            float(0.5),
          );
          const topH = cov.mul(float(0.55).add(t.g.mul(0.75))).add(c3Orb.sub(0.5).mul(0.26).mul(uCloud3D));
          const occ = float(0.0).toVar();
          const slopeG = float(0.0).toVar();
          const slC = max(sd, 0.04).mul(38.0);
          for (let ci = 1; ci <= 5; ci++) {
            const x = float(ci * 0.0022 * (1.0 + ci * 0.38));
            const cc = ctx.tC.sample(cu.add(so.mul(x))).level(1.2);
            const ct = cc.r.mul(float(0.55).add(cc.g.mul(0.75)));
            if (ci <= 2) {
              slopeG.addAssign(topH.sub(ct).mul(ci === 1 ? 1.85 : 0.85));
            }
            occ.addAssign(max(ct.sub(topH).sub(x.mul(slC)), 0.0).mul(1.0 - ci * 0.12));
          }
          // Beer-Powder 多散射讓雲頂蓬鬆明亮、雲腹層層陰影立體分明
          const beer = exp(occ.negate().mul(2.45));
          const powder = float(1.0).sub(exp(cov.negate().mul(3.2))).mul(0.55).add(0.45);
          const lit3D = beer.mul(clamp(float(0.72).add(slopeG.mul(1.75)), 0.16, 1.32)).mul(powder);
          const muC = dot(vr, ctx.uSun);
          // 逆光雲緣銀邊高光（Silver Lining）
          silverRim.assign(
            float(1.0)
              .sub(smoothstep(0.12, 0.72, cov))
              .mul(pow(max(muC, 0.0), 5.0))
              .mul(smoothstep(-0.14, 0.28, sd))
              .mul(1.45),
          );
          const difAAA = smoothstep(-0.12, 0.45, sd).mul(lit3D.mul(0.95).add(0.03)).add(silverRim);
          dif.assign(mix(dif, difAAA, uAAA));
          // 雲底冷藍天光散射（與暖白雲頂形成冷暖立體色階）
          cloudSkyFill.assign(
            ctx.tAir.sample(ctx.airUV(float(1.012), sd)).level(0.0).rgb.mul(ctx.airB()).mul(AIR_H * 2.1).mul(ctx.uSunC).mul(uAAA),
          );
        });

        const scLegacy = mix(vec3(1.1, 0.52, 0.3), vec3(1.3, 1.28, 1.25), smoothstep(-0.05, 0.3, sd)).mul(ctx.uSunC);
        const scAAA = mix(vec3(1.55, 0.54, 0.22), vec3(1.18, 1.18, 1.2), smoothstep(-0.06, 0.26, sd)).mul(ctx.uSunC);
        const sc = mix(scLegacy, scAAA, uLook);
        const base = mix(mix(vec3(0.72, 0.73, 0.75), vec3(0.3, 0.22, 0.2), ctx.uLava), vec3(0.09, 0.08, 0.08), ash.div(ash.add(cov.mul(ctx.uCloud)).add(0.001)));
        dif.mulAssign(float(1.0).add(nr.mul(tx.sub(0.45).mul(1.5).sub(0.22))));
        if (VOL) {
          If(vk.greaterThan(0.0), () => {
            const mu = dot(vr, ctx.uSun);
            const hg = float(0.5775)
              .mul(pow(max(float(1.4225).sub(mu.mul(1.3)), 0.01), -1.5))
              .mul(0.7)
              .add(float(0.96).mul(pow(max(float(1.04).add(mu.mul(0.4)), 0.01), -1.5)).mul(0.3));
            dif.assign(
              mix(
                dif,
                smoothstep(-0.12, 0.4, sd)
                  .mul(float(0.2).add(vl.mul(0.8)))
                  .mul(float(0.45).add(vh.mul(0.6)))
                  .mul(float(0.55).add(tx.mul(0.8)))
                  .add(smoothstep(-0.1, 0.2, sd).mul(hg).mul(0.25).mul(vl).mul(float(1.25).sub(va))),
                vk,
              ),
            );
          });
        }
        dif.addAssign(smoothstep(-0.12, 0.5, sd).mul(clamp(dot(bTilt, ctx.uSun).negate().mul(0.7), -0.45, 0.3)));
        const c = base
          .mul(sc.mul(max(dif, 0.0)).add(cloudSkyFill).add(vec3(0.008, 0.012, 0.02).mul(mix(float(1.0).add(nr.mul(2.0)), float(0.35), uLook))))
          .toVar();
        If(ctx.uAny.w.greaterThan(0.5), () => {
          Loop(NL, ({ i }: any) => {
            If(float(i).greaterThanEqual(ctx.uAny.w), () => {
              Break();
            });
            const la = ctx.uLA.element(i);
            const lb = ctx.uLB.element(i);
            const L = la.xyz.sub(vP);
            c.addAssign(base.mul(lb).mul(0.2).div(float(1.0).add(dot(L, L).mul(la.w).mul(2.2))));
          });
        });
        If(uAAA.greaterThan(0.5).and(uXLCount.greaterThan(0.5)), () => {
          Loop(24, ({ i }: any) => {
            If(float(i).greaterThanEqual(uXLCount), () => {
              Break();
            });
            const la = uXLA.element(i);
            const lb = uXLB.element(i);
            const L = la.xyz.sub(vP);
            c.addAssign(base.mul(lb).mul(0.14).div(float(1.0).add(dot(L, L).mul(la.w).mul(2.2))));
          });
        });
        c.addAssign(base.mul(bFire).mul(0.35));
        If(ctx.uHot.greaterThan(0.0), () => {
          c.addAssign(base.mul(ctx.ember(vu)).mul(seep(cov.mul(4.0))).mul(mix(0.7, 2.2, smoothstep(1.1, 1.8, camLen))));
        });
        const ed = mix(smoothstep(0.0, 0.22, dot(p, V)), 1.0, vk);
        const al = clamp(cov.mul(ctx.uCloud).add(ash), 0.0, 0.94).mul(float(1.0).sub(ctx.uCrit)).mul(ed);
        const at = ctx.skySample(vP);
        out.assign(vec4(c.mul(float(1.0).sub(at.a)).add(at.rgb), al));
      });
      return out;
    }

    // ── 極致畫質（REAL = 1，對應 clouds-real.frag） ──
    const nr = ctx.uLook.z.mul(smoothstep(2.6, 1.5, camLen));
    const tx = float(0.5).toVar();
    If(vk.greaterThan(0.0), () => {
      If(va.greaterThan(0.01), () => {
        tx.assign(puff(p, 7.0).r.mul(0.5).add(puff(p.zxy, 31.0).r.mul(0.5)));
      });
    }).ElseIf(nr.greaterThan(0.01), () => {
      const q = p.add(vec3(ctx.uTime.mul(0.00022), 0.0, ctx.uTime.mul(0.00012)));
      tx.assign(
        ctx.trl(p, q, 16.0, ftBase).v.w.mul(0.5)
          .add(ctx.trl(p.zxy, q.zxy, 58.0, ftBase).v.w.mul(0.3))
          .add(ctx.trl(p.yzx, q.yzx, 170.0, ftBase).v.w.mul(0.2)),
      );
    });
    const cov = t.r.mul(select(abs(ctx.uLook.w.sub(4.0)).lessThan(0.5), float(0.22), float(1.0).sub(ctx.uLava.mul(0.55)))).toVar();
    cov.assign(max(cov.sub(float(1.0).sub(cov).mul(nr).mul(clamp(float(1.05).sub(tx.mul(1.9)), 0.0, 1.0)).mul(0.55)), 0.0));
    cov.assign(min(cov.mul(bMass).add(bRim.mul(0.22).mul(smoothstep(0.42, 0.75, t.g)).mul(t.r)), 1.2));
    cov.assign(mix(cov, va.mul(1.08), vk));

    If(ctx.uAny.x.greaterThan(0.5), () => {
      Loop(8, ({ i }: any) => {
        If(float(i).greaterThanEqual(ctx.uAny.x), () => {
          Break();
        });
        const o = ctx.uBore.element(i);
        If(o.w.greaterThan(0.0), () => {
          const bd = ctx.uBoreD.element(i);
          const cc = select(bd.x.greaterThanEqual(1.0), abs(dot(p, o.xyz)), dot(p, o.xyz));
          cov.mulAssign(smoothstep(o.w.mul(1.4), o.w.mul(4.0), acos(clamp(cc, -1.0, 1.0)).add(t.g.sub(0.5).mul(0.03))));
        });
      });
    });
    cov.mulAssign(float(1.0).sub(smoothstep(0.15, 0.8, d.b).mul(0.8)));
    const ash = smoothstep(0.45, 0.75, t.g.add(vnG(p.mul(9.0).add(ctx.uTime.mul(0.05))).mul(0.15)))
      .mul(smoothstep(0.2, 0.9, d.b))
      .mul(0.55)
      .mul(float(1.0).sub(smoothstep(0.05, 0.35, h)));
    cov.mulAssign(float(1.0).sub(smoothstep(0.02, 0.25, h)));

    const al0 = mix(float(1.0).sub(exp(cov.negate().mul(float(3.4).add(t.g.mul(1.4))))), cov, vk).mul(ctx.uCloud);
    If(al0.add(ash).lessThan(0.004), () => {
      Discard();
    });

    const k = vec2(float(0.15915494).div(s), 0.31830989);
    const so = vec2(dot(ctx.uSun, E), dot(ctx.uSun, No)).mul(k);
    const top = cov.mul(float(0.55).add(t.g.mul(0.75))).add(nr.mul(tx.sub(0.5)).mul(0.35));
    const occ = float(0.0).toVar();
    const gr = float(0.0).toVar();
    const sl = max(sd, 0.05).mul(42.0);
    If(sd.greaterThan(-0.2), () => {
      Loop({ start: 1, end: 7, type: 'int', name: 'i' }, ({ i }: any) => {
        const fi = float(i);
        const x = fi.mul(0.0016).mul(float(1.0).add(fi.mul(0.42)));
        const cc = ctx.tC.sample(cu.add(so.mul(x))).level(loReal);
        const ct = cc.r.mul(float(0.55).add(cc.g.mul(0.75)));
        If(i.lessThan(4), () => {
          gr.addAssign(top.sub(ct).mul(select(i.equal(1), float(1.5), float(0.7))));
        });
        occ.addAssign(max(ct.sub(top).sub(x.mul(sl)), 0.0).mul(float(1.0).sub(fi.mul(0.09))));
      });
    });

    const lit = exp(occ.negate().mul(2.1)).mul(
      clamp(float(0.74).add(gr.mul(1.5)).add(tx.sub(0.5).mul(nr).mul(0.9)).sub(dot(bTilt, ctx.uSun).mul(0.3)), 0.22, float(1.12).sub(min(bRim, 1.0).mul(0.25))),
    );
    const wrap = smoothstep(-0.1, 0.42, sd);
    const T = select(ctx.uAir.greaterThan(0.1), ctx.sunT(float(1.012), sd), vec3(1.0));
    const sc = vec3(1.62, 1.52, 1.42).mul(ctx.uSunC).mul(T);
    const skyl = ctx.tAir.sample(ctx.airUV(float(1.012), sd)).level(0.0).rgb.mul(ctx.airB()).mul(AIR_H * 3.2).mul(ctx.uSunC);
    const mu = dot(vr, ctx.uSun);
    const rimL = float(1.0).sub(smoothstep(0.1, 0.7, cov)).mul(pow(max(mu, 0.0), 6.0)).mul(1.6);
    const base = mix(mix(vec3(0.8, 0.81, 0.83), vec3(0.3, 0.22, 0.2), ctx.uLava), vec3(0.09, 0.08, 0.08), ash.div(ash.add(cov.mul(ctx.uCloud)).add(0.001)));
    const day = wrap.mul(lit.mul(0.86).add(0.05).add(rimL)).toVar();
    if (VOL) {
      If(vk.greaterThan(0.0), () => {
        const hg = float(0.5775)
          .mul(pow(max(float(1.4225).sub(mu.mul(1.3)), 0.01), -1.5))
          .mul(0.7)
          .add(float(0.96).mul(pow(max(float(1.04).add(mu.mul(0.4)), 0.01), -1.5)).mul(0.3));
        day.assign(
          mix(
            day,
            wrap
              .mul(float(0.16).add(vl.mul(0.84)))
              .mul(float(0.45).add(vh.mul(0.6)))
              .mul(float(0.55).add(tx.mul(0.8)))
              .add(smoothstep(-0.1, 0.2, sd).mul(hg).mul(0.25).mul(vl).mul(float(1.25).sub(va))),
            vk,
          ),
        );
      });
    }
    const c = base.mul(sc.mul(day).add(skyl.mul(0.75)).add(vec3(0.003, 0.0045, 0.008))).toVar();
    If(ctx.uAny.w.greaterThan(0.5), () => {
      Loop(NL, ({ i }: any) => {
        If(float(i).greaterThanEqual(ctx.uAny.w), () => {
          Break();
        });
        const la = ctx.uLA.element(i);
        const lb = ctx.uLB.element(i);
        const L = la.xyz.sub(vP);
        c.addAssign(base.mul(lb).mul(0.2).div(float(1.0).add(dot(L, L).mul(la.w).mul(2.2))));
      });
    });
    c.addAssign(base.mul(bFire).mul(0.35));
    If(ctx.uHot.greaterThan(0.0), () => {
      c.addAssign(base.mul(ctx.ember(vu)).mul(seep(cov.mul(4.0))).mul(mix(0.7, 2.2, smoothstep(1.1, 1.8, camLen))));
    });
    const al = clamp(al0.add(ash), 0.0, 0.97).mul(float(1.0).sub(ctx.uCrit)).mul(mix(smoothstep(0.0, 0.1, nv), 1.0, vk));
    const at = ctx.skySample(vP);
    return vec4(c.mul(float(1.0).sub(at.a)).add(at.rgb), al);
  })();

  return makeNodeMat({
    vertexNode: vert,
    fragmentNode: frag,
    uniforms: U,
    defines: VOL ? { VOL: volSteps } : {},
    transparent: true,
    depthWrite: false,
  });
}
