/* ───────────── 星空 ─────────────
   看得見的恆星與飛行時掠過的星塵。 */
import * as THREE from './three';
import * as Sim from '../sim/index';
import { HOME, LV, cellStars, info, tint } from '../sim/index';
import { V3, prng, sstep } from './core';
import { camera, setStage } from './render';
import { quadGeo, viewU } from './space';
import { createDustMat, createStarsMat } from '../tsl/cosmos/sky';
import { oneStar } from './system';
import { G2W, rig } from './rig';
import { univ } from './universe';

/* 恆星場：每層一段實例緩衝；速度越快，小尺度層淡出（速度 LOD）；光行差與都卜勒在頂點著色器計算 */
export const stars = new (class {
  declare L: any;
  declare A: Float32Array;
  declare C: Float32Array;
  declare n: number;
  declare aA: any;
  declare aC: any;
  declare u: any;
  declare mesh: Mesh3;
  constructor() {
    let n = 1;
    this.L = LV.map((v, l) => {
      const cap = (v.flat ? 49 : 343) * v.m,
        o = {
          l,
          S: v.S,
          flat: v.flat,
          at: n,
          cap,
          key: '',
          c: [0, 0, 0],
          list: [] as any[],
          al: 0,
          cells: [] as any[],
        };
      n += cap;
      return o;
    });
    this.A = new Float32Array(n * 4);
    this.C = new Float32Array(n * 4);
    this.n = n;
    const g = quadGeo(n);
    this.aA = new THREE.InstancedBufferAttribute(this.A, 4).setUsage(THREE.DynamicDrawUsage);
    this.aC = new THREE.InstancedBufferAttribute(this.C, 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aA', this.aA);
    g.setAttribute('aC', this.aC);
    this.u = {
      ...viewU,
      uAn: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
      uG: { value: G2W },
      uMv: { value: new V3() },
    };
    this.mesh = new THREE.Mesh(g, createStarsMat(this.u));
    setStage(this.mesh, -2);
  }
  put(i: number, s: any, c: number[], l: number, k = tint(s.home ? 5750 : info(s).T)) {
    const q = i * 4;
    this.A[q] = s.x - c[0];
    this.A[q + 1] = s.y - c[1];
    this.A[q + 2] = s.z - c[2];
    this.A[q + 3] = s === univ.star || s.id === univ.star?.id ? 0 : LV[s.l].S ** 2 * (1.2 + 11 * s.w ** 6);
    this.C[q] = k[0];
    this.C[q + 1] = k[1];
    this.C[q + 2] = k[2];
    this.C[q + 3] = l;
  }
  // 一格的恆星與顏色。每層只記得眼前這 7×7×7 格：往前一格只要生成新露出來的 49 格，走遠了位子自然被蓋掉
  cell(o: any, x: number, y: number, z: number) {
    const w = (v: number) => ((v % 7) + 7) % 7,
      i = (w(x) * 7 + w(y)) * 7 + w(z);
    let e = o.cells[i];
    if (e?.x === x && e.y === y && e.z === z) return e;
    const s = cellStars(o.l, x, y, z, []);
    return (o.cells[i] = e = { x, y, z, s, k: s.map(s => tint(info(s).T)) });
  }
  fill(o: any, g: any) {
    const { S, flat, l } = o,
      I = [g.x, g.y, g.z].map(v => Math.floor(v / S));
    if (flat) I[1] = 0;
    o.key = I.join();
    o.c = [(I[0] + 0.5) * S, flat ? 0 : (I[1] + 0.5) * S, (I[2] + 0.5) * S];
    const out: any[] = (o.list = []);
    let i = 0;
    for (let x = -3; x < 4; x++)
      for (let y = flat ? 0 : -3; y < (flat ? 1 : 4); y++)
        for (let z = -3; z < 4; z++) {
          const e = this.cell(o, I[0] + x, flat ? 0 : I[1] + y, I[2] + z);
          for (let j = 0; j < e.s.length; j++) {
            this.put(o.at + i++, e.s[j], o.c, l, e.k[j]);
            out.push(e.s[j]);
          }
        }
    for (; i < o.cap; i++) this.A[(o.at + i) * 4 + 3] = 0;
    for (const a of [this.aA, this.aC]) {
      a.addUpdateRange(o.at * 4, o.cap * 4);
      a.needsUpdate = true;
    }
  }
  cells = cellStars;
  dirty() {
    for (const o of this.L) o.key = '';
  }
  update(g: any, v: any) {
    // g：鏡頭銀河座標；v：速度（光年／秒，銀河座標系）
    const sp = v.length() / 40;
    for (const a of [this.aA, this.aC]) a.clearUpdateRanges();
    let budget = 2;
    for (const o of this.L) {
      o.al = 1 - sstep(0.12, 0.55, sp / o.S);
      const k = [g.x, g.y, g.z].map(x => Math.floor(x / o.S));
      if (o.flat) k[1] = 0;
      if (o.al > 0 && k.join() !== o.key && (budget-- > 0 || o.key === '')) this.fill(o, g);
      this.u.uAn.value[o.l].set(o.c[0] - g.x, o.c[1] - g.y, o.c[2] - g.z, o.al);
    }
    const h = this.L[2];
    this.put(0, HOME, h.c, 2);
    this.aA.addUpdateRange(0, 4);
    this.aC.addUpdateRange(0, 4);
    this.aA.needsUpdate = this.aC.needsUpdate = true;
    this.u.uMv.value.copy(v).multiplyScalar((1 + rig.wf * 1.3) / 40);
  }
  wonders(g: any) {
    const b: Record<string, any> = {};
    for (const o of this.L)
      if (o.l < 6)
        for (const s of o.list) {
          const k = info(s).kind;
          if (!k) continue;
          const d = Math.hypot(s.x - g.x, s.y - g.y, s.z - g.z);
          if (s.id !== univ.star.id && (!b[k] || d < b[k].d)) b[k] = { s, d };
        }
    return Object.values(b).sort((x, y) => (x as any).d - (y as any).d);
  } // 每一種奇特恆星各找最近的一顆
  // 有名字的地標星系，由近到遠
  marks(g: any) {
    return Sim.LANDMARKS.map(m => oneStar(Sim.starById(m.star)))
      .filter(s => s.id !== univ.star.id)
      .map(s => ({ s, d: Math.hypot(s.x - g.x, s.y - g.y, s.z - g.z) }))
      .sort((a, b) => a.d - b.d);
  }
  // 往這個方向看，準心壓著哪一顆：天上畫出來的每顆都算，偏得越少、看起來越亮的優先。dir 是銀河座標的單位向量
  along(g: any, dir: any, wide: number) {
    const lim = Math.cos(wide);
    let best: any = null,
      top = 0;
    for (const o of this.L) {
      if (o.al < 0.5) continue;
      for (const s of o.list) {
        const x = s.x - g.x,
          y = s.y - g.y,
          z = s.z - g.z,
          q = x * x + y * y + z * z,
          c = (x * dir.x + y * dir.y + z * dir.z) / Math.sqrt(q);
        if (c < lim || q < 1e-4 || s.id === univ.star.id) continue;
        // 看得見的亮度（和 put 同一條公式），太暗的星點不搶
        const lit = (LV[s.l].S ** 2 * (1.2 + 11 * s.w ** 6)) / q,
          k = Math.sqrt(Math.min(lit, 4)) * ((c - lim) / (1 - lim));
        if (lit > 0.4 && k > top) {
          top = k;
          best = s;
        }
      }
    }
    return best && oneStar(best);
  }
  // 最近的 n 顆，由近到遠。掃一遍，只留目前最近的 n 顆；大多數恆星比一次距離就跳過
  near(g: any, n: number) {
    const a: any = [],
      t = (s: any) => {
        const x = s.x - g.x,
          y = s.y - g.y,
          z = s.z - g.z,
          q = x * x + y * y + z * z;
        if ((a.length === n && q >= a[n - 1].q) || s.id === univ.star.id) return;
        if (a.length === n) a.pop();
        let i = a.length;
        while (i && a[i - 1].q > q) i--;
        a.splice(i, 0, { s, q });
      };
    if (n > 0) {
      t(HOME);
      for (const o of this.L) if (o.l < 6 && o.al > 0.5) for (const s of o.list) t(s);
    }
    return a.map(({ s }: any) => ({ s: oneStar(s), d: Math.hypot(s.x - g.x, s.y - g.y, s.z - g.z) }));
  }
})();
// 太空塵用自己的亂數：共用的話，別處多抽一次，固定鏡位比對就會多出一道星塵
const speck = prng(360);
/* 無尺度太空塵：兩層單位方盒依速度的對數接力淡入淡出，任何速度都有掠過感 */
export const dust = new (class {
  declare o: V3[];
  declare u: any;
  declare mesh: Mesh3;
  constructor(n = 360) {
    const g = quadGeo(n * 2),
      a = new Float32Array(n * 8);
    for (let i = 0; i < n * 2; i++) a.set([speck(), speck(), speck(), i < n ? 0 : 1], i * 4);
    g.setAttribute('aA', new THREE.InstancedBufferAttribute(a, 4));
    this.o = [new V3(), new V3()];
    this.u = {
      ...viewU,
      uO: { value: [new V3(), new V3()] },
      uS: { value: [new V3(), new V3()] },
      uAl: { value: [0, 0] },
    };
    this.mesh = new THREE.Mesh(g, createDustMat(this.u));
    setStage(this.mesh, -1);
  }
  update(v: any, dt: number) {
    const sp = v.length(),
      s = Math.log(Math.max(sp, 1e-3)) / Math.log(8) + 0.35,
      i = Math.floor(s),
      f = s - i;
    // 貼著星球飛時已經有風的線條，太空塵會變成一根根長針，收掉
    const near = univ.focus ? 0.1 + 0.9 * sstep(0.4, 4, camera.position.length() - 1) : 1;
    for (let k = 0; k < 2; k++) {
      const box = 8 ** (i + k),
        slot = (((i + k) % 2) + 2) % 2,
        o = this.o[slot];
      if ((o as any).box !== box) {
        (o as any).box = box;
        o.set(speck(), speck(), speck());
      }
      o.addScaledVector(v, dt / box);
      o.set(o.x - Math.floor(o.x), o.y - Math.floor(o.y), o.z - Math.floor(o.z));
      this.u.uO.value[slot].copy(o);
      this.u.uS.value[slot].copy(v).multiplyScalar(1 / 40 / box);
      this.u.uAl.value[slot] = (k ? f : 1 - f) * sstep(0.02, 0.4, sp) * near;
    }
  }
})();
