/* ───────────── 選單的金屬件：按鈕、撥桿、滑桿、燈號、快門葉片 ───────────── */
import { env, FIRE, BONE2, KEYE, KEY, tiles, seed, css, lit, pat, R, DEEP, PAINT, STEEL, mix, IRON, KA } from './metal';
import { bevel, open, wear, path, box, disc, plate, face } from './plate';
import { ring, scratch, groove, line, louvre, rivets, along, bolt, stain } from './bits';

/* ───── 操作件。左緣咬一口圓弧，和艦上其他介面同一個形狀 ───── */
const flat = (w: number, h: number, dp: any) => env(w, h, { flat: 1, dp, amb: 1.15 });
/* 帶缺口的外形：k 是比例（h=54 時圓半徑 40） */
const bitten = (x: number, y: number, w: number, h: number, k: number, ch = 4 * k) => {
  const R0 = 40 * k,
    cx = x - 20 * k,
    cy = y + h / 2,
    dx = Math.sqrt(R0 * R0 - (h * h) / 4),
    a = Math.asin(h / 2 / R0),
    q = new Path2D();
  q.moveTo(cx + dx, y);
  q.lineTo(x + w - ch, y);
  q.lineTo(x + w, y + ch);
  q.lineTo(x + w, y + h - ch);
  q.lineTo(x + w - ch, y + h);
  q.lineTo(cx + dx, y + h);
  q.arc(cx, cy, R0, a, -a, true);
  q.closePath();
  return {
    q,
    cx,
    cy,
    R0,
    p: [
      [cx + dx - 3 * k, y],
      [x + w - ch, y],
      [x + w, y + ch],
      [x + w, y + h - ch],
      [x + w - ch, y + h],
      [cx + dx - 3 * k, y + h],
    ],
  };
};
const edges = (c: any, s: any, b: number, m: any, d = 1) => {
  c.save();
  c.clip(s.q);
  const n = s.p.length,
    z = [
      [s.cx, s.p[n - 1][1]],
      [s.cx, s.p[0][1]],
    ];
  bevel(c, [...s.p, ...z], b, m, 0.72 * d, d > 0 ? 0.5 : -0.8);
  ring(c, s.cx, s.cy, s.R0 - 0.5, s.R0 + b, m, -0.72 * d);
  c.restore();
};
export function button(cv: any, o: any) {
  const { w, h } = o;
  if (!(w > 4 && h > 4)) return o;
  const [c, dp] = open(cv, w, h, o.dp),
    m = o.tone == 'fire' ? FIRE : o.tone == 'white' ? BONE2 : o.paint == 'enamel' ? KEYE : KEY,
    down = o.state == 'down',
    k = h / 54,
    T = Math.max(2, 3 * k),
    y = down ? 2.2 * k + 0.6 : 0.6,
    H = h - T - 1.8;
  flat(w, h, dp);
  tiles(dp);
  seed(w * 7 + h * 3 + (m == FIRE ? 5 : 9));
  // 座孔與鍵身厚度
  const well = bitten(0, 0, w, h, k),
    f = bitten(1.4 * k, y, w - 3 * k, H, (k * H) / h),
    s = bitten(1.4 * k, y + (down ? 1 * k : T), w - 3 * k, H, (k * H) / h);
  c.fillStyle = 'rgba(2,3,4,.82)';
  c.fill(well.q);
  {
    const g = c.createLinearGradient(0, y + H - 2, 0, y + H + T);
    g.addColorStop(0, css(lit(m, 0, 0, 0.1, 0.75).map((v: number) => v * 0.7)));
    g.addColorStop(1, css(lit(m, 0, 0, 0.3, 0.9).map((v: number) => v * 0.3)));
    c.fillStyle = g;
    c.fill(s.q);
  }
  c.save();
  c.clip(f.q);
  {
    const g = c.createLinearGradient(0, y, 0, y + H);
    for (const [t, n] of [
      [0, -0.16],
      [0.3, -0.05],
      [0.75, 0.04],
      [1, 0.16],
    ])
      g.addColorStop(t, css(lit(m, 0, 0, -0.03, n).map((v: number) => v * (down ? 0.8 : 1))));
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  }
  // 斜斜的燈光、髒汙、顆粒
  {
    const g = c.createLinearGradient(0, 0, w, h * 1.6);
    g.addColorStop(0, 'rgba(255,255,255,.1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0)');
    g.addColorStop(0.7, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,.2)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  }
  c.strokeStyle = pat(c, 'soot', 0.8, 30, 10);
  c.globalAlpha = m == BONE2 ? 0.1 : 0.13;
  for (const v of [3, 6, 10, 15]) ((c.lineWidth = v * k), c.stroke(f.q));
  c.globalAlpha = 1;
  c.restore();
  if (m == FIRE && w > 200) {
    const d = new Path2D();
    for (let i = 0; i < 4; i++) {
      const x = w - (13 + i * 5) * k;
      d.moveTo(x, y + 9 * k);
      d.lineTo(x, y + H - 9 * k);
    }
    c.save();
    c.lineWidth = 1.8 * k;
    c.strokeStyle = 'rgba(40,8,0,.75)';
    c.stroke(d);
    c.translate(1.2 * k, 0);
    c.lineWidth = 0.8 * k;
    c.strokeStyle = 'rgba(255,190,150,.55)';
    c.stroke(d);
    c.restore();
  }
  wear(c, f.q, (m == KEY ? 0.6 : 0.95) * Math.max(0.8, k), (h % 7) + 3, m == KEYE ? 'e' : 'c');
  edges(c, f, 1.7 * k, m);
  c.save();
  c.clip(f.q);
  for (let i = 0; i < w / 70; i++)
    scratch(c, R(w * 0.1, w), y + (R() < 0.5 ? R(5) : H - R(5)), 16 * k, 4, m == BONE2 ? 0.0 : 0.22);
  if (down) {
    const g = c.createLinearGradient(0, y, 0, y + 9 * k);
    g.addColorStop(0, 'rgba(0,0,0,.45)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  }
  c.fillStyle = pat(c, 'grain');
  c.fillRect(0, 0, w, h);
  c.restore();
  return o;
}
/* 凹槽：清單列與縮圖的底座。bite:false 是直邊 */
export function slot(cv: any, o: any) {
  const { w, h } = o;
  if (!(w > 4 && h > 4)) return o;
  const [c, dp] = open(cv, w, h, o.dp),
    k = Math.min(1.2, h / 54);
  flat(w, h, dp);
  tiles(dp);
  seed(w + h);
  const s =
    (o.bite ?? w > h * 2)
      ? bitten(0.5, 0.5, w - 1, h - 1, h / 54, 4 * k)
      : {
          q: path(box(0.5, 0.5, w - 1, h - 1, 5 * k, 2, 5 * k, 2)),
          p: box(0.5, 0.5, w - 1, h - 1, 5 * k, 2, 5 * k, 2),
        };
  const g = c.createLinearGradient(0, 0, 0, h);
  for (const [t, v] of [
    [0, 0.35],
    [0.3, 0.62],
    [1, 0.95],
  ])
    g.addColorStop(t, css(lit(DEEP, 0, 0).map((q: number) => q * v)));
  c.fillStyle = g;
  c.fill(s.q);
  c.save();
  c.clip(s.q);
  for (const [x, y, a] of [
    [0, 1, 0.75],
    [1, 0, 0.5],
  ]) {
    const r = 13 * k,
      g = c.createLinearGradient(0, 0, x * r, y * r);
    for (let i = 0; i <= 5; i++) g.addColorStop(i / 5, `rgba(0,0,0,${a * (1 - i / 5) ** 1.8})`);
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  }
  c.restore();
  if ((s as any).R0) {
    edges(c, s, 1.5, PAINT, -1);
  } else bevel(c, s.p, 1.5, PAINT, -0.75, -0.7);
  c.save();
  c.clip(s.q);
  c.fillStyle = pat(c, 'grain');
  c.fillRect(0, 0, w, h);
  c.restore();
  return o;
}
/* 滑桿：握把與溝槽 */
export function fader(cv: any, o: any) {
  const { w, h } = o,
    [c, dp] = open(cv, w, h, o.dp);
  flat(w, h, dp);
  tiles(dp);
  seed(5);
  const W = w - 2.5,
    H = h - 3,
    p = box(0.8, 0.6, W, H, 2.4),
    q = path(p);
  c.fillStyle = 'rgba(0,0,0,.5)';
  c.save();
  c.translate(1.5, 2.2);
  c.fill(q);
  c.restore();
  c.fillStyle = '#050607';
  c.lineWidth = 1;
  c.strokeStyle = '#050607';
  c.stroke(q);
  const g = c.createLinearGradient(0.8, 0, 0.8 + W, 0);
  for (const [t, n] of [
    [0, -0.5],
    [0.2, -0.12],
    [0.34, 0.4],
    [0.5, 0.02],
    [0.66, -0.42],
    [0.8, 0.1],
    [1, 0.5],
  ])
    g.addColorStop(t, css(lit(STEEL, 0, 0, n, -0.05).map((v: number) => v * 0.9)));
  c.fillStyle = g;
  c.fill(q);
  for (let y = 5; y < H - 3; y += 2.6) {
    c.fillStyle = 'rgba(0,0,0,.4)';
    c.fillRect(2.4, y, W - 3.2, 0.9);
    c.fillStyle = 'rgba(255,255,255,.13)';
    c.fillRect(2.4, y + 0.9, W - 3.2, 0.6);
  }
  bevel(c, p, 1.3, STEEL, 0.75, 0.5);
  const x = 0.8 + W / 2;
  c.fillStyle = 'rgba(0,0,0,.7)';
  c.fillRect(x - 1.7, 2, 3.4, H - 2.8);
  c.fillStyle = css(lit(FIRE, 0, 0).map((v: number) => v * 1.2));
  c.fillRect(x - 1.1, 2.4, 2.2, H - 3.6);
  c.save();
  c.clip(q);
  c.fillStyle = pat(c, 'grain');
  c.fillRect(0, 0, w, h);
  c.restore();
  return o;
}
export function rail(cv: any, o: any) {
  const { w, h } = o;
  if (!(w > 20 && h > 4)) return o;
  const [c, dp] = open(cv, w, h, o.dp);
  flat(w, h, dp);
  tiles(dp);
  seed(6);
  const t = Math.min(7, h * 0.3),
    y = h / 2 - t / 2,
    r = t / 2,
    cap = (e: number) => {
      const q = new Path2D();
      q.arc(3 + r, h / 2, r + e, Math.PI / 2, Math.PI * 1.5);
      q.arc(w - 3 - r, h / 2, r + e, -Math.PI / 2, Math.PI / 2);
      q.closePath();
      return q;
    };
  {
    const d = new Path2D(),
      n = 20;
    for (let i = 0; i <= n; i++) {
      const x = mix(8, w - 8, i / n);
      d.moveTo(x, h / 2 + t * 0.5 + 4);
      d.lineTo(x, h / 2 + t * 0.5 + (i % 5 ? 6.5 : 9));
    }
    groove(c, d, 0, 0, 0.9);
  }
  {
    const g = c.createLinearGradient(0, y - 1.5, 0, y + t + 1.5);
    g.addColorStop(0, css(lit(PAINT, 0, 0, 0.1, 0.75).map((v: number) => v * 0.6)));
    g.addColorStop(0.5, css(lit(PAINT, 0, 0)));
    g.addColorStop(1, css(lit(STEEL, 0, 0, -0.1, -0.7)));
    c.fillStyle = g;
    c.fill(cap(1.4));
  }
  {
    const g = c.createLinearGradient(0, y, 0, y + t);
    g.addColorStop(0, '#020303');
    g.addColorStop(0.7, '#0a0d0e');
    g.addColorStop(1, '#1a2022');
    c.fillStyle = g;
    c.fill(cap(0));
  }
  return o;
}
/* 指示燈：畫布邊長 r*6，中央是燈 */
export function lamp(cv: any, o: any) {
  const r = o.r,
    S = r * 6,
    [c, dp] = open(cv, S, S, o.dp),
    x = S / 2;
  flat(S, S, dp);
  if (o.on) {
    const g = c.createRadialGradient(x, x, r * 0.8, x, x, S / 2);
    for (const [t, a] of [
      [0, 0.5],
      [0.2, 0.26],
      [0.5, 0.08],
      [1, 0],
    ])
      g.addColorStop(t, `rgba(255,86,24,${a})`);
    c.fillStyle = g;
    c.fillRect(0, 0, S, S);
  } else disc(c, x + r * 0.2, x + r * 0.35, r * 1.5, 'rgba(0,0,0,.3)');
  ring(c, x, x, r * 1.02, r * 1.42, STEEL, 0.6);
  ring(c, x, x, r * 0.92, r * 1.08, IRON, -0.8);
  disc(c, x, x, r * 0.96, '#050404');
  const g = c.createRadialGradient(x - r * 0.1, x - r * 0.15, 0, x, x, r * 0.92);
  for (const [t, v] of o.on
    ? [
        [0, '#fff0dc'],
        [0.28, '#ffb27a'],
        [0.6, '#ff5a1c'],
        [1, '#a82a04'],
      ]
    : [
        [0, '#3a1a10'],
        [0.6, '#22100b'],
        [1, '#0d0706'],
      ])
    g.addColorStop(t, v);
  disc(c, x, x, r * 0.9, g);
  c.strokeStyle = o.on ? 'rgba(255,236,214,.5)' : 'rgba(214,226,226,.4)';
  c.lineWidth = r * 0.14;
  c.beginPath();
  c.arc(x, x, r * 0.66, KA - 0.5, KA + 0.5);
  c.stroke();
  return { size: S };
}
/* 圓形旋鈕：base＝搖桿座（凹盤）、fire／dark／white＝按鈕帽 */
/* 防爆葉片：尖端在左上角、夾角 45° 的厚鋼板。斜邊是咬合的前緣，漆一條火控橘 */
export function blade(cv: any, o: any) {
  const L = o.len,
    H = L * Math.SQRT1_2,
    [c, dp] = open(cv, L, H, o.dp),
    s = Math.SQRT1_2;
  env(L, H, { dp, key: 1.15, amb: 1.1 });
  tiles(dp);
  seed(23);
  const P = (u: number, v: number) => [u * s + v * s, u * s - v * s],
    edge = (a: number, b: number, v0: number, v1: number) => [P(a, v0), P(b, v0), P(b, v1), P(a, v1)];
  const body = [
    [3, 1],
    [L, 1],
    [L, H],
    [H - 2.6, H],
  ];
  plate(c, body, { m: PAINT, drop: 0, b: 4, wear: 2.2 });
  c.save();
  c.clip(path(body));
  const st = L * 0.2;
  for (let i = 1; i < 5; i++) {
    const u = st * i * 1.02;
    groove(c, line(u * 1.02, 0, u * 0.72, u * 0.72), u, u * 0.4, 1.6);
  }
  plate(
    c,
    [
      [L * 0.24, L * 0.035],
      [L * 0.62, L * 0.035],
      [L * 0.56, L * 0.17],
      [L * 0.29, L * 0.17],
    ],
    { m: DEEP, drop: 7, b: 2.5, wear: 1.4 },
  );
  louvre(c, L * 0.31, L * 0.055, L * 0.09, 6, L * 0.016);
  c.fillStyle = face(c, edge(L * 0.03, L * 1.4, 9, 20), FIRE);
  c.fill(path(edge(L * 0.03, L * 1.4, 9, 20)));
  wear(c, path(edge(L * 0.03, L * 1.4, 9, 20)), 3.4, 2);
  groove(c, line(...P(0, 28), ...P(L * 1.4, 28)), L * 0.3, L * 0.3, 1.5);
  rivets(c, along(...(P(L * 0.09, 38) as [number, number]), ...(P(L * 1.3, 38) as [number, number]), 24), 2);
  rivets(c, along(L * 0.1, 13, L, 13, 24), 2);
  for (const [u, v] of [
    [0.2, 0.03],
    [0.45, 0.05],
    [0.75, 0.06],
    [1.02, 0.07],
  ])
    bolt(c, ...(P(L * u, L * v + 36) as [any, any, any]), 7 as any);
  for (let i = 0; i < 9; i++) scratch(c, L * R(0.1, 0.95), L * R(0.03, 0.6), L * 0.07, 8, 0.2);
  stain(c, L * 0.1, L * 0.05, L * 0.12, 0.3);
  stain(c, L * 0.6, L * 0.32, L * 0.16, 0.22);
  // 下緣被前一片壓住，留一道陰影；斜邊受光
  {
    const g = c.createLinearGradient(0, 0, 0, L * 0.09);
    g.addColorStop(0, 'rgba(0,0,0,.72)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, L, L * 0.09);
  }
  c.restore();
}
