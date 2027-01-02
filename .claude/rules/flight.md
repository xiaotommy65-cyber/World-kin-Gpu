---
paths:
  - "src/js/{camwork,course,dof,drift,drone,encode,flight,flight-lines,gyro,heading,input,latch,motion,replay,ride,scree,shot,survey,sway,touch,witness}.ts"
  - "src/sim/{dawn,drone,glide,gyro,link,mp4,replay,voyage}.ts"
  - "src/data/{ride,shots}.ts"
---

# 飛行、鏡頭、拍照與重播的坑

**軟鎖定**（`latch.ts`）：鎖定時鏡頭盯著敵機，所以敵機不能反過來追著鏡頭動：咬住的瞬間戰場正前方對齊目標（`sim/foes.ts` 的 `face()`），被咬住的那架不貼身掠過（`peel()`），衝鋒砍出手當下的位置（`mark`）。旗艦在場時不對齊，那個情形沒有大量測過。衛星不能當直飛目標。

**星艦的駕駛感**：數值在 `src/data/ride.ts`，使用者選了「重型艦」，`?ride=0` 是原本的樣子，只留著對照。只管星艦，機甲的大小使用者說不要動。
- 以前覺得小台的主因是速度把視野撐開，機體跟著縮到剩一半（`hold` 讓鏡頭往前追來抵銷），加上太空飛行完全沒有引擎聲。
- 機體是 `frames.ts` 的寬翼（使用者從三種裡選的，另外兩種在 3088b45），只在星艦形態出現；變形走到 0.42 時和 `hull.ts` 的共用零件互換。改骨頭 40、41（機甲手指）要記得星艦形態借去當機翼。第一人稱看到的機身仍是共用零件，因為新船身會擋住眼睛。`?hull=0` 是舊的。
- 轉彎的份量只能加在側傾，加在機頭左右擺會讓躍遷時機頭甩出五十度（`view` 會擋）。
- 引擎聲是當場合成的（`ride.tick()`），沒有用耳朵聽過，只量過大小聲。

**鏡頭與構圖**：`camwork.ts`。重播「機體旁」的鏡頭在 `data/shots.ts` 直接寫機體與星球要在畫面哪裡，直向手機另有一組。慢慢繞會不會有人覺得煩沒驗證（改 `REST`、`SLOW`）。

**抵達時的日出**：做法在 `RENDERING.md` 第 16 節，連拍用 `node tools/film.mjs dawn`；中景的碎石與薄霧在 `scree.ts`。只在這次開遊戲第一次到那顆星球時演，按任何鍵就快轉；特殊恆星、伴星、已毀滅的星球、減弱動態不演。`?dawn=0` 關掉，測試預設關。這幾秒介面退場、提示先攢著（`hush.film`），停好或玩家一按就回來。

**太空旅途**（天空細節、軌道線、恆星眩光、流石 `drift.ts`）：做法在 `RENDERING.md` 第 15 節。流石只是演出，不擋路也打不到。對照用 `node tools/film.mjs hop cruise deep skim --vs 舊版資料夾 --ui`。

**陀螺儀**：`sim/gyro.ts` 與 `gyro.ts`，設定預設關，只用模擬感測器測過。試玩頁嵌在 claude.ai 裡，要先經過它的動作感測權限，而且在 Claude App 裡收不到。

**攝影無人機與星標網址**：`?star=…&p=…` 直接到那顆星。手機的拍照鈕放在直向的上排，所以那排按鈕縮成 38 px 寬。iPhone 存圖、螢幕不熄沒驗證。

**毀滅重播**：鏡頭表在 `data/shots.ts` 的 `FILM`。
- 不是錄影，是當場重演：先把現場收起來（`replay.ts` 的 `stash()`），演完原樣放回。平常只由 `witness.ts` 記幾個數字。
- 新增會留在畫面上的爆炸效果，要在 `sweep()` 收掉、在 `stash()` 收放；用 `Pool` 建的會自動收放。重播不走 `advance()`，會隨時間變的東西要在 `play()` 補一行。
- 存影片是一格一格離線畫，慢的機器只是等久一點。先試 H.264，不行換 VP9；影片裡沒有配樂。手機能不能編碼、存進相簿後能不能播沒驗證。
