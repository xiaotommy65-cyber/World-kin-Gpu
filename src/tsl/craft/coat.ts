/* ───────────── 一層漆長什麼樣子（遊戲裡的機體與改裝所共用，兩邊看到的才一樣） ───────────── */
import * as TSL from 'three/tsl';
const { If, float, vec3, floor, fract, mix, smoothstep, texture3D } = TSL as any;

/** 一次取樣的平滑雜訊（共用地表那張 32³ 的亂數格點）。比 lib/noise.ts 的 vn 便宜很多，只給漆面與改裝所用 */
export const grainOf = (tex: any) => {
  const t = texture3D(tex);
  return (p: any) => {
    const f = fract(p),
      s = f.mul(f).mul(float(3.0).sub(f.mul(2.0)));
    return t.sample(floor(p).add(s).add(0.5).div(32.0)).level(0.0).r;
  };
};
export const fbmOf = (n: (p: any) => any) => (p: any) =>
  n(p)
    .mul(0.53)
    .add(n(p.mul(2.03).add(7.1)).mul(0.27))
    .add(n(p.mul(4.1).add(3.3)).mul(0.14))
    .add(n(p.mul(8.3)).mul(0.06));

export interface CoatIn {
  /** 顏色（vec4）與 粗糙、金屬、亮光漆、畫法（vec4） */
  C: any;
  K: any;
  /** 零件自己的座標（刮痕、珠光）與整台機體的座標，公尺（釉色才會跨過接縫連在一起） */
  o: any;
  w: any;
  /** 拉絲、大塊斑駁、離邊距離、正面程度、一個像素多大 */
  st: any;
  lo: any;
  e: any;
  nv: any;
  px: any;
}
/** 寫進 al、ro、met、cc 四個變數 */
export function coat(noise: (p: any) => any, i: CoatIn, al: any, ro: any, met: any, cc: any) {
  const fbm = fbmOf(noise);
  al.assign(i.C.rgb);
  ro.assign(i.K.x);
  met.assign(i.K.y);
  cc.assign(i.K.z);
  const fx = i.K.w;
  If(fx.greaterThan(2.5), () => {
    const d = fbm(i.w.mul(vec3(0.4, 0.16, 0.4)).add(3.0)).add(
      noise(i.w.mul(vec3(2.6, 0.5, 2.6)))
        .sub(0.5)
        .mul(0.35),
    );
    const th = d
      .add(0.17)
      .sub(smoothstep(0.0052, 0.0, i.e).mul(0.42))
      .add(float(1.0).sub(i.nv).mul(0.14))
      .toVar();
    al.assign(mix(vec3(0.16, 0.045, 0.012), vec3(0.012, 0.15, 0.16), smoothstep(0.18, 0.42, th)));
    al.assign(mix(al, vec3(0.006, 0.035, 0.11), smoothstep(0.45, 0.68, th)));
    al.assign(mix(al, vec3(0.1, 0.34, 0.42), smoothstep(0.74, 0.9, th.add(noise(i.o.mul(420.0)).mul(0.16))).mul(0.8)));
  })
    .ElseIf(fx.greaterThan(1.5), () => {
      al.mulAssign(float(0.8).add(i.st.mul(0.4)));
      ro.addAssign(i.st.sub(0.5).mul(0.14));
      const t = smoothstep(0.0056, 0.0, i.e)
        .mul(float(0.2).add(i.lo.mul(0.8)))
        .toVar();
      al.assign(mix(al, al.mul(vec3(1.35, 0.92, 0.5)), smoothstep(0.15, 0.5, t)));
      al.assign(mix(al, al.mul(vec3(0.42, 0.72, 1.45)), smoothstep(0.5, 0.95, t)));
    })
    .ElseIf(fx.greaterThan(0.5), () => {
      // 珠光：離遠了一粒比一個像素小，改用平均亮度，才不會整片閃
      const f = mix(0.13, smoothstep(0.72, 0.95, noise(i.o.mul(2600.0))), smoothstep(0.0005, 0.00012, i.px));
      al.addAssign(vec3(0.05, 0.09, 0.16).mul(f).mul(i.nv.mul(i.nv)).mul(1.3));
    });
}
