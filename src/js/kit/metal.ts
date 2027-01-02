/* ───────────── 艙壁的材質與燈光：固定種子亂數、漆與鋼的反照率、左上主燈、掉漆與顆粒的貼圖 ───────────── */

export const PI2 = Math.PI * 2,
  cl = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v),
  mix = (a: number, b: number, t: number) => a + (b - a) * t,
  ss = (a: number, b: number, x: number) => (x = cl((x - a) / (b - a))) * x * (3 - 2 * x),
  D = Math.PI / 180;
/* 固定種子亂數：同樣尺寸永遠畫出同一面牆 */
let sd = 1;
export const seed = (n: number) => {
    sd = n | 0;
  },
  R = (a = 1, b?: any) => {
    sd = (sd + 0x6d2b79f5) | 0;
    let t = Math.imul(sd ^ (sd >>> 15), 1 | sd);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    const r = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    return b === undefined ? r * a : a + (b - a) * r;
  };

/* 材質：反照率（線性）、鏡面強度、銳度 */
const lin = (h: string) => [1, 3, 5].map(i => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2),
  M = (h: string, s: number, g: number) => ({ c: lin(h), s, g });
export const PAINT = M('#3f484a', 0.05, 9),
  DEEP = M('#262c2e', 0.02, 6),
  STEEL = M('#6d7675', 0.34, 14),
  IRON = M('#444c4c', 0.2, 12),
  BONE = M('#c4c9c4', 0.05, 8),
  FIRE = M('#f04a12', 0.05, 9),
  ENAMEL = M('#2a5d57', 0.06, 9),
  KEYE = M('#27544e', 0.06, 9),
  BONE2 = M('#dbe1dd', 0.04, 8),
  KEY = M('#363d3f', 0.06, 9),
  RUB = M('#121516', 0.04, 10),
  HOSE = M('#23282a', 0.12, 8);
export const css = (c: any, a = 1) => `rgba(${c.map((v: any) => (cl(v) ** 0.4545 * 255 + 0.5) | 0)},${a})`;

/* 燈光環境。K：主燈方向；H：半角向量 */
export let E: any;
export const nrm = (v: any) => {
    const l = Math.hypot(...v);
    return v.map((x: number) => x / l);
  },
  K = nrm([-0.56, -0.66, 0.5]),
  H = nrm([K[0], K[1], K[2] + 1]),
  KA = Math.atan2(K[1], K[0]),
  KL = Math.hypot(K[0], K[1]),
  HL = Math.hypot(H[0], H[1]);
export const env = (w: any, h: number, o = {}) =>
  (E = { w, h, wx: 0, wy: 0, wr: 0, lt: [0.5, 0.7, 1], key: 1, amb: 1, sk: PAINT, ...o });
export const fall = (x: number, y: number) =>
  E.flat ? 1 : 0.36 + 1.2 * Math.exp(-(((x / E.w - 0.1) * 1.1) ** 2 + ((y / E.h) * 1.1) ** 2) * 1.7);
const glow = (x: number, y: number) => {
  if (!E.wr) return 0;
  const d = Math.max(0, Math.hypot(x - E.wx, y - E.wy) - E.wr) / (E.wr * 0.42);
  return 1 / (1 + d * d);
};
export const tone = (m: any, kd: number, hd: number, wd: number, x: any, y: any, nz = 1) => {
  const en = m == ENAMEL,
    f = (en && !E.flat ? 0.5 + fall(x, y) * 0.34 : fall(x, y)) * E.key,
    k = Math.max(0, kd) * 1.5 * f,
    s = m.s * Math.max(0, hd) ** (m.g * 4) * f * 1.5,
    a = (0.07 + 0.1 * nz) * E.amb,
    g = Math.max(0, wd) * glow(x, y) * (m == ENAMEL ? 2.1 : E.en ? 1.7 : 0.95);
  return m.c.map(
    (c: number, i: any) =>
      c * (a * (en ? 0.45 + E.lt[i] * 1.15 : [0.86, 1, 1.08][i]) + k * [1.06, 1, 0.9][i] + g * E.lt[i]) +
      s +
      m.s * g * g * 0.35 * E.lt[i],
  );
};
export const lit = (m: any, x: number, y: number, nx = 0, ny = 0) => {
  const nz = Math.sqrt(Math.max(0.04, 1 - nx * nx - ny * ny)),
    dx = E.wx - x,
    dy = E.wy - y,
    z = E.wr * 0.3 + 1,
    l = Math.hypot(dx, dy, z);
  return tone(
    m,
    nx * K[0] + ny * K[1] + nz * K[2],
    nx * H[0] + ny * H[1] + nz * H[2],
    E.wr ? (nx * dx + ny * dy + nz * z * 0.55) / l : 0,
    x,
    y,
    nz,
  );
};

