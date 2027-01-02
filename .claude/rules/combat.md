---
paths:
  - "src/js/{armory,flagship,shots}/**"
  - "src/tsl/combat/**"
  - "src/js/{arcweb,armory,arms,belt,blade,fist,flagship,foe-blast,foe-hulls,foe-marks,foes,fort,fx,grapple,grips,hits,ink,lance,latch,lance-model,pike,pike-spec,pillar,plasma,rack,range,rift,shot,spark,sway,synth,target,tether,tuner,vfx,weapons,wire}.ts"
  - "src/sim/{arcweb,arms,bend,fist,foe-brain,foe-types,foes,fort,grapple,mark,melee,mods,pilot,range,rift,shots,units}.ts"
  - "src/data/{arms,cine,factions,flagship,foes,hits,mods,vfx}.ts"
---

# 武器、特效與敵人的坑

- `foes.list` 裡也有衛星與旗艦零件：要數敵人用 `foes.crew()`、`foes.rivals` 或 `foes.busy`。清掉敵人一律走 `foes.clear()`，它會順便收掉旗艦。
- 武器用 `spot(n)` 取目標，敵人用 `foes.boom()`、`foes.cross()` 造成傷害；一般 `impact()` 會自動波及附近敵人。
- 新武器不必另外接星球反應。反應自己的坑用 `react.dig()`，延後的動作用 `react.at()`，離開或重建會自動取消。

## 武器與特效
**太空能用所有武器**：規則在 `SPEC.md`「太空與天空」。
- 沒有敵人也沒有星球時，目標是 `sim/mark.ts` 的假敵人（`D.mark`）：`foes.point()` 是跟著玩家走的一點，`foes.rocks` 是小行星帶的石頭。它們不在 `foes.list`；要連石頭一起掃用 `foes.all`。
- 每把武器出手都問 `js/target.ts` 的 `target()`，不要自己呼叫 `foes.find` 加 `hitAt`。規則裡「能不能開火」問 `range.ok`，「腳下有沒有星球」問 `range.planet`，兩者不同。
- 飛行中的東西要記住出手時的 `port.home`，換了地方就作廢；`Strike.advance()` 已經做了，自己管清單的（飛彈、曳光彈、獵機）要自己比。
- 打向天空時特效在機體旁邊，大小要跟著 `foes.a`，否則低空會糊滿畫面。武器鏡頭在太空不演，打天空只讓一步。

**特效工廠**：配方在 `data/vfx.ts`、播放在 `vfx.ts`、零件畫在 `src/tsl/combat/vfx.ts` 的 `createPlasmaMat`，紋理與噴發的連續畫面是 `tools/bake-vfx.py` 算好的 `src/vfx/`。
- 全部是同一次繪圖（最多 32 條帶子），不要另開網格：最滿的畫面已經約 50 道（上限 51）。衝擊球、切割環、火焰尾共用 `weapons.ts` 的 `blasts`。
- 一般武器的爆炸由 `wire.ts` 的 `cloud()` 照坑的大小與火花顏色挑配方，敵機炸毀是 `foePop`；帶子用到一半左右（`vfx.room()`）小爆炸就只剩粒子，疊太多片會白成一整塊。反物質是 `antimatterPull`、`antimatterBurst`，自己播、不走 `cloud()`。
- 光束、粒子的火與煙、尾焰都讀 `render.ts` 的 `fxTex`，不要再載一份。地表衝擊波的光（`src/tsl/cosmos/surf/wounds.ts` 的 `uWB`）是所有武器共用的。
- 設定 →「特效工廠」（`?vfx=代號`）可以單獨播；使用者貼回「星窯特效 {…}」時，把倍率乘進那一筆配方。
- 畫風：寫實冷峻的太空電影，深湛藍→冰藍白→純白；**不要霓虹紫、不要漫畫線稿、不要亂繞的細絲**。使用者嫌粗糙的根因是平滑漸層：要有紋理、煙塵、餘波。亮度調高紋理就會糊成一片白，先降亮度再加細節。煙的細節用 `flow` 的 G，用 R 會像指紋。
- 黑白閃（`ink.ts`）只給滿三段的長槍，擊破星球不閃，至少隔 0.8 秒，「減弱動態」不閃。

**武器鏡頭**：機位 `data/cine.ts`、執行 `shot.ts`、景深 `dof.ts`；測試預設 `cine=0`。橫向時機體在畫面右側，往右繞的演出不到 45 度，機體會擋住命中點。長槍放開後先甩手（`squeeze`），槍從手掌離開（`gunner.hand()`），不要在第 0 秒就離手。

