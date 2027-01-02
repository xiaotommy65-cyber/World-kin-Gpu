/* ───────────── 自己會發光的地表：夜面城市與熔岩海 ───────────── */
import * as TSL from 'three/tsl';
import { h33 } from '../../lib/noise';
import { hot } from '../../lib/ramp';
import type { Nodes, Skin } from './bind';

const { Fn, If, float, vec3, floor, fract, exp2, log2, sin, length, max, clamp, mix, smoothstep } = TSL as any;

export const lamp: any = /*@__PURE__*/ Fn(([x]: any) => {
  const i = floor(x);
  const h = h33(i.add(0.5));
  const d = length(fract(x).sub(0.5).sub(h.sub(0.5).mul(0.5)));
  const z = float(0.12).add(h.x.mul(h.x).mul(0.22));
  const hy2 = h.y.mul(h.y);
  return smoothstep(z, z.mul(0.25), d).mul(float(2.6).add(hy2.mul(hy2).mul(30.0)));
});

/** 夜面城市燈火 */
export function cityLights(S: Skin, { sd, cty, b, d, camLen, p, nr, c, n1, sh }: Nodes) {
  const { vnG, ctx } = S;
  const night = max(smoothstep(0.1, -0.16, sd), cty.mul(b.r).mul(b.r).mul(0.03));
  const lit = b.r.mul(night).mul(float(1.0).sub(smoothstep(0.05, 0.45, d.b)));
  If(lit.greaterThan(0.0004), () => {
    const f = clamp(float(1.5).div(max(camLen.sub(1.0), 0.05)), 0.7, 9.0);
    const o = floor(log2(f));
    const q = exp2(o);
    const k = f.div(q).sub(1.0);
    const br = b.r.mul(
      float(0.05)
        .add(
          mix(lamp(p.mul(120.0).mul(q)), lamp(p.mul(240.0).mul(q)), k).mul(float(0.25).add(vnG(p.mul(61.0)).mul(1.5))),
        )
        .add(
          cty
            .mul(b.r)
            .mul(0.34)
            .mul(float(1.0).sub(nr.mul(0.35))),
        ),
    );
    const cityTint = mix(
      ctx.uCity,
      vec3(1.0, 0.93, 0.8).mul(length(ctx.uCity)),
      mix(
        smoothstep(0.55, 0.75, vnG(p.mul(97.0))).mul(0.55),
        smoothstep(
          0.45,
          0.85,
          vnG(p.mul(7.0))
            .mul(0.6)
            .add(vnG(p.mul(97.0)).mul(0.4)),
        ).mul(0.6),
        cty,
      ),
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
}

/** 熔岩海 */
export function lavaSea(S: Skin, { p, b, ck, nr, m1, m2, t2, c, d, fz }: Nodes) {
  const { ctx, vnG } = S;
  If(ctx.uLava.greaterThan(0.5), () => {
    const f = vnG(p.mul(26.0).add(vec3(0.0, ctx.uTime.mul(0.12), 0.0)))
      .mul(0.6)
      .add(vnG(p.mul(70.0).sub(ctx.uTime.mul(0.2))).mul(0.4));
    const lavaArg = b.g
      .mul(float(0.4).add(f.mul(0.42)))
      .mul(mix(0.8, 1.06, smoothstep(0.3, 0.04, ck)))
      .mul(
        float(1.0).sub(
          nr.mul(0.42).mul(smoothstep(0.42, 0.66, m1.mul(0.6).add(m2.mul(0.4)).add(t2.w.sub(0.4).mul(0.5)))),
        ),
      );
    c.addAssign(
      hot(lavaArg)
        .mul(smoothstep(0.1, 0.6, b.g))
        .mul(float(1.0).sub(d.r.mul(0.8)))
        .mul(0.85)
        .mul(float(1.0).sub(fz.mul(0.96))),
    );
  });
}
