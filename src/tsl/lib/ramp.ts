/* ───────────── 熱度色帶與薄膜虹彩（lib-ramp.glsl + lib-film.glsl 轉譯） ───────────── */
import * as TSL from 'three/tsl';

const { Fn, vec3, float, max, clamp, sqrt, cos, smoothstep } = TSL as any;

/** lib-ramp.glsl: hot(t) */
export const hot: any = /*@__PURE__*/ Fn(([tIn]: any) => {
  const t = max(tIn, 0.0);
  return vec3(1.0, 0.075, 0.008)
    .mul(smoothstep(0.02, 0.4, t))
    .mul(1.3)
    .add(vec3(1.15, 0.42, 0.05).mul(smoothstep(0.3, 0.75, t)).mul(2.1))
    .add(vec3(1.0, 0.85, 0.5).mul(smoothstep(0.72, 1.08, t)).mul(3.4));
}).setLayout({
  name: 'wk_hot',
  type: 'vec3',
  inputs: [{ name: 'tIn', type: 'float' }],
});

/** lib-film.glsl: film(base, nv) 455–600 nm 薄膜干涉虹彩 */
export const film: any = /*@__PURE__*/ Fn(([base, nv]: any) => {
  const o = clamp(base.mul(sqrt(float(1.0).sub(float(0.41).mul(float(1.0).sub(nv.mul(nv)))))), 455.0, 600.0);
  const c = float(0.5).add(float(0.5).mul(cos(float(6.2831853).mul(o).div(vec3(630.0, 545.0, 465.0)))));
  return c.mul(c).mul(c);
}).setLayout({
  name: 'wk_film',
  type: 'vec3',
  inputs: [
    { name: 'base', type: 'float' },
    { name: 'nv', type: 'float' },
  ],
});

/** lib-ember.glsl: seep(t) 岩漿餘光穿雲衰減 */
export const seep: any = /*@__PURE__*/ Fn(([t]: any) => {
  return float(4.5)
    .mul(vec3(1.0).sub(TSL.exp(vec3(-0.316, -0.294, -0.247).mul(t))))
    .mul(TSL.exp(vec3(-0.118, -0.233, -0.395).mul(t)))
    .div(float(1.0).add(float(1.03).mul(t)));
}).setLayout({
  name: 'wk_seep',
  type: 'vec3',
  inputs: [{ name: 't', type: 'float' }],
});