/* 貼圖磚：每個像素比只算一次，之後全部用 pattern 平鋪 */
const T: Record<string, any> = {};
const tile = (n: number, f: any) => {
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d')!,
    d = g.createImageData(n, n);
  f(d.data);
  g.putImageData(d, 0, 0);
  return c;
};
const noise = (n: number, cells: number, amp: number, out: any) => {
  const g = new Float32Array(cells * cells).map(() => R()),
    ix = new Int32Array(n),
    fx = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const u = (i * cells) / n,
      f = u - (u | 0);
    ix[i] = u | 0;
    fx[i] = f * f * (3 - 2 * f);
  }
  for (let y = 0, p = 0; y < n; y++) {
    const a = ix[y] * cells,
      b = ((ix[y] + 1) % cells) * cells,
      t = fx[y];
    for (let x = 0; x < n; x++, p++) {
      const i = ix[x],
        j = (i + 1) % cells,
        s = fx[x],
        l = g[a + i] + (g[b + i] - g[a + i]) * t,
        r = g[a + j] + (g[b + j] - g[a + j]) * t;
      out[p] += (l + (r - l) * s) * amp;
    }
  }
  return out;
};
// 內容只看「一倍以下」還是「一倍以上」，所以只有兩套。快門葉片、武器庫、牆面共用同一套，戰鬥中才不會又花 0.1 秒重算
export const tiles = (dp: number) =>
  (T[Math.ceil(dp)] ||= (() => {
    seed(7);
    const n = 256 * Math.ceil(dp),
      f = (...o: any) => {
        const a = new Float32Array(n * n);
        for (const [c, k] of o) noise(n, c, k, a);
        return a;
      },
      w = n - 1;
    // 漆面顆粒：把細噪聲當高度，取左上方向的斜率
    const h = f([n >> 1, 0.5]);
    for (let i = 0; i < h.length; i++) h[i] += R(0.5);
    const grain = tile(n, (d: number[]) => {
      for (let y = 0, i = 0; y < n; y++)
        for (let x = 0; x < n; x++, i += 4) {
          const v = (h[((y + 1) & w) * n + ((x + 1) & w)] - h[y * n + x]) * 26;
          d[i] = d[i + 1] = d[i + 2] = v > 0 ? 235 : 0;
          d[i + 3] = Math.min(40, (v > 0 ? v * 0.55 : -v * 1.3) * (dp > 1 ? 1 : 0.62));
        }
    });
    // 大塊深淺：舊漆、手漬
    const q = f([3, 0.16], [9, 0.24], [27, 0.3], [71, 0.3]),
      cloud = tile(n, (d: any) => {
        for (let i = 0, p = 0; i < q.length; i++, p += 4) {
          const v = (q[i] - 0.5) * 2.2;
          d[p] = d[p + 1] = d[p + 2] = v > 0 ? 190 : 0;
          d[p + 3] = cl(Math.abs(v) * (v > 0 ? 9 : 34), 0, 34);
        }
      });
    // 掉漆：高於門檻露出金屬，邊緣是底漆，左上內緣有漆厚的影子
    const b = f([5, 0.36], [19, 0.22], [43, 0.24], [97, 0.2]),
      chip = (t: number, en?: any) =>
        tile(n, (d: number[]) => {
          for (let y = 0, i = 0, p = 0; y < n; y++)
            for (let x = 0; x < n; x++, i++, p += 4) {
              const v = b[i] - t;
              if (v < 0) continue;
              const e = (b[((y + 1) & w) * n + ((x + 1) & w)] - b[((y - 1) & w) * n + ((x - 1) & w)]) * 2.4,
                m = en ? ss(0.05, 0.1, v) : ss(0.01, 0.05, v),
                s = cl(1 - e, 0.55, 1.3) * (0.86 + h[i] * 0.2);
              d[p] = mix(en ? 150 : 26, 104, m) * s;
              d[p + 1] = mix(en ? 160 : 29, 111, m) * s;
              d[p + 2] = mix(en ? 140 : 30, 109, m) * s;
              d[p + 3] = ss(0, 0.014, v) * 215;
            }
        });
    // 髒汙：不規則暗斑，用在焦痕與角落
    const s = f([5, 0.4], [13, 0.3], [31, 0.2], [90, 0.1]),
      soot = tile(n, (d: number[]) => {
        for (let i = 0, p = 0; i < s.length; i++, p += 4) {
          d[p] = 9;
          d[p + 1] = 8;
          d[p + 2] = 7;
          d[p + 3] = ss(0.4, 0.66, s[i]) * 255;
        }
      });
    return {
      grain,
      cloud,
      soot,
      // 掉漆的三種門檻（c 一般、e 琺瑯）：由 wear() 用「字母＋數字」取用
      c1: chip(0.545),
      c2: chip(0.615),
      c3: chip(0.675),
      get e1() {
        return (this.a1 ||= chip(0.545, 1));
      },
      get e2() {
        return (this.a2 ||= chip(0.6, 1));
      },
      get e3() {
        return (this.a3 ||= chip(0.665, 1));
      },
    };
  })());
export const pat = (c: any, k: string, s = 1, ox = 0, oy = 0, sy = s) => {
  const p = c.createPattern(tiles(E.dp)[k], 'repeat'),
    d = 1 / E.dp;
  p.setTransform(new DOMMatrix([s * d, 0, 0, sy * d, ox, oy]));
  return p;
};
