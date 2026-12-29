/* ───────────── 薄膜虹彩庫（由 src/shaders/lib-film.glsl 轉譯） ───────────── */
import * as TSL from 'three/tsl';

const { Fn, float, vec3, sqrt, cos, clamp } = TSL as any;

export const film: any = /*@__PURE__*/ Fn(([base, nv]: any) => {
  const o = clamp(base.mul(sqrt(float(1.0).sub(float(0.41).mul(float(1.0).sub(nv.mul(nv)))))), 455.0, 600.0);
  const c = float(0.5).add(cos(o.mul(6.2831853).div(vec3(630.0, 545.0, 465.0))).mul(0.5));
  return c.mul(c).mul(c);
}).setLayout({
  name: 'wk_film',
  type: 'vec3',
  inputs: [
    { name: 'base', type: 'float' },
    { name: 'nv', type: 'float' },
  ],
});
