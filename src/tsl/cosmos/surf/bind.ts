/* ───────────── 地表著色器共用的開關、參數與貼圖 ───────────── */
import * as TSL from 'three/tsl';
import { aaaU } from '../../../js/aaa';
import { GFX, TOUCH } from '../../../js/core';
import { refArr, refTex2D, refTexArray, refU } from '../../helpers';
import { makeGrainLib } from '../../lib/grain';
import { bindPlanetU } from '../air';

const { float, vec2, vec3, smoothstep, varying } = TSL as any;

/** 各段互相傳遞的節點：p 位置、N 法線、al 顏色、c 受光後的結果…… */
export type Nodes = Record<string, any>;
export type Skin = ReturnType<typeof bindSkin>;

/** QUIET 沒有受傷、AFAR 離得遠：兩個都只在編譯時拿掉用不到的段落 */
export function bindSkin(U: Record<string, any>, defines: Record<string, number>) {
  const QUIET = !!defines.QUIET;
  const AFAR = !!defines.AFAR;
  const REAL = !!GFX.real;
  /* 手機：每個點要留多少位子看整支著色器，用不到的段落也算在內，所以編譯前就拿掉。
     實拍岩石貼圖本來就不在手機的分級裡；離得遠的微浮雕照原版不畫，遠看才能換成 AFAR 那支 */
  const LITE = TOUCH && !REAL;

  const ctx = bindPlanetU(U);
  const uAAA = refU(aaaU.uAAA, 'float');
  const uLook = refU(aaaU.uLook, 'float');
  const tIBL = refTex2D(aaaU.tIBL);
  const uIBL = refU(aaaU.uIBL, 'float');
  // D1 WebGPU Compute 2D FFT 物理海洋 + D2 Poly Haven CC0 實拍掃描 PBR 多生態微材質陣列
  const tOcean = refTex2D(aaaU.tOcean);
  const uOceanFFT = refU(aaaU.uOceanFFT, 'float');
  const tBioDiff = refTexArray(aaaU.tBioDiff);
  const tBioNorm = refTexArray(aaaU.tBioNorm);
  const uBioPBR = refU(aaaU.uBioPBR, 'float');
  // D6 WebGPU Compute 零延遲熔岩熱擴散與彈坑餘輝覆蓋層（總計 15 張 <= 16 上限）
  const tLava = refTex2D(aaaU.tLava);
  const uLavaGPU = refU(aaaU.uLavaGPU, 'float');
  // Phase 2E #2：24 盞擴充動態戰場點光（0 額外貼圖插槽）
  const uXLA = refArr(aaaU.uXLA, 'vec4');
  const uXLB = refArr(aaaU.uXLB, 'vec3');
  const uXLCount = refU(aaaU.uXLCount, 'float');
  const { vn4, vnG, fbmG } = makeGrainLib(ctx.tN);

  const vP = varying(vec3(0.0), 'vPlP');
  const vD = varying(vec3(0.0), 'vPlD');

  const uHurt = QUIET ? float(0.0) : ctx.uHurt;
  const uPit = QUIET ? float(0.0) : ctx.uPit;
  const uHot = QUIET ? float(0.0) : ctx.uHot;
  const uFrac = QUIET ? float(0.0) : ctx.uFrac;
  const uCrit = QUIET ? float(0.0) : ctx.uCrit;
  const dentF = (u: any) => (QUIET ? vec3(0.0) : ctx.dent(u));
  const glowF = (u: any) => (QUIET ? vec2(0.0) : ctx.glow(u));

  const dig = (d: any) =>
    d.g.mul(0.055).add(
      uPit.mul(
        d.g.mul(0.038).sub(
          float(0.004)
            .mul(smoothstep(0.2, 0.9, d.r))
            .mul(smoothstep(0.45, 0.0, d.g)),
        ),
      ),
    );

  const hh = (u: any) =>
    ctx.tA
      .sample(u)
      .level(0.0)
      .a.mul(0.034)
      .sub(dig(dentF(u)));
  return {
    QUIET,
    AFAR,
    REAL,
    LITE,
    ctx,
    uAAA,
    uLook,
    tIBL,
    uIBL,
    tOcean,
    uOceanFFT,
    tBioDiff,
    tBioNorm,
    uBioPBR,
    tLava,
    uLavaGPU,
    uXLA,
    uXLB,
    uXLCount,
    vn4,
    vnG,
    fbmG,
    vP,
    vD,
    uHurt,
    uPit,
    uHot,
    uFrac,
    uCrit,
    dentF,
    glowF,
    dig,
    hh,
  };
}
