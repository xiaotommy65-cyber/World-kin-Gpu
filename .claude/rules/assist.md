---
paths:
  - "src/assist/**"
  - "src/js/{assist,assist-aim,assist-cam,assist-do,assist-ear,assist-hands.worker,assist-hear,assist-opt,assist-panel,assist-say,assist-set}.ts"
  - "src/sim/{assist,dial,heard}.ts"
  - "src/data/{assist,syllables}.ts"
  - "tests/parts/{assist,copilot,dial,digits,numbers}.mjs"
---

# 不碰螢幕也能玩（手勢與語音）的坑

準則是使用者的原話：「無障礙與遊戲性是一體的」，不另做簡化模式。使用者 2027-01-02 試過說「語音不錯」，交出上線。
- 增刪：功能、聽得懂的說法、回話都在 `src/data/assist.ts` 各加減一列；指令做什麼在 `assist-do.ts`。規則在 `src/sim/assist.ts`，主體在 `assist.ts`。聽到一句話之後怎麼做在 `assist-hear.ts`，設定頁那一組在 `assist-panel.ts`。零件 `src/assist/` 是使用者自己做的 Sidecar Assist SDK，裡面會把話送到伺服器的兩支沒有搬進來，不要補。
- 整套只做兩件事：移動準心（寫 `input.x/y`）與按住（`input.down`）。游標在按鈕上就是點它，所以新介面自動能用，只要是真的 `button`。手不見、抽動、切走、開選單都要走 `assist.loose()`，否則會自己一直開火。
- 說武器名只切換、不發射，「發射」加名字才打（使用者 2027-01-01 定的）。飛行時停著不會開火（手一直在轉方向），改按畫面上的開火鍵；電腦版在開著手勢或語音時才顯示 `#pad` 那排鍵。`#pGo`、`#bFire` 只認按住，`assist.tap()` 另外處理，新的按住型按鍵也要補。
- MediaPipe 固定 0.10.32：1.0 起會把使用統計送到 Google，組裝時會擋。鏡頭影像只進背景程式。它另外要抓約 9 MB，開手勢才抓。
- **手機語音排第一**（使用者 2027-01-01），語音預設開、鏡頭預設關。一進遊戲就在聽並跳提示，提示要寫聲音送去哪、怎麼關；測試的 `harness.mjs` 因此先拿掉瀏覽器的辨識，要測的分段自己放假的 `EARS`。
- 聽懂的做法在 `src/sim/heard.ts`：照讀音（`src/data/syllables.ts`）加動詞、名詞比對，不接雲端判讀。使用者定的：「切錯武器比用不出來好多了」。辨識常把單獨的「打」寫成「大」「達」，`mendVerb()` 只在緊貼目標時改回來；否定的話（「先別開火」）要列在 `WORDS.not`，否則會變成開火，所以切換類挑最像的直接做、說「不對」換回；只有 `hot()` 裡收不回來的要夠確定，差一點就先問；「停」最寬。改說法後看 `test:sim` 印出的聊天誤觸。
- **選好一項之後的短話**（使用者真機上說「高」沒反應）：`sim/dial.ts` 的 `nudge()` 聽「高」「太小聲了」「再來一點」，`assist-set.ts` 的 `held()` 記住是哪一項（說號碼、說名字、手指點都算）。開著設定頁時比別的意思優先，所以「大」不會變成開火、「多」不會變成閃避；關掉選單後只記半分鐘。短話的說法在 `NUDGES`。
- 辨識程式停住 0.6 秒就先當作講完（`soft`），之後還會再送同一句：靠 `Utterance` 記得做到哪裡，調高才不會跳兩格。
- 改裝所開著時 `advance()` 不跑，語音的 `tick()` 由 `loop.ts` 另外叫。
- 直接說要改哪個設定：`assist-set.ts` 讀設定頁現成的滑桿與開關，新設定自動能用。每個號碼都要真的有作用，`numbers`、`dial` 分段會逐一說過；只認按住的新按鍵要補在 `assist.tap()`。
- **手機上絕對不要為了量音量另外開麥克風**：Android 會搶走辨識的聲音，藍牙耳機還會切成通話音質。戴藍牙時多半仍是手機本身的麥克風在聽，網頁選不了。真機聽不到時請使用者在設定按「複製語音診斷紀錄」。
- **問裝置端辨識會讓某些 Chromium 整頁當掉**（`SpeechRecognition.available()`，try 擋不住）：`assist-ear.ts` 的 `dread` 先看牌子、再記一筆才問。雲端容器的 Chromium 就是這種，測試用 `EARS` 假裝成正版。
- **全語音副駕**：`heard.ts` 的 `plan()` 把一句話拆成武器、目標、動作，組合不必一句句列；目標的說法在 `data/assist.ts` 的 `AIMS`，怎麼找到它在 `assist-aim.ts`。「瞄」只對準，有「打／開火」才發射；目標不存在要說出來。守護模式、接隕石遊戲裡還沒有，有了才放進說法。會動的目標走 `latch`，不會動的（城市、地面、隕石、低空）走 `latch.at`；環繞時推著鏡頭繞過去。測試分段是 `copilot`。
- 她說話時不關耳朵，只擋掉像她自己的話（`ear.echo()`）；整段丟掉就是「開火沒反應」的原因之一。選單開著說開火會先關選單。
- 她的錄音 `assist/vesper/` **不在版本庫**（公開使用的條件沒確認，`.gitignore` 擋住）；沒有時只有字幕加輕響。使用者要先只用英文語音、配中文字幕。
- 頭盔與座艙視角的回話換到畫面中下方，位置在 `ui.css` 的 `#radio.kin`，直向、橫向各一組，不可蓋住準心。
- 沒驗證：真鏡頭、真的手抖、真的麥克風與藍牙耳機、Android 重新開始聽時會不會嗶一聲、聽感。
