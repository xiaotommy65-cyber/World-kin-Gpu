/* ───────────── 體積星雲光線步進（src/shaders/lib-nebula.glsl 原味 TSL 轉譯） ───────────── */
import * as TSL from 'three/tsl';
import { GFX } from '../../js/core';
import { refArr, refU } from '../helpers';
import { fbm, rdg, vn } from './noise';

const {
  Fn,
  If,
  Loop,
  Break,
  Continue,
  float,
  int,
  vec3,
  vec4,
  abs,
  sqrt,
  pow,
  exp,
  dot,
  length,
  max,
  clamp,
  mix,
  smoothstep,
  select,
} = TSL as any;

const NBN = 3;

export const vn3: any = /*@__PURE__*/ Fn(([p]: any) =>
  vec3(vn(p), vn(p.zxy.add(17.3)), vn(p.yzx.add(41.7))).sub(0.5),
).setLayout({
  name: 'wk_vn3',
  type: 'vec3',
  inputs: [{ name: 'p', type: 'vec3' }],
});

export function makeNebulaLib(U: Record<string, any>) {
  const uNn = refU(U.uNn, 'int');
  const uNt = refArr(U.uNt, 'float');
  const uNo = refArr(U.uNo, 'vec4');
  const uNs = refArr(U.uNs, 'vec4');
  const uNq = refArr(U.uNq, 'vec4');
  const uNa = refArr(U.uNa, 'vec3');
  const uNb = refArr(U.uNb, 'vec3');
  const uNc = refArr(U.uNc, 'vec3');

  const steps = GFX.sky < 1000 ? 16 : 32;

  const neb: any = (o: any, d: any, k: any, j: any) => {
    const out = vec4(0.0, 0.0, 0.0, 1.0).toVar();
    const B = dot(o, d);
    const Q0 = B.mul(B).sub(dot(o, o)).add(1.0);
    If(Q0.greaterThan(0.0), () => {
      const Q = sqrt(Q0);
      const a = max(B.negate().sub(Q), 0.0);
      const b = B.negate().add(Q);
      If(b.greaterThan(a), () => {
        const s = uNs.element(k);
        const q4 = uNq.element(k);
        const nt = uNt.element(k);
        const na = uNa.element(k);
        const nb = uNb.element(k);
        const nc = uNc.element(k);
        const noW = uNo.element(k).w;
        const dt = b.sub(a).div(float(steps));
        const T = float(1.0).toVar();
        const e = vec3(0.0).toVar();
        const sh = q4.z.greaterThan(0.5);

        const stepLim = int(steps).add(select(uNn.greaterThan(int(99)), int(1), int(0))).toVar();
        Loop({ start: int(0), end: stepLim, type: 'int', name: 'i' }, ({ i }: any) => {
          const p = o.add(d.mul(a.add(float(i).add(j).mul(dt))));
          const r = length(p);
          If(r.greaterThan(1.0), () => {
            Continue();
          });
          const q0 = p.mul(s.w).add(s.xyz);
          const w = vn3(q0.mul(0.9));
          const v = vn3(q0.mul(2.3).add(w.mul(2.0)));
          const q = q0.add(w.mul(1.7)).add(v.mul(0.55));
          const n = fbm(q, int(5));
          const g = select(sh, rdg(q.mul(0.8).add(7.0), int(3)), fbm(q.mul(3.3).add(v.mul(1.5)).add(7.0), int(4)));
          const f = select(
            sh,
            g.mul(g).mul(0.75).add(n.mul(0.3)),
            n.mul(0.5).add(g.mul(0.5)).add(abs(g.sub(n)).sub(0.1).mul(q4.x).mul(0.5)),
          );
          const y = length(p.mul(vec3(0.94, 1.12, 1.03))).add(w.x.add(w.y).mul(0.85));
          const gap = smoothstep(-0.26, 0.1, w.z.add(w.x.mul(0.4)));
          const shellArg = max(abs(r.sub(0.8).add(w.x.mul(0.22))).sub(0.015), 0.0).div(0.07);
          const env0 = select(
            sh,
            exp(shellArg.mul(shellArg).negate()),
            float(1.0).sub(smoothstep(0.45, 1.05, y)).mul(smoothstep(1.0, 0.7, r)).mul(smoothstep(q4.y.mul(0.5), q4.y.mul(1.3), y)),
          );
          const env = env0.mul(select(sh, float(0.24).add(gap), float(0.16).add(gap)));
          const den = env.mul(select(sh, smoothstep(0.3, 0.66, f).mul(6.0), smoothstep(0.4, 0.64, f).mul(3.2))).mul(nt);
          const du = q4.w.mul(env).mul(smoothstep(0.5, 0.66, fbm(q.mul(1.9).add(v).add(50.0), int(4)))).mul(15.0);
          const f2 = f.mul(f);
          const c = mix(
            nb,
            na,
            select(sh, smoothstep(-0.12, 0.14, v.x.add(w.y.mul(0.6))), smoothstep(0.25, 0.7, y.add(n.sub(0.5).mul(0.9)))),
          ).add(nc.mul(f2.mul(f2)).mul(select(sh, float(2.2), float(1.5))));
          e.addAssign(T.mul(den).mul(c).mul(select(sh, float(0.8), float(0.62).add(float(0.2).div(r.mul(r).mul(3.0).add(0.16))))).mul(dt));
          If(sh.not(), () => {
            const h = f.sub(0.47).mul(20.0);
            e.addAssign(T.mul(env).mul(exp(h.mul(h).negate())).mul(nc).mul(nt).mul(0.35).mul(dt));
          }).Else(() => {
            e.addAssign(T.mul(nb).mul(vec3(0.7, 0.7, 1.3)).mul(0.07).mul(smoothstep(0.8, 0.1, r)).mul(n).mul(dt));
          });
          T.mulAssign(exp(den.mul(0.35).add(du).negate().mul(dt)));
        });

        If(sh.not(), () => {
          const q0 = o.add(d.mul(mix(a, b, 0.55))).mul(s.w).mul(1.5).add(s.zxy);
          const w = vn3(q0.mul(0.8));
          const v = vn3(q0.mul(2.1).add(w.mul(2.0)));
          const q = q0.add(w.mul(2.0)).add(v.mul(0.6));
          const m = fbm(q, int(6));
          const l = abs(fbm(q.mul(1.4).add(w).add(20.0), int(5)).sub(0.5));
          const c = smoothstep(0.36, 0.64, m);
          e.mulAssign(
            float(0.26)
              .add(c.mul(c).mul(1.45))
              .mul(mix(0.38, 1.0, smoothstep(0.0, 0.075, l)))
              .mul(mix(vec3(1.0), nc.mul(1.9), smoothstep(0.5, 0.7, fbm(q.mul(0.7).add(w.mul(1.5)).add(70.0), int(4))).mul(0.75))),
          );
          T.assign(mix(T.mul(sqrt(max(T, 0.0))), T, c));
        }).Else(() => {
          // 殘骸：一層被吹薄的殼，迎著視線的邊緣最厚所以最亮；上面是扯長的細絲，不是一團團棉花。整體壓暗，它是遠景，不能搶過星球
          const q = o.add(d.mul(a)).mul(s.w).mul(1.15).add(s.zxy).toVar();
          const w = vn3(q.mul(0.9)).toVar();
          const v = vn3(q.mul(2.4).add(w.mul(2.0))).toVar();
          const L = b.sub(a);
          const y = sqrt(clamp(float(1.0).sub(L.mul(L).mul(0.25)), 0.0, 1.0)).toVar();
          const rim = smoothstep(0.45, 0.86, y.add(w.x.mul(0.16)))
            .mul(float(1.0).sub(smoothstep(0.9, 1.0, y.add(max(v.y, 0.0).mul(0.12)))))
            .toVar();
          const line = (p: any) => max(float(1.0).sub(abs(fbm(p, int(5)).sub(0.5)).mul(8.0)), 0.0).toVar();
          const k1 = line(q.mul(1.3).add(w.mul(1.9)).add(v.mul(0.5)));
          const k2 = line(q.mul(2.1).add(v.mul(1.3)).add(w.mul(0.8)).add(30.0));
          const pat = smoothstep(-0.22, 0.22, w.z.add(v.x.mul(0.3))).toVar();
          const haze = nb.mul(float(0.05).add(rim.mul(0.3))).mul(float(0.45).add(pat.mul(0.9))).mul(0.34);
          const cold = mix(nb, vec3(0.75, 0.9, 1.0), 0.35).mul(k1.mul(k1)).mul(float(0.25).add(rim.mul(0.9)));
          const warm = na
            .mul(vec3(0.8, 0.9, 0.9))
            .mul(k2.mul(k2))
            .mul(float(0.15).add(rim.mul(0.9)))
            .mul(float(1.0).sub(pat.mul(0.5)));
          e.assign(haze.add(cold.add(warm).mul(float(0.25).add(pat.mul(0.75))).mul(0.62)).mul(float(1.0).sub(smoothstep(0.93, 1.0, y))));
        });
        out.assign(vec4(e.mul(noW), mix(1.0, T, noW)));
      });
    });
    return out;
  };

  const applyNebulae = (d: any, j: any, cVar: any, aVar: any) => {
    If(uNn.greaterThan(int(0)), () => {
      const kLim = int(NBN).add(select(uNn.greaterThan(int(99)), int(1), int(0))).toVar();
      Loop({ start: int(0), end: kLim, type: 'int', name: 'k' }, ({ k }: any) => {
        If(k.greaterThanEqual(uNn), () => {
          Break();
        });
        const e = neb(uNo.element(k).xyz, d, k, j);
        const l0 = pow(max(e.rgb, 0.0), vec3(1.6)).mul(1.7);
        const l1 = l0.div(float(1.0).add(max(l0.r, max(l0.g, l0.b)).mul(0.9)));
        const l = mix(vec3(dot(l1, vec3(0.35, 0.45, 0.2))), l1, 0.8);
        cVar.assign(cVar.mul(e.a).add(l));
        aVar.assign(max(aVar.mul(e.a), clamp(dot(l, vec3(1.8)), 0.0, 1.0)));
      });
    });
  };

  return { applyNebulae };
}
