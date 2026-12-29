/* ───────────── D1：WebGPU Compute Shader 2D Stockham FFT 物理海洋核心（Tessendorf / Phillips 頻譜） ─────────────
   128×128 複數波場同步進行兩路（高度 h + 水平偏移 Z=Dx+iDz）逆傅立葉變換，
   並於最終 assemble Compute Pass 計算中心差分法線斜率 (slopeX, slopeZ) 與 Tessendorf Jacobian 浪峰折疊白沫，
   直接寫入 128×128 RGBA16Float StorageTexture（硬體雙線性過濾＋Mipmap＋各向異性過濾）。 */
import * as TSL from 'three/tsl';

const {
  Fn,
  storage,
  textureStore,
  instanceIndex,
  uniform,
  float,
  int,
  uint,
  uvec2,
  vec4,
  sin,
  cos,
  sqrt,
  exp,
  max,
  clamp,
  smoothstep,
} = TSL as any;

export const OCEAN_N = 128;
export const OCEAN_HALF = 64;
export const OCEAN_STAGES = 7;
export const OCEAN_COUNT = OCEAN_N * OCEAN_N;
export const OCEAN_PATCH_L = 120.0;
const OCEAN_G = 9.81;

export interface OceanFFTNodes {
  uTime: any;
  uDt: any;
  passes: any[];
}

