---
paths:
  - "src/tsl/cosmos/**"
  - "src/tsl/lib/{heaven,nebula,noise,worldlight}.ts"
  - "src/js/{city,comet,far,heaven,moon,omens,planet,react,ruin,scars,space,stars,suns,swarm,system,tracks,universe,wear}.ts"
  - "src/sim/{carve,city,comet,crack,crater,damage,erode,events,galaxy,landmark,moon,moonskin,nav,nebula,planet-type,ruin,size,wards}.ts"
  - "src/data/{cities,events,landmarks,nebulae,planets,sizes}.ts"
---

# 星球、城市、天空與光的坑

- 傷痕像素改了要擴大髒矩形再 `flush()`，直接改陣列畫面不會變。寫坑洞用 `scars.stamp`（當場）或 `scars.blast`（背景算、分幾幀疊，大坑一律用它）；離開星球或存檔前先 `scars.drain()`，快照由 `univ.settle()` 收尾。
- 地表烘焙（`src/tsl/cosmos/bake.ts`）每型每層各編一支（`bakeMat`），不要併回一支：Windows 的驅動會編兩三分鐘。
- **讀回顯示卡只能非同步**：人口分布看 `scars.owed`，歸零才算得準、才能蓋城；測試先 `await WORLDKILN.scars.wait()`。
- 遠方行星最多十二顆（行星八、伴星三），由 `far` 一起畫，`p.mesh` 只是記位置的空物件。改數量要連 `src/tsl/cosmos/far-planet.ts` 的 `createFarPlanetMat`、`createTracksMat` 的陣列一起改。
- 伴星（`p.host` 是它的巨行星）排在 `univ.planets` 最後面，`a`、`e`、`inc` 是相對於巨行星的：要位置用 `kepler()`，不要直接用 `orbitAt()`；要照順序列出來用 `Sim.tourOf()`。巨行星與伴星離得近，「最近的天體」可能不是腳下那顆，要問腳下用 `univ.held()`。
- **地形沖刷**：河谷在 `sim/erode.ts` 算、`wear.ts` 排隊、`src/tsl/cosmos/bake/kit.ts` 的 `reliefCalc()` 畫。`eroder` 只准用加減乘除、`Math.floor`、`Math.sqrt`，否則不同裝置會長出不同的河；它的雜訊和 `src/tsl/lib/noise.ts` 是同一條，兩邊要一起改。第 3 層的坑洞雜訊不能讀沖刷結果，人口只有沿河的城市（`banks()`）可以；改 `banks()` 會讓已經去過的新星球換一座城，要改就在 `nav.ts` 的 `cityEra` 加一版。地表貼圖一律經過 `land.on`，坡度在雲圖的 B、A。

**地表近看**：做法與數字在 `RENDERING.md` 第 2 節「近看不像貼圖」。
- 地面的網格永遠朝著鏡頭，沒有固定的頂點：不要拿 `globe.geometry` 的頂點當地面位置，高度一律用 `src/tsl/cosmos/air.ts` 的 `lift()`。
- 三支特製著色器仍要和原版逐點相同：新的近看效果要乘 `nr`，離遠才會是 0。
- 對照用 `node tools/film.mjs near near2 --vs 舊版資料夾`。標準檔的地表貼圖和精緻一樣是 4096×2048，多用約 100 MB 顯示卡記憶體，真手機沒驗證。
- 新寫的星球迴圈（含震波）先看 `uAny` 有沒有用到，再用 `Loop` 加 `Break` 提早跳出，照 `clouds.ts` 現有的寫法。

**立體坑洞**：做法在 `RENDERING.md` 第 2 節。斜著貼地看時坑壁花紋會被拉長；坑的輪廓線與碰撞沒有變。

**地形沖刷**：類地、熔岩、冰封、荒岩、海洋五種，力道在 `src/data/planets.ts` 的 `wear`。遠方小行星與伴星旁的巨行星仍畫原本的地形；結晶星、都市星不沖刷。手機估計一顆要算 10～20 秒（標準從 256 格改成 512，沒在真手機量），來不及時先畫原本的，算好再換上，會跳一下。

**城市沿著河長**：只有類地星（`planets.ts` 的 `banks`）、只用在沒去過的恆星系。去過的恆星系紀錄在 `been`，1 是舊的城市、2 是沿河（`nav.ts` 的 `cityEra`），回來時永遠是當時那一版。沖刷來不及算時先畫舊的，算好再連人口與樓房一起換。`?river=0`、`1` 強制比較（要配 `wear=2`）。沒做：熔岩、冰封、海洋星；街道沒有對齊河岸。

