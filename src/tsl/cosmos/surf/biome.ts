/* ───────────── 生態：沙丘、岩層、樹冠與海岸，還有五種實拍岩石貼圖 ───────────── */
import * as TSL from 'three/tsl';
import type { Nodes, Skin } from './bind';

const { If, float, vec2, vec3, abs, log2, sin, cos, dot, normalize, max, clamp, mix, step, smoothstep } = TSL as any;

/** 沙漠與峭壁在哪裡，各自的紋路 */
export function biomeMasks(S: Skin, { a2, water, gas, cty, steep, p, a, n1, camLen, E, No }: Nodes) {
  const { ctx, vnG, uAAA } = S;
  const aridMask = smoothstep(0.012, 0.075, a2.r.sub(a2.g.mul(1.12)))
    .mul(float(1.0).sub(water))
    .mul(float(1.0).sub(ctx.uLava))
    .mul(float(1.0).sub(gas))
    .mul(float(1.0).sub(cty));
  const cliffMask = steep.mul(float(1.0).sub(water)).mul(float(1.0).sub(gas)).mul(float(1.0).sub(cty));
  const dunePhase = dot(p.mul(310.0), vec3(0.72, 0.36, 0.59)).add(vnG(p.mul(52.0)).mul(4.6));
  const duneWave = sin(dunePhase);
  const strataWave = sin(a.a.mul(175.0).add(n1.mul(4.2)));
  const bioFade = smoothstep(4.2, 1.25, camLen).mul(uAAA);
  const bioBump = E.mul(cos(dunePhase).mul(aridMask).mul(0.085))
    .add(
      No.mul(
        cos(a.a.mul(175.0).add(n1.mul(4.2)))
          .mul(cliffMask)
          .mul(0.13),
      ),
    )
    .mul(bioFade);
  return { bioBump, aridMask, strataWave, cliffMask, bioFade, duneWave };
}

