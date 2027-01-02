import { ok, open } from '../kit.mjs';

// 耳機聽得到的「啪」：拿一個純音走遊戲自己的線路，離線算出來，看波形有沒有突然跳一階。
// 純音本身很圓滑，四次差分幾乎是零；跳一階會變成一根尖刺。以前（2027-01-02）停在淡入中、從中間開播、左右移動都超過 -10 分貝
export default async function clicks() {
  const g = await open({ width: 500, height: 400 });
  const r = await g.ev(async () => {
    // 見 files.mjs：立體聲的資料要先載好，離線算才不會卡住
    const pre = new OfflineAudioContext(1, 128, 44100), keep = pre.createPanner(); keep.panningModel = 'HRTF'; keep.connect(pre.destination); window.keep = keep; await new Promise(r => setTimeout(r, 1000));
    const W = WORLDKILN, S = W.sfx, M = W.music, A = window.AudioContext, was = [M.unlock, M.dip, S.buffers, S.source, S.ctx], SR = 44100, out = {}; await S.ready;
    const tone = new AudioBuffer({ numberOfChannels: 2, length: 2 * SR, sampleRate: SR }); for (const k of [0, 1]) tone.copyToChannel(Float32Array.from({ length: 2 * SR }, (_, i) => .5 * Math.sin(2 * Math.PI * 150 * i / SR)), k);
    M.unlock = M.dip = () => {}; S.buffers = { laser: tone, missile: tone }; S.source = { laser: 'file', missile: 'file' };
    const ear = { position: { x: 0, y: 0, z: 0 }, quaternion: { x: 0, y: 0, z: 0, w: 1 } };
    const run = async (name, fps, frame) => {
      const c = new OfflineAudioContext(2, 1.2 * SR, SR), go = c.resume.bind(c); c.resume = () => {}; window.AudioContext = function () { return c; }; S.ctx = null; S.live.length = 0; S.unlock(); window.AudioContext = A;
      for (let i = 1; i < 1.2 * fps; i++) c.suspend(i / fps).then(() => { frame(i); S.listen(ear, true); go(); }); frame(0);
      const b = await c.startRendering(); let m = 0; for (const k of [0, 1]) { const d = b.getChannelData(k); for (let i = SR * .1; i < d.length; i++) m = Math.max(m, Math.abs(d[i] - 4 * d[i - 1] + 6 * d[i - 2] - 4 * d[i - 3] + d[i - 4])); } out[name] = Math.round(20 * Math.log10(m + 1e-9)); return c;
    };
    let h; const loop = o => S.play('laser', { loop: true, ...o }), at = i => ({ x: Math.sin(i * .3), y: 0, z: -1 });
    await run('一直響', 20, i => { if (!i) h = loop(); });
    await run('停', 20, i => { if (!i) h = loop(); if (i === 10) h.stop(.02); });
    await run('淡入到一半就停', 20, i => { if (i === 10) h = loop(); if (i === 11) h.stop(.1); });
    await run('淡入到一半改音量', 40, i => { if (i === 10) h = loop(); if (i > 10) h.vol(.5); });
    await run('從中間開始', 20, i => { if (i === 10) S.play('laser', { offset: .3317, exact: true }); });
    await run('左右移動', 20, i => { if (!i) h = loop({ at: at(0) }); h.move(at(i)); });
    await run('連射讓位', 20, i => { if (i > 2 && i < 14) S.play('missile', { gain: .3 }); });
    await run('讓開與壓低', 20, i => { if (!i) h = loop(); if (i === 8 || i === 10) S.give(); if (i === 14 || i === 17) S.duck(.15); });
    // 殘響只有合成音在響時才接著
    S.source = { laser: 'synth' }; const hall = []; await run('合成音', 20, i => { if (i === 4) h = loop(); if (i === 8) hall.push(S.hall.on); if (i === 1) hall.push(S.hall.on); });
    [M.unlock, M.dip, S.buffers, S.source, S.ctx] = was; S.live.length = 0; return { out, hall };
  });
  ok(Object.values(r.out).every(v => v < -40), '停止、起頭、移動、讓位都不會「啪」一聲', JSON.stringify(r.out)); ok(r.hall.join() === 'false,true', '殘響用到才算', r.hall.join());
  // 暫停先淡出再停；裝置來不及補聲音時換一條備得多一點的，持續音響著就等它停
  const q = await g.ev(async () => {
    const W = WORLDKILN, S = W.sfx, L = W.line, zzz = n => new Promise(r => setTimeout(r, n)), till = async f => { for (let i = 0; i < 400 && !f(); i++) await zzz(50); return !!f(); }, cam = W.camera; W.hold = true;
    S.unlock(); await till(() => S.ctx.state === 'running'); S.pause(true); const soon = S.ctx.state, off = await till(() => S.ctx.state === 'suspended' && S.out.gain.value < .1); S.hide(true); S.pause(false); const away = S.ctx.state; S.hide(false); const on = await till(() => S.ctx.state === 'running' && S.out.gain.value > .9);
    const old = S.ctx, stat = { underrunEvents: 0, underrunDuration: 0, averageLatency: .03 }; Object.defineProperty(old, 'playbackStats', { value: stat }); const sec = () => { stat.underrunEvents++; stat.underrunDuration += .02; L.due = 0; S.listen(cam, true); };
    const lv = L.level; L.recent = []; L.seen = [0, 0]; L.drops = {}; const h = S.play('laser', { loop: true, gain: .01 }); for (let i = 0; i < 4; i++) sec(); const wait = S.ctx === old; h.stop(.01); await till(() => !S.live.length); sec(); const swap = S.ctx !== old && L.level === lv + 1, more = await till(() => S.ctx.baseLatency > old.baseLatency), shut = await till(() => old.state === 'closed'); const v = S.play('missile', { gain: .01 });
    const text = L.report(S.ctx, W.music.c); localStorage.removeItem('worldkiln.sound'); return { soon, off, away, on, wait, swap, more, shut, plays: S.live.includes(v), text };
  });
  ok(q.soon === 'running' && q.off && q.away === 'suspended' && q.on, '暫停與切到背景時先淡出再停，兩個都解除才回來', JSON.stringify([q.soon, q.off, q.away, q.on])); ok(q.wait && q.swap && q.more && q.shut && q.plays, '聲音一直斷就多備一點；持續音響著時先不換', JSON.stringify([q.wait, q.swap, q.more, q.shut, q.plays])); ok(/斷掉：其他 5 次共 100 ms/.test(q.text) && /取樣率 \d+/.test(q.text), '測試報告寫得出聲音斷了幾次', q.text);
  // 卡住太久跳過換和弦的那一格：鋪底要補上，不能空好幾秒
  const pads = await g.ev(async () => { const M = WORLDKILN.music; if (!M.inst) await M.make(); const c = { now: 0 }, o = new OfflineAudioContext(1, 44100, 44100), s = new M.Score(o, o.destination, null, M.inst), got = []; s.play = (id, _b, t, _m, _g, len) => id === 'pad' && got.push([s.n - 1, +len.toFixed(2)]); s.want = 'calm'; const clock = { get currentTime() { return c.now; } }; const real = s.c; s.c = Object.create(real, { currentTime: { get: () => clock.currentTime } }); s.t0 = 0; for (let t = 0; t < 4; t += .1) { c.now = t; s.run(t + .4); } c.now = 6; s.run(6.4); return got; });
  ok(new Set(pads.map(x => x[0])).size === 2 && pads.at(-1)[0] > 32 && pads.at(-1)[1] > 2 && pads.at(-1)[1] < 4.6, '畫面卡住很久之後，配樂的鋪底會接上', JSON.stringify(pads)); await g.close('爆音段');
}
