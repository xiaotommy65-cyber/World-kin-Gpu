/* ───────────── 艙壁的板件：外框、受光的面、倒角、陰影、磨損 ───────────── */
import { PI2, E, css, lit, mix, cl, fall, pat, ENAMEL, DEEP } from './metal';

/* 畫布與路徑 */
export const open = (cv: any, w: number, h: number, dp = 1) => {
  dp = Math.min(2, dp || 1);
  cv.width = Math.round(w * dp);
  cv.height = Math.round(h * dp);
  const c = cv.getContext('2d');
  c.setTransform(dp, 0, 0, dp, 0, 0);
  c.clearRect(0, 0, w, h);
  return [c, dp];
};
export const path = (p: any) => {
  const q = new Path2D();
  p.forEach((v: number[], i: any) => (i ? q.lineTo(v[0], v[1]) : q.moveTo(v[0], v[1])));
  q.closePath();
  return q;
};
export const box = (x: number, y: number, w: number, h: number, a = 0, b = a, c = a, d = a) => {
  const o: any[] = [];
  o.push([x + a, y]);
  o.push([x + w - b, y]);
  if (b) o.push([x + w, y + b]);
  o.push([x + w, y + h - c]);
  if (c) o.push([x + w - c, y + h]);
  o.push([x + d, y + h]);
  if (d) o.push([x, y + h - d]);
  o.push([x, y + a]);
  if (!a) o.pop();
  return o;
};
export const circ = (x: number, y: number, r: number) => {
  const q = new Path2D();
  q.arc(x, y, r, 0, PI2);
  return q;
};
export const disc = (c: any, x: number, y: number, r: number, f: string) => {
  c.fillStyle = f;
  c.beginPath();
  c.arc(x, y, r, 0, PI2);
  c.fill();
};
const bounds = (p: any) => {
  let a = 1e9,
    b = 1e9,
    c = -1e9,
    d = -1e9;
  for (const [x, y] of p) {
    a = Math.min(a, x);
    b = Math.min(b, y);
    c = Math.max(c, x);
    d = Math.max(d, y);
  }
  return [a, b, c, d];
};
/* 平面：沿主燈方向的漸層，tilt 讓每塊板子略有不同 */
export const face = (c: any, p: any, m: any, tx = 0, ty = 0) => {
  const [a, b, x, y] = bounds(p),
    g = c.createLinearGradient(a, b, x, y),
    wr = E.wr;
  E.wr = 0;
  for (let i = 0; i <= 5; i++) {
    const t = i / 5;
    g.addColorStop(t, css(lit(m, mix(a, x, t), mix(b, y, t), tx, ty)));
  }
  E.wr = wr;
  return g;
};
/* 斜邊：每條邊依法線打光，沿邊長取樣。s>0 凸起，s<0 是凹洞的內壁 */
export const bevel = (c: any, p: any, w: number, m: any, s = 0.72, edge = 0.5) => {
  const n = p.length,
    N = p.map((a: number[], i: number) => {
      const b = p[(i + 1) % n],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
    }),
    q = p.map((a: number[], i: any) => {
      const u = N[(i + n - 1) % n],
        v = N[i],
        k = 1 + u[0] * v[0] + u[1] * v[1];
      return [a[0] - ((u[0] + v[0]) * w) / k, a[1] - ((u[1] + v[1]) * w) / k];
    });
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n,
      a = p[i],
      b = p[j],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 0.01) continue;
    const g = c.createLinearGradient(a[0], a[1], b[0], b[1]),
      z = c.createLinearGradient(a[0], a[1], b[0], b[1]),
      st = cl((l / 60) | 0, 1, 9);
    for (let k = 0; k <= st; k++) {
      const t = k / st,
        x = mix(a[0], b[0], t),
        y = mix(a[1], b[1], t),
        v = lit(m, x, y, N[i][0] * s, N[i][1] * s);
      g.addColorStop(t, css(v));
      z.addColorStop(
        t,
        css(
          v.map((q: number) => q * 1.7 + 0.004),
          0.9,
        ),
      );
    }
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(a[0], a[1]);
    c.lineTo(b[0], b[1]);
    c.lineTo(q[j][0], q[j][1]);
    c.lineTo(q[i][0], q[i][1]);
    c.fill();
    if (edge) {
      const e = edge < 0 ? p : q;
      c.strokeStyle = z;
      c.lineWidth = Math.abs(edge);
      c.beginPath();
      c.moveTo(e[i][0], e[i][1]);
      c.lineTo(e[j][0], e[j][1]);
      c.stroke();
    }
  }
  return q;
};
/* 投影：多層半透明描邊，不用模糊濾鏡 */
export const drop = (c: any, q: any, r: number, a = 0.5, dx = 0.45, dy = 0.6) => {
  c.save();
  c.lineJoin = 'round';
  const n = r > 7 ? 11 : 6;
  c.fillStyle = c.strokeStyle = `rgba(0,0,0,${1 - (1 - a) ** (1 / n)})`;
  c.translate(r * dx, r * dy);
  for (let i = 1; i <= n; i++) {
    c.lineWidth = r * 1.5 * (i / n) ** 1.4;
    c.stroke(q);
  }
  c.restore();
};
export const inner = (c: any, q: any, r: number, a = 0.6, dx = 0.5, dy = 0.7) => {
  c.save();
  c.clip(q);
  drop(c, q, r, a, dx, dy);
  c.restore();
};
/* 掉漆：越靠邊越密。直接拿掉漆磚當描邊顏色 */
/* 分頁名底下把漆面壓暗一點，讓字的對比過 7:1 */
export const calm = (c: any, x: number, y: number, a: number, b: number) => {
  c.save();
  c.translate(x, y);
  c.scale(a, b);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1.3);
  for (const [t, k] of [
    [0, 0.17],
    [0.72, 0.17],
    [1, 0],
  ])
    g.addColorStop(t, `rgba(3,14,14,${k})`);
  c.fillStyle = g;
  c.fillRect(-1.3, -1.3, 2.6, 2.6);
  c.restore();
};
/* 琺瑯漆：左上緣曬淡、積灰 */
const dust = (c: any, q: any, p: any) => {
  const [x, y, X, Y] = bounds(p),
    x0 = Math.max(0, x),
    y0 = Math.max(0, y);
  c.save();
  c.clip(q);
  for (const [u, v] of [
    [1, 0],
    [0, 1],
  ]) {
    const g = c.createLinearGradient(x0, y0, x0 + u * 34, y0 + v * 34);
    for (const [t, a] of [
      [0, 0.2],
      [0.2, 0.11],
      [0.5, 0.04],
      [1, 0],
    ])
      g.addColorStop(t, `rgba(176,206,190,${a * Math.min(1, fall(x0, y0))})`);
    c.fillStyle = g;
    c.fillRect(x, y, u ? x0 - x + 34 : X - x, v ? y0 - y + 34 : Y - y);
  }
  c.restore();
};
const shade = (c: any, q: any, p: any, r: number, a: number) => {
  const [x, y, X, Y] = bounds(p);
  c.save();
  c.clip(q);
  for (const [u, v, k] of [
    [1, 0, 0.8],
    [0, 1, 1],
  ]) {
    const g = c.createLinearGradient(x, y, x + u * r, y + v * r);
    for (let i = 0; i <= 6; i++) g.addColorStop(i / 6, `rgba(0,0,0,${a * k * (1 - i / 6) ** 1.7})`);
    c.fillStyle = g;
    c.fillRect(x, y, u ? r : X - x, v ? r : Y - y);
  }
  c.restore();
};
export const wear = (c: any, q: any, k = 1, o = 0, f = 'c') => {
  c.save();
  c.clip(q);
  c.lineJoin = 'miter';
  for (const [t, w] of [
    [f + 1, 1.5],
    [f + 2, 4],
    [f + 3, 9],
  ]) {
    c.strokeStyle = pat(c, t as string, 1, (o as number) * 37, (o as number) * 91);
    c.lineWidth = (w as any) * k;
    c.stroke(q);
  }
  c.restore();
};
export const plate = (c: any, p: any, o = {}) => {
  const q = path(p),
    m = (o as any).m || E.sk;
  if ((o as any).drop !== 0) drop(c, q, (o as any).drop || 9, (o as any).da || 0.6);
  c.fillStyle = '#050708';
  c.lineWidth = 1.6;
  c.strokeStyle = '#050708';
  c.stroke(q);
  c.fillStyle = face(c, p, m, (o as any).tx || 0, (o as any).ty || 0);
  c.fill(q);
  if ((o as any).b !== 0) bevel(c, p, (o as any).b || 2, m);
  if (m == ENAMEL) dust(c, q, p);
  if ((o as any).wear)
    wear(c, q, (o as any).wear * (m == ENAMEL ? 1.25 : 1), (o as any).o || 0, m == ENAMEL ? 'e' : 'c');
  return q;
};
export const tray = (c: any, p: any, o = {}) => {
  const w = (o as any).b || 2.5,
    m = (o as any).m || E.sk,
    i = bevel(c, p, w, (o as any).wm || m, -0.8, -0.9),
    q = path(i);
  c.fillStyle = face(c, i, (o as any).fm || DEEP);
  c.fill(q);
  shade(c, q, i, ((o as any).sh || 9) * 1.5, (o as any).a || 0.75);
  c.strokeStyle = 'rgba(0,0,0,.55)';
  c.lineWidth = 1;
  c.stroke(q);
  return q;
};