/** 實拍貼圖：三個方向、兩種大小混貼，改 al 與 N */
export function photoRock(
  S: Skin,
  { a2, n3, gas, cty, water, camLen, p, snow, fz, d, steep, aridMask, veg, b, N, E, No }: Nodes,
) {
  const { LITE, uAAA, uBioPBR, tBioDiff, tBioNorm, ctx } = S;
  const landRough = float(0.82).toVar();
  const pbrBlend = float(0.0).toVar();

  const al = a2.mul(float(0.86).add(n3.mul(0.28))).toVar();

  // D2：Poly Haven CC0 1.0 實拍掃描 PBR 多生態雙尺度球面三平面混貼（徹底打破 4K 星球 1px=10km 解析度牆）
  if (!LITE)
    If(
      uAAA
        .greaterThan(0.5)
        .and(uBioPBR.greaterThan(0.5))
        .and(gas.lessThan(0.5))
        .and(cty.lessThan(0.5))
        .and(water.lessThan(0.92))
        .and(camLen.lessThan(3.2)),
      () => {
        const pbrFade = smoothstep(3.2, 1.26, camLen).mul(float(1.0).sub(smoothstep(0.05, 0.92, water)));
        pbrBlend.assign(pbrFade);
        If(pbrFade.greaterThan(0.01), () => {
          // 球面三平面混合權重（避免經緯極點拉扯）
          const aw = abs(p);
          const pw = aw.mul(aw).mul(aw).mul(aw);
          const tw = pw.div(max(pw.x.add(pw.y).add(pw.z), float(1e-5)));
          const sA = float(280.0);
          const sB = float(1100.0);
          const bClose = smoothstep(1.45, 1.06, camLen).mul(0.62);
          // 顯式 LOD（100% WGSL uniform control flow 安全，消除三平面 Mip 接縫）
          const lodA = clamp(log2(max(camLen.sub(1.0), float(0.008)).mul(52.0)), float(0.0), float(5.0));
          const lodB = clamp(log2(max(camLen.sub(1.0), float(0.008)).mul(160.0)), float(0.0), float(5.0));
          const uvX = p.yz;
          const uvY = p.xz;
          const uvZ = p.xy;

          const sampleBio = (layerIdx: number, meanLin: number) => {
            const dX = tBioDiff.sample(uvX.mul(sA)).depth(layerIdx).level(lodA).rgb;
            const dY = tBioDiff.sample(uvY.mul(sA)).depth(layerIdx).level(lodA).rgb;
            const dZ = tBioDiff.sample(uvZ.mul(sA)).depth(layerIdx).level(lodA).rgb;
            const diffA = dX.mul(tw.x).add(dY.mul(tw.y)).add(dZ.mul(tw.z));

            const nX = tBioNorm.sample(uvX.mul(sA)).depth(layerIdx).level(lodA).rgb;
            const nY = tBioNorm.sample(uvY.mul(sA)).depth(layerIdx).level(lodA).rgb;
            const nZ = tBioNorm.sample(uvZ.mul(sA)).depth(layerIdx).level(lodA).rgb;
            const nrmA = nX.mul(tw.x).add(nY.mul(tw.y)).add(nZ.mul(tw.z));

            const diffMix = diffA.toVar();
            const nrmMix = nrmA.toVar();
            If(bClose.greaterThan(0.01), () => {
              const dX2 = tBioDiff.sample(uvX.mul(sB)).depth(layerIdx).level(lodB).rgb;
              const dY2 = tBioDiff.sample(uvY.mul(sB)).depth(layerIdx).level(lodB).rgb;
              const dZ2 = tBioDiff.sample(uvZ.mul(sB)).depth(layerIdx).level(lodB).rgb;
              const diffB = dX2.mul(tw.x).add(dY2.mul(tw.y)).add(dZ2.mul(tw.z));
              const nX2 = tBioNorm.sample(uvX.mul(sB)).depth(layerIdx).level(lodB).rgb;
              const nY2 = tBioNorm.sample(uvY.mul(sB)).depth(layerIdx).level(lodB).rgb;
              const nZ2 = tBioNorm.sample(uvZ.mul(sB)).depth(layerIdx).level(lodB).rgb;
              const nrmB = nX2.mul(tw.x).add(nY2.mul(tw.y)).add(nZ2.mul(tw.z));
              diffMix.assign(mix(diffA, diffB, bClose));
              nrmMix.assign(mix(nrmA, nrmB, bClose));
            });

            // 轉線性並依實測均亮正規化為無偏高頻微細節（保留 4K 大陸巨觀色調，注入真實岩石／砂粒／冰裂／樹冠結構）
            const lin = diffMix.mul(diffMix);
            const lum = dot(lin, vec3(0.299, 0.587, 0.114));
            const detail = clamp(lum.div(float(meanLin)), float(0.48), float(1.62));
            return { detail, nxy: nrmMix.xy.mul(2.0).sub(1.0), rough: nrmMix.z };
          };

          // 生態權重計算（跳過 < 0.04 的層確保即時效能）
          const isIceType = step(abs(ctx.uLook.w.sub(2.0)), float(0.5));
          const wIce = clamp(max(max(snow, fz), isIceType.mul(0.85)), float(0.0), float(1.0));
          const wBasalt = clamp(
            max(ctx.uLava, smoothstep(0.05, 0.48, d.r)).mul(float(1.0).sub(wIce)),
            float(0.0),
            float(1.0),
          );
          const wCliff = clamp(steep.mul(float(1.0).sub(wIce)).mul(float(1.0).sub(wBasalt)), float(0.0), float(1.0));
          const wSand = clamp(
            aridMask.mul(float(1.0).sub(wCliff)).mul(float(1.0).sub(wIce)).mul(float(1.0).sub(wBasalt)),
            float(0.0),
            float(1.0),
          );
          const wForest = clamp(
            veg.mul(float(1.0).sub(wCliff)).mul(float(1.0).sub(wIce)).mul(float(1.0).sub(wBasalt)),
            float(0.0),
            float(1.0),
          );
          const wUsed = wIce.add(wBasalt).add(wCliff).add(wSand).add(wForest);
          const wBaseCliff = max(float(1.0).sub(wUsed), float(0.0)).add(wCliff);

          const accDetail = float(0.0).toVar();
          const accNxy = vec2(0.0).toVar();
          const accRough = float(0.0).toVar();
          const accW = float(0.0).toVar();

          const accum = (w: any, layerIdx: number, meanLin: number, nrmGain: number) => {
            If(w.greaterThan(0.04), () => {
              const sBio = sampleBio(layerIdx, meanLin);
              accDetail.addAssign(sBio.detail.mul(w));
              accNxy.addAssign(sBio.nxy.mul(w).mul(nrmGain));
              accRough.addAssign(sBio.rough.mul(w));
              accW.addAssign(w);
            });
          };

          // meanLin 依實測 Poly Haven sRGB 平均亮度平方校準（cliff:0.13, sand:0.34, basalt:0.05, ice:0.28, forest:0.14）
          accum(wBaseCliff, 0, 0.13, 1.05);
          accum(wSand, 1, 0.34, 0.72);
          accum(wBasalt, 2, 0.05, 1.12);
          accum(wIce, 3, 0.28, 0.68);
          accum(wForest, 4, 0.14, 0.85);

          const invW = float(1.0).div(max(accW, float(1e-4)));
          const fDet = accDetail.mul(invW);
          const fNxy = accNxy.mul(invW);
          const fRough = accRough.mul(invW);

          // 海岸濕潤帶粗糙度壓低（讓浪花拍打的濕岩岸微泛真實濕光）
          const wetShore = smoothstep(0.005, 0.12, b.g).mul(float(1.0).sub(water)).mul(float(1.0).sub(ctx.uLava));
          landRough.assign(clamp(mix(fRough, float(0.24), wetShore.mul(0.7)), float(0.18), float(0.98)));

          // 注入實拍掃描微反照細節＋真實切線法線擾動（嚴格保留非水區才套用，加強雲下近距岩石／沙礫立體感）
          al.mulAssign(mix(float(1.0), fDet, pbrFade.mul(0.72)));
          al.mulAssign(mix(float(1.0), float(0.7), wetShore.mul(pbrFade).mul(0.55)));
          N.assign(normalize(N.add(E.mul(fNxy.x).add(No.mul(fNxy.y)).mul(pbrFade.mul(0.68)))));
        });
      },
    );
  return { al, landRough, pbrBlend };
}

