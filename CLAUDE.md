# 星窯 WORLDKILN

原創的 3D 星球轟炸沙盒：駕駛星際艦在程序生成的銀河中航行並轟炸星球。**新對話先讀 `HANDOFF.md`**（做到哪、使用者的偏好、下一步）。做完一段工作就更新它，過時的直接刪掉。

這份只寫每次都用得到的：紅線、結構、指令。各領域的坑見最下面。各檔案在做什麼寫在該檔開頭。型別檢查與測試會自動擋下的事不寫在這裡。

## 紅線
- 介面、文件、commit、回覆都用繁體中文。名稱、造型、美術、音效一律原創，可參考同類遊戲的玩法。
- 這個專案是公開的：不要把使用者的信箱、學校或其他個人資料寫進任何檔案或 commit。
- 渲染核心為 **Three.js r188 `WebGPURenderer` + `RenderPipeline` + `BloomNode` + 原生 TSL（`src/tsl/`）**，並保留自動 WebGL2 降級（`?backend=webgl`、`?legacy=1`）。目標維持桌機滿解析度 60 FPS 與手機順暢運作。
- 宇宙生成的亂數取用順序不能動，要加東西用獨立雜湊（`seed` 分段守著），否則每顆星都會變。`UNIVERSE_ALGORITHMS.md`、`RENDERING.md` 記著取捨，改那兩塊之前先讀。
- 寫進存檔的 id（武器、成就、星球、事件、恆星型態）不能改名。
- 第一版的舊存檔（`worldkiln.save`、資料庫 `worldkiln`）不讀、不改、不刪。
- 音效只收 CC0，出處寫 `sfx/CREDITS.md`。使用者自己用 AI 生成的配樂可以放 `music/`，要在設定頁與出處標明是 AI 生成，不可寫成 CC0。
- 每個功能一個 commit。不要開 PR，除非使用者要求。推 `main` 會自動上線，要不要上線不確定就先問。
- 沒指定的細節由你挑最爽快的做法，不必停下來問。沒驗證過的事要明說。
- 不要再新增 `.md`：現況寫 `HANDOFF.md`，坑寫 `.claude/rules/` 對應的那份，玩法規則寫 `SPEC.md`，做完的事寫在 commit。

## 結構
- `src/data/` 純資料 → `src/sim/` 純邏輯 → `src/js/` 畫面、聲音、介面。只能往下 import。`src/sim` 不碰 Three.js 與瀏覽器，要發聲、爆炸時呼叫 port。
- `src/js/` 是互相 import 的模組。**載入當下只能用底層的**（core、state、render、planet、space、fx、pool、spring、range），其餘等 `init()`、`join()`、事件或第一幀才用，否則載入順序一變就壞。`wire.ts` 把遊戲現況接給 `range`。
- 發生了什麼事用 `emit('對象.發生的事')` 說一次，清單在 `src/sim/bus.ts`；統計 `tally`、電文 `notices`、震動 `haptics`、聲音與衝擊 `feel`、無線電 `radio` 各自訂閱。訂閱的只能演出或記錄，不能改規則。
- 第一個畫面用不到的大塊放 `late.ts`，用到才下載。
- 著色器已全面遷至 `src/tsl/` 原生 TSL 模組（舊 `src/shaders/` 已清除）。不要擅自引回原始 GLSL `ShaderMaterial`。
- 武器一次出手是一個 `Sim.Strike`：`step(dt)` 回傳 `false` 就是結束。畫面用 `run(o, draw, end)` 讀它的位置來畫。
- 還留在 `src/js/` 的規則：小行星帶 `belt`、撤離船 `exodus`、氣流與掠地 `flight`、換裝節奏 `input` 與 `rack`、成就 `store`。改到時順手往下搬。

