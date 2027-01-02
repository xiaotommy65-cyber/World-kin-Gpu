---
paths:
  - "src/*.{css,html}"
  - "src/js/patches/**"
  - "src/js/{assets,back,backup,bay,crew,forge,gauge,guide,gyro,haptics,hud,hush,input,keys,late,main,map,nav,notices,patches,radio,store,suit,tally,touch,trace,ui}.ts"
  - "src/sim/{pack,save}.ts"
---

# 開場、介面與存檔的坑

- 在 `planet.st` 加欄位，要同時改 `store.apply`、`store.put`、`rebuild`、`touched()` 與 `sim/save.ts` 的 `readPlanet()`。讀某顆星球的紀錄走 `store.rec(key)`。統計欄位要列在 `STAT0`。星球寫進資料庫一律用 `store.jot()`，不要直接 `tx()`：連線斷掉或空間滿時才會補寫。
- 陀螺儀的角度只能由 `gyro.look()` 拿，不要塞進 `hand.ax`：會被當成拇指拖曳，軟鎖定會因此鬆開。iPhone 的 `requestPermission()` 前面不能有 `await`。
- 手機多指時瀏覽器不送 `click`，由 `taps` 補送，按鈕照常寫 `onclick`。遊戲中的介面一律 `touch-action:none`。安全區用 `--sl --sr --st --sb` 或 `ui.safe()`。
- 新選單頁做成 `#sheet` 的分頁，不要另開視窗。

**載入畫面**：寫在 `src/index.html` 最前面，不等樣式表與程式；樣式表排在它後面，搬回 `<head>` 就會先空白一陣子。進度用 `BOOT.to()` 回報，前六成是真的下載量（大小由 `build.mjs` 寫進頁面）。

**開場引導**：`guide.ts` 的 `STEPS` 一列一步，樣式在 `guide.css`。`guide.tick()` 由 `advance()` 呼叫，不在 `hud.tick()`，測試才能快轉。要讓某顆鍵在引導中出現，加 `body.learn.l-步驟` 的規則。

**淡出讓位與星圖標籤**：規則在 `SPEC.md` 的「層級」下面三條，測試是 `hush` 分段（其他分段預設 `hush=0`）。
- `hud.tick()` 由畫面迴圈叫，不在 `advance()`：測試要自己叫才會快轉。
- 星圖的名字一律用 `draw()` 裡的 `put()` 寫，會自己繞開圖示與別的字；新的圖示要推進 `wall`。
- 直向座艙的「鎖定」會移到「飛往」右邊（`body.cabin`），否則蓋住速度錶。

**選單**：加新設定時，開關放 `.flips`、滑桿放 `.vols[data-k]`，標題加 `data-j` 就會出現在段落列。武器卡片的短句是 `gist`，最多 8 個字。排不下、互相蓋住的檢查在 `fit` 分段。

**戰鬥按鈕**：`forge.ts` 畫材質、`keys.ts` 管手感與開火鍵外圈，規則在 `SPEC.md`。
- 按下的樣子一律用 `.dn`，不要寫 `:active`，聲音也不要寫在 `click`：手機上一個不出現、一個要等放開。
- 手機按鍵的 class 是 `.pk`（圓鈕樣式）；`.key` 是快捷鍵提示，手機上會被藏起來。
- 投射武器 0.5～1.35 秒後才命中，出手那一刻的反應由 `feel.ts` 的 `SHOT` 補。

**銀河足跡**：`trace.ts` 整理紀錄、`map.ts` 的 `realm()` 畫版圖、`sim/nav.ts` 算連線與圓章。母星系以前炸光的會因為多了伴星而變回「打到一半」，這是照實顯示。

**存檔**：v2 的進度從零開始（使用者同意歸零），舊資料留在瀏覽器裡。資料庫斷線、空間不足、切到背景、顯示卡沒回來，都只在電腦上模擬過。
