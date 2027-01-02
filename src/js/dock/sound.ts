/* ───────────── 改裝所的聲音：房間底噪、燈環馬達、手臂、蒸氣 ───────────── */
import { gate, line } from '../line';
import { sfx } from '../sound';

/* ── 聲音 ── 單發的用遊戲裡的錄音，嗡嗡聲與噴氣聲當場合成。
   遊戲暫停時它的聲音引擎是停的，所以這裡自己開一個，關門就停掉 */
export const snd = {
  c: null as AudioContext | null,
  out: null as any,
  noise: null as any,
  hum: null as any,
  spray: null as any,
  wake() {
    if (this.c) return gate(this.c, this.out, true);
    try {
      const c = (this.c = line.open()),
        out = (this.out = c.createGain());
      out.connect(c.destination);
      const N = (this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)),
        d = N.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.set(this.loop(260, 0.6), 0.035, 2);
      this.spray = this.loop(5200, 0.9);
      this.hum = c.createGain();
      this.hum.gain.value = 0;
      this.hum.connect(out);
      for (const [f, g] of [
        [58, 0.5],
        [116.6, 0.22],
        [233, 0.07],
      ]) {
        const o = c.createOscillator(),
          a = c.createGain();
        o.type = 'triangle';
        o.frequency.value = f;
        a.gain.value = g;
        o.connect(a).connect(this.hum);
        o.start();
      }
    } catch {
      this.c = null;
    }
  },
  loop(f: number, q: number) {
    const c = this.c!,
      s = c.createBufferSource(),
      b = c.createBiquadFilter(),
      a = c.createGain();
    s.buffer = this.noise;
    s.loop = true;
    b.type = 'bandpass';
    b.frequency.value = f;
    b.Q.value = q;
    a.gain.value = 0;
    s.connect(b).connect(a).connect(this.out);
    s.start();
    return a;
  },
  set(n: any, v: number, t = 0.15) {
    if (this.c && n) n.gain.setTargetAtTime(v, this.c.currentTime, t);
  },
  play(name: string, g = 0.6, r = 1) {
    const b = sfx.buffers[name] as any;
    if (!this.c || !(b instanceof AudioBuffer)) return;
    const s = this.c.createBufferSource(),
      a = this.c.createGain();
    s.buffer = b;
    s.playbackRate.value = r;
    a.gain.value = g;
    s.connect(a).connect(this.out);
    s.start();
  },
  hiss(g = 0.3, t = 0.8) {
    const c = this.c;
    if (!c) return;
    const s = c.createBufferSource(),
      b = c.createBiquadFilter(),
      a = c.createGain(),
      n = c.currentTime;
    s.buffer = this.noise;
    b.type = 'highpass';
    b.frequency.value = 2400;
    a.gain.setValueAtTime(g, n);
    a.gain.exponentialRampToValueAtTime(0.001, n + t);
    s.connect(b).connect(a).connect(this.out);
    s.start(n, Math.random());
    s.stop(n + t);
  },
  rest() {
    this.set(this.hum, 0);
    this.set(this.spray, 0);
    if (this.c?.state === 'running') gate(this.c, this.out, false);
  },
};
