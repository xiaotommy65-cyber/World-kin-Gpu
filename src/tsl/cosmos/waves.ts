/* ───────────── 海浪取樣 ─────────────
   運算著色器算好一張可以無縫平鋪的海浪（ocean-fft.ts），這裡貼到球面上：大、中、小三種間距疊起來，才看不出同一張在重複。
   回傳往東、往北的坡度，浪高與白沫。只畫給 planet.ts 用，要在 If 裡面呼叫。 */
import * as TSL from 'three/tsl';
import { SLIM } from '../../js/aaa';

const { If, float, vec2, vec4, abs, clamp, log2, max, mix, smoothstep } = TSL as any;
type Node = ReturnType<typeof float>;

export function seaWaves({ p, tOcean, time, camLen, n1, n2 }: Record<'p' | 'tOcean' | 'time' | 'camLen' | 'n1' | 'n2', Node>) {
  const aw = abs(p);
  const pw = aw.mul(aw).mul(aw).mul(aw);
  const tw = pw.div(max(pw.x.add(pw.y).add(pw.z), float(1e-5))).toVar();
  if (SLIM) {
    tw.assign(max(tw.sub(0.04), 0.0));
    tw.divAssign(tw.x.add(tw.y).add(tw.z));
  }
  // 三個方向各取一次再混合；手機上比重太小的方向直接略過，大半的海面只要取一次
  const tri3 = (at: (u: Node) => Node) => {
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
  const drift1 = vec2(time.mul(0.0022), time.mul(0.0014));
  const w1 = tri3(u => tOcean.sample(u.mul(s1).add(drift1)).level(lod1));
  const rotUV = (u: Node) => vec2(u.x.mul(0.7986).sub(u.y.mul(0.6018)), u.x.mul(0.6018).add(u.y.mul(0.7986)));
  const warp = vec2(n1.sub(0.5), n2.sub(0.5)).mul(0.22);
  const drift2 = vec2(time.mul(-0.0038), time.mul(0.0026)).add(warp);
  const w2 = tri3(u => tOcean.sample(rotUV(u).mul(s2).add(drift2)).level(lod2));
  const c2W = smoothstep(2.4, 1.08, camLen).mul(0.65);
  const c3W = smoothstep(1.28, 1.015, camLen).mul(0.45);
  const sx = clamp(w1.g.add(w2.g.mul(c2W)), float(-0.9), float(0.9)).toVar();
  const sz = clamp(w1.b.add(w2.b.mul(c2W)), float(-0.9), float(0.9)).toVar();
  const hFFT = w1.r.add(w2.r.mul(c2W.mul(0.5))).toVar();
  // 第一層一格很大，低空時它的白沫會變成一片片葉子形的色塊：越低越只靠細的兩層
  const fRaw = w1.a.mul(mix(0.06, 0.55, smoothstep(1.1, 1.7, camLen))).add(w2.a.mul(mix(0.05, 0.52, smoothstep(1.15, 1.7, camLen)))).toVar();
  If(c3W.greaterThan(0.01), () => {
    const rotUV3 = (u: Node) => vec2(u.x.mul(0.5299).add(u.y.mul(0.8480)), u.y.mul(0.5299).sub(u.x.mul(0.8480)));
    const drift3 = vec2(time.mul(0.0056), time.mul(-0.0041));
    const w3 = tri3(u => tOcean.sample(rotUV3(u).mul(s3).add(drift3)).level(lod3));
    sx.assign(clamp(sx.add(w3.g.mul(c3W)), float(-1.05), float(1.05)));
    sz.assign(clamp(sz.add(w3.b.mul(c3W)), float(-1.05), float(1.05)));
    hFFT.addAssign(w3.r.mul(c3W.mul(0.35)));
    fRaw.addAssign(w3.a.mul(c3W.mul(0.55)));
  });
  return { sx, sz, hFFT, fRaw };
}
