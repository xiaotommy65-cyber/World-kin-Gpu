/* ───────────── 行星地表 3D 位移與著色（planet.vert + planet.frag 原味 TSL 轉譯） ───────────── */
import * as TSL from 'three/tsl';
import { SEA_FAR, SLIM, aaaU } from '../../js/aaa';
import { GFX, TOUCH } from '../../js/core';
import { NL, NW } from '../../js/glsl';
import { each, makeNodeMat, modelWorldMatrix, positionLocal, refArr, refTex2D, refTexArray, refU, square } from '../helpers';
import { sampleSpaceIBL } from '../craft/ibl';
import { makeGrainLib } from '../lib/grain';
import { glMat3, h33 } from '../lib/noise';
import { film, hot } from '../lib/ramp';
import { AIR_H, bindPlanetU } from './air';

const {
  Fn,
  If,
  Loop,
  Break,
  Continue,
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
  sqrt,
  pow,
  exp,
  exp2,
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
  BRDF_EON,
  fwidth,
  modelViewMatrix,
  cameraProjectionMatrix,
  varying,
} = TSL as any;

const R2 = glMat3(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6);
const R3 = glMat3(0.6, 0.0, 0.8, 0.64, 0.6, -0.48, -0.48, 0.8, 0.36);
const R23 = glMat3(
  0.36 * 0.6 + -0.8 * 0.64 + 0.48 * -0.48,
  0.48 * 0.6 + 0.6 * 0.64 + 0.64 * -0.48,
  -0.8 * 0.6 + 0.0 * 0.64 + 0.6 * -0.48,
  0.36 * 0.0 + -0.8 * 0.6 + 0.48 * 0.8,
  0.48 * 0.0 + 0.6 * 0.6 + 0.64 * 0.8,
  -0.8 * 0.0 + 0.0 * 0.6 + 0.6 * 0.8,
  0.36 * 0.8 + -0.8 * -0.48 + 0.48 * 0.36,
  0.48 * 0.8 + 0.6 * -0.48 + 0.64 * 0.36,
  -0.8 * 0.8 + 0.0 * -0.48 + 0.6 * 0.36,
);

// 行向量乘正交矩陣 v * M = transpose(M) * v
const mulRowR2 = (v: any) =>
  vec3(
    dot(v, vec3(0.36, 0.48, -0.8)),
    dot(v, vec3(-0.8, 0.6, 0.0)),
    dot(v, vec3(0.48, 0.64, 0.6)),
  );
const mulRowR3 = (v: any) =>
  vec3(
    dot(v, vec3(0.6, 0.0, 0.8)),
    dot(v, vec3(0.64, 0.6, -0.48)),
    dot(v, vec3(-0.48, 0.8, 0.36)),
  );
const mulRowR23 = (v: any) => mulRowR3(mulRowR2(v));

const lamp: any = /*@__PURE__*/ Fn(([x]: any) => {
  const i = floor(x);
  const h = h33(i.add(0.5));
  const d = length(fract(x).sub(0.5).sub(h.sub(0.5).mul(0.5)));
  const z = float(0.12).add(h.x.mul(h.x).mul(0.22));
  const hy2 = h.y.mul(h.y);
  return smoothstep(z, z.mul(0.25), d).mul(float(2.6).add(hy2.mul(hy2).mul(30.0)));
});

