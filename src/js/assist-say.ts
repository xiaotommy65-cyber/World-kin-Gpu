/* ───────────── 艦上的她：回話 ─────────────
   第三人稱時出現在截聽無線電那個角落；頭盔視角時顯示在面罩裡（樣子在 ui.css 的 #radio.kin）。
   說的是英文錄音（assist/vesper/），字幕另外選。沒有錄音、或剛剛才說過的，只有字幕加一聲輕響：平常要安靜。 */
import { AFTER, LINES, NAME } from '../data/assist';
import { lang, on, val } from './assist-opt';
import { ear } from './assist-ear';
import { bus } from './bus';
import { TUNE } from './core';
import { FILES } from './files';
import { flight } from './flight';
import { foes } from './foes';
import { radio } from './radio';
import { line, snip } from './line';
import { sfx } from './sound';
import { chime, ui } from './ui';

const AGAIN = 90, // 下令的回答：同一段錄音隔多久才再說一次
  MOOD = 300, // 她自己開口的：隔更久
  OGG = document.createElement('audio').canPlayType('audio/ogg; codecs=opus') ? ['ogg', 'm4a'] : ['m4a', 'ogg'];
export const kin = {
  c: null as AudioContext | null,
  tape: {} as Record<string, Promise<AudioBuffer | null>>,
  now: null as [AudioBufferSourceNode, GainNode] | null,
  last: '',
  /** 目前時間、上次說話、每句上次什麼時候用 */
  t: 0,
  at: -99,
  used: {} as Record<string, number>,
  /** 毀滅之後過了幾秒，-1 是沒有 */
  after: -1,
  n: 0,
  /** 測試用：出現過哪些字幕、哪些真的有聲音 */
  log: [] as string[],
  sung: [] as string[],
  load(clip: string) {
    return (this.tape[clip] ||= (async () => {
      for (const x of OGG) {
        const f = `assist/vesper/${clip}.${x}`;
        if (!FILES[f] && Object.keys(FILES).length) continue; // 這一版沒有放
        const r = await fetch(new URL(FILES[f] || f, document.baseURI));
        if (r.ok) return await (this.c ||= line.open()).decodeAudioData(await r.arrayBuffer()).catch(() => null);
      }
      return null;
    })().catch(() => {
      delete this.tape[clip]; // 沒網路：下次再試
      return null;
    }));
  },
  /** 開起來時先把錄音都抓好（共約 0.3 MB），第一次說話才不會慢半拍 */
  warm() {
    if (on('speak')) for (const l of Object.values(LINES)) if (l[2]) this.load(l[2]);
  },
  say(id: string) {
    const row = LINES[id];
    if (!row) return;
    const l = lang('hear'),
      words = row[l === 'zh' ? 0 : 1];
    this.last = id;
    this.at = this.t;
    this.log.push(id);
    if (this.log.length > 60) this.log.shift();
    radio.put(NAME[l].say, words, Math.max(2.6, words.length * (l === 'zh' ? 0.24 : 0.09)), true);
    const fresh = this.t - (this.used[id] ?? -999) > AGAIN;
    if (!row[2] || !on('speak') || !fresh) return this.blip();
    this.used[id] = this.t;
    this.voice(id, row[2]);
  },
  /** 她自己想說的：很少說，也不搶話。回傳有沒有說 */
  mood(id: string) {
    if (this.t - this.at < 8 || this.t - (this.used[id] ?? -999) < MOOD) return false;
    this.say(id);
    this.used[id] = this.t;
    return true;
  },
  /** 沒有固定台詞的那種：反問、重複聽到的話 */
  tell(words: string) {
    this.last = '';
    this.at = this.t;
    radio.put(NAME[lang('hear')].say, words, Math.max(4, words.length * 0.24), true);
    this.blip();
  },
  /** 你開口了，她就先停 */
  hush() {
    if (performance.now() > ear.deaf) return;
    ear.deaf = 0;
    this.cut();
  },
  /** 說到一半停下：留一點收尾，不然耳機會「啪」一聲 */
  cut() {
    if (this.now && this.c) snip(this.c, ...this.now);
    this.now = null;
  },
  blip: () => void chime.cue('ui_map_scan', 0.2, 2, 0.03),
  async voice(id: string, clip: string) {
    const b = await this.load(clip);
    if (this.last !== id) return; // 等下載的時候已經改說別句了
    if (!b || !this.c) return this.blip();
    if (sfx.muted) return;
    if (this.c.state !== 'running') this.c.resume().catch(() => {});
    this.cut();
    const s = this.c.createBufferSource(),
      g = this.c.createGain();
    this.now = [s, g];
    s.onended = () => this.now?.[0] === s && (this.now = null);
    s.buffer = b;
    g.gain.value = 0.9 * val('loud') * Math.min(1, TUNE.vol!);
    s.connect(g).connect(this.c.destination);
    s.start();
    sfx.heed(b.duration);
    ear.deaf = performance.now() + b.duration * 1000 + 250;
    this.sung.push(clip);
  },
  tick(rd: number) {
    this.t += rd;
    if (!live()) return;
    if (flight.low > 0.4) this.mood('low');
    if (this.after < 0 || ui.on) return;
    this.after += rd;
    const next = AFTER[this.n];
    if (next && this.after > next[0] && this.t - this.at >= 8) {
      this.n++;
      this.mood(next[1]);
    }
  },
};
const live = () => on('cam') || (on('mic') && ear.state === 'live');
/* 戰況：她只在要緊的時候開口 */
let up = false;
export const wake = () => {
  if (up) return;
  up = true;
  const still = () => void (kin.after = -1);
  bus.table({
    'planet.hurt': e => live() && e.deep && kin.mood('deep'),
    'planet.dead': () => {
      kin.after = kin.n = 0;
    },
    'planet.reborn': still,
    'warp.start': () => {
      if (live() && kin.after > 0) kin.mood('leave');
      still();
    },
    'ship.dash': e => live() && e.kind === 'dodge' && foes.busy && kin.mood('dodge'),
    'foe.wave': e => live() && e.first && kin.say('foe'),
    'shield.down': () => live() && kin.say('hurt'),
  });
};