/** 岩層條紋、沙丘明暗、樹冠與拍岸浪花 */
export function biomeTint(
  S: Skin,
  { gas, strataWave, cliffMask, bioFade, duneWave, aridMask, n3, veg, al, water, a, cty, n1 }: Nodes,
) {
  const { uAAA, ctx } = S;
  // T2 生態微色調雕刻：沉積岩層條紋、沙漠風蝕沙丘明暗、森林樹冠微粒、以及海岸碎浪邊緣線
  If(uAAA.greaterThan(0.5).and(gas.lessThan(0.5)), () => {
    const strataTint = float(1.0).add(strataWave.mul(0.16).mul(cliffMask).mul(bioFade));
    const duneTint = float(1.0).add(duneWave.mul(0.08).mul(aridMask).mul(bioFade));
    const canopyTint = float(1.0).add(n3.sub(0.5).mul(0.28).mul(veg).mul(bioFade));
    al.mulAssign(strataTint.mul(duneTint).mul(canopyTint));
    // 海岸淺灘碎浪白線＋動態拍岸海浪波紋（近看不再是靜止貼圖，海浪會沿海岸線呼吸拍打）
    const shoreBand = smoothstep(0.06, 0.48, water)
      .mul(smoothstep(0.94, 0.36, water))
      .mul(smoothstep(0.352, 0.338, a.a)) // 只有海岸：河道比海面高，鑲上白邊會像畫了框
      .mul(float(1.0).sub(ctx.uLava))
      .mul(float(1.0).sub(cty));
    const surfWave = float(0.5).add(sin(water.mul(22.0).sub(ctx.uTime.mul(2.1)).add(n1.mul(6.0))).mul(0.5));
    const shoreFoam = shoreBand.mul(float(0.45).add(surfWave.mul(n3.mul(1.15))));
    al.assign(mix(al, vec3(0.58, 0.82, 0.86), clamp(shoreFoam.mul(0.52), 0.0, 0.72)));
  });
}