export function createPlanetMat(U: Record<string, any>, defines: Record<string, number> = {}) {
  const QUIET = !!defines.QUIET;
  const AFAR = !!defines.AFAR;
  const REAL = !!GFX.real;
  /* 手機：每個點要留多少位子看整支著色器，用不到的段落也算在內，所以編譯前就拿掉。
     實拍岩石貼圖本來就不在手機的分級裡；離得遠的微浮雕照原版不畫，遠看才能換成 AFAR 那支 */
  const LITE = TOUCH && !REAL;

  const ctx = bindPlanetU(U);
  const uAAA = refU(aaaU.uAAA, 'float');
  const uLook = refU(aaaU.uLook, 'float');
  const tIBL = refTex2D(aaaU.tIBL);
  const uIBL = refU(aaaU.uIBL, 'float');
  // D1 WebGPU Compute 2D FFT 物理海洋 + D2 Poly Haven CC0 實拍掃描 PBR 多生態微材質陣列
  const tOcean = refTex2D(aaaU.tOcean);
  const uOceanFFT = refU(aaaU.uOceanFFT, 'float');
  const tBioDiff = refTexArray(aaaU.tBioDiff);
  const tBioNorm = refTexArray(aaaU.tBioNorm);
  const uBioPBR = refU(aaaU.uBioPBR, 'float');
  // D6 WebGPU Compute 零延遲熔岩熱擴散與彈坑餘輝覆蓋層（總計 15 張 <= 16 上限）
  const tLava = refTex2D(aaaU.tLava);
  const uLavaGPU = refU(aaaU.uLavaGPU, 'float');
  // Phase 2E #2：24 盞擴充動態戰場點光（0 額外貼圖插槽）
  const uXLA = refArr(aaaU.uXLA, 'vec4');
  const uXLB = refArr(aaaU.uXLB, 'vec3');
  const uXLCount = refU(aaaU.uXLCount, 'float');
  const { vn4, vnG, fbmG } = makeGrainLib(ctx.tN);

  const vP = varying(vec3(0.0), 'vPlP');
  const vD = varying(vec3(0.0), 'vPlD');

  // ── Vertex Shader (planet.vert) ──
  const vert = Fn(() => {
    const pos = positionLocal;
    const d = length(ctx.uCam);
    const C = ctx.uCam.div(d);
    const up = select(abs(C.y).lessThan(0.9), vec3(0.0, 1.0, 0.0), vec3(1.0, 0.0, 0.0));
    const X = normalize(cross(up, C));
    const Y = cross(C, X);
    const f = pos.z.mul(ctx.capOf(d));
    const p = C.mul(cos(f)).add(X.mul(pos.x).add(Y.mul(pos.y)).mul(sin(f)));
    const u = ctx.uvAt(p);
    const g = select(p.y.greaterThan(ctx.uHeal), float(0.0), ctx.dent(u).g);
    vD.assign(p);

    const r = float(1.0).add(ctx.lift(u)).sub(g.mul(0.05)).toVar();
    if (!QUIET) {
      Loop(NW, ({ i }: any) => {
        const wb = ctx.uWB.element(i);
        If(wb.w.greaterThan(0.0), () => {
          const wa = ctx.uWA.element(i);
          const x = acos(clamp(dot(p, wa.xyz), -1.0, 1.0)).sub(wa.w).div(wb.w);
          r.addAssign(exp(x.mul(x).negate()).mul(0.006).mul(min(length(wb.rgb), 2.0)));
        });
      });
    }
    const q = p.mul(r).toVar();
    Loop(3, ({ i }: any) => {
      const bh = ctx.uBH.element(i);
      If(bh.w.greaterThan(0.0), () => {
        const dv = bh.xyz.sub(q);
        const l = length(dv);
        q.addAssign(dv.div(max(l, 1e-5)).mul(bh.w).mul(0.075).mul(exp(l.mul(l).negate().mul(9.0))));
      });
    });
    vP.assign(q);
    return cameraProjectionMatrix.mul(modelViewMatrix).mul(vec4(q, 1.0));
  })();

  // ── Fragment Shader (planet.frag) ──
  const uHurt = QUIET ? float(0.0) : ctx.uHurt;
  const uPit = QUIET ? float(0.0) : ctx.uPit;
  const uHot = QUIET ? float(0.0) : ctx.uHot;
  const uFrac = QUIET ? float(0.0) : ctx.uFrac;
  const uCrit = QUIET ? float(0.0) : ctx.uCrit;
  const dentF = (u: any) => (QUIET ? vec3(0.0) : ctx.dent(u));
  const glowF = (u: any) => (QUIET ? vec2(0.0) : ctx.glow(u));

  const dig = (d: any) =>
    d.g.mul(0.055).add(uPit.mul(d.g.mul(0.038).sub(float(0.004).mul(smoothstep(0.2, 0.9, d.r)).mul(smoothstep(0.45, 0.0, d.g)))));

  const hh = (u: any) => ctx.tA.sample(u).level(0.0).a.mul(0.034).sub(dig(dentF(u)));

  const frag = Fn(() => {
    const pD = normalize(vD);
    const vUvRaw = ctx.uvAt(pD);
    const oWrap = fract(vUvRaw.x);
    const fwWrap = fwidth(oWrap);
    const fwRaw = fwidth(vUvRaw.x);
    const vUv = vec2(select(fwWrap.lessThan(fwRaw.sub(1e-5)), oWrap, vUvRaw.x), vUvRaw.y);

    // 預先在統一控制流內計算導數（WGSL 規範）
    const pInit = normalize(vP);
    const ft = ctx.foot(pInit);

    const p = pInit.toVar();
    const s = max(sqrt(max(float(1.0).sub(p.y.mul(p.y)), 0.0)), 0.03).toVar();
    const E = vec3(p.z, 0.0, p.x.negate()).div(s).toVar();
    const No = cross(p, E).toVar();

    // 坑洞視差
    const pv = vec2(0.0).toVar();
    const pit = float(1.0).toVar();
    if (!QUIET) {
      If(uPit.greaterThan(0.0).and(p.y.lessThan(ctx.uHeal)).and(s.greaterThan(0.12)), () => {
        const d = dentF(vUv).toVar();
        If(d.g.greaterThan(0.012), () => {
          const k = vec2(float(0.15915494).div(s), 0.31830989).toVar();
          const v = normalize(vP.sub(ctx.uCam));
          const vz = min(dot(v, p), -0.06);
          const z = d.g.mul(-0.05).toVar();
          const x = float(0.0).toVar();
          const q = vec2(dot(v, E), dot(v, No));
          const l = length(q).toVar();
          const c = float(1.0).div(l.mul(1.3).sub(vz));
          const ep = float(0.0002).add(length(vP.sub(ctx.uCam)).mul(0.0007));
          Loop(9, () => {
            const h = z.add(x.mul(vz)).add(x.mul(x).mul(l).mul(l).mul(0.5)).add(dig(d));
            If(h.lessThan(ep), () => {
              Break();
            });
            x.assign(min(x.add(h.mul(c)), 0.2));
            d.assign(dentF(vUv.add(q.mul(k).mul(x))));
          });
          pv.assign(q.mul(k).mul(x));
          p.assign(normalize(p.add(E.mul(q.x).add(No.mul(q.y)).mul(x))));
          s.assign(max(sqrt(max(float(1.0).sub(p.y.mul(p.y)), 0.0)), 0.03));
          E.assign(vec3(p.z, 0.0, p.x.negate()).div(s));
          No.assign(cross(p, E));
          const e = dot(p, ctx.uSun).toVar();
          If(e.greaterThan(0.02), () => {
            z.assign(dig(d).negate());
            const o = vec2(dot(ctx.uSun, E), dot(ctx.uSun, No)).toVar();
            l.assign(max(length(o), 0.02));
            o.mulAssign(k.div(l));
            e.divAssign(l);
            const L = min(z.negate().div(e), 0.2);
            const m = float(0.0).toVar();
            Loop({ start: 1, end: 4, type: 'int', name: 'i' }, ({ i }: any) => {
              const a0 = float(i).mul(0.3333);
              const a = L.mul(a0).mul(a0);
              m.assign(max(m, dig(dentF(vUv.add(pv).add(o.mul(a)))).negate().sub(z).sub(a.mul(e)).div(float(0.009).add(a.mul(0.2)))));
            });
            pit.assign(float(1.0).sub(smoothstep(0.0, 1.0, m).mul(0.78).mul(smoothstep(0.01, 0.1, d.g))));
          });
        });
      });
    }

    const na = vn4(p.mul(62.0));
    const nb = vn4(p.mul(150.0));
    const n1 = na.r;
    const n2 = na.g;
    const n3 = nb.r;

    const outRgb = vec3(0.0).toVar();
    const earlyHit = float(0.0).toVar();
    const rim = float(0.0).toVar();

    // 貫穿孔（QUIET 時整段跳過）
    if (!QUIET) {
      If(ctx.uAny.x.greaterThan(0.5), () => {
        each(8, ctx.uAny.x, (i: any) => {
          If(earlyHit.greaterThan(0.5), () => {
            Continue();
          });
          const o = ctx.uBore.element(i);
          If(o.w.lessThanEqual(0.0).or(p.y.greaterThan(ctx.uHeal)), () => {
            Continue();
          });
          const bd = ctx.uBoreD.element(i);
          const D = bd.x;
          const ax = o.xyz.toVar();
          const cc = dot(p, ax).toVar();
          If(D.greaterThanEqual(1.0).and(cc.lessThan(0.0)), () => {
            ax.assign(ax.negate());
            cc.assign(cc.negate());
          });
          If(cc.lessThan(0.9), () => {
            Continue();
          });
          const z0 = dot(vP, ax);
          const pp = vP.sub(ax.mul(z0));
          const rr = length(pp);
          const R = o.w.mul(float(0.86).add(n1.mul(0.3)));
          If(rr.lessThan(R), () => {
            const v = normalize(vP.sub(ctx.uCam));
            const vz = dot(v, ax);
            const vq = v.sub(ax.mul(vz));
            const A = dot(vq, vq).add(1e-7);
            const B = dot(pp, vq);
            const tt = B.negate().add(sqrt(max(B.mul(B).sub(A.mul(rr.mul(rr).sub(R.mul(R)))), 0.0))).div(A);
            const dd = tt.negate().mul(vz);
            const w = vP.add(v.mul(tt));
            const k = vnG(w.mul(46.0)).mul(0.6).add(vnG(w.mul(120.0)).mul(0.4));
            const h = bd.y;
            If(dd.greaterThan(D.mul(2.0)), () => {
              If(D.greaterThanEqual(1.0), () => {
                Discard();
              });
              outRgb.assign(hot(float(0.62).add(h.mul(0.38))).mul(float(0.7).add(k.mul(0.7))).mul(float(0.5).add(h.mul(1.6))));
              earlyHit.assign(1.0);
            }).Else(() => {
              const man = smoothstep(0.02, 0.16, dd);
              const cor = smoothstep(0.55, 0.8, dd).mul(smoothstep(1.45, 1.2, dd));
              const wl = mix(
                vec3(0.05, 0.038, 0.032).mul(k.add(0.5)).mul(float(1.0).sub(dd.mul(6.0))),
                hot(float(0.42).add(k.mul(0.26)).add(cor.mul(0.36)).add(h.mul(0.25))).mul(float(0.55).add(k.mul(0.7)).add(cor)),
                man,
              ).add(hot(h.mul(0.7)).mul(h).mul(0.5));
              outRgb.assign(max(wl, 0.0));
              earlyHit.assign(1.0);
            });
          }).Else(() => {
            rim.assign(max(rim, smoothstep(R.mul(2.1), R, rr).mul(float(0.35).add(bd.y.mul(0.65)))));
          });
        });
      });
    }

    const gas = step(abs(ctx.uLook.w.sub(4.0)), 0.5);
    const cty = step(6.5, ctx.uLook.w);
    const camLen = length(ctx.uCam);
    // T2 解除軌道微細節封印：WebGPU AAA 在軌道距離（d >= 2.7）仍保有微浮雕與地質凹陷陰影，徹底擺脫水彩平滑球感
    const nrBase = AFAR ? float(0.0) : ctx.uLook.z.mul(smoothstep(REAL ? 2.3 : 2.7, 1.5, camLen));
    const nr = AFAR ? float(0.0) : LITE ? nrBase : max(nrBase, ctx.uLook.z.mul(0.48).mul(uAAA).mul(smoothstep(6.8, 2.1, camLen)));
    const cl = AFAR ? float(0.0) : gas.mul(smoothstep(2.6, 1.35, camLen));

    const uvBase = vUv.add(pv).toVar();
    // T2 低空 4 步陡峭視差遮蔽映射（Low-Altitude Relief Parallax）：飛近山脈、峽谷與岩壁時拉出真實 3D 雕刻立體深度
    if (!SLIM) If(uAAA.greaterThan(0.5).and(gas.lessThan(0.5)).and(cty.lessThan(0.5)).and(camLen.lessThan(1.62)).and(s.greaterThan(0.14)), () => {
      const pomFade = smoothstep(1.62, 1.15, camLen);
      const Vdir = normalize(ctx.uCam.sub(vP));
      const vz = max(dot(Vdir, p), 0.24);
      const tangStep = vec2(dot(Vdir, E).div(float(6.2831853).mul(s)), dot(Vdir, No).div(3.14159265))
        .div(vz)
        .mul(0.0085)
        .mul(pomFade);
      const curUv = uvBase.toVar();
      const layerH = float(0.85).toVar();
      const dLayer = float(0.22);
      Loop(4, () => {
        const hSample = ctx.tA.sample(curUv).level(0.0).a;
        const above = step(hSample, layerH).toVar();
        curUv.subAssign(tangStep.mul(0.25).mul(above));
        layerH.subAssign(dLayer.mul(above));
      });
      // 僅對陸地高地套用視差偏移（保持海面平順不拉扯）
      // 推過去的那一點如果是海，就不要推：不然小島會被旁邊的海水蓋掉
      const landW = float(1.0).sub(ctx.tB.sample(uvBase).level(0.0).g).mul(float(1.0).sub(ctx.tB.sample(curUv).level(0.0).g));
      uvBase.assign(mix(uvBase, curUv, landW.mul(pomFade)));
    });
    const du = uvBase.add(vec2(n1, n2).sub(0.5).mul(vec2(float(0.0021).div(s), 0.0042))).toVar();
    If(gas.greaterThan(0.5), () => {
      const q = p.mul(vec3(5.0, 16.0, 5.0));
      uvBase.x.addAssign(
        vnG(q.add(vec3(ctx.uTime.mul(0.05), 0.0, 0.0)))
          .sub(0.5)
          .mul(0.012)
          .add(vnG(q.mul(3.1).sub(vec3(ctx.uTime.mul(0.09), 0.0, 0.0))).sub(0.5).mul(0.004)),
      );
      uvBase.y.addAssign(vnG(q.mul(1.7).add(vec3(0.0, ctx.uTime.mul(0.04), 9.0))).sub(0.5).mul(0.003));
    });

    const dv = float(0.5).toVar();
    const m1 = float(0.5).toVar();
    const m2 = float(0.5).toVar();
    const m3 = float(0.5).toVar();
    const low = float(0.0).toVar();
    const dg = vec3(0.0).toVar();
    const t1 = vec4(0.0, 0.0, 0.0, 0.5).toVar();
    const t2 = vec4(0.0, 0.0, 0.0, 0.5).toVar();
    const t3 = vec4(0.0, 0.0, 0.0, 0.5).toVar();

    if (!AFAR) {
      If(nr.greaterThan(0.01).and(cty.greaterThan(0.5)), () => {
        const r2 = ctx.trl(p, p, 23.0, ft);
        const r3 = ctx.trl(p, p, 97.0, ft);
        t2.assign(r2.v); m2.assign(r2.m);
        t3.assign(r3.v); m3.assign(r3.m);
        dg.assign(t2.xyz.mul(0.5).add(t3.xyz.mul(0.5)));
        dv.assign(t2.w.mul(0.5).add(t3.w.mul(0.5)));
      }).ElseIf(nr.greaterThan(0.01), () => {
        const q23 = R23.mul(p);
        low.assign(select(ctx.uLava.greaterThan(0.5), float(0.0), smoothstep(1.42, 1.22, camLen)));
        If(ctx.uLava.lessThan(0.5), () => {
          If(low.greaterThan(0.0), () => {
            const r1 = ctx.trl(q23, q23, 830.0, ft);
            t1.assign(r1.v); m1.assign(r1.m);
          });
        }).Else(() => {
          const k = smoothstep(0.4, 0.6, vnG(p.mul(4.3).add(3.0)));
          If(k.lessThan(1.0), () => {
            const r1 = ctx.trl(p, p, 7.0, ft);
            t1.assign(r1.v); m1.assign(r1.m);
          });
          If(k.greaterThan(0.0), () => {
            const r1b = ctx.trl(q23, q23, 5.3, ft);
            const t1b = vec4(mulRowR23(r1b.v.xyz), r1b.v.w);
            t1.assign(mix(t1, t1b, k));
            m1.assign(mix(m1, r1b.m, k));
          });
        });
        const q2 = R2.mul(p);
        const r2 = ctx.trl(q2, q2, 37.0, ft);
        t2.assign(vec4(mulRowR2(r2.v.xyz), r2.v.w)); m2.assign(r2.m);
        const q3 = R3.mul(p);
        const r3 = ctx.trl(q3, q3, 190.0, ft);
        t3.assign(vec4(mulRowR3(r3.v.xyz), r3.v.w)); m3.assign(r3.m);
        If(low.greaterThan(0.0), () => {
          t1.xyz.assign(mulRowR23(t1.xyz));
        });
        const wk = select(ctx.uLava.greaterThan(0.5), float(1.0), low);
        t1.assign(mix(vec4(0.0, 0.0, 0.0, 0.5), t1, wk));
        m1.assign(mix(0.5, m1, wk));
        dg.assign(t1.xyz.mul(mix(0.35, 0.65, low)).add(t2.xyz.mul(0.7)).add(t3.xyz.mul(0.7)));
        dv.assign(t1.w.mul(0.4).add(t2.w.mul(0.35)).add(t3.w.mul(0.25)));
        uvBase.addAssign(
          na.ba
            .sub(0.5)
            .mul(0.0011)
            .add(nb.ba.sub(0.5).mul(0.0007))
            .add(vec2(m2, m3).sub(0.5).mul(0.0022))
            .mul(vec2(float(1.0).div(s), 2.0))
            .mul(0.32)
            .mul(nr)
            .mul(float(1.0).sub(gas))
            .mul(float(1.0).sub(step(5.5, ctx.uLook.w).mul(0.85))),
        );
      });
    }

    // 統一控制流內讀基礎貼圖（tA 帶 cl*3.2 bias、tB、tC、雲影 tC、tAir）
    const a = ctx.tA.sample(uvBase).bias(cl.mul(3.2));
    const bRaw = ctx.tB.sample(uvBase);
    const b = bRaw.toVar();
    const tCBase = ctx.tC.sample(uvBase).level(0.0);
    const sd = dot(p, ctx.uSun);
    // T3 略微拉大 AAA 雲影視差位移（1.22×），讓浮在高空的雲層與底下銳利地貌拉出明顯立體高度差
    const so = vec2(dot(ctx.uSun, E).div(float(6.2831853).mul(s)), dot(ctx.uSun, No).div(3.14159265)).mul(mix(0.0135, 0.0168, uAAA)).div(max(sd, 0.18));
    const cloudShadowTex = ctx.tC.sample(vUv.add(so.mul(REAL ? 0.8 : 1.0)).add(vec2(ctx.uCloudRot, 0.0))).level(0.0).r;
    const airTex = ctx.tAir.sample(ctx.airUV(float(1.0), sd)).level(0.0);

    If(earlyHit.lessThan(0.5), () => {
      // 冰霜
      const fz = float(0.0).toVar();
      if (!QUIET) {
        If(ctx.uAny.y.greaterThan(0.5), () => {
          const fn = vnG(p.mul(13.0)).sub(0.5).mul(0.13).add(n1.sub(0.5).mul(0.035)).toVar();
          each(6, ctx.uAny.y, (i: any) => {
            const o = ctx.uFz.element(i);
            If(o.w.greaterThan(0.0), () => {
              const x = acos(clamp(dot(p, o.xyz), -1.0, 1.0)).add(fn);
              fz.assign(max(fz, smoothstep(o.w, o.w.sub(0.07), x)));
            });
          });
          If(p.y.greaterThan(ctx.uHeal), () => {
            fz.assign(0.0);
          });
        });
      }

      if (!AFAR) {
        If(nr.greaterThan(0.01), () => {
          const k = smoothstep(0.34, 0.66, b.g.add(m2.sub(0.5).mul(select(ctx.uWear.greaterThan(0.0), float(0.16), float(0.35)))));
          b.g.assign(mix(b.g, mix(k, min(b.g, k), ctx.uLava), nr.mul(float(1.0).sub(gas))));
        });
      }

      const keep = float(1.0).sub(smoothstep(ctx.uHeal.sub(0.01), ctx.uHeal.add(0.01), p.y));
      const d = dentF(du).mul(keep);
      const ht = glowF(du).mul(keep);
      const d0 = dentF(uvBase);
      const dl = float(0.0032);
      const h0 = a.a.mul(0.034).sub(dig(d0));
      const g = vec2(0.0).toVar();
      const cut = ctx.uWear.greaterThan(0.0);
      If(cut, () => {
        g.assign(tCBase.ba.sub(0.5).mul(ctx.uWear).mul(select(uHurt.greaterThan(0.0), float(1.0), float(1.65))));
      });
      If(cut.not().or(uHurt.greaterThan(0.0)), () => {
        g.addAssign(
          vec2(
            hh(uvBase.add(vec2(dl.div(float(6.2831853).mul(s)), 0.0))).sub(h0),
            hh(uvBase.add(vec2(0.0, dl.div(3.14159265)))).sub(h0),
          ).div(dl),
        );
      });
      if (REAL) {
        If(abs(ctx.uLook.w.sub(3.0)).lessThan(0.5).and(ctx.uWear.lessThanEqual(0.0)), () => {
          g.mulAssign(2.0);
        });
        g.addAssign(vec2(n3, nb.g).sub(0.5).mul(float(0.02).add(d.r.mul(0.5))).mul(float(1.0).sub(b.g.mul(float(1.0).sub(d.r)).mul(float(1.0).sub(ctx.uLava)))));
      } else {
        g.addAssign(vec2(n3, nb.g).sub(0.5).mul(float(0.1).add(d.r.mul(0.5))).mul(float(1.0).sub(b.g.mul(float(1.0).sub(d.r)).mul(float(1.0).sub(ctx.uLava)))));
      }
      g.mulAssign(float(1.0).sub(gas.mul(smoothstep(2.7, 1.5, camLen))));

      const a2 = a.rgb.mul(a.rgb);
      const veg = smoothstep(0.004, 0.03, a2.g.sub(a2.r)).mul(float(1.0).sub(ctx.uLava)).mul(float(1.0).sub(b.g));
      const steep = smoothstep(0.12, 0.62, length(g));
      const snow = smoothstep(0.22, 0.5, min(a2.r, min(a2.g, a2.b))).mul(float(1.0).sub(ctx.uLava));
      const amp = mix(
        1.0,
        mix(float(0.3).add(max(low, veg).mul(0.35)), 1.25, steep).mul(float(1.0).sub(snow.mul(0.65))),
        float(1.0).sub(cty).mul(float(1.0).sub(step(5.5, ctx.uLook.w).mul(0.6))),
      );

      const cav = AFAR
        ? float(0.0)
        : select(
            gas.greaterThan(0.5).or(nr.lessThan(0.01)),
            float(0.0),
            nr.mul(clamp(a.a.sub(ctx.tA.sample(uvBase).level(GFX.map > 2048 ? 6.5 : 5.5).a).mul(9.0), -1.0, 1.0)),
          );
      const open = float(1.0).add(cav.mul(select(cav.lessThan(0.0), float(0.55), float(0.22))));

      const bump = vec3(0.0).toVar();
      if (!AFAR) {
        If(nr.greaterThan(0.01), () => {
          const w = b.g.mul(float(1.0).sub(ctx.uLava)).mul(float(1.0).sub(smoothstep(0.1, 0.5, d.r)));
          const dgLocal = dg.toVar();
          If(w.greaterThan(0.01), () => {
            const wv1 = ctx.trl(p, p.add(vec3(ctx.uTime.mul(0.0004), 0.0, ctx.uTime.mul(0.0003))), 90.0, ft).v.xyz;
            const wv2 = ctx.trl(p, p.sub(vec3(0.0, ctx.uTime.mul(0.0002), ctx.uTime.mul(0.0003))), 310.0, ft).v.xyz;
            dgLocal.assign(mix(dgLocal, wv1.add(wv2.mul(0.7)).mul(0.12), w));
          });
          bump.assign(
            dgLocal
              .sub(p.mul(dot(dgLocal, p)))
              .mul(nr)
              .mul(ctx.uDet)
              .mul(amp)
              .mul(mix(0.42, 1.0, smoothstep(1.62, 1.18, camLen))),
          );
          if (REAL) {
            bump.mulAssign(mix(0.3, 1.0, smoothstep(2.0, 1.25, camLen)));
          }
        });
      }

      // T2 軌道＋低空強化地形微法線與分區生態專屬程序浮雕（沙丘風紋／沉積岩層理／森林樹冠斑駁）
      const gScale = mix(1.25, 1.88, uAAA);
      const bumpScale = mix(1.0, 1.52, uAAA);
      const V = normalize(ctx.uCam.sub(vP));
      const ck = b.a;
      const water = b.g.mul(float(1.0).sub(ctx.uLava)).mul(float(1.0).sub(smoothstep(0.1, 0.5, d.r))).toVar();

      // 分區生態微紋理（不需額外貼圖，12 型星球全部受惠）
      const aridMask = smoothstep(0.012, 0.075, a2.r.sub(a2.g.mul(1.12)))
        .mul(float(1.0).sub(water))
        .mul(float(1.0).sub(ctx.uLava))
        .mul(float(1.0).sub(gas))
        .mul(float(1.0).sub(cty));
      const cliffMask = steep.mul(float(1.0).sub(water)).mul(float(1.0).sub(gas)).mul(float(1.0).sub(cty));
      const dunePhase = dot(p.mul(310.0), vec3(0.72, 0.36, 0.59)).add(vnG(p.mul(52.0)).mul(4.6));
      const duneWave = sin(dunePhase);
      const strataWave = sin(a.a.mul(175.0).add(n1.mul(4.2)));
      const bioFade = smoothstep(4.2, 1.25, camLen).mul(uAAA);
      const bioBump = E.mul(cos(dunePhase).mul(aridMask).mul(0.085))
        .add(No.mul(cos(a.a.mul(175.0).add(n1.mul(4.2))).mul(cliffMask).mul(0.13)))
        .mul(bioFade);

      const N = normalize(p.sub(E.mul(g.x).mul(gScale)).sub(No.mul(g.y).mul(gScale)).sub(bump.mul(bumpScale)).sub(bioBump)).toVar();
      const landRough = float(0.82).toVar();
      const pbrBlend = float(0.0).toVar();

      const al = a2.mul(float(0.86).add(n3.mul(0.28))).toVar();

      // D2：Poly Haven CC0 1.0 實拍掃描 PBR 多生態雙尺度球面三平面混貼（徹底打破 4K 星球 1px=10km 解析度牆）
      if (!LITE) If(uAAA.greaterThan(0.5).and(uBioPBR.greaterThan(0.5)).and(gas.lessThan(0.5)).and(cty.lessThan(0.5)).and(water.lessThan(0.92)).and(camLen.lessThan(3.2)), () => {
        const pbrFade = smoothstep(3.2, 1.26, camLen).mul(float(1.0).sub(smoothstep(0.05, 0.92, water)));
        pbrBlend.assign(pbrFade);
        If(pbrFade.greaterThan(0.01), () => {
          // 球面三平面混合權重（避免經緯極點拉扯）
          const aw = abs(p);
          const pw = aw.mul(aw).mul(aw).mul(aw);
          const tw = pw.div(max(pw.x.add(pw.y).add(pw.z), float(1e-5)));
          const sA = float(280.0);
          const sB = float(1100.0);
          const bClose = smoothstep(1.45, 1.06, camLen).mul(0.62);
          // 顯式 LOD（100% WGSL uniform control flow 安全，消除三平面 Mip 接縫）
          const lodA = clamp(log2(max(camLen.sub(1.0), float(0.008)).mul(52.0)), float(0.0), float(5.0));
          const lodB = clamp(log2(max(camLen.sub(1.0), float(0.008)).mul(160.0)), float(0.0), float(5.0));
          const uvX = p.yz;
          const uvY = p.xz;
          const uvZ = p.xy;

          const sampleBio = (layerIdx: number, meanLin: number) => {
            const dX = tBioDiff.sample(uvX.mul(sA)).depth(layerIdx).level(lodA).rgb;
            const dY = tBioDiff.sample(uvY.mul(sA)).depth(layerIdx).level(lodA).rgb;
            const dZ = tBioDiff.sample(uvZ.mul(sA)).depth(layerIdx).level(lodA).rgb;
            const diffA = dX.mul(tw.x).add(dY.mul(tw.y)).add(dZ.mul(tw.z));

            const nX = tBioNorm.sample(uvX.mul(sA)).depth(layerIdx).level(lodA).rgb;
            const nY = tBioNorm.sample(uvY.mul(sA)).depth(layerIdx).level(lodA).rgb;
            const nZ = tBioNorm.sample(uvZ.mul(sA)).depth(layerIdx).level(lodA).rgb;
            const nrmA = nX.mul(tw.x).add(nY.mul(tw.y)).add(nZ.mul(tw.z));

            const diffMix = diffA.toVar();
            const nrmMix = nrmA.toVar();
            If(bClose.greaterThan(0.01), () => {
              const dX2 = tBioDiff.sample(uvX.mul(sB)).depth(layerIdx).level(lodB).rgb;
              const dY2 = tBioDiff.sample(uvY.mul(sB)).depth(layerIdx).level(lodB).rgb;
              const dZ2 = tBioDiff.sample(uvZ.mul(sB)).depth(layerIdx).level(lodB).rgb;
              const diffB = dX2.mul(tw.x).add(dY2.mul(tw.y)).add(dZ2.mul(tw.z));
              const nX2 = tBioNorm.sample(uvX.mul(sB)).depth(layerIdx).level(lodB).rgb;
              const nY2 = tBioNorm.sample(uvY.mul(sB)).depth(layerIdx).level(lodB).rgb;
              const nZ2 = tBioNorm.sample(uvZ.mul(sB)).depth(layerIdx).level(lodB).rgb;
              const nrmB = nX2.mul(tw.x).add(nY2.mul(tw.y)).add(nZ2.mul(tw.z));
              diffMix.assign(mix(diffA, diffB, bClose));
              nrmMix.assign(mix(nrmA, nrmB, bClose));
            });

            // 轉線性並依實測均亮正規化為無偏高頻微細節（保留 4K 大陸巨觀色調，注入真實岩石／砂粒／冰裂／樹冠結構）
            const lin = diffMix.mul(diffMix);
            const lum = dot(lin, vec3(0.299, 0.587, 0.114));
            const detail = clamp(lum.div(float(meanLin)), float(0.48), float(1.62));
            return { detail, nxy: nrmMix.xy.mul(2.0).sub(1.0), rough: nrmMix.z };
          };

          // 生態權重計算（跳過 < 0.04 的層確保即時效能）
          const isIceType = step(abs(ctx.uLook.w.sub(2.0)), float(0.5));
          const wIce = clamp(max(max(snow, fz), isIceType.mul(0.85)), float(0.0), float(1.0));
          const wBasalt = clamp(max(ctx.uLava, smoothstep(0.05, 0.48, d.r)).mul(float(1.0).sub(wIce)), float(0.0), float(1.0));
          const wCliff = clamp(steep.mul(float(1.0).sub(wIce)).mul(float(1.0).sub(wBasalt)), float(0.0), float(1.0));
          const wSand = clamp(aridMask.mul(float(1.0).sub(wCliff)).mul(float(1.0).sub(wIce)).mul(float(1.0).sub(wBasalt)), float(0.0), float(1.0));
          const wForest = clamp(veg.mul(float(1.0).sub(wCliff)).mul(float(1.0).sub(wIce)).mul(float(1.0).sub(wBasalt)), float(0.0), float(1.0));
          const wUsed = wIce.add(wBasalt).add(wCliff).add(wSand).add(wForest);
          const wBaseCliff = max(float(1.0).sub(wUsed), float(0.0)).add(wCliff);

          const accDetail = float(0.0).toVar();
          const accNxy = vec2(0.0).toVar();
          const accRough = float(0.0).toVar();
          const accW = float(0.0).toVar();

          const accum = (w: any, layerIdx: number, meanLin: number, nrmGain: number) => {
            If(w.greaterThan(0.04), () => {
              const sBio = sampleBio(layerIdx, meanLin);
              accDetail.addAssign(sBio.detail.mul(w));
              accNxy.addAssign(sBio.nxy.mul(w).mul(nrmGain));
              accRough.addAssign(sBio.rough.mul(w));
              accW.addAssign(w);
            });
          };

          // meanLin 依實測 Poly Haven sRGB 平均亮度平方校準（cliff:0.13, sand:0.34, basalt:0.05, ice:0.28, forest:0.14）
          accum(wBaseCliff, 0, 0.13, 1.05);
          accum(wSand, 1, 0.34, 0.72);
          accum(wBasalt, 2, 0.05, 1.12);
          accum(wIce, 3, 0.28, 0.68);
          accum(wForest, 4, 0.14, 0.85);

          const invW = float(1.0).div(max(accW, float(1e-4)));
          const fDet = accDetail.mul(invW);
          const fNxy = accNxy.mul(invW);
          const fRough = accRough.mul(invW);

          // 海岸濕潤帶粗糙度壓低（讓浪花拍打的濕岩岸微泛真實濕光）
          const wetShore = smoothstep(0.005, 0.12, b.g).mul(float(1.0).sub(water)).mul(float(1.0).sub(ctx.uLava));
          landRough.assign(clamp(mix(fRough, float(0.24), wetShore.mul(0.7)), float(0.18), float(0.98)));

          // 注入實拍掃描微反照細節＋真實切線法線擾動（嚴格保留非水區才套用，加強雲下近距岩石／沙礫立體感）
          al.mulAssign(mix(float(1.0), fDet, pbrFade.mul(0.72)));
          al.mulAssign(mix(float(1.0), float(0.7), wetShore.mul(pbrFade).mul(0.55)));
          N.assign(normalize(N.add(E.mul(fNxy.x).add(No.mul(fNxy.y)).mul(pbrFade.mul(0.68)))));
        });
      });
      // T2 生態微色調雕刻：沉積岩層條紋、沙漠風蝕沙丘明暗、森林樹冠微粒、以及海岸碎浪邊緣線
      If(uAAA.greaterThan(0.5).and(gas.lessThan(0.5)), () => {
        const strataTint = float(1.0).add(strataWave.mul(0.16).mul(cliffMask).mul(bioFade));
        const duneTint = float(1.0).add(duneWave.mul(0.08).mul(aridMask).mul(bioFade));
        const canopyTint = float(1.0).add(n3.sub(0.5).mul(0.28).mul(veg).mul(bioFade));
        al.mulAssign(strataTint.mul(duneTint).mul(canopyTint));
        // 海岸淺灘碎浪白線＋動態拍岸海浪波紋（近看不再是靜止貼圖，海浪會沿海岸線呼吸拍打）
        const shoreBand = smoothstep(0.06, 0.48, water)
          .mul(smoothstep(0.94, 0.36, water))
          .mul(smoothstep(0.352, 0.338, a.a)) // 只有海岸：河道比海面高，鑲上白邊會像畫了框
          .mul(float(1.0).sub(ctx.uLava))
          .mul(float(1.0).sub(cty));
        const surfWave = float(0.5).add(sin(water.mul(22.0).sub(ctx.uTime.mul(2.1)).add(n1.mul(6.0))).mul(0.5));
        const shoreFoam = shoreBand.mul(float(0.45).add(surfWave.mul(n3.mul(1.15))));
        al.assign(mix(al, vec3(0.58, 0.82, 0.86), clamp(shoreFoam.mul(0.52), 0.0, 0.72)));
      });
      al.assign(pow(max(al, 0.0), vec3(mix(ctx.uLook.y, 1.12, cl))).mul(ctx.uLook.x).mul(float(1.0).sub(cl.mul(0.25))));
      if (!AFAR) {
        If(nr.greaterThan(0.01), () => {
          const vVal = mix(
            m2.sub(0.5).mul(0.5).add(m3.sub(0.5).mul(0.9)).add(m1.sub(0.5).mul(0.6)),
            dv.sub(0.42).mul(1.5).add(m1.sub(0.5).mul(0.35)).add(m3.sub(0.5).mul(0.7)),
            min(amp, 1.0),
          ).add(veg.mul(m3.sub(0.5).mul(1.5).add(m2.sub(0.5).mul(1.1))));
          al.mulAssign(max(float(1.0).add(nr.mul(vVal).mul(float(1.0).sub(water.mul(0.9))).mul(float(1.0).sub(gas.mul(0.7)))), 0.15));
          al.assign(
            mix(
              al,
              al.mul(vec3(1.22, 1.0, 0.78)),
              nr
                .mul(float(1.0).sub(water))
                .mul(clamp(m2.sub(0.5).mul(1.5).add(m1.sub(0.5).mul(0.8)), -0.4, 0.5))
                .mul(float(1.0).sub(gas))
                .mul(float(1.0).sub(cty)),
            ),
          );
          al.divAssign(float(1.0).add(nr.mul(0.9).mul(max(dot(al, vec3(0.33)).sub(0.25), 0.0))));
          al.mulAssign(mix(1.0, float(0.35).add(dv.mul(1.25)), cty.mul(nr)));
        });
        If(cl.greaterThan(0.01), () => {
          const q = p.mul(vec3(7.0, 30.0, 7.0)).add(vec3(ctx.uTime.mul(0.012), 0.0, 0.0));
          const z = vec3(fbmG(q, int(3)), fbmG(q.add(9.0), int(3)), fbmG(q.sub(9.0), int(3))).sub(0.5);
          const f = fbmG(p.mul(vec3(16.0, 62.0, 16.0)).add(z.mul(5.0)), int(4));
          const e = fbmG(p.mul(vec3(60.0, 150.0, 60.0)).add(z.mul(11.0)).add(f.mul(2.0)), int(3));
          al.mulAssign(float(1.0).add(cl.mul(f.sub(0.47).mul(1.9).add(e.sub(0.47).mul(0.9)))));
          al.assign(mix(al, al.mul(vec3(1.2, 1.02, 0.8)), cl.mul(clamp(f.sub(0.5).mul(3.0), -0.5, 0.7))));
        });
      }

      const ash = mix(vec3(0.013, 0.011, 0.012), vec3(0.052, 0.044, 0.041), n1.mul(n3).mul(1.5).add(smoothstep(0.75, 0.35, d.r).mul(0.35))).toVar();
      if (!QUIET) {
        If(uPit.greaterThan(0.0).and(d0.g.greaterThan(0.03)), () => {
          const w = uPit.mul(mix(0.3, 1.0, smoothstep(0.0, 0.75, length(g)))).mul(smoothstep(0.03, 0.2, d0.g));
          const k = d0.g.mul(3.7).add(sin(d0.g.mul(13.0)).mul(0.22)).add(n2.sub(0.5).mul(0.2));
          ash.addAssign(
            w
              .mul(vec3(0.046, 0.034, 0.026).add(ctx.tA.sample(uvBase).level(5.0).rgb.mul(0.055)))
              .mul(mix(0.55, 1.25, smoothstep(0.15, 0.85, abs(fract(k).mul(2.0).sub(1.0)))))
              .mul(float(0.75).add(n3.mul(0.5))),
          );
        });
      }

      if (REAL) {
        If(ctx.uLava.lessThan(0.5).and(gas.lessThan(0.5)), () => {
          const y = dot(al, vec3(0.25, 0.6, 0.15));
          al.assign(mix(mix(vec3(y), al, 0.74), mix(vec3(y), al, 0.8).mul(vec3(0.62, 0.6, 0.66)), water));
          al.mulAssign(mix(1.0, float(0.62).add(dv.mul(0.76)), float(1.0).sub(water).mul(nr).mul(smoothstep(3.2, 1.4, camLen))));
          al.mulAssign(0.92);
        });
      }
      al.assign(mix(al, ash, smoothstep(0.04, 0.62, d.r)));
      al.mulAssign(float(1.0).sub(uFrac.mul(0.35)));
      fz.mulAssign(float(1.0).sub(smoothstep(0.04, 0.3, ht.r)).mul(float(1.0).sub(smoothstep(0.2, 0.8, d.r).mul(0.75))));
      water.mulAssign(float(1.0).sub(fz));
      If(fz.greaterThan(0.0), () => {
        const vein = float(1.0).sub(smoothstep(0.0, 0.045, abs(vnG(p.mul(17.0)).sub(0.5))));
        al.assign(
          mix(
            al,
            mix(vec3(0.5, 0.7, 0.86), vec3(0.86, 0.94, 1.0), n1.mul(0.6).add(n3.mul(0.5))).mul(float(1.0).sub(vein.mul(0.45))),
            fz.mul(0.94),
          ),
        );
      });

      const nd = max(dot(N, ctx.uSun), 0.0).mul(smoothstep(-0.06, 0.16, sd));
      const we = vec3(0.0).toVar();
      const gone = float(1.0).toVar();
      if (!QUIET) {
        If(ctx.uAny.z.greaterThan(0.5), () => {
          each(NW, ctx.uAny.z, (i: any) => {
            const w = ctx.uWB.element(i);
            If(w.w.lessThanEqual(0.0), () => {
              Continue();
            });
            const wa = ctx.uWA.element(i);
            const x0 = acos(clamp(dot(p, wa.xyz), -1.0, 1.0)).sub(wa.w).div(w.w);
            const f = min(length(w.rgb).mul(0.72), 1.0);
            If(x0.greaterThan(3.3), () => {
              Continue();
            });
            If(max(w.r, max(w.g, w.b)).mul(exp(x0.mul(0.42))).lessThan(0.006), () => {
              gone.mulAssign(float(1.0).sub(f));
              Continue();
            });
            const m = vnG(p.mul(9.0).add(float(i).mul(7.0)));
            const x = x0.add(m.sub(0.5).mul(2.2)).add(n1.sub(0.5).mul(0.9));
            const trail = select(x.lessThan(0.0), exp(x.mul(0.42)).mul(0.26).mul(float(0.2).add(m.mul(n1).mul(1.3))), float(0.0));
            we.addAssign(w.rgb.mul(exp(x.mul(x).negate().mul(3.0)).mul(float(0.12).add(m.mul(m).mul(m).mul(2.2))).add(trail)));
            gone.mulAssign(float(1.0).sub(f.mul(smoothstep(0.5, -1.5, x))));
          });
        });
      }

      const sh = (REAL
        ? pit.mul(float(1.0).sub(smoothstep(0.05, 0.75, cloudShadowTex).mul(0.86).mul(ctx.uCloud).mul(gone)))
        : float(1.0).sub(cloudShadowTex.mul(mix(0.72, 0.88, uAAA)).mul(ctx.uCloud).mul(gone)).mul(pit)
      ).toVar();

      // 山影（AAA 在各畫質下皆啟用 7 步高精度山脈水平面自陰影，雕塑日照山脊長影）
      const shadeSteps = SLIM ? int(REAL ? 7 : 4) : select(uAAA.greaterThan(0.5), int(7), int(REAL ? 7 : 4)).toVar();
      If(gas.lessThan(0.5).and(sd.greaterThan(-0.04)).and(sd.lessThan(mix(0.55, 0.68, uAAA))), () => {
        const o0 = vec2(dot(ctx.uSun, E), dot(ctx.uSun, No));
        const l = max(length(o0), 0.02);
        const sl = max(sd, 0.0).div(l);
        const z = a.a.mul(0.05);
        const o = o0.mul(vec2(float(0.15915494).div(s), 0.31830989)).div(l);
        const shad = float(0.0).toVar();
        const mapScale = GFX.map / 6.2832;
        Loop({ start: int(1), end: shadeSteps, type: 'int', name: 'i' }, ({ i }: any) => {
          const fi2 = float(i.mul(i));
          const xLegacy = REAL ? float(0.0034).add(fi2.mul(0.0011)) : float(0.004).add(fi2.mul(0.0026));
          const xAAA = float(0.003).add(fi2.mul(0.00115));
          const x = SLIM ? xLegacy : mix(xLegacy, xAAA, uAAA);
          const lod = log2(x.mul(mapScale)).sub(1.1);
          shad.assign(max(shad, ctx.tA.sample(uvBase.add(o.mul(x))).level(lod).a.mul(0.05).sub(z).sub(sl.mul(x)).sub(0.0004).div(float(0.0022).add(x.mul(0.09)))));
        });
        sh.mulAssign(float(1.0).sub(clamp(shad, 0.0, 1.0).mul(smoothstep(mix(0.55, 0.68, uAAA), 0.38, sd)).mul(mix(0.9, 0.96, uAAA))));
      });

      // 行星環影子
      If(ctx.uRing.greaterThan(0.0).and(ctx.uSun.y.mul(p.y).lessThan(0.0)), () => {
        const rr = length(p.sub(ctx.uSun.mul(p.y.div(ctx.uSun.y))).xz);
        const x = rr.sub(1.34).div(0.91);
        sh.mulAssign(
          float(1.0).sub(
            ctx.uRing
              .mul(0.78)
              .mul(smoothstep(0.0, 0.06, x))
              .mul(smoothstep(1.0, 0.86, x))
              .mul(smoothstep(0.0, 0.03, abs(x.sub(0.56)).sub(0.022)))
              .mul(float(0.55).add(vnG(vec3(rr.mul(26.0), 1.0, 2.0)).mul(0.45))),
          ),
        );
      });

      const suncLegacy = REAL
        ? vec3(1.62, 1.52, 1.42).mul(ctx.uSunC).mul(select(ctx.uAir.greaterThan(0.1), ctx.sunT(float(1.0), sd), vec3(1.0)))
        : mix(vec3(1.5, 0.55, 0.2), vec3(1.55, 1.45, 1.32), smoothstep(-0.02, 0.35, sd)).mul(ctx.uSunC);
      // AAA 寫實衛星攝影光影：嚴格控制亮部不爆白（避免 AgX 去飽和發粉），加深暗面與晨昏線琥珀紅橘散射
      const termWarm = mix(vec3(1.55, 0.58, 0.22), vec3(1.0), smoothstep(-0.03, 0.24, sd));
      const suncAAA = vec3(1.48, 1.42, 1.34)
        .mul(ctx.uSunC)
        .mul(select(ctx.uAir.greaterThan(0.1), ctx.sunT(float(1.0), sd).mul(termWarm), termWarm));
      const sunc = mix(suncLegacy, suncAAA, uLook);
      const skyl = airTex.rgb.mul(ctx.airB()).mul(AIR_H * 3.2).mul(ctx.uSunC).mul(mix(1.0, 0.62, uLook));
      const ambLegacy = REAL ? float(0.35) : float(1.0).add(nr.mul(1.6));
      const amb = mix(ambLegacy, float(0.14), uLook);

      // AAA 深邃衛星反照率：深鈷藍海洋＋翡翠珊瑚淺礁＋濃郁翠綠/赭石陸地，保留淺海藍綠通透感
      const alRich = pow(max(al, vec3(0.0)), vec3(1.22)).mul(0.88);
      const alEff = mix(
        al,
        mix(alRich, alRich.mul(vec3(0.52, 0.84, 1.06)), water.mul(0.72)),
        uLook.mul(float(1.0).sub(ctx.uLava)).mul(float(1.0).sub(gas)),
      );

      // Phase 2E #1：Three.js r188 BRDF_EON 能量守恆粗糙漫反射（夾上限並依 nd 柔合，防掠射輪廓 s/max(NL,NV) 奇異值爆亮）
      const eonRough = mix(mix(float(0.88), landRough, pbrBlend), float(0.32), clamp(ctx.uIce.add(fz), 0.0, 1.0));
      const eonRaw = BRDF_EON({
        lightDirection: ctx.uSun,
        diffuseColor: clamp(alEff, vec3(0.0), vec3(1.0)),
        roughness: eonRough,
        normalView: N,
        viewDirection: V,
      }).mul(3.14159265);
      const eonSafe = min(eonRaw, alEff.mul(1.28));
      const eonW = uAAA.mul(float(1.0).sub(water)).mul(float(1.0).sub(gas)).mul(smoothstep(0.02, 0.22, nd));
      const alSun = mix(alEff, eonSafe, eonW);

      const c = alSun
        .mul(
          sunc
            .mul(nd.mul(sh).mul(mix(1.9, 1.78, uLook)).add(nr.mul(0.07).mul(smoothstep(-0.05, 0.6, sd)).mul(open))),
        )
        .add(
          alEff.mul(
            vec3(0.013, 0.017, 0.026).mul(amb).mul(open).add(skyl.mul(float(0.62).add(dot(N, p).mul(0.38))).mul(open)),
          ),
        )
        .mul(float(1.0).sub(uPit.mul(mix(0.3, 0.46, uAAA)).mul(smoothstep(0.1, 0.9, d.g))))
        .toVar();

      // 海面物理液態著色（D1：WebGPU Compute 2D FFT 真物理海洋雙級聯 ＋ Schlick Fresnel ＋ 360° HDRI 鏡映 ＋ 《星際效應》克制光學水色 ＋ Jacobian 折疊白沫）
      If(water.greaterThan(0.0), () => {
        const nW = normalize(p.add(N.sub(p).mul(mix(0.55, 0.78, uAAA)))).toVar();
        const waveCrest = float(0.0).toVar();
        const fftFoam = float(0.0).toVar();
        const fftActive = float(0.0).toVar();
        If(uAAA.greaterThan(0.5), () => {
          const closeW = smoothstep(4.2, 1.12, camLen);
          const ultraW = smoothstep(2.15, 1.06, camLen);
          // 手機：遠看時浪只有 0.035 的起伏，看不出來就不取樣
          const seaOn = SLIM ? uOceanFFT.greaterThan(0.5).and(camLen.lessThan(SEA_FAR)) : uOceanFFT.greaterThan(0.5);
          If(seaOn, () => {
            // 真即時 Compute 2D FFT 物理波場（三級聯球面三平面取樣：遠洋長湧＋中空交叉浪＋雲下超近細碎毛細波，徹底消除糊感與單一週期）
            fftActive.assign(1.0);
            const aw = abs(p);
            const pw = aw.mul(aw).mul(aw).mul(aw);
            const tw = pw.div(max(pw.x.add(pw.y).add(pw.z), float(1e-5))).toVar();
            if (SLIM) {
              tw.assign(max(tw.sub(0.04), 0.0));
              tw.divAssign(tw.x.add(tw.y).add(tw.z));
            }
            // 三個方向各取一次再混合；手機上比重太小的方向直接略過，大半的海面只要取一次
            const tri3 = (at: (u: any) => any) => {
              if (!SLIM) return at(p.yz).mul(tw.x).add(at(p.xz).mul(tw.y)).add(at(p.xy).mul(tw.z));
              const sum = vec4(0.0).toVar();
              If(tw.x.greaterThan(0.0), () => {
                sum.addAssign(at(p.yz).mul(tw.x));
              });
              If(tw.y.greaterThan(0.0), () => {
                sum.addAssign(at(p.xz).mul(tw.y));
              });
              If(tw.z.greaterThan(0.0), () => {
                sum.addAssign(at(p.xy).mul(tw.z));
              });
              return sum;
            };
            const s1 = float(32.0);
            const s2 = float(124.0);
            const s3 = float(420.0);
            const lod1 = clamp(log2(max(camLen.sub(1.0), float(0.008)).mul(28.0)), float(0.25), float(5.0));
            const lod2 = clamp(log2(max(camLen.sub(1.0), float(0.008)).mul(78.0)), float(0.15), float(4.5));
            const lod3 = clamp(log2(max(camLen.sub(1.0), float(0.006)).mul(160.0)), float(0.0), float(4.0));
            const drift1 = vec2(ctx.uTime.mul(0.0022), ctx.uTime.mul(0.0014));
            const w1 = tri3((u: any) => tOcean.sample(u.mul(s1).add(drift1)).level(lod1));
            const rotUV = (u: any) => vec2(u.x.mul(0.7986).sub(u.y.mul(0.6018)), u.x.mul(0.6018).add(u.y.mul(0.7986)));
            const warp = vec2(n1.sub(0.5), n2.sub(0.5)).mul(0.22);
            const drift2 = vec2(ctx.uTime.mul(-0.0038), ctx.uTime.mul(0.0026)).add(warp);
            const w2 = tri3((u: any) => tOcean.sample(rotUV(u).mul(s2).add(drift2)).level(lod2));
            const c2W = smoothstep(2.4, 1.08, camLen).mul(0.65);
            const c3W = smoothstep(1.28, 1.015, camLen).mul(0.45);
            const sx = clamp(w1.g.add(w2.g.mul(c2W)), float(-0.9), float(0.9)).toVar();
            const sz = clamp(w1.b.add(w2.b.mul(c2W)), float(-0.9), float(0.9)).toVar();
            const hFFT = w1.r.add(w2.r.mul(c2W.mul(0.5))).toVar();
            // 第一層一格很大，低空時它的白沫會變成一片片葉子形的色塊：越低越只靠細的兩層
            const fRaw = w1.a.mul(mix(0.06, 0.55, smoothstep(1.1, 1.7, camLen))).add(w2.a.mul(mix(0.05, 0.52, smoothstep(1.15, 1.7, camLen)))).toVar();
            If(c3W.greaterThan(0.01), () => {
              const rotUV3 = (u: any) => vec2(u.x.mul(0.5299).add(u.y.mul(0.8480)), u.y.mul(0.5299).sub(u.x.mul(0.8480)));
              const drift3 = vec2(ctx.uTime.mul(0.0056), ctx.uTime.mul(-0.0041));
              const w3 = tri3((u: any) => tOcean.sample(rotUV3(u).mul(s3).add(drift3)).level(lod3));
              sx.assign(clamp(sx.add(w3.g.mul(c3W)), float(-1.05), float(1.05)));
              sz.assign(clamp(sz.add(w3.b.mul(c3W)), float(-1.05), float(1.05)));
              hFFT.addAssign(w3.r.mul(c3W.mul(0.35)));
              fRaw.addAssign(w3.a.mul(c3W.mul(0.55)));
            });
            // 雲下近距離加強立體浪脊陰影，軌道距離保持絲緞般平滑光澤
            const waveAmp = mix(float(SLIM ? 0.0 : 0.035), float(0.46), smoothstep(SLIM ? SEA_FAR : 2.4, 1.04, camLen));
            nW.assign(normalize(nW.add(E.mul(sx).add(No.mul(sz)).mul(waveAmp))));
            waveCrest.assign(smoothstep(float(0.25), float(2.2), clamp(hFFT, float(-4.0), float(4.0))).mul(closeW));
            fftFoam.assign(clamp(fRaw, float(0.0), float(1.0)));
          }).ElseIf(uOceanFFT.lessThan(0.5), () => {
            // 安全降級備援（FFT 尚未就緒前）
            const tw = ctx.uTime;
            const u1 = dot(p, vec3(0.76, 0.34, 0.55)).mul(260.0).add(tw.mul(0.65)).add(n1.mul(4.5));
            const u2 = dot(p, vec3(-0.48, 0.62, 0.62)).mul(480.0).sub(tw.mul(0.95)).add(n2.mul(5.2));
            const u3 = dot(p, vec3(0.28, -0.78, 0.56)).mul(1150.0).add(tw.mul(1.65)).add(n3.mul(6.0));
            const wSlopeE = cos(u1).mul(0.055).add(cos(u2).mul(0.036)).add(cos(u3).mul(0.024).mul(ultraW));
            const wSlopeN = sin(u1.mul(1.07).add(1.3)).mul(0.048).sub(cos(u2.mul(0.93)).mul(0.042)).add(sin(u3).mul(0.022).mul(ultraW));
            const waveAmp = float(0.22).add(closeW.mul(1.15));
            nW.assign(normalize(nW.add(E.mul(wSlopeE).add(No.mul(wSlopeN)).mul(waveAmp))));
            waveCrest.assign(clamp(sin(u1).mul(0.5).add(sin(u2).mul(0.35)).add(n3.mul(0.35)), 0.0, 1.0).mul(closeW));
          });
        });
        const hW = normalize(ctx.uSun.add(V));
        const nh = max(dot(nW, hW), 0.0);
        const A = float(0.021).add(n1.mul(n1).mul(0.03));
        const D = nh.mul(nh).mul(A.sub(1.0)).add(1.0);
        const omVH = float(1.0).sub(max(dot(V, hW), 0.0));
        const F = float(0.022).add(pow(max(omVH, 0.0), 5.0).mul(0.978));
        // 柔和視角餘弦（避免陡峭掠射角浪背在 nv=0.06 硬截斷產生亮藍島狀色塊）
        const nvRaw = max(dot(nW, V), 0.0);
        const nv = max(nvRaw, 0.06);
        const nvVis = smoothstep(0.0, 0.22, nvRaw);
        const specBase = sunc
          .mul(min(A.div(D.mul(D)).mul(F).mul(0.3).mul(smoothstep(-0.02, 0.12, sd)).div(nv.add(0.12)), 4.0))
          .mul(float(0.55).add(n3.mul(0.9)))
          .mul(sh);
        // 銳利鑽石碎浪太陽反光瓣（在深藍寶石海面上形成電影級夕陽碎金與正午太陽耀斑）
        const aSharp = float(0.0028).add(n3.mul(0.0036));
        const dSharp = nh.mul(nh).mul(aSharp.sub(1.0)).add(1.0);
        const specGlint = sunc
          .mul(min(aSharp.div(dSharp.mul(dSharp)).mul(F).mul(0.32).mul(smoothstep(-0.02, 0.14, sd)).div(nv.add(0.08)), 6.0))
          .mul(float(0.55).add(n1.mul(n3).mul(1.25)))
          .mul(sh)
          .mul(uAAA);
        const nvSky = mix(float(0.16), float(1.0), nvVis).mul(max(nvRaw, 0.12));
        const fresPow = pow(clamp(float(1.0).sub(mix(nv, nvSky, uAAA)), 0.0, 1.0), 4.2);
        const skyRefl = skyl.mul(float(0.03).add(fresPow.mul(mix(0.5, 0.95, uAAA)))).toVar();

        // 《星際效應》克制物理液態反射＋浪尖次表面透光＋Jacobian 折疊白沫＋夜面微弱星光水映
        If(uAAA.greaterThan(0.5), () => {
          If(uIBL.greaterThan(0.5), () => {
            const reflLocal = V.negate().sub(nW.mul(dot(V.negate(), nW).mul(2.0)));
            const reflWorld = normalize(mat3(modelWorldMatrix).mul(reflLocal));
            const iblWater = min(sampleSpaceIBL(tIBL, reflWorld, float(0.12).add(n3.mul(0.08))), vec3(2.4));
            const fWater = float(0.022).add(pow(clamp(float(1.0).sub(nvSky), 0.0, 1.0), 4.6).mul(0.62)).mul(mix(float(0.35), float(1.0), nvVis));
            // 夜面亦保留微弱真實星空反光（0.18 係數，克制不發假光）
            skyRefl.addAssign(iblWater.mul(fWater).mul(float(0.18).add(smoothstep(-0.15, 0.3, sd).mul(0.82))));
          });
          // 浪尖藍寶石→碧玉透光散射（低調自然，絕不螢光）
          const sssDir = normalize(ctx.uSun.negate().add(nW.mul(0.52)));
          const sssBack = pow(max(dot(V, sssDir), 0.0), 3.4);
          const sssTop = max(dot(nW, ctx.uSun), 0.0).mul(waveCrest);
          const oceanSSS = vec3(0.008, 0.12, 0.18)
            .mul(sssBack.mul(0.45).add(sssTop.mul(0.32)))
            .mul(sunc)
            .mul(sh)
            .mul(smoothstep(-0.04, 0.22, sd))
            .mul(smoothstep(2.2, 1.1, camLen));
          // Jacobian 真折疊白沫＋高頻蕾絲侵蝕（柔和羽化邊緣，杜絕平面亮藍斑塊）
          const closeFoam = smoothstep(1.9, 1.04, camLen);
          const foamBreak = vnG(p.mul(320.0).add(vec3(ctx.uTime.mul(0.006), 0.0, ctx.uTime.mul(-0.004)))).mul(0.55).add(n3.mul(0.45));
          const foamRaw = smoothstep(float(0.32), float(0.95), fftFoam.mul(0.75).add(foamBreak.sub(0.45).mul(0.55)));
          const foamLace = foamRaw.mul(foamRaw).mul(smoothstep(0.22, 0.78, foamBreak));
          const foamMask = select(
            fftActive.greaterThan(0.5),
            foamLace.mul(closeFoam),
            float(0.0), // 海浪還沒算好時不畫白沫：備援的波太粗，會變成一片片葉子形的白斑
          );
          const foamCol = vec3(0.84, 0.87, 0.9).mul(sunc.mul(nd.mul(sh).mul(0.85)).add(skyl.mul(0.28)));
          c.addAssign(oceanSSS.add(foamCol.mul(foamMask.mul(0.26))).mul(water));
        });

        c.addAssign(specBase.add(specGlint).add(skyRefl).mul(water));
      });

      // D2 實拍掃描 PBR 陸地微高光（粗糙度驅動：乾岩砂地完全啞光、濕岸碎石與冰面呈現自然物理微反光）
      If(pbrBlend.greaterThan(0.01).and(sd.greaterThan(-0.04)), () => {
        const HLand = normalize(ctx.uSun.add(V));
        const nhL = max(dot(N, HLand), 0.0);
        const aL = max(landRough.mul(landRough), float(0.04));
        const a2L = aL.mul(aL);
        const dL = nhL.mul(nhL).mul(a2L.sub(1.0)).add(1.0);
        const specL = a2L.div(max(dL.mul(dL).mul(3.14159), float(1e-4))).mul(0.04);
        c.addAssign(sunc.mul(min(specL, float(0.55))).mul(nd).mul(sh).mul(pbrBlend));
      });

      const H = normalize(ctx.uSun.add(V));
      c.addAssign(max(ctx.uIce.mul(float(1.0).sub(d.r)), fz.mul(1.6)).mul(pow(max(dot(N, H), 0.0), 30.0)).mul(0.25).mul(sunc).mul(nd));
      c.addAssign(fz.mul(vec3(0.012, 0.03, 0.045)));

      // 冰透光
      If(ctx.uThru.greaterThan(0.0), () => {
        const k = mix(dot(N, ctx.uSun), sd, 0.4);
        const q = min(k, 0.0);
        const w = float(0.458).mul(k.add(sqrt(k.mul(k).add(0.0436)))).mul(exp(q.mul(q).negate().mul(2.25)));
        c.addAssign(
          al
            .mul(ctx.uThru)
            .mul(float(1.0).sub(d.r))
            .mul(mix(sunc, ctx.uSunC.mul(1.3), 0.6))
            .mul(vec3(0.57, 1.18, 1.82))
            .mul(max(w.sub(nd), 0.0))
            .mul(mix(0.5, 1.0, sh))
            .mul(mix(1.0, 1.55, uAAA)),
        );
      });

      // 結晶星薄膜虹彩
      If(ctx.uFilm.greaterThan(0.0).and(sd.greaterThan(-0.1)), () => {
        const nv = max(dot(N, V), 0.0);
        const nh0 = max(dot(N, H), 0.0);
        const nh2 = nh0.mul(nh0);
        const nh4 = nh2.mul(nh2);
        const nh8 = nh4.mul(nh4);
        const nh16 = nh8.mul(nh8);
        const q = float(1.0).sub(nv);
        const f = mix(
          film(float(470.0).add(n1.mul(30.0)), nv).mul(vec3(1.0, 0.8, 1.0)),
          mix(film(float(640.0), nv), vec3(1.0), 0.45),
          smoothstep(-0.02, 0.1, dot(N.sub(p), vec3(0.55, 0.62, -0.56))),
        );
        c.addAssign(
          ctx.uFilm
            .mul(float(1.0).sub(d.r))
            .mul(float(1.0).sub(fz))
            .mul(f)
            .mul(sunc.mul(nd).mul(sh).mul(nh16).mul(mix(0.42, 0.85, uAAA)).add(skyl.mul(q).mul(q).mul(mix(0.9, 1.45, uAAA)))),
        );
      });

      // 夜面城市燈火
      const night = max(smoothstep(0.1, -0.16, sd), cty.mul(b.r).mul(b.r).mul(0.03));
      const lit = b.r.mul(night).mul(float(1.0).sub(smoothstep(0.05, 0.45, d.b)));
      If(lit.greaterThan(0.0004), () => {
        const f = clamp(float(1.5).div(max(camLen.sub(1.0), 0.05)), 0.7, 9.0);
        const o = floor(log2(f));
        const q = exp2(o);
        const k = f.div(q).sub(1.0);
        const br = b.r.mul(
          float(0.05)
            .add(mix(lamp(p.mul(120.0).mul(q)), lamp(p.mul(240.0).mul(q)), k).mul(float(0.25).add(vnG(p.mul(61.0)).mul(1.5))))
            .add(cty.mul(b.r).mul(0.34).mul(float(1.0).sub(nr.mul(0.35)))),
        );
        const cityTint = mix(
          ctx.uCity,
          vec3(1.0, 0.93, 0.8).mul(length(ctx.uCity)),
          mix(smoothstep(0.55, 0.75, vnG(p.mul(97.0))).mul(0.55), smoothstep(0.45, 0.85, vnG(p.mul(7.0)).mul(0.6).add(vnG(p.mul(97.0)).mul(0.4))).mul(0.6), cty),
        );
        c.addAssign(
          cityTint
            .mul(br)
            .mul(night)
            .mul(float(1.0).sub(smoothstep(0.05, 0.45, d.b)))
            .mul(float(2.1).add(sin(ctx.uTime.mul(3.0).add(n1.mul(40.0))).mul(0.5)))
            .mul(float(1.0).sub(float(1.0).sub(sh).mul(0.6))),
        );
      });

      // 熔岩海
      If(ctx.uLava.greaterThan(0.5), () => {
        const f = vnG(p.mul(26.0).add(vec3(0.0, ctx.uTime.mul(0.12), 0.0))).mul(0.6).add(vnG(p.mul(70.0).sub(ctx.uTime.mul(0.2))).mul(0.4));
        const lavaArg = b.g
          .mul(float(0.4).add(f.mul(0.42)))
          .mul(mix(0.8, 1.06, smoothstep(0.3, 0.04, ck)))
          .mul(float(1.0).sub(nr.mul(0.42).mul(smoothstep(0.42, 0.66, m1.mul(0.6).add(m2.mul(0.4)).add(t2.w.sub(0.4).mul(0.5))))));
        c.addAssign(hot(lavaArg).mul(smoothstep(0.1, 0.6, b.g)).mul(float(1.0).sub(d.r.mul(0.8))).mul(0.85).mul(float(1.0).sub(fz.mul(0.96))));
      });

      // 熱度、地函、裂紋、餘光、動態光源
      const e = vec3(0.0).toVar();
      if (!QUIET) {
        If(ht.r.greaterThan(0.0), () => {
          const T = ht.r;
          const crust = smoothstep(0.0, 0.4, ck).mul(float(0.5).add(n1.mul(0.5))).add(n3.mul(0.25));
          const gl = T.mul(1.22)
            .sub(float(1.0).sub(T).mul(crust).mul(0.62))
            .sub(nr.mul(T).mul(float(0.4).add(smoothstep(0.38, 0.62, m1.mul(0.6).add(m2.mul(0.4)).add(t2.w.sub(0.4).mul(0.5))).mul(0.58))));
          e.assign(hot(gl).mul(float(0.86).add(n3.mul(0.28))));
          const lum = dot(e, vec3(0.4, 0.4, 0.2));
          e.assign(
            mix(
              e,
              vec3(0.34, 0.17, 1.25).mul(lum).mul(0.95).add(vec3(0.5, 0.42, 0.7).mul(pow(max(T, 0.0), 6.0))),
              smoothstep(0.02, 0.55, ht.g).mul(0.92),
            ),
          );
        });
        If(rim.greaterThan(0.0), () => {
          e.addAssign(hot(rim.mul(0.95)).mul(rim));
        });
        // D6 GPU Compute 零延遲熔岩熱擴散脈紋與白熱彈坑餘輝（純視覺疊加，100% 保留原版確定性傷痕）
        If(uAAA.greaterThan(0.5).and(uLavaGPU.greaterThan(0.5)), () => {
          // 這張圖一格在低空有好幾公尺寬：取樣位置用近看的雜訊推歪，邊緣才像岩漿而不是一格一格
          const lu = vUv.add(vec2(m1.sub(0.5), m2.sub(0.5)).mul(vec2(0.0035, 0.007)));
          const lv = tLava.sample(vec2(fract(lu.x), lu.y)).level(0.0);
          If(lv.a.greaterThan(0.01), () => {
            // 原版的傷痕熱度已經畫過坑裡的白熱，這層只補「剛打完，周圍地表還在發紅」：溫度壓在橘紅以下，只從裂隙透出來
            const glow = clamp(lv.r.mul(0.34).add(lv.b.mul(0.16)), 0.0, 0.5);
            const seam = float(1.0).sub(smoothstep(0.02, 0.3, ck)).mul(0.75).add(0.12);
            e.addAssign(hot(glow.mul(float(0.7).add(n1.mul(0.6)))).mul(seam).mul(0.35));
            e.addAssign(hot(float(0.3).add(min(lv.g, 1.0).mul(0.28))).mul(smoothstep(0.15, 0.9, lv.g)).mul(float(1.0).sub(smoothstep(0.0, 0.09, ck))).mul(0.5));
          });
        });
        const man = smoothstep(0.62, 1.0, d.g).mul(float(1.0).sub(smoothstep(0.0, 0.3, ck.add(n1.mul(0.12))))).mul(uFrac);
        e.addAssign(hot(float(0.42).add(sin(ctx.uTime.mul(1.3).add(n2.mul(9.0))).mul(0.12))).mul(man).mul(0.9));
        If(uFrac.add(uCrit).greaterThan(0.0), () => {
          const n0 = vnG(p.mul(2.6).add(3.0));
          const m = smoothstep(n0.mul(0.95), n0.mul(0.95).add(0.22), uFrac.mul(1.18));
          const ln = m.mul(float(1.0).sub(smoothstep(0.0, float(0.022).add(uFrac.mul(0.062)).add(uCrit.mul(0.24)), ck)));
          e.addAssign(
            vec3(1.5, 0.5, 0.09)
              .mul(ln)
              .mul(float(0.95).add(sin(ctx.uTime.mul(2.2).add(n0.mul(22.0))).mul(0.4)))
              .mul(uFrac.add(0.5))
              .mul(float(1.0).add(uCrit.mul(5.0))),
          );
          e.addAssign(vec3(1.6, 0.7, 0.25).mul(uCrit).mul(uCrit).mul(0.8));
        });
        e.addAssign(we.mul(vec3(0.3).add(al.mul(1.6))));
        If(uHot.greaterThan(0.0), () => {
          c.addAssign(
            al
              .mul(2.4)
              .add(ctx.uAir.mul(0.045))
              .mul(ctx.ember(vUv))
              .mul(float(1.0).sub(smoothstep(0.0, 0.35, ht.r)))
              .mul(mix(0.3, 1.0, smoothstep(1.1, 1.8, camLen))),
          );
        });
        If(ctx.uAny.w.greaterThan(0.5), () => {
          each(NL, ctx.uAny.w, (i: any) => {
            const lb = ctx.uLB.element(i);
            If(lb.r.add(lb.b).greaterThan(0.0), () => {
              const la = ctx.uLA.element(i);
              const L = la.xyz.sub(vP);
              const q = dot(L, L);
              c.addAssign(al.add(0.02).mul(lb).mul(max(dot(N, L.div(sqrt(max(q, 1e-6)))), 0.0)).div(float(1.0).add(q.mul(la.w))));
            });
          });
        });
        // Phase 2E #2：24 盞擴充動態戰場點光（多發飛彈、轟炸火球同時照亮地表）
        if (!SLIM) If(uAAA.greaterThan(0.5).and(uXLCount.greaterThan(0.5)), () => {
          Loop(24, ({ i }: any) => {
            If(float(i).greaterThanEqual(uXLCount), () => {
              Break();
            });
            const lb = uXLB.element(i);
            If(lb.r.add(lb.g).add(lb.b).greaterThan(0.001), () => {
              const la = uXLA.element(i);
              const L = la.xyz.sub(vP);
              const q = dot(L, L);
              c.addAssign(al.add(0.02).mul(lb).mul(0.58).mul(max(dot(N, L.div(sqrt(max(q, 1e-6)))), 0.0)).div(float(1.0).add(q.mul(la.w))));
            });
          });
        });
      }

      c.addAssign(e);
      c.addAssign(vec3(0.45, 1.0, 0.8).mul(exp(square(p.y.sub(ctx.uHeal).div(0.022)).negate())).mul(2.6));
      outRgb.assign(c);
    });

    const at = ctx.skySample(vP);
    return vec4(outRgb.mul(float(1.0).sub(at.a)).add(at.rgb), 1.0);
  })();

  return makeNodeMat({
    vertexNode: vert,
    fragmentNode: frag,
    uniforms: U,
    defines,
  });
}
