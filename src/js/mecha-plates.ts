/* ───────────── 機甲的外型怎麼套在骨頭上 ─────────────
   零件造型在 armor.ts、armor-legs.ts、heads.ts；這裡決定每塊掛哪根骨頭、收窄拉長多少、現在裝哪一顆頭。骨頭編號見 mecha.ts。 */
import * as THREE from './three';
import { V3, lerp, sstep } from './core';
import { Plating, armor } from './armor';
import { legs } from './armor-legs';
import { HEADS } from './heads';
import { loft } from './facet';

/* 體型：armor.ts 的零件照原來的尺寸寫，裝上去之前再依骨頭收窄、拉長。座標是那根骨頭自己的，單位同艦體。
   改長度時，上面關節的位置（th→sh→an）要一起改 */
const narrow =
    (x: number, z: number, y = 1) =>
    (v: V3) =>
      v.set(v.x * x, v.y * y, v.z * z),
  pair = (i: number, f: (v: V3) => void) => ({ [i]: f, [i + 1]: f }),
  FIT: Record<number, (v: V3) => void> = {
    8: narrow(0.9, 0.9),
    25: narrow(0.84, 0.86),
    // 胸：越往腰越窄；領口壓低，脖子才露得出來
    9: v => {
      const k = sstep(0.004, 0.056, v.y);
      v.x *= lerp(0.76, 0.96, k);
      v.z *= lerp(0.84, 0.92, k);
      if (v.y > 0.078) v.y = 0.078 + (v.y - 0.078) * 0.82;
    },
    ...pair(11, narrow(0.86, 0.86)),
    ...pair(13, narrow(0.86, 0.86)),
    // 肩甲：整塊縮小壓低，下緣收尖、往後掠，外角微微上挑
    ...pair(26, v => {
      const k = sstep(0.016, -0.036, v.y),
        o = sstep(0.006, 0.03, Math.abs(v.x));
      v.x *= lerp(0.8, 0.68, k);
      v.z = v.z * lerp(0.8, 0.52, k) + k * 0.005;
      v.y = v.y * 0.84 - 0.002 + o * 0.0035 * (1 - k);
    }),
    ...pair(32, narrow(0.88, 0.9)),
    ...pair(34, v => {
      v.z = v.z * lerp(0.86, 0.68, sstep(-0.004, -0.044, v.y)) + sstep(0, -0.044, v.y) * 0.005;
      v.x *= 0.86;
      v.y *= 1.06;
    }),
    ...pair(36, narrow(0.88, 0.9)),
    // 大腿往膝蓋收，小腿的肚子往上提、往腳踝收細
    ...pair(15, v => {
      const k = sstep(-0.02, -0.074, v.y);
      v.x *= lerp(0.92, 0.82, k);
      v.z *= lerp(0.92, 0.84, k);
      v.y *= 1.054;
    }),
    ...pair(17, v => {
      const k = sstep(-0.022, -0.08, v.y);
      v.x *= lerp(0.86, 0.6, k);
      v.z *= lerp(0.9, 0.66, k);
      v.y *= 1.071;
    }),
    ...pair(30, narrow(0.82, 0.96)),
    ...pair(38, narrow(0.82, 1.1)),
  };
export const plates = new (class {
  // 完全被蓋住的面不用畫。胸、頭、肩甲自己不會彎，裡外都能剔；四肢彎起來會露出骨架，只剔外甲。from 之前的不動
  hides(M: number[], B: number[], from: number) {
    const still = [9, 10, 26, 27];
    return (i: number) => {
      const m = Math.round(M[i]);
      return i >= from && (still.includes(B[i]) ? m < 2 || m > 3 : B[i] !== 19 && (m < 2 || m === 6 || m === 10));
    };
  }
  // 小腿的噴口跟著修過的造型走
  fitJet(j: number[]) {
    const f = FIT[j[7]];
    if (!f || j[8] !== 1) return j;
    const v = new V3(j[0], j[1], j[2]);
    f(v);
    return [v.x, v.y, v.z, ...j.slice(3)];
  }
  // 現在裝哪一顆頭，代號在 heads.ts
  top = HEADS[0].id;
  pick(id: string) {
    if (id === this.top || !HEADS.some(h => h.id === id)) return false;
    this.top = id;
    return true;
  }
  head(add: any, on: any) {
    add.fit = null;
    const K = new Plating(add);
    on(10);
    HEADS.find(h => h.id === this.top)!.build(K);
    K.done();
  }
  // 胸、左臂的造型在 armor.ts。材質：0 白漆裝甲 1 青綠 2 窯火 3 噴口 5 骨架金屬 6 橘漆 7 目鏡 8 光刃 9 拋光金屬
  build(add: any, put: any) {
    const K = new Plating(add),
      on = (i: number) => {
        put(i);
        add.fit = FIT[i];
      };
    on(8);
    legs.pelvis(K);
    on(25);
    legs.waist(K);
    on(9);
    armor.chest(K);
    for (const s of [-1, 1]) {
      const k = s > 0 ? 1 : 0;
      for (const [i, part] of [
        [11, armor.upper],
        [26, armor.pauldron],
        [13, armor.fore],
        [28, armor.hand],
        [32, legs.front],
        [34, legs.flank],
        [36, legs.rear],
        [15, legs.thigh],
        [17, legs.shin],
        [30, legs.foot],
        [38, legs.toe],
        [40, armor.fingers],
        [42, armor.tips],
        [44, armor.thumb],
      ] as [number, (K: Plating, s: number) => void][]) {
        on(i + k);
        part(K, s);
      }
    }
    on(19);
    const cy = (a: number, b: number, h: number, n: number) => new THREE.CylinderGeometry(a, b, h, n);
    add(cy(0.0038, 0.0038, 0.03, 12), 9, 0, 0.004, 0);
    const L = (m: number, S: any) => add(loft(S), m, 0, 0, 0);
    L(6, [
      [-0.017, 0.0085, 0.006],
      [-0.011, 0.006, 0.005],
    ]);
    L(8, [
      [-0.019, 0.0052, 0.0024, 0.5],
      [-0.2, 0.0062, 0.0022, 0.5],
      [-0.262, 0.0006, 0.0006, 0.5],
    ]);
    K.done();
    this.head(add, put); // 一定排最後：換頭時只換這一段
  }
})();
