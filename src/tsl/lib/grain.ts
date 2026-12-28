/* ───────────── 32³ 3D 雜訊貼圖查詢庫（lib-grain.glsl 轉譯） ───────────── */
import * as TSL from 'three/tsl';

const { Fn, float, int, vec3, floor, fract, Loop, sub, mul } = TSL as any;

export function makeGrainLib(tN: any) {
  const vn4: any = Fn(([x]: any) => {
    const i = floor(x);
    const f = fract(x);
    const u = i.add(f.mul(f).mul(sub(3.0, mul(2.0, f)))).add(0.5).div(32.0);
    return tN.sample(u).level(0.0);
  });

  const vnG: any = Fn(([x]: any) => vn4(x).r);

  const fbmG: any = Fn(([pIn, o]: any) => {
    const p = pIn.toVar();
    const a = float(0.5).toVar();
    const s = float(0.0).toVar();
    const n = float(0.0).toVar();
    const lim = int(o).toVar();
    Loop({ start: int(0), end: lim, type: 'int', name: 'i' }, () => {
      s.addAssign(a.mul(vnG(p)));
      n.addAssign(a);
      a.mulAssign(0.5);
      p.assign(p.mul(2.03).add(vec3(17.1, 9.2, 3.7)));
    });
    return s.div(n);
  });

  return { vn4, vnG, fbmG };
}
