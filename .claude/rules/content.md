---
paths:
  - "src/data/**"
  - "src/js/{armory,shots}/**"
  - "src/js/{foe-hulls,patches,rack,weapons,vfx}.ts"
---

# 新增內容的步驟

- **星球、事件、星系地標、星雲、陣營、武器變異、無線電台詞、模型、曲子**：在 `src/data/` 對應的檔案加一筆，不必改引擎，欄位說明在檔案開頭或型別定義。`surface` 只能選現有十二種地表畫法（8 以上要寫 `near`）；事件的 `do` 只能用 `react.ts` 的 `ACTS`。新的星球上線後把 id 補到 `galaxy.ts` 的 `OLD`，之後再加別的才不會改到它。
- **城市**：`src/data/cities.ts` 加積木、市區或文明，再把文明的 id 寫進 `planets.ts` 的 `town`。文明用整顆星的種子挑，所以同一型的 `town` 增減會讓既有星球換一座城。
- **敵人**：`src/data/foes.ts` 的 `KINDS`、`SQUADS`；`foe-hulls.ts` 的 `HULLS` 加造型（機頭朝 -Z）；`sim/foe-brain.ts` 的 `ACTS` 加動作（一個狀態一支函式），出手的狀態登記在 `STRIKING`。
- **武器**：
  1. `weapons.ts` 的 `WEAPONS` 加一列，時間與威力寫 `src/data/arms.ts`、`hits.ts`。
  2. `sim/shots.ts` 寫一個 `Strike`（星球沒了就 `return this.end('off')`）；`tests/sim.mjs` 的 `ACTS` 加一筆。
  3. `src/js/armory/` 加一個同 id 的檔案放模型，登記在 `armory/specs.ts`；`rack.ts` 的 `RACK` 加一列，`tools/gallery.mjs` 的 `SHOT` 加拍攝時間。第一人稱的拿法在 `grips.ts` 加一筆，橫向、直向都拍過。
     機位在 `src/data/cine.ts` 的 `CINE` 加一筆（沒寫就不運鏡），橫向、直向都拍過再定。
  4. 改 `weapons` 與 `menu` 分段的數量；超過 17 把要在 `hud.keys` 補快捷鍵。
- **特效**：`src/data/vfx.ts` 加一筆配方，十種零件疊起來，不必寫著色器；用 `vfx.play()`、`vfx.ground()` 播，持續的每幀 `vfx.draw()`。先在 `?vfx=代號` 看過再接武器。原料貼圖由 `tools/bake-vfx.py` 產生。
- **成就**：`FEATS` 加一列，`patches.ts` 加同 id 的臂章，否則圖鑑打不開。
- **特殊恆星**：`info()` 指定 `kind`、顏色、半徑與 `a0`，`EXO` 加著色器，`tools/scenes.mjs` 加鏡頭。
- 加了外觀先跑圖鑑自己淘汰難看的，再把總覽圖給使用者選「留／改／丟」。
