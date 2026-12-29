/* ───────────── 電漿光譜庫（由 src/shaders/lib-plasma.glsl 轉譯） ───────────── */
import * as TSL from 'three/tsl';

const { Fn, vec3, mix, smoothstep } = TSL as any;

export const plasma: any = /*@__PURE__*/ Fn(([t]: any) =>
  mix(
    mix(vec3(0.0, 0.33, 1.2), vec3(0.68, 1.48, 2.05), smoothstep(0.0, 1.0, t)),
    vec3(2.9, 3.1, 3.4),
    smoothstep(1.0, 2.0, t),
  ),
).setLayout({
  name: 'wk_plasma',
  type: 'vec3',
  inputs: [{ name: 't', type: 'float' }],
});
