/* ───────────── 整面火控艙牆：艙門、立柱、舷窗、玻璃 ───────────── */
import { open, plate, box, tray, drop, circ, calm, disc, inner, path, face, bevel, wear } from './plate';
import {
  env,
  ENAMEL,
  PAINT,
  tiles,
  seed,
  PI2,
  E,
  BONE,
  DEEP,
  HOSE,
  STEEL,
  R,
  IRON,
  FIRE,
  RUB,
  mix,
  D,
  css,
  lit,
  pat,
  K,
  KA,
} from './metal';
import { rivets, along, screw, ring, around, pipe, line, clamp, louvre, bolt, patch, plug, groove } from './bits';

export function wall(cv: any, o: any) {
  const { w, h } = o;
  if (!(w > 4 && h > 4)) return { gaugeR: 0, gaugeW: 0, outerR: 0 };
  const [c, dp] = open(cv, w, h, o.dp),
    wx = o.wx || 0,
    wy = o.wy || 0,
    wr = o.horizon ? 0 : o.wr || 0,
    X = o.cols || [],
    en = o.paint == 'enamel',
    lt = (o.light || [0.5, 0.7, 1]).map((v: number) => (en ? v * 0.92 + 0.04 : v * 0.72 + 0.2) ** 1.7);
  env(w, h, { wx, wy, wr, lt, dp, en, sk: en ? ENAMEL : PAINT });
  tiles(dp);
  seed(41);
  const low = h < 480,
    u = wr / 240 > 1 ? 1 + (wr / 240 - 1) * 0.2 : (wr / 240) * (low ? 0.72 : 1),
    Rg = wr + 33.5 * u,
    Wg = 12 * u,
    Rf = wr + 55 * u,
    Rc = wr + 60 * u,
    c0 = X[0] || 0,
    c1 = X[1] || 0;
  c.save();
  if (wr) {
    const q = new Path2D();
    q.rect(0, 0, w, h);
    q.arc(wx, wy, o.solid ? wr - 1 : wr + 8 * u, 0, PI2);
    c.clip(q, 'evenodd');
  }
  c.fillStyle = '#050708';
  c.fillRect(0, 0, w, h);
  c.save();
  if (wr) {
    const q = new Path2D();
    q.rect(-50, -50, w + 100, h + 100);
    q.arc(wx, wy, Rc, 0, PI2);
    c.clip(q, 'evenodd');
  }
  if (X.length) {
    /* 左欄：上下兩塊蒙皮，中間是設備艙 */
    const x1 = c0 - 9,
      va = low ? h * 0.42 : Math.min(258, h * 0.36),
      vb = low ? h * 0.8 : h - 92,
      L = low ? 18 : 24;
    plate(c, box(-20, -20, x1 + 20, va + 18), { tx: -0.03, ty: -0.05, wear: 0.8, o: 1 });
    plate(c, box(-20, vb + 2, x1 + 20, h - vb + 30), { tx: 0.03, ty: 0.05, wear: 0.8, o: 2 });
    plate(c, box(-20, va, x1 + 20, vb - va), { tx: 0.02, ty: -0.02, wear: 0.8, o: 3 });
    bay(c, L, va + 22, x1 - L * 2 + 4, vb - va - 44, low);
    if (!low) {
      rivets(c, along(10, va - 9, x1 - 10, va - 9));
      rivets(c, along(10, vb + 10, x1 - 10, vb + 10));
      rivets(c, along(x1 - 8, 12, x1 - 8, va - 22));
      rivets(c, along(x1 - 8, vb + 23, x1 - 8, h - 6));
    }
    for (const Y of [va + 11, vb - 11]) for (const x of [13, x1 - 12]) screw(c, x, Y, low ? 2.6 : 3.4);
  }
  /* 中欄：外框凸起，內容區是一整片下凹的平靜漆面 */
  {
    const x0 = X.length ? c0 + 9 : -20,
      xe = c1 ? c1 - 14 : w + 20;
    plate(c, box(x0, -20, xe - x0, h + 40), { tx: -0.04, ty: -0.04, b: 2.2, wear: 0.9, o: 4 });
    const a = x0 + (X.length ? 7 : o.horizon ? 28 : 32),
      e = c1 ? xe - 8 : w - (o.horizon ? 8 : low ? 0 : 12),
      ty = o.horizon ? o.head || 104 : low ? 10 : 20,
      q = tray(c, box(a, ty, e - a, h - ty - (o.horizon ? o.foot || 10 : ty), 3, c1 ? 20 : 3, 3, 20), {
        b: low ? 4 : 6,
        sh: low ? 16 : 26,
        fm: PAINT,
        a: 0.8,
      });
    c.fillStyle = 'rgba(5,8,9,.42)';
    c.fill(q);
  }
  /* 右欄：舷窗板 */
  if (c1) {
    const l = c1 + 14,
      ys = wy + Rc * 0.72;
    plate(c, box(l, -20, w - l + 20, ys + 19), { tx: -0.02, ty: -0.05, b: 2.2, wear: 0.9, o: 5 });
    c.save();
    c.beginPath();
    c.rect(l + 2, -20, w, ys + 18);
    c.clip();
    const Rd = Rc + 24 * u;
    drop(c, circ(wx, wy, Rd), 9 * u, 0.55);
    ring(c, wx, wy, Rd - 2 * u, Rd, E.sk, 0.7);
    ring(c, wx, wy, Rc - 2, Rd - 2 * u, E.sk, 0);
    rivets(c, around(wx, wy, Rd - 6 * u, 120, 420, 11.5 * u), 1.3 * u);
    for (const [a, b] of [
      [157, 176],
      [180, 203],
    ])
      band(c, wx, wy, Rc + 8 * u, 5.5 * u, a, b, BONE);
    c.restore();
    plate(c, box(l, ys + 1, w - l + 20, h - ys + 20), { tx: 0.03, ty: 0.04, b: 2.2, wear: 0.9, o: 6 });
    corner(c, l, ys, w, h, u);
  }
  if (en)
    o.horizon ? calm(c, w * 0.45, 82, w * 0.62, 64) : calm(c, c0 * 0.52, low ? 92 : 128, c0 * 0.6, low ? 118 : 138);
  if (X.length) post(c, c0, h, 0);
  if (c1) post(c, c1, h, 1);
  c.restore();
  if (wr) {
    if (en) spill(c, wx, wy, wr, u, 1);
    port(c, wx, wy, wr, u, Rg, Wg, Rf, Rc);
  }
  c.restore();
  if (o.horizon) lip(c, w, h);
  finish(c, w, h);
  if (wr && !en) spill(c, wx, wy, wr, u);
  if (wr) glass(c, wx, wy, wr, u);
  return { gaugeR: Rg, gaugeW: Wg, outerR: Rc };
}

