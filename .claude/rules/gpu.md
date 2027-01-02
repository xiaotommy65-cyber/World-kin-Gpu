---
paths:
  - "src/tsl/**"
  - "src/js/{aaa,cinematic-luts,cloud3d,compute,core,gpu,gpu-cull,gpu-embers,gpu-fx,heaven,ibl,lava-compute,loop,ocean-fft,parcel,pbr-pack,planet,pool,post-aaa,render,render-graph,scars}.ts"
---

# WebGPU、著色器與後製的坑

- 顯示卡隨時會被收走，這個引擎不能原地重建：`gpu.ts` 存檔後整頁重新載入，所以狀態要存得住。用 `Pool` 建的新著色器要加進 `gpu.warm()`，否則第一次出現會卡。
- **WebGPU Mipmap 陷阱**：多條帶或立方體烘焙（`render.ts`、`heaven.ts`）**不可**在 `s===0` 時把 `T.generateMipmaps` 設為 `false`，否則 WebGPU 會永久建立 `mipLevelCount=1` 的不可變貼圖；必須常駐 `true` 並改用 Three.js r188 原生 `T.mipmapsAutoUpdate = (最後一條)`。
- **WebGPU Sampler 上限（≤ 16）**：片元著色器多生態貼圖一律打包成 `DataArrayTexture`（如 `tBioDiff`、`tBioNorm`），`planet.ts` 目前總計 15 張（含 `tLava` ≤ 16）。動態分支內取樣一律加顯式 `.level(lod)` 確保 WGSL uniform control flow 合法。
- **TSL 用到才展開**：先用 `v` 算好的 `const`，若 `v` 之後被 `.assign()`、`.mulAssign()` 改寫，拿到的是改寫後的值。這種 `const` 一律加 `.toVar()`。整組都是數字的 `mat3`、`mat4` 走 `glMat3`，直接寫會被轉置。
- **平方用 `square()`**：WGSL 沒規定 `pow(負數, 2.0)` 是多少，高通手機會算成 0，雲端與電腦卻正常，所以只在手機上壞。其餘的 `pow` 底數先 `max(…, 0.0)`。
- **佔位貼圖**：晚一點才換上真貼圖的地方，佔位的那張要先過 `helpers.ts` 的 `soft()`（平滑取樣、可重複）。取樣方式在編譯時就定死，預設的最近點會讓之後的真貼圖變成一格一格的大方塊。
- **實例模型的頂點**：`positionLocal`、`normalLocal` 已經乘過每個實例的位置，`modelWorldMatrix` 卻沒有。起點一律用 `helpers.ts` 給的三個，不要直接拿引擎的。
- **立方體貼圖的左右**：WebGPU 取樣時一律左右相反，WebGL2 只有「不是自己烤的」才相反，而且自己烤的上下顛倒。要轉就照 `sky.ts` 的 `uGL` 做，兩種後端都拍過。
- **解析度只在一個地方算**：`loop.ts` 的 `sharp()`，下限是 `core.ts` 每檔的 `floor`。別處不准再乘一次：以前自動降解析度和後製各縮一道，相乘之後「極致」反而最糊。
- **抗鋸齒用硬體的 4 倍**（WebGPU 只有 1 或 4，寫 2 等於沒有）。沒有逐物件的移動向量之前，不做靠前幾幀拼畫面的抗鋸齒或放大（TAA、TAAU）：同鏡位比過，同樣的像素量它比較糊，邊緣也有鋸齒。
- **反射、反彈光這類螢幕空間效果**（SSR、SSGI）要先有法線與粗糙度的緩衝才做；只靠深度猜，粗糙的岩壁和雲也會反光。
- **改後製要在 1080p 看**：小圖看不出條紋。讀深度圖的取樣點要先對到格子中央（`gtao.ts` 的 `snap`）。
- **省效能的開關**：新增的效果一律能用網址逐項開關（`?fx=-gtao`、`?look=film`），先關著比，不要直接刪。離地 0.9 半徑以上不跑近景效果，見 `render.ts` 的 `ctx.near`。
- **WebGPU 裝置分級與延遲載入**：AAA 後製（`post-aaa.ts` + `cinematic-luts.ts`）、Compute 管線（`gpu-fx.ts`）、CC0 PBR 貼圖（`pbr-pack.ts`）皆走 `late.ts` 動態載入；WebGL2 與省電檔（`off`）零下載。計時一律用 Three.js r188 `THREE.GPUTimer`（勿用已移除的 `trackTimestamp` / `resolveTimestampsAsync`）。3D `StorageTexture` 寫入需先包 `storageTexture3D(tex).toWriteOnly()`。`BRDF_EON` 務必鉗制上限（`min(eonRaw, al * 1.28)`）並乘 `smoothstep(0.02, 0.22, nd)`，避免掠射角輪廓 `s / max(NL, NV)` 奇異值爆亮。
- 著色器裡 `pow` 的底數先夾在 0 以上：一個 NaN 像素會被光暈擴散成整片黑。`tri()` 換軸時兩個座標要一起換。切門檻的雜訊用 `fbr()`，用 `fbm()` 會出現方方的邊，但地形不要改用它。
- **WebGPU 一次最多接 8 條頂點緩衝**：自訂頂點資料加上 `InstancedMesh` 自己那條超過 8 就整個不畫，只在主控台留一行警告。同一種節奏的資料併成一條（`InterleavedBuffer`，見 `foes.ts` 的 `shape()`）。
- **WGSL 的向量位移，右邊也要是向量**（`uvec3(16)` 不是 `16`）；一支編不過，那一幀整個場景都會作廢。
- **預先編著色器要照真正的畫布**：格式、深度、抗鋸齒有一項不同就白編，第一次用到會當場再編。場景用 `gpu.send()`，全螢幕的用 `cook(材質, 畫到哪)`。
