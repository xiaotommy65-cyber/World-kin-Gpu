/* ───────────── 星艦的駕駛感 ─────────────
   目前用 src/data/ride.ts 的哪一種，以及引擎的聲音。大小、甩尾在 ship.ts，轉向在 flight.ts 讀 ride.now。
   網址 ?ride=0 換回原本的樣子。引擎聲是當場合成的：兩個低音加一層氣流聲，跟著推力變大變高。 */
import { RIDES } from '../data/ride';
import { clamp } from './core';
import { rig } from './rig';
import { ship } from './ship';
import { cockpit } from './cockpit';
import { flight } from './flight';
import { sfx } from './sound';
import { soft } from './line';
import { game } from './state';

const pick = (n: number) => clamp(Math.round(n) || 0, 0, RIDES.length - 1);
let hum: null | { c: BaseAudioContext; tone: OscillatorNode[]; low: BiquadFilterNode; air: GainNode; out: GainNode } =
  null;
function start() {
  const c = sfx.ctx!,
    out = c.createGain(),
    low = c.createBiquadFilter(),
    air = c.createGain(),
    band = c.createBiquadFilter(),
    b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate),
    d = b.getChannelData(0),
    n = c.createBufferSource();
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  n.buffer = b;
  n.loop = true;
  low.type = 'lowpass';
  low.Q.value = 2;
  band.type = 'bandpass';
  band.frequency.value = 420;
  band.Q.value = 0.6;
  out.gain.value = air.gain.value = 0;
  const tone = [0, 1, 2].map(() => {
    const o = c.createOscillator();
    o.type = 'sawtooth';
    o.connect(low);
    o.start();
    return o;
  });
  n.connect(band).connect(air).connect(out);
  n.start();
  low.connect(out);
  out.connect(sfx.lines.file.bus);
  return { c, tone, low, air, out };
}
export const ride = {
  i: pick(+(new URLSearchParams(location.search).get('ride') ?? 1)),
  list: RIDES,
  get now() {
    return RIDES[this.i];
  },
  set(n: number) {
    this.i = pick(n);
  },
  /** 引擎聲。每幀一次 */
  tick() {
    const R = this.now,
      on = rig.mode === 'flight' || rig.mode === 'warp' || rig.mode === 'orbit',
      c = sfx.ctx;
    // 聲音的輸出換過一條（sound.ts 的 _swap）：在新的那條重新開始
    if (hum && c && hum.c !== c) {
      soft(hum.out.gain, 0, hum.c.currentTime, 0.05);
      hum = null;
    }
    if (!c || (!hum && (!R.roar || !on || c.state !== 'running'))) return;
    hum ||= start();
    const th = ship.th,
      v = clamp(rig.nf || 0, 0, 1.6),
      rush = flight.dash > 0 ? 1 : 0,
      k = game.time && on ? R.roar * (1 - ship.m) * (1 - 0.35 * cockpit.k) * (rig.mode === 'orbit' ? 0.35 : 1) : 0,
      f = (38 + 20 * th + 12 * v + 16 * rush) * R.pitch,
      t = c.currentTime;
    hum.tone.forEach((o, i) => o.frequency.setTargetAtTime(f * [1, 1.008, 1.5][i], t, 0.12));
    hum.low.frequency.setTargetAtTime((110 + 260 * th + 420 * rush) * R.pitch, t, 0.1);
    hum.air.gain.setTargetAtTime(0.1 + 0.5 * th + 0.5 * rush, t, 0.1);
    hum.out.gain.setTargetAtTime(k * (0.03 + 0.09 * th + 0.08 * rush), t, 0.12);
  },
};
