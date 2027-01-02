/* ───────────── 近看地表的細節：視差、三種尺度的細紋、水波與氣態星的雲紋 ───────────── */
import * as TSL from 'three/tsl';
import { SLIM } from '../../../js/aaa';
import { glMat3 } from '../../lib/noise';
import type { Nodes, Skin } from './bind';

const { If, Loop, float, int, vec2, vec3, vec4, dot, normalize, min, max, clamp, mix, step, smoothstep, select } =
  TSL as any;

export const R2 = glMat3(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6);

export const R3 = glMat3(0.6, 0.0, 0.8, 0.64, 0.6, -0.48, -0.48, 0.8, 0.36);

export const R23 = glMat3(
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

export const mulRowR2 = (v: any) =>
  vec3(dot(v, vec3(0.36, 0.48, -0.8)), dot(v, vec3(-0.8, 0.6, 0.0)), dot(v, vec3(0.48, 0.64, 0.6)));

export const mulRowR3 = (v: any) =>
  vec3(dot(v, vec3(0.6, 0.0, 0.8)), dot(v, vec3(0.64, 0.6, -0.48)), dot(v, vec3(-0.48, 0.8, 0.36)));

export const mulRowR23 = (v: any) => mulRowR3(mulRowR2(v));

/** 低空 4 步視差：山脈、峽谷拉出立體深度 */
export function reliefView(S: Skin, { gas, cty, camLen, s, p, E, No, uvBase }: Nodes) {
  const { uAAA, ctx, vP } = S;
  if (!SLIM)
    If(
      uAAA
        .greaterThan(0.5)
        .and(gas.lessThan(0.5))
        .and(cty.lessThan(0.5))
        .and(camLen.lessThan(1.62))
        .and(s.greaterThan(0.14)),
      () => {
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
        const landW = float(1.0)
          .sub(ctx.tB.sample(uvBase).level(0.0).g)
          .mul(float(1.0).sub(ctx.tB.sample(curUv).level(0.0).g));
        uvBase.assign(mix(uvBase, curUv, landW.mul(pomFade)));
      },
    );
}

/** 氣態星的雲帶慢慢流動 */
export function gasFlow(S: Skin, { gas, p, uvBase }: Nodes) {
  const { vnG, ctx } = S;
  If(gas.greaterThan(0.5), () => {
    const q = p.mul(vec3(5.0, 16.0, 5.0));
    uvBase.x.addAssign(
      vnG(q.add(vec3(ctx.uTime.mul(0.05), 0.0, 0.0)))
        .sub(0.5)
        .mul(0.012)
        .add(
          vnG(q.mul(3.1).sub(vec3(ctx.uTime.mul(0.09), 0.0, 0.0)))
            .sub(0.5)
            .mul(0.004),
        ),
    );
    uvBase.y.addAssign(
      vnG(q.mul(1.7).add(vec3(0.0, ctx.uTime.mul(0.04), 9.0)))
        .sub(0.5)
        .mul(0.003),
    );
  });
}

/** 三種尺度的細紋：t 是坡度與高度，m 是材質，low 是貼地的程度 */
export function grainOn(S: Skin, { nr, cty, p, ft, camLen, uvBase, na, nb, s, gas }: Nodes) {
  const { AFAR, ctx, vnG } = S;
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
      t2.assign(r2.v);
      m2.assign(r2.m);
      t3.assign(r3.v);
      m3.assign(r3.m);
      dg.assign(t2.xyz.mul(0.5).add(t3.xyz.mul(0.5)));
      dv.assign(t2.w.mul(0.5).add(t3.w.mul(0.5)));
    }).ElseIf(nr.greaterThan(0.01), () => {
      const q23 = R23.mul(p);
      low.assign(select(ctx.uLava.greaterThan(0.5), float(0.0), smoothstep(1.42, 1.22, camLen)));
      If(ctx.uLava.lessThan(0.5), () => {
        If(low.greaterThan(0.0), () => {
          const r1 = ctx.trl(q23, q23, 830.0, ft);
          t1.assign(r1.v);
          m1.assign(r1.m);
        });
      }).Else(() => {
        const k = smoothstep(0.4, 0.6, vnG(p.mul(4.3).add(3.0)));
        If(k.lessThan(1.0), () => {
          const r1 = ctx.trl(p, p, 7.0, ft);
          t1.assign(r1.v);
          m1.assign(r1.m);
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
      t2.assign(vec4(mulRowR2(r2.v.xyz), r2.v.w));
      m2.assign(r2.m);
      const q3 = R3.mul(p);
      const r3 = ctx.trl(q3, q3, 190.0, ft);
      t3.assign(vec4(mulRowR3(r3.v.xyz), r3.v.w));
      m3.assign(r3.m);
      If(low.greaterThan(0.0), () => {
        t1.xyz.assign(mulRowR23(t1.xyz));
      });
      const wk = select(ctx.uLava.greaterThan(0.5), float(1.0), low);
      t1.assign(mix(vec4(0.0, 0.0, 0.0, 0.5), t1, wk));
      m1.assign(mix(0.5, m1, wk));
      dg.assign(
        t1.xyz
          .mul(mix(0.35, 0.65, low))
          .add(t2.xyz.mul(0.7))
          .add(t3.xyz.mul(0.7)),
      );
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
  return { m2, low, dg, m3, m1, dv, t2 };
}

/** 細紋與水波變成法線 */
export function grainBump(S: Skin, { nr, b, d, dg, p, ft, amp, camLen }: Nodes) {
  const { AFAR, ctx, REAL } = S;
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
  return bump;
}

/** 細紋變成顏色深淺 */
export function grainTint(S: Skin, { nr, m2, m3, m1, dv, amp, veg, al, water, gas, cty, cl, p }: Nodes) {
  const { AFAR, ctx, fbmG } = S;
  if (!AFAR) {
    If(nr.greaterThan(0.01), () => {
      const vVal = mix(
        m2.sub(0.5).mul(0.5).add(m3.sub(0.5).mul(0.9)).add(m1.sub(0.5).mul(0.6)),
        dv.sub(0.42).mul(1.5).add(m1.sub(0.5).mul(0.35)).add(m3.sub(0.5).mul(0.7)),
        min(amp, 1.0),
      ).add(veg.mul(m3.sub(0.5).mul(1.5).add(m2.sub(0.5).mul(1.1))));
      al.mulAssign(
        max(
          float(1.0).add(
            nr
              .mul(vVal)
              .mul(float(1.0).sub(water.mul(0.9)))
              .mul(float(1.0).sub(gas.mul(0.7))),
          ),
          0.15,
        ),
      );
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
      const e = fbmG(
        p
          .mul(vec3(60.0, 150.0, 60.0))
          .add(z.mul(11.0))
          .add(f.mul(2.0)),
        int(3),
      );
      al.mulAssign(float(1.0).add(cl.mul(f.sub(0.47).mul(1.9).add(e.sub(0.47).mul(0.9)))));
      al.assign(mix(al, al.mul(vec3(1.2, 1.02, 0.8)), cl.mul(clamp(f.sub(0.5).mul(3.0), -0.5, 0.7))));
    });
  }
}
