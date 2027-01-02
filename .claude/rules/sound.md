---
paths:
  - "src/js/{line,music,radio,ride,sound,spark,stream,synth}.ts"
  - "src/js/dock/sound.ts"
  - "src/data/sounds.ts"
  - "tests/parts/clicks.mjs"
---

# 聲音輸出的坑

**聲音的輸出**（`line.ts`、`sound.ts`，測試是 `clicks` 分段）：使用者說耳機容易爆音、斷續，2027-01-02 離線算出波形來查。
- 改音量、停止、暫停一律走 `line.ts` 的 `soft()`、`gate()`。直接 `cancelScheduledValues` 會讓淡到一半的音量跳回去，每幀直接寫 `pan.value` 會一路啪啪響，`suspend()` 會從波形中間切斷。
- 持續音不走 HRTF：Chrome 每換一次方向就「嗒」一下（低沉的嗡鳴從 -86 升到 -26 分貝，是瀏覽器的毛病，平滑位置也沒用）。
- 輸出從少的緩衝開始（觸控 0.02 秒），`playbackStats` 量到十秒內有三秒斷過就加一級並換一條輸出（`_swap`），立體也少放幾個。自己拿 `sfx.ctx` 建東西的要處理它會換掉，照 `ride.ts`。
- 省下來的：殘響沒聲音也照算，改成有合成音才接上。離線算，空轉 1.9% → 0.7%，十六聲立體 10.3% → 7.2%（雲端一個核心）。
- **真手機與耳機沒驗證**：「測試這台裝置」的報告最後多一行「聲音：」，寫斷了幾次、在哪一段斷的。