## 指令
| 指令 | 用途 |
|---|---|
| `npm run build` | 組裝網站版到 `dist/`（不進版本庫）。`build:watch` 自動重組、`build:raw` 不壓縮、`build:single` 另外產生雙擊即玩的 `worldkiln.html` |
| `npm run check` | 改完必跑：只跑受影響的測試，說明文件指到不存在的檔案會擋下。`-- --cloud` 是上線前的完整驗收：推上目前的分支，在 GitHub 用十幾台機器跑，等到有結果。`-- --all` 是在自己這台跑全部，兩者擇一 |
| `npm run merge -- 分支…` | 在 `.cache/merge/` 試合併：說出哪裡衝突，字型自動重產。不動目前的資料夾 |
| `npm run trial -- 標題` | 做試玩頁到 `.cache/trial/`，一定帶錄音；照 `files.json` 發佈 |
| `npm run live` | 逐檔確認公開網站是不是和這份一樣 |
| `npm test -- 分段…` | 驗收測試；不加分段跑全部。`test:smoke` 是 core 與 render |
| `npm run gallery -- 代號…` | 把武器、星球、恆星、機體拼成 `.shots/gallery.png`。改了外觀就跑，自己先看過 |
| `npm run shots` | 桌機、直向、橫向一次拍齊。改了介面就跑 |
| `node tools/film.mjs 段落…` | 連拍一整段過程（抵達、躍遷、低空、毀滅、重播…），直向與橫向各一排。改鏡頭或過場前後都要跑，`--vs 舊版資料夾` 上下對照 |
| `npm run cost -- 場景 --vs 舊版資料夾` | 比較繪圖成本與畫面差異。改著色器前後要跑，單獨跑 |
| `npm start` | 使用者電腦上用：開遊戲與展示間。在那裡工作先讀 `DESKTOP.md` |
| `python3 tools/bundle-fonts.py` | 介面用到新的字時重跑，組裝時會警告 |
| `node tools/model.mjs 檔案.glb --slot ship` | 外部模型轉成 `.wkm`。規則在 `src/data/models.ts` |

會壓縮變數名：不要依賴 `函式.name`；把函式轉成文字丟給 Worker 時（`carve.ts`、`moonskin.ts`、`patches.ts`、`store.ts` 的 `packer`），裡面不能用到函式外的東西。

## 手感調整
使用者按 P 開面板拉滑桿，貼回「星窯設定 {…}」。數值是倍率，寫成 `KNOBS` 第四個元素（預設值）。要讓新數值可調：`KNOBS` 加一列，使用處乘上 `TUNE.<id>`。貼回「星窯效能報告」時先看「最大的卡頓」：程式時間高是 JS 太慢，程式時間低但總時間高是顯示卡或驅動。

## 測試
- 改完跑 `npm run check`；上線前跑 `-- --cloud`。**偶發失敗要找根因**，不要重跑到過為止。
- 棘輪守著 `any` 的數量、檔案大小（新檔 800 行以內）、解析度下限與繪圖趟數，只准變好；變好了跑 `npm run tighten`。
- 雲端只有軟體渲染，FPS 沒有參考價值。其餘在 `.claude/rules/testing.md`。

## 各領域的坑
用 Read、Edit 或 `cat`、`head` 打開對應的檔案時會自動載入。**用 `sed`、`grep` 或腳本改檔不會載入，動手前自己先讀那一份。** 哪些檔案對到哪份看每份開頭的 `paths`，新增原始檔時順手補。

| 檔案 | 改什麼時要看 |
|---|---|
| `everywhere.md` | `src/js/` 任何一支：座標、低空、繪圖指令上限、鏡頭、素材與聲音 |
| `gpu.md` | 著色器、後製、WebGPU 的限制 |
| `gpu-perf.md` | 效能：量法、手機、解析度、試過沒用的 |
| `cosmos.md` | 星球地表、城市、天空、星雲、毀滅、地形沖刷 |
| `mecha.md` | 星艦、機甲、座艙、頭盔、改裝所 |
| `combat.md` | 武器、特效、敵人、旗艦 |
| `flight.md` | 飛行、鏡頭、拍照、重播、陀螺儀 |
| `sound.md` | 音效、配樂、爆音 |
| `assist.md` | 手勢與語音操控 |
| `ui-save.md` | 介面、選單、引導、存檔 |
| `testing.md` | 寫測試、改工具、上線 |
| `content.md` | 新增各種內容的步驟 |
