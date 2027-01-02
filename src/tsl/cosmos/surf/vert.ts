/* ───────────── 地表的起伏：把朝著鏡頭的圓盤彎成球面，坑洞、震波與黑洞拉扯都在頂點上 ───────────── */
import * as TSL from 'three/tsl';
import { NW } from '../../../js/glsl';
import { positionLocal } from '../../helpers';
import type { Skin } from './bind';

const {
  Fn,
  If,
  Loop,
  float,
  vec3,
  vec4,
  abs,
  exp,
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
  select,
  modelViewMatrix,
  cameraProjectionMatrix,
} = TSL as any;

/** 頂點 */
export function surfVert(S: Skin) {
  const { ctx, vD, QUIET, vP } = S;
  return Fn(() => {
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
          const x = acos(clamp(dot(p, wa.xyz), -1.0, 1.0))
            .sub(wa.w)
            .div(wb.w);
          r.addAssign(
            exp(x.mul(x).negate())
              .mul(0.006)
              .mul(min(length(wb.rgb), 2.0)),
          );
        });
      });
    }
    const q = p.mul(r).toVar();
    Loop(3, ({ i }: any) => {
      const bh = ctx.uBH.element(i);
      If(bh.w.greaterThan(0.0), () => {
        const dv = bh.xyz.sub(q);
        const l = length(dv);
        q.addAssign(
          dv
            .div(max(l, 1e-5))
            .mul(bh.w)
            .mul(0.075)
            .mul(exp(l.mul(l).negate().mul(9.0))),
        );
      });
    });
    vP.assign(q);
    return cameraProjectionMatrix.mul(modelViewMatrix).mul(vec4(q, 1.0));
  })();
}