/* 設備艙：開口裡看得到帶減重孔的隔框、管線與線束；下半是百葉 */
function bay(c: any, x: number, y: number, w: number, h: number, low: boolean) {
  if (h < 40) return;
  const v = low ? 0 : Math.min(142, h * 0.4),
    m = h > 470 ? Math.min(170, h * 0.26) : 0,
    H = h - v - (v ? 18 : 0) - (m ? m + 18 : 0),
    K0 = E.key;
  if (m) hatch(c, x, y + H + 18, w, m);
  let q = tray(c, box(x, y, w, H, 12, 3, 12, 3), { b: 3.5, sh: 20, a: 0.9, fm: DEEP });
  const S = E.sk;
  E.sk = PAINT;
  c.save();
  c.clip(q);
  E.key = 0.62;
  E.amb = 0.55;
  // 隔框與減重孔
  const f = box(x - 6, y - 9, w * 0.36, H + 18);
  plate(c, f, { m: PAINT, b: 1.6, drop: 9 });
  const r = w * 0.105,
    k = Math.max(1, Math.round(H / (r * 3.1)));
  for (let i = 0; i < k; i++) {
    const X = x + w * 0.165,
      Y = y + (H * (i + 0.5)) / k;
    ring(c, X, Y, r, r + 3, PAINT, -0.75);
    disc(c, X, Y, r + 0.3, '#030405');
    c.save();
    c.clip(circ(X, Y, r));
    pipe(c, line(X - r * 1.5, Y + r * 1.2, X + r * 1.5, Y - r * 0.4), r * 0.24, HOSE, X, Y);
    inner(c, circ(X, Y, r), r * 1.1, 0.85);
    c.restore();
  }
  rivets(c, along(x + w * 0.325, y + 6, x + w * 0.325, y + H - 4, 10), 1.1);
  // 管線
  const T = (k: number, r: number, m: any, rb?: any) =>
    pipe(c, line(x + w * k, y - 9, x + w * k, y + H + 9), r, m, x + w * k, y + H * 0.4, rb);
  T(0.44, 6.2, HOSE, [1.9, 1.5]);
  T(0.55, 4, STEEL);
  T(0.625, 4, STEEL);
  // 線束：各走各的，再用束帶綁起來
  for (let i = 0; i < 6; i++) {
    const X = x + w * 0.79 + (i - 2.5) * 4.1,
      d = new Path2D();
    d.moveTo(X, y - 9);
    let Y = y - 9;
    while (Y < y + H + 9) {
      d.bezierCurveTo(X + R(-2.5, 2.5), Y + 14, X + R(-2.5, 2.5), Y + 28, X + R(-1, 1), (Y += 42));
    }
    pipe(c, d, 1.9, [HOSE, IRON, HOSE, FIRE, RUB, IRON][i], X, y + H * 0.4);
  }
  for (let Y = y + 18; Y < y + H; Y += 37) {
    const p = box(x + w * 0.79 - 13.5, Y, 27, 4, 1.5);
    drop(c, path(p), 4, 0.6);
    c.fillStyle = face(c, p, RUB);
    c.fill(path(p));
    bevel(c, p, 1, HOSE);
  }
  E.key = 0.8;
  for (let Y = y + H * 0.36; Y < y + H - 10; Y += Math.max(84, H * 0.45)) clamp(c, x + w * 0.54, Y, w * 0.31, 14);
  c.restore();
  E.key = K0;
  E.amb = 1;
  E.sk = S;
  inner(c, q, 18, 0.75);
  if (v) {
    const Y = y + h - v;
    q = tray(c, box(x, Y, w, v, 3, 3, 3, 12), { b: 2.5, sh: 10, a: 0.8 });
    c.save();
    c.clip(q);
    louvre(c, x - 2, Y + 4, w + 4, Math.ceil(v / 11.5), 11.5);
    const p = box(x + w * 0.62, Y, 9, v);
    plate(c, p, { m: BONE, b: 1.6, drop: 7, wear: 1.6 });
    inner(c, q, 13, 0.8);
    c.restore();
  }
}
/* 檢修蓋：四角快拆扣，中間是凹進去的拉手 */
function hatch(c: any, x: number, y: number, w: number, h: number) {
  c.fillStyle = '#050708';
  c.fill(path(box(x - 1.5, y - 1.5, w + 3, h + 3, 11, 4, 11, 4)));
  plate(c, box(x + 1, y + 1, w - 2, h - 2, 10, 3, 10, 3), { tx: -0.05, ty: -0.06, b: 2.4, drop: 4, wear: 1, o: 11 });
  for (const [a, b] of [
    [0.1, 0.13],
    [0.9, 0.13],
    [0.1, 0.87],
    [0.9, 0.87],
  ]) {
    const X = mix(x + 4, x + w - 4, a),
      Y = mix(y + 4, y + h - 4, b);
    ring(c, X, Y, 6, 8, E.sk, -0.7);
    bolt(c, X, Y, 5, IRON);
  }
  const W = w * 0.5,
    H = Math.min(40, h * 0.3),
    X = x + (w - W) / 2,
    Y = y + (h - H) / 2,
    q = tray(c, box(X, Y, W, H, 7), { b: 3, sh: 12, a: 0.9 });
  c.save();
  c.clip(q);
  const d = line(X - 4, Y + H * 0.5, X + W + 4, Y + H * 0.5);
  pipe(c, d, H * 0.15, FIRE, X + W / 2, Y);
  c.restore();
  patch(c, box(X, y + h - 24, W, 6), BONE, { o: 4, wear: 1.1 });
}
/* 沿圓弧的漆帶 */
const band = (c: any, x: number, y: number, r: number, t: number, a: number, b: number, m: any) => {
  const q = new Path2D();
  q.arc(x, y, r + t / 2, a * D, b * D);
  q.arc(x, y, r - t / 2, b * D, a * D, true);
  q.closePath();
  c.fillStyle = css(lit(m, x + Math.cos(((a + b) / 2) * D) * r, y + Math.sin(((a + b) / 2) * D) * r), 0.8);
  c.fill(q);
  c.save();
  c.clip(q);
  c.fillStyle = pat(c, 'soot', 0.8);
  c.globalAlpha = 0.5;
  c.fill(q);
  c.globalAlpha = 1;
  c.restore();
  for (const k of ['c2', 'c3']) {
    c.fillStyle = pat(c, k, 1, 9, 21);
    c.fill(q);
  }
};
/* 舷窗板四角 */
function corner(c: any, l: number, ys: number, w: number, h: number, u: number) {
  for (const [a, b] of [
    [w - 15, h - 14],
    [l + 13, ys + 15],
  ])
    screw(c, a, b, 3.4);
  rivets(c, along(l + 9, 10, l + 9, ys - 8));
  rivets(c, along(l + 12, h - 9, w - 28, h - 9));
  {
    const x = l + 36 * u,
      y = ys + 42 * u,
      d = new Path2D();
    d.moveTo(x, y);
    d.bezierCurveTo(x - 6 * u, y + 26 * u, l + 2, y + 18 * u, l - 9, y + 66 * u);
    plug(c, x, y, 15 * u);
    pipe(c, d, 5 * u, HOSE, x, y, [2, 1.6]);
    disc(c, x, y, 7 * u, css(lit(IRON, x, y, 0.1, 0.1)));
    ring(c, x, y, 5 * u, 7.4 * u, STEEL, 0.7);
  }
}
function post(c: any, x: number, h: number, k: number) {
  const S = E.sk;
  E.sk = PAINT;
  if (k) {
    const p = box(x - 14, -20, 28, h + 40);
    c.fillStyle = '#050708';
    c.fill(path(p));
    pipe(c, line(x - 6, -5, x - 6, h + 5), 3.6, STEEL, x, h * 0.4);
    pipe(c, line(x + 4.5, -5, x + 4.5, h + 5), 4.6, HOSE, x, h * 0.4, [1.8, 1.5]);
    inner(c, path(p), 16, 0.85);
    for (let y = 70; y < h; y += 170) clamp(c, x, y, 26, 13);
  } else {
    const p = box(x - 9, -20, 18, h + 40);
    c.fillStyle = '#050708';
    c.fill(path(p));
    plate(c, box(x - 6, -20, 12, h + 40), { m: IRON, b: 2.5, drop: 5, wear: 0.7, o: 7 });
    c.fillStyle = '#040606';
    c.fillRect(x - 1.2, 0, 2.4, h);
    for (let y = 44; y < h; y += 118) screw(c, x, y, 2.6);
  }
  E.sk = S;
}
/* 舷窗框：由外而內 */
function port(c: any, x: number, y: number, r: number, u: number, Rg: any, Wg: number, Rf: number, Rc: number) {
  const at = (a: number, q: number) => [x + Math.cos(a * D) * q, y + Math.sin(a * D) * q];
  // 窗框投在牆上的影子（右下）與接縫
  c.save();
  const q = new Path2D();
  q.rect(0, 0, E.w, E.h);
  q.arc(x, y, Rc, 0, PI2);
  c.clip(q, 'evenodd');
  drop(c, circ(x, y, Rf), 20 * u, 0.62);
  c.restore();
  disc(c, x, y, Rc + 0.5, '#030405');
  ring(c, x, y, Rc - 0.3, Rc + 1.6 * u, E.sk, -0.75);
  // 外法蘭：上漆，刻度刻在內緣（50 格，每 5 格一長）
  ring(c, x, y, Rf - 2.5 * u, Rf, IRON, 0.75);
  ring(c, x, y, r + 40 * u, Rf - 2.4 * u, PAINT, 0, 1.05);
  wear(c, circ(x, y, Rf), 0.8 * u, 8);
  ring(c, x, y, r + 39.4 * u, r + 41 * u, STEEL, -0.7);
  {
    const d = new Path2D();
    for (let i = 0; i < 50; i++) {
      const a = i * 7.2 - 90,
        [X, Y] = at(a, r + 42 * u),
        [U, V] = at(a, r + (i % 5 ? 45 : 48.5) * u);
      d.moveTo(X, Y);
      d.lineTo(U, V);
    }
    groove(c, d, x - r * 0.7, y - r * 0.7, 1.1 * u);
  }
  for (let i = 0; i < 20; i++) {
    const [X, Y] = at(i * 18 + 9 - 90, r + 48 * u);
    bolt(c, X, Y, 2.9 * u);
  }
  // 溝槽：遊戲在這裡畫完整度
  disc(c, x, y, r + 39.6 * u, '#040607');
  {
    const g = c.createLinearGradient(x + K[0] * r, y + K[1] * r, x - K[0] * r, y - K[1] * r);
    g.addColorStop(0, '#040506');
    g.addColorStop(1, '#101517');
    c.strokeStyle = g;
    c.lineWidth = Wg;
    c.beginPath();
    c.arc(x, y, Rg, 0, PI2);
    c.stroke();
  }
  // 主環：剖面是微微隆起的弧，再疊上車削反光
  ring(c, x, y, r + 25.2 * u, r + 27.6 * u, STEEL, 0.8);
  for (let i = 0; i < 9; i++) {
    const a = r + (11.5 + i * 1.55) * u;
    ring(c, x, y, a, a + 1.6 * u, IRON, mix(-0.42, 0.5, i / 8), 1.15);
  }
  sheen(c, x, y, r + 11.5 * u, r + 25.2 * u);
  {
    const d = new Path2D();
    for (const q of [15.2, 21.6]) {
      d.moveTo(x + r + q * u, y);
      d.arc(x, y, r + q * u, 0, PI2);
    }
    groove(c, d, x - r * 0.7, y - r * 0.7, 1 * u);
  }
  for (let i = 0; i < 8; i++) {
    const a = (i * 45 + 22.5) * D;
    c.save();
    c.translate(x + Math.cos(a) * (r + 18.4 * u), y + Math.sin(a) * (r + 18.4 * u));
    c.rotate(a + Math.PI / 2);
    c.fillStyle = '#040506';
    c.strokeStyle = css(lit(STEEL, x + Math.cos(a) * r, y + Math.sin(a) * r, -0.4, -0.4), 0.6);
    c.lineWidth = 0.8 * u;
    c.beginPath();
    c.arc(-4 * u, 0, 1.9 * u, Math.PI / 2, Math.PI * 1.5);
    c.arc(4 * u, 0, 1.9 * u, -Math.PI / 2, Math.PI / 2);
    c.closePath();
    c.stroke();
    c.fill();
    c.restore();
  }
  // 內壁：越往玻璃越深
  for (let i = 0; i < 8; i++) {
    const a = r + (3 + i * 1.08) * u;
    ring(
      c,
      x,
      y,
      a,
      a + 1.2 * u,
      i == 4 ? RUB : IRON,
      [-0.9, -0.88, -0.86, -0.4, -0.2, -0.86, -0.8, -0.7][i],
      [0.12, 0.2, 0.34, 0.7, 0.3, 0.5, 0.8, 1.1][i],
    );
  }
  ring(c, x, y, r + 11.2 * u, r + 12 * u, STEEL, -0.3, 1.3);
  ring(c, x, y, r - 0.4, r + 3.1 * u, RUB, -0.2, 0.5);
  ring(c, x, y, r + 1.3 * u, r + 1.9 * u, RUB, -0.5, 1.6);
  // 壓爪
  for (const a of [148, 212, 328, 32])
    lug(c, x + Math.cos(a * D) * (Rf - 1 * u), y + Math.sin(a * D) * (Rf - 1 * u), a * D, u, a == 212 ? FIRE : IRON);
  c.restore();
}
/* 環向拉絲的反光：迎光與背光各一道亮瓣，加上同心細紋 */
const sheen = (c: any, x: any, y: any, r0: any, r1: number, k = 1) => {
  c.lineWidth = r1 - r0;
  if (c.createConicGradient) {
    const g = c.createConicGradient(KA, x, y),
      n = 60;
    for (let i = 0; i <= n; i++) {
      const q = Math.cos((i / n) * PI2),
        l =
          (q > 0 ? 0.66 : 0.34) * Math.abs(q) ** 22 +
          0.2 * Math.abs(Math.cos((i / n) * PI2 * 1.5 + 0.9)) ** 18 +
          (i % n ? R(-0.03, 0.03) : 0) -
          0.05;
      g.addColorStop(i / n, l > 0 ? `rgba(236,240,232,${l * k})` : `rgba(0,0,0,${-l * 2 * k})`);
    }
    c.strokeStyle = g;
    c.beginPath();
    c.arc(x, y, (r0 + r1) / 2, 0, PI2);
    c.stroke();
  }
  for (let i = 0; i < (r1 - r0) * 3; i++) {
    const a = R(PI2);
    c.strokeStyle = R() < 0.45 ? `rgba(255,255,255,${R(0.02, 0.08)})` : `rgba(0,0,0,${R(0.06, 0.22)})`;
    c.lineWidth = R(0.3, 0.8);
    c.beginPath();
    c.arc(x, y, R(r0, r1), a, a + R(1, 5));
    c.stroke();
  }
};
/* 壓爪：橫跨窗框與牆板的小金屬塊 */
const lug = (c: any, x: number, y: number, a: number, u: number, m: any) => {
  const f = (X: number, Y: number) => [
    x + (X * Math.cos(a) - Y * Math.sin(a)) * u,
    y + (X * Math.sin(a) + Y * Math.cos(a)) * u,
  ];
  plate(c, [f(-11, -13), f(10, -13), f(17, -7), f(17, 7), f(10, 13), f(-11, 13)], {
    m,
    b: 2.2 * u,
    drop: 9 * u,
    wear: m == FIRE ? 1.5 : 0.7,
    o: 9,
  });
  for (const Y of [-7, 7]) {
    const [X, V] = f(1, Y);
    bolt(c, X, V, 3.2 * u);
  }
};
/* 手機直立：上緣是帶弧度的窗框下唇 */
function lip(c: any, w: number, h: any) {
  const s = 20,
    r = ((w * w) / 4 + s * s) / 2 / s,
    x = w / 2,
    y = r + 4;
  c.save();
  c.globalCompositeOperation = 'destination-out';
  const q = new Path2D();
  q.rect(0, 0, w, 60);
  q.arc(x, y, r, 0, PI2);
  c.beginPath();
  c.rect(0, 0, w, 60);
  c.clip();
  c.fill(q, 'evenodd');
  c.restore();
  c.save();
  c.beginPath();
  c.rect(0, 0, w, h);
  c.clip();
  E.wr = 0;
  ring(c, x, y, r - 3, r, RUB, 0.6);
  ring(c, x, y, r - 9, r - 3, STEEL, 0.7);
  ring(c, x, y, r - 20, r - 9, IRON, 0);
  ring(c, x, y, r - 22, r - 20, STEEL, -0.7);
  c.restore();
}
/* 星球光從窗口灑到周圍的牆上 */
function spill(c: any, wx: number, wy: number, wr: number, u: number, en?: any) {
  c.save();
  c.globalCompositeOperation = 'lighter';
  if (!en) {
    const q = new Path2D();
    q.rect(0, 0, E.w, E.h);
    q.arc(wx, wy, wr + 57 * u, 0, PI2);
    c.clip(q, 'evenodd');
  }
  const k = en ? (E.h < 480 ? 0.95 : 1.75) : 1,
    R0 = wr + 50 * u,
    R1 = wr * (en ? 2.4 : 2.05),
    g = c.createRadialGradient(wx, wy, R0, wx, wy, R1);
  for (const [t, a] of [
    [0, 0.2],
    [0.12, 0.13],
    [0.3, 0.065],
    [0.6, 0.02],
    [1, 0],
  ])
    g.addColorStop(t, css(E.lt, a * k));
  c.fillStyle = g;
  c.fillRect(wx - R1, wy - R1, R1 * 2, R1 * 2);
  c.restore();
}
/* 整面一次處理：燈帶、深淺、顆粒 */
function finish(c: any, w: number, h: number) {
  c.save();
  c.globalCompositeOperation = 'source-atop';
  {
    const g = c.createLinearGradient(0, 0, w * 0.62, h * 1.1);
    for (const [t, a] of [
      [0, 0.12],
      [0.1, 0],
      [0.3, 0],
      [0.38, 0.26],
      [0.47, 0.3],
      [0.53, 0.06],
      [0.66, 0.04],
      [0.74, 0.3],
      [1, 0.45],
    ])
      g.addColorStop(t, `rgba(2,4,5,${a})`);
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  }
  c.fillStyle = pat(c, 'cloud', 2.3);
  c.fillRect(0, 0, w, h);
  c.fillStyle = pat(c, 'grain');
  c.fillRect(0, 0, w, h);
  c.restore();
}
/* 玻璃：邊緣的影子、玻璃厚度的亮線、兩道很淡的反光 */
function glass(c: any, x: number, y: number, r: number, u: number) {
  c.save();
  c.clip(circ(x, y, r));
  c.clearRect(x - r - 2, y - r - 2, r * 2 + 4, r * 2 + 4);
  let g = c.createRadialGradient(x + r * 0.015, y + r * 0.02, r * 0.82, x, y, r);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(0.6, 'rgba(0,0,0,.12)');
  g.addColorStop(0.9, 'rgba(0,0,0,.42)');
  g.addColorStop(1, 'rgba(0,0,0,.7)');
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
  for (const [q, a, b, l, al] of [
    [0.86, 196, 250, 9, 0.05],
    [0.86, 200, 246, 4, 0.07],
    [0.8, 204, 238, 2.4, 0.07],
  ]) {
    g = c.createLinearGradient(
      x + Math.cos(a * D) * r * q,
      y + Math.sin(a * D) * r * q,
      x + Math.cos(b * D) * r * q,
      y + Math.sin(b * D) * r * q,
    );
    g.addColorStop(0, 'rgba(226,238,240,0)');
    g.addColorStop(0.35, `rgba(226,238,240,${al})`);
    g.addColorStop(0.7, `rgba(226,238,240,${al * 0.7})`);
    g.addColorStop(1, 'rgba(226,238,240,0)');
    c.strokeStyle = g;
    c.lineWidth = l * u;
    c.beginPath();
    c.arc(x, y, r * q, a * D, b * D);
    c.stroke();
  }
  c.strokeStyle = css(
    E.lt.map((v: number) => v * 0.6 + 0.3),
    0.3,
  );
  c.lineWidth = 1.1 * u;
  c.beginPath();
  c.arc(x, y, r - 3.5 * u, 0.1, 1.9);
  c.stroke();
  c.restore();
}
