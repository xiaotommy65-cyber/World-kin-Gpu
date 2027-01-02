---
paths:
  - "src/js/{armor,dock,kit}/**"
  - "src/tsl/craft/**"
  - "src/js/{armor,blade,bones,cockpit,dock,dock-room,facet,fist,frames,grips,heads,helm,hull,kit,lance-model,mecha,mecha-plates,mecha-poses,metal,models,moves,motion,paint,rack,rig,ship,solid,studio,suit}.ts"
  - "src/data/{models,paints}.ts"
---

# 機體、第一人稱與改裝所的坑

- 星艦與機甲是同一個網格，骨頭數量在 `bones.ts`（著色器都讀它，手機上限約 46 根），編號寫在網格裡，不要重排，新的接在後面；機甲的零件一定排在星艦之後（`ship.cut`）。裝甲是閒的時候分段建的（`ship.idle()`），要用到完整造型先呼叫 `ship.arm()`。
- 武器起點一律用 `ship.bow()` 與 `ship.pod()`，兩種形態才都對。
- 新模型要經過 `facet.add`／`facet.set`，才有倒角、磨損與接縫的資料。
- 動作只加在 `moves.ts` 的招式表，由 `motion` 的彈簧去追，不要另外寫平滑靠近。
- 衝刺不要呼叫 `ship.kick`：機甲會舉槍，第一人稱時擋住視線。
- 早按的操作用 `soon.put(fn, 秒)` 存起來。衝刺是 `burst()`，自動導航是 `pilot()`，不要混用。

## 機體與第一人稱
**頭盔視角**：線條與數字在 `src/js/helm.ts` 與 `src/tsl/craft/helm.ts`，面罩內緣（只有直向有，橫向與電腦滿版）與闔上的兩片甲在 `cockpit.ts` 的 `shell()`，線條的顏色由 `helm.ts` 的 `ink` 決定，配比見 `DESIGN.md`。
- 內裝的料都在 `src/tsl/craft/cockpit.ts`（烤漆、橡膠、拉絲金屬、橘漆），倒角與磨損靠 `aQ`：到板子兩側的距離，由 `quad()` 與方塊自動算好，圓柱與樑沒有（填 9）。
- 第一人稱看到的手臂用同一支 `createShipMat`（`src/tsl/craft/ship.ts`），只有座艙這份多開 `near`：更細的顆粒、剝落、刮痕與不斷線的接縫。改它不影響第三人稱。
- 使用者要的是乾淨，但鎖定圈與主環他非常喜愛，`REST` 是它們平常的亮度，不要歸零。要加新的常駐顯示先想能不能「用到才出現」：什麼時候亮由 `suit.tick()`（按鍵）與 `helm.see`（線條）決定。
- 按鍵與選單的頭盔版在 `suit.ts`：和 `kit.ts`、`forge.ts` 同名的材質變數各畫一份，掛在 `body.suit`。那兩個檔新增材質變數時這裡要補一份，尺寸要一致。
- 看著哪顆星由 `flight.gaze()` 決定，掃的是 `stars.along()`（天上畫的每顆，太暗的不算）；直飛很遠的恆星時 `flight.away()` 讓路過的恆星不減速、也不換恆星系。
- 線條是一個網格、一次繪圖，在 `post.over.top()` 直接畫到畫布上，所以自動降解析度時不會糊。新增一筆用 `build()` 的 `arc`、`ticks`、`put`，會動的數值放 `V`。
- 鎖定框要在 `foes.update()` 之後擺（`helm.track()`），提前算會慢一格。
- 第一人稱的拿法全部寫在 `grips.ts`，不沿用 `rack.ts` 那套給背後看的姿勢；鏡頭倍率 `LENS` 固定，換了手臂會突然變大。畫手臂的鏡頭比外面廣，所以從機體射出的東西要經過 `cockpit.bend()` 才接得上槍口。
- 拍照鍵 `#bCam`（`hud.camera()`）：點一下是 `drone.glance()`，在主迴圈畫完那一幀後由 `drone.peek()` 重畫一張沒有座艙與面罩的；長按 0.44 秒才放無人機。