export function createOceanFFTCompute(
  h0Attr: any,
  bufAAttr: any,
  bufBAttr: any,
  foamAttr: any,
  oceanTex: any,
): OceanFFTNodes {
  const h0Buf = storage(h0Attr, 'vec4', OCEAN_COUNT);
  const bufA = storage(bufAAttr, 'vec4', OCEAN_COUNT);
  const bufB = storage(bufBAttr, 'vec4', OCEAN_COUNT);
  const foamBuf = storage(foamAttr, 'float', OCEAN_COUNT);

  const uTime = uniform(0.0);
  const uDt = uniform(0.016);

  const twoPiOverL = float((2.0 * Math.PI) / OCEAN_PATCH_L);
  const inv2dx = float(OCEAN_N / (2.0 * OCEAN_PATCH_L));
  const chop = float(1.15);

  // Pass 0：頻譜時間演化 h̃(k, t) 與水平波峰位移 Z̃(k, t) = Dx̃ + i·Dz̃（單次 IFFT 同時解出高度與偏移）
  const evolve = Fn(() => {
    const idx = instanceIndex.toUint();
    const ix = idx.bitAnd(uint(OCEAN_N - 1));
    const iy = idx.shiftRight(uint(OCEAN_STAGES));

    const ixI = ix.toInt();
    const iyI = iy.toInt();
    const mx = ixI.sub(ixI.greaterThanEqual(int(OCEAN_HALF)).select(int(OCEAN_N), int(0)));
    const mz = iyI.sub(iyI.greaterThanEqual(int(OCEAN_HALF)).select(int(OCEAN_N), int(0)));

    const kx = float(mx).mul(twoPiOverL);
    const kz = float(mz).mul(twoPiOverL);
    const kLen = sqrt(kx.mul(kx).add(kz.mul(kz)));
    const omega = sqrt(float(OCEAN_G).mul(kLen));
    const phase = omega.mul(uTime);
    const cp = cos(phase);
    const sp = sin(phase);

    const h = h0Buf.element(idx);
    // h0(k) * e^{iωt} + h0*(-k) * e^{-iωt}；其中 h.zw 已預存 (Re(h0(-k)), -Im(h0(-k)))
    const hRe = h.x.mul(cp).sub(h.y.mul(sp)).add(h.z.mul(cp).add(h.w.mul(sp)));
    const hIm = h.x.mul(sp).add(h.y.mul(cp)).add(h.w.mul(cp).sub(h.z.mul(sp)));

    // 嚴格遵守 Stockham FFT 實數化：僅取 zRe/zIm 實部供 Jacobian，避免未歸一化頻譜爆炸
    const invK = float(1.0).div(max(kLen, float(1e-5)));
    const active = kLen.greaterThan(float(1e-5)).select(float(1.0), float(0.0));
    const kxh = kx.mul(invK).mul(active);
    const kzh = kz.mul(invK).mul(active);

    // Z̃ = Dx̃ + i·Dz̃：由 -i*k̂*h̃ 推導（確保空間 IFFT 後 Dx=Re, Dz=Im 皆為純實數位移）
    const zRe = kxh.mul(hIm).add(kzh.mul(hRe));
    const zIm = kzh.mul(hIm).sub(kxh.mul(hRe));

    bufA.element(idx).assign(vec4(hRe, hIm, zRe, zIm));
  })().compute(OCEAN_COUNT);

  const passes: any[] = [evolve];

  // Passes 1..7：水平方向 Stockham Radix-2 逆傅立葉蝶形運算（bufA ↔ bufB，結束落於 bufB）
  for (let s = 0; s < OCEAN_STAGES; s++) {
    const m = 1 << s;
    const m2 = m << 1;
    const src = s % 2 === 0 ? bufA : bufB;
    const dst = s % 2 === 0 ? bufB : bufA;
    const stageAngle = Math.PI / m;

    const passH = Fn(() => {
      const idx = instanceIndex.toUint();
      const row = idx.shiftRight(uint(OCEAN_STAGES - 1));
      const b = idx.bitAnd(uint(OCEAN_HALF - 1));
      const q = b.bitAnd(uint(m - 1));
      const p = b.shiftRight(uint(s));

      const base = row.mul(uint(OCEAN_N));
      const in0 = base.add(q).add(p.mul(uint(m)));
      const in1 = in0.add(uint(OCEAN_HALF));
      const out0 = base.add(q).add(p.mul(uint(m2)));
      const out1 = out0.add(uint(m));

      const ang = float(q).mul(float(stageAngle));
      const wr = cos(ang);
      const wi = sin(ang);

      const x0 = src.element(in0);
      const x1 = src.element(in1);

      const t0r = x1.x.mul(wr).sub(x1.y.mul(wi));
      const t0i = x1.x.mul(wi).add(x1.y.mul(wr));
      const t1r = x1.z.mul(wr).sub(x1.w.mul(wi));
      const t1i = x1.z.mul(wi).add(x1.w.mul(wr));

      dst.element(out0).assign(vec4(x0.x.add(t0r), x0.y.add(t0i), x0.z.add(t1r), x0.w.add(t1i)));
      dst.element(out1).assign(vec4(x0.x.sub(t0r), x0.y.sub(t0i), x0.z.sub(t1r), x0.w.sub(t1i)));
    })().compute(OCEAN_COUNT / 2);

    passes.push(passH);
  }

  // Passes 8..14：垂直方向 Stockham Radix-2 逆傅立葉蝶形運算（bufB ↔ bufA，結束落於 bufA）
  for (let s = 0; s < OCEAN_STAGES; s++) {
    const m = 1 << s;
    const m2 = m << 1;
    const src = s % 2 === 0 ? bufB : bufA;
    const dst = s % 2 === 0 ? bufA : bufB;
    const stageAngle = Math.PI / m;

    const passV = Fn(() => {
      const idx = instanceIndex.toUint();
      const col = idx.shiftRight(uint(OCEAN_STAGES - 1));
      const b = idx.bitAnd(uint(OCEAN_HALF - 1));
      const q = b.bitAnd(uint(m - 1));
      const p = b.shiftRight(uint(s));

      const rIn = q.add(p.mul(uint(m)));
      const in0 = rIn.mul(uint(OCEAN_N)).add(col);
      const in1 = rIn.add(uint(OCEAN_HALF)).mul(uint(OCEAN_N)).add(col);
      const rOut = q.add(p.mul(uint(m2)));
      const out0 = rOut.mul(uint(OCEAN_N)).add(col);
      const out1 = rOut.add(uint(m)).mul(uint(OCEAN_N)).add(col);

      const ang = float(q).mul(float(stageAngle));
      const wr = cos(ang);
      const wi = sin(ang);

      const x0 = src.element(in0);
      const x1 = src.element(in1);

      const t0r = x1.x.mul(wr).sub(x1.y.mul(wi));
      const t0i = x1.x.mul(wi).add(x1.y.mul(wr));
      const t1r = x1.z.mul(wr).sub(x1.w.mul(wi));
      const t1i = x1.z.mul(wi).add(x1.w.mul(wr));

      dst.element(out0).assign(vec4(x0.x.add(t0r), x0.y.add(t0i), x0.z.add(t1r), x0.w.add(t1i)));
      dst.element(out1).assign(vec4(x0.x.sub(t0r), x0.y.sub(t0i), x0.z.sub(t1r), x0.w.sub(t1i)));
    })().compute(OCEAN_COUNT / 2);

    passes.push(passV);
  }

  // Pass 15：組裝空間波高 h、中心差分法線斜率 (slopeX, slopeZ)、Jacobian 浪峰折疊持續白沫 → 寫入 RGBA16Float StorageTexture
  const assemble = Fn(() => {
    const idx = instanceIndex.toUint();
    const ix = idx.bitAnd(uint(OCEAN_N - 1));
    const iy = idx.shiftRight(uint(OCEAN_STAGES));

    const mask = uint(OCEAN_N - 1);
    const xm = ix.add(mask).bitAnd(mask);
    const xp = ix.add(uint(1)).bitAnd(mask);
    const ym = iy.add(mask).bitAnd(mask);
    const yp = iy.add(uint(1)).bitAnd(mask);

    const rowC = iy.mul(uint(OCEAN_N));
    const c = bufA.element(idx);
    const l = bufA.element(rowC.add(xm));
    const r = bufA.element(rowC.add(xp));
    const d = bufA.element(ym.mul(uint(OCEAN_N)).add(ix));
    const u = bufA.element(yp.mul(uint(OCEAN_N)).add(ix));

    const slopeX = r.x.sub(l.x).mul(inv2dx);
    const slopeZ = u.x.sub(d.x).mul(inv2dx);

    const dDx_dx = r.z.sub(l.z).mul(inv2dx);
    const dDz_dz = u.w.sub(d.w).mul(inv2dx);
    const dDx_dz = u.z.sub(d.z).mul(inv2dx);
    const dDz_dx = r.w.sub(l.w).mul(inv2dx);

    const jxx = float(1.0).add(chop.mul(dDx_dx));
    const jzz = float(1.0).add(chop.mul(dDz_dz));
    const jxz = chop.mul(dDx_dz);
    const jzx = chop.mul(dDz_dx);
    const J = jxx.mul(jzz).sub(jxz.mul(jzx));

    // 僅針對真正碎裂尖銳浪峰產生白沫（避免整片海域鋪滿均勻斑點）
    const instFoam = smoothstep(float(0.62), float(0.14), J);
    const prevFoam = foamBuf.element(idx);
    const decayed = prevFoam.mul(exp(uDt.negate().mul(float(1.15))));
    const foam = clamp(max(decayed, instFoam), float(0.0), float(1.0));
    foamBuf.element(idx).assign(foam);

    textureStore(oceanTex, uvec2(ix, iy), vec4(c.x, slopeX, slopeZ, foam)).toWriteOnly();
  })().compute(OCEAN_COUNT);

  passes.push(assemble);
  return { uTime, uDt, passes };
}