**真正的城市**：配方在 `data/cities.ts`（積木 `PARTS` → 市區 `DISTRICTS` → 文明 `CIVS`），規劃在 `sim/city.ts`，畫在 `js/city.ts` 與 `src/tsl/cosmos/city.ts` 的 `createCityMat`。
- `hubsOf()` 同時給烘焙的地面與樓房用，路才對得上。類地、海洋、岩石等星球只在人多的地方長出小城，地面不動。
- 每一格各用一個雜湊，與畫質、旁邊有沒有蓋都無關：之後要站到街上，可以從種子重算單獨一棟樓。
- 星球載完才蓋（`univ.step` 的 `city.due`）。軌道上只畫地標，離地 0.75 半徑以內才畫一般樓房。
- 倒塌、停電、結凍都是頂點著色器當場讀傷痕圖，沒有另外存檔，重建自然會回來。
- 沒做：樓房不會單獨被打、沒有碰撞、不投影到地面；斷開的橋與拱門只會歪倒。

**新星球與新災變**：規則在 `SPEC.md`，內容在 `data/planets.ts`、`data/events.ts`。
- 事件欄位：`zone`（只算打在某一帶，或種子放的一處要害）、`when:'low'`、`hot`、`sign`、`hint`、`leaves`（之後空氣變成什麼樣，由 `omens.ts` 畫）。`once` 的事件記在星球存檔的 `ev`。
- `near` 是近看時借用哪一種舊地表的規矩：`src/tsl/cosmos/surf/` 只認得 0～7。

**星球大小**：規則在 `SPEC.md`，數字在 `data/sizes.ts`，換算只在 `sim/size.ts`。
- 入軌後渲染單位永遠是星球半徑，所以光改 `R` 看不出差別。鏡頭距離一律用 `fit(星球)` 或 `Sim.snug()`，不要直接用 `fitD`；武器的火光與坑洞經過 `Range` 會自己縮，直接呼叫 `fx`、`burst` 的要自己乘 `range.fine`。災變是整顆星球的事，不縮。
- 存檔的 `R` 是打的時候多大，沒有這一欄的就是以前打過的，維持原本的大小。
- 佔滿畫面的大星球很吃顯示卡，精緻與極致的內部解析度先降最多一成八（`loop.ts` 的 `vast`），再不夠才輪到自動解析度。

**星球照傷勢裂開**：切法在 `src/sim/crack.ts`，警報響時分三步重切。`burst()` 裡 `crack()` 那行要留在 `scars.flush()` 後面、只切一次，重播不會再切；切完用 `swarm.follow()` 告訴爆炸碎屑現在是哪些碎塊。

**毀滅的爆炸**：不要畫清楚的圈或球殼。粉紅泡泡、湛藍薄殼與藍色光環都試過，使用者覺得突兀；現在只有白熱爆心、餘燼塵（`createNovaRingMat`）與散開的碎屑。

**爆炸碎屑**：`swarm.ts`，做法在 `RENDERING.md` 第 10 節。只有精緻畫質；衛星裂開、敵機爆炸還是原本的粒子，碎屑不會被黑洞吸走。

**活恆星系**：伴星 `sim/wards.ts`、軌道弧線與光暈 `tracks.ts`、從伴星看巨行星的大張貼圖 `far.close()`。那張圖看不到彈坑（只有裂紋）；伴星躲進巨行星影子時故意不變暗，怕玩家在黑暗裡待太久。

**宇宙奇景**：星雲與超新星殘骸 `sim/nebula.ts`、`src/tsl/lib/nebula.ts`，彗星 `sim/comet.ts`、`comet.ts`。最近的殘骸自己一張圖（`heaven.ts` 的 `husk`）；畫成實心發光球試過，像玻璃彈珠。人在星雲裡時，星球與機體的打光沒有跟著染色（只有反射會）；彗星打不碎。

**全場共用的光**：機體、敵機、座艙讀同一份 `uWL_*`，做法在 `RENDERING.md` 第 4 節。要讓新東西染上同一種光：著色器呼叫 `makeWorldLight(U)`，材質的輸入帶 `lightU`。晨昏線的透光是 `surf.thru`。

**衝擊波推雲**：做法在 `RENDERING.md` 第 14 節。雲少的星球、火煙蓋住時幾乎看不出來，要驗收找颱風或雲帶。

**低空立體雲**：只有精緻以上，`RENDERING.md` 3.5。手機預設是標準，要在設定切成精緻才看得到。舊版 worldkiln 的標準檔已打開（四段，軟體渲染低空多 16%），這裡等真顯示卡的數字再決定：改 `planet.ts` 的 `VOL` 與 `verify.mjs` 的檢查就好。在平的雲層上畫假明暗試過，像迷彩，不要再試。

**極致畫質**：只能在設定手動選，`RENDERING.md` 第 6 節。獨立顯示卡、手機、顯示卡記憶體夠不夠沒驗證；結晶星、都市星、海洋星、特殊恆星沒有特別調過。