**機甲材質與外型**：全身用 `armor.ts` 的 `Plating` 疊分塊裝甲，各部位在 `src/js/armor/`，星艦與機甲共用的零件在 `hull.ts`。骨頭 32–39 是裙甲與腳尖，由 `mecha.drape()` 看腿的角度自己動，不必進姿勢表；40–45 是手指。`src/tsl/craft/ship.ts` 的接縫用「離邊多遠」的坡度算凹凸，不要把接縫的深淺直接拿去微分，會變成一節一節的虛線。

**機甲體型與換頭**：零件照原尺寸寫，裝上去前由 `mecha.ts` 的 `FIT` 依骨頭收窄、拉長（改腿長要連關節位置一起改）；小腿噴口的尾焰經過 `fitJet()` 跟著走。頭在 `heads.ts`，`HEADS` 加一筆就多一顆，`ship.head(代號)` 隨時可換，網址 `?head=代號` 可試。頭一定排在網格最後面，換的時候只重做那一段。選哪顆記在 `store.s.head`（第幾個，預設原型），現在在設定頁換，改裝所接上後也呼叫同一支。看剪影用 `node tools/profile.mjs 代號…`，不畫 3D，幾秒就好。背包、光環、彈艙收著時要低於後頸，遊戲裡多半從背後看，擋住就看不到頭。

**機甲動作**：轉身錯拍 `motion.late`（秒數在 `LATE`）、姿態小噴口 `motion.puff()`（畫在原本的尾焰網格裡）、揮刀途中噴射會把刀勢甩完 `moves.flow()`（只是動作，那一刀不算傷害）。命中停頓在 `blade.STOP`。`mecha.pose()` 裡的東西在星艦形態也會算，要乘 `ship.m` 才不會讓星艦跟著晃。

**外部模型**：沒標 `@骨頭編號` 的玩家星艦只在星艦形態出現，變形時直接換回內建零件。只留一張貼圖，不支援骨架動畫與 Draco。擺在太空的模型沒有碰撞，也打不到。

## 塗裝與改裝所
- 塗裝只照**材質編號**換色：0 主漆、1 副漆、6 點綴、10 暗部，2 與 7 發光。新零件沿用編號、不要把顏色寫死，就會跟著換。加一套是 `data/paints.ts` 加一筆，id 進存檔（`Meta.paint`，原廠不寫），不能改名。換漆一律 `paint.wear(id)`。
- 原廠走機體原本那條路（`uPaint` 是 0），`paints.ts` 裡原廠的數字只給改裝所用。太空陽光比改裝所強很多，所以 `tsl/craft/ship.ts` 另外壓暗白漆與拉絲金屬；嫌太亮改那裡，不要改 `paints.ts`，否則改裝所裡會變褐色。
- 改裝所（`dock.ts`、`dock-room.ts`、`tsl/craft/dock.ts`）開著時主迴圈整個讓給它，遊戲停住。機體用 `ship.hull` 同一份網格，骨架每次進門從 `mecha.J` 複製，所以造型改了不必動這裡；改了關節名字才要看 `pose()`。收起來的彈艙若高過 0.1（會擋住頭）就不掛。
- 燈的反光是算出來的，不是貼圖：牆與燈的位置同時寫在 `dock-room.ts`（看得到的）與 `tsl/craft/dock.ts` 的 `env`（反光），要一起改。
- 粒子的顏色已經乘過透明度，材質不要開 `premultipliedAlpha`，引擎會再乘一次。
- 真的 WebGPU 用雲端軟體顯示卡看過（進場、換漆、試光、推近、出擊，沒有錯誤）。沒驗證：真手機與真顯示卡的流暢度（會自動降解析度）、聲音的聽感。