**戰鬥手感**：`hits.ts` 命中標記與準心磁吸、`sway.ts` 方向性鏡頭與速度線（只動 `shakeCam`）、`lance.ts` 的 `PULSE` 心跳震動。命中停頓 0.25 秒內不重複（`fx.punch`）。

**還沒有的專屬錄音**：先用別的聲音頂，檔案來了把名字加進 `sound.ts` 的 `EXTRA`。次元斬 `rift_draw`、`rift_sheathe`、`rift_shatter`；抓鉤 `grapple_latch`、`grapple_strain`、`grapple_fling`；電弧網 `arc_cast`、`arc_fly`（循環）、`arc_zap_1`～`3`、`arc_over`、`arc_strike`、`arc_sea`。

**次元斬**：規則 `sim/rift.ts`、操作與演出 `rift.ts`，數字在 `data/arms.ts` 的 `rift`。
- 線其實是一片通過眼睛的平面，用 `eye.cam` 算，所以畫面上壓到誰就切到誰。線要在 `shot.update()` 之後畫（`rift.draw()`），否則慢一格。
- 畫面錯開與碎玻璃在 `src/tsl/post/pipeline.ts` 的 `uCut`、`uGlass`，不佔繪圖指令；拍照與重播時由 `drone.ts` 歸零。敵艦不是真的切成兩半。
- 拉線時的慢動作是 `rift.pace`，乘在 `loop.ts`。蓄力與收刀後的安靜用真實時間算，否則會被自己拖慢。
- 刀的位置由 `rift.pose()` 每幀改 `RACK.rift`：蓄得越滿收得越進去。改架勢要跑 `rack`，手很容易搆不到。

**重力抓鉤**：規則 `sim/grapple.ts`、操作與演出 `grapple.ts`、繩子與爪 `tether.ts`。長槍與抓鉤共用開火鍵外圈、✕ 取消、早按，現在是哪一把由 `weapons.ts` 的 `charger()` 回答。被抓的敵艦 `st` 是 `tow`，位置由 `o.tow` 決定，找目標的地方都要跳過它。小行星帶的石頭不能抓。

**機甲鐵拳**：規則 `sim/fist.ts`、操作與演出 `fist.ts`，重力樁槍已併進蓄滿的那一拳。
- 手的姿勢由 `fist.arms()` 用 `mecha.reach()` 對準：第一人稱有橫向與直向兩組數字，改了兩種都要重拍。拇指平時長在外側，拿鐵拳時會換邊，手掌朝前才不會左右相反。
- 第一人稱的機體畫在世界前面，所以抓著的敵機要離手遠一點，不然會塞滿畫面。推旗艦走 `fort.shove()`。
- 捏爆分四口（`ARMS.fist.bite`），敵機的 `dent` 是捏扁幾成，由 `src/tsl/combat/foe.ts` 與敵機的頂點著色器把外殼摺皺；音效 `fist_squeeze` 的四口要對著同一組時間。
- 錄音在 `sfx/fist_*`、`metal_*`（後者三版輪播，敵機中彈也用），太低沉的幾顆在 `sounds.ts` 的 `LEAN` 重配過；`fist_tear`、`fist_blowout` 用 `offset` 跳過開頭，斷開的瞬間才對得上畫面。`metal.ts` 的合成版只在錄音沒載到時頂替。

**電弧網**：規則 `sim/arcweb.ts`、操作與演出 `arcweb.ts`、合成音 `spark.ts`，數字在 `data/arms.ts` 的 `arc`。閃電是 `plasma` 的第 11 種帶子，一條穿過三個目標，一幀最多用到第 27 條。折線要分三種粗細、越細偏得越少，否則短距離會糊成一團毛線。過載故意一架接一架竄過去：全部同一刻炸開，直向手機會整片白。導電的星球不管多大都爬滿半面，其他照星球大小縮放。

## 敵人
- 大面積裸鋼板正對太陽會整片發白，用漆色或骨色。
- 粒子全從同一點噴出會疊成一大團白光，一次噴很多顆時先散開（`foes.sparks` 的 `k`）。
- 旗艦離鏡頭太遠會插進星球：`fort.ts` 的 `near` 把它拉近並等比縮小，不要拿掉。旗艦材質要兩面都畫，只畫正面會破洞。
- 大型機加速度小，進場要先減速，否則會衝出戰場十秒才回來。
- 背景那條水平星點帶是小行星帶的遠景（`belt.ts` 的 `far`），不是恆星分層的錯。
