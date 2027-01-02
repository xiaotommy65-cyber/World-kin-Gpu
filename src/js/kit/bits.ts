/* ───────────── 艙壁的小零件：圓環、螺絲、管線、百葉、鉚釘、刮痕、補丁 ───────────── */
import { K, KL, E, css, tone, HL, H, PI2, KA, R, fall, STEEL, lit, IRON, mix, PAINT, D, RUB, pat } from './metal';
import { disc, plate, box, path, face, wear } from './plate';

/* 圓環：直線漸層剛好等於圓錐面的受光。s>0 朝外傾，s<0 朝內傾，0 是平面 */
export const ring = (c: any, x: number, y: number, r0: number, r1: number, m: any, s = 0, k = 1) => {
  const r = (r0 + r1) / 2,
    ux = K[0] / KL,
    uy = K[1] / KL,
    nz = Math.sqrt(1 - s * s),
    g = c.createLinearGradient(x - ux * r, y - uy * r, x + ux * r, y + uy * r);
  for (let i = 0; i <= 12; i++) {
    const t = i / 6 - 1,
      wd = E.wr ? (-s * 0.94 + nz * 0.2) * (0.62 + 0.38 * t) : 0;
    g.addColorStop(
      i / 12,
      css(
        tone(m, s * t * KL + nz * K[2], s * t * HL + nz * H[2], wd, x + ux * r * t, y + uy * r * t, nz).map(
          (v: number) => v * k,
        ),
      ),
    );
  }
  c.strokeStyle = g;
  c.lineWidth = r1 - r0 + 0.4;
  c.beginPath();
  c.arc(x, y, r, 0, PI2);
  c.stroke();
};
/* 車削金屬的扇形反光 */
const turned = (c: any, x: number, y: number, r0: any, r1: number, m: any, k = 1) => {
  if (!c.createConicGradient) return ring(c, x, y, r0, r1, m);
  const g = c.createConicGradient(KA, x, y),
    r = (r0 + r1) / 2,
    n = 48,
    b: any[] = [];
  for (let i = 0; i < n; i++) b.push(R(-0.5, 0.5));
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * PI2,
      l = Math.abs(Math.cos(a)) ** 9 * (Math.cos(a) > 0 ? 1 : 0.55) + 0.35 * Math.abs(Math.cos(a * 1.5 + 0.6)) ** 14,
      px = x + Math.cos(a + KA) * r,
      py = y + Math.sin(a + KA) * r,
      v = tone(m, K[2] * (0.75 + l * 1.1 + b[i % n] * 0.12), 0.9, 0.2, px, py).map(
        (v: number) => v * k + m.s * l * 0.3 * fall(px, py),
      );
    g.addColorStop(i / n, css(v));
  }
  c.strokeStyle = g;
  c.lineWidth = r1 - r0 + 0.4;
  c.beginPath();
  c.arc(x, y, r, 0, PI2);
  c.stroke();
  for (let i = 0; i < (r1 - r0) * 2.2; i++) {
    const a = R(PI2);
    c.strokeStyle = R() < 0.5 ? `rgba(255,255,255,${R(0.02, 0.07)})` : `rgba(0,0,0,${R(0.05, 0.16)})`;
    c.lineWidth = R(0.3, 0.8);
    c.beginPath();
    c.arc(x, y, R(r0, r1), a, a + R(1, 5));
    c.stroke();
  }
};

/* 沉頭螺絲與圓柱頭螺栓 */
export const screw = (c: any, x: number, y: number, r = 4, m = STEEL) => {
  const a = R(PI2);
  disc(c, x + r * 0.2, y + r * 0.3, r * 1.5, 'rgba(0,0,0,.35)');
  ring(c, x, y, r * 1.02, r * 1.42, E.sk, -0.8);
  const g = c.createLinearGradient(x - r * 0.7, y - r * 0.8, x + r * 0.7, y + r * 0.8);
  g.addColorStop(0, css(lit(m, x, y, -0.3, -0.35)));
  g.addColorStop(0.5, css(lit(m, x, y, 0.05, 0.05).map((v: number) => v * 0.8)));
  g.addColorStop(1, css(lit(m, x, y, 0.45, 0.5)));
  disc(c, x, y, r * 1.08, '#040606');
  disc(c, x, y, r * 0.95, g);
  c.save();
  c.translate(x, y);
  c.lineCap = 'butt';
  for (const [o, s, w] of [
    [0.32, 'rgba(255,255,255,.22)', 0.36],
    [0, 'rgba(3,5,6,.92)', 0.34],
  ]) {
    c.save();
    c.translate((o as any) * r * 0.35, (o as any) * r * 0.5);
    c.rotate(a);
    c.strokeStyle = s;
    c.lineWidth = r * (w as any);
    c.beginPath();
    c.moveTo(-r * 0.62, 0);
    c.lineTo(r * 0.62, 0);
    c.moveTo(0, -r * 0.62);
    c.lineTo(0, r * 0.62);
    c.stroke();
    c.restore();
  }
  c.restore();
};
export const bolt = (c: any, x: number, y: number, r: any, m = STEEL) => {
  disc(c, x + r * 0.45, y + r * 0.6, r * 1.18, 'rgba(0,0,0,.4)');
  ring(c, x, y, r, r * 1.32, IRON, 0.25);
  disc(c, x, y, r * 1.04, '#050707');
  ring(c, x, y, r * 0.72, r * 0.98, m, 0.62);
  const g = c.createLinearGradient(x - r * 0.6, y - r * 0.6, x + r * 0.6, y + r * 0.6);
  g.addColorStop(0, css(lit(m, x, y, -0.12, -0.12)));
  g.addColorStop(1, css(lit(m, x, y, 0.2, 0.2)));
  disc(c, x, y, r * 0.74, g);
  disc(c, x, y, r * 0.44, '#040606');
  c.strokeStyle = css(lit(m, x, y, -0.6, -0.6), 0.7);
  c.lineWidth = r * 0.12;
  c.beginPath();
  c.arc(x, y, r * 0.44, KA + Math.PI - 1.1, KA + Math.PI + 1.1);
  c.stroke();
};

/* 管線：由寬到窄疊出圓柱明暗。d 是 Path2D */
export const pipe = (c: any, d: any, r: number, m: any, x: any, y: number, ribs?: any) => {
  c.save();
  c.lineCap = 'butt';
  c.lineJoin = 'round';
  c.save();
  c.translate(r * 0.7, r * 0.9);
  c.strokeStyle = 'rgba(0,0,0,.28)';
  for (const w of [3.2, 2.6, 2]) {
    c.lineWidth = r * w;
    c.stroke(d);
  }
  c.restore();
  for (let i = 0; i <= 7; i++) {
    const t = i / 7;
    c.save();
    c.translate(-r * 0.3 * t, -r * 0.3 * t);
    c.strokeStyle = css(lit(m, x, y, mix(0.62, -0.5, t), mix(0.62, -0.52, t)));
    c.lineWidth = r * 2 * Math.sqrt(1 - t * t * 0.93);
    c.stroke(d);
    c.restore();
  }
  if (ribs) {
    c.setLineDash(ribs);
    c.lineWidth = r * 2;
    c.strokeStyle = 'rgba(0,0,0,.42)';
    c.stroke(d);
  }
  c.restore();
};
export const line = (...a: number[]) => {
  const p = new Path2D();
  p.moveTo(a[0], a[1]);
  for (let i = 2; i < a.length; i += 2) p.lineTo(a[i], a[i + 1]);
  return p;
};
/* 管夾 */
export const clamp = (c: any, x: number, y: number, w: number, h: number, m = IRON, o = {}) => {
  plate(c, box(x - w / 2, y - h / 2, w, h, 1.5), { m, drop: 6, b: 1.4, ...o });
  screw(c, x - w / 2 + h * 0.42, y, h * 0.2);
  screw(c, x + w / 2 - h * 0.42, y, h * 0.2);
};
/* 百葉：每一片是上緣受光的彎板，下面留一道黑縫 */
export const louvre = (c: any, x: number, y: number, w: number, n: number, gap: number, h = gap * 0.62) => {
  for (let i = 0; i < n; i++) {
    const Y = y + i * gap,
      g = c.createLinearGradient(0, Y, 0, Y + gap);
    for (let k = 0; k <= 4; k++)
      g.addColorStop(((k / 4) * h) / gap, css(lit(PAINT, x + w * 0.4, Y, -0.12, mix(-0.92, 0.55, k / 4))));
    g.addColorStop(h / gap + 0.02, 'rgba(0,0,0,.96)');
    g.addColorStop(0.82, 'rgba(0,0,0,.85)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(x + h * 0.6, Y);
    c.lineTo(x + w - h * 0.6, Y);
    c.lineTo(x + w, Y + h * 0.6);
    c.lineTo(x + w, Y + gap);
    c.lineTo(x, Y + gap);
    c.lineTo(x, Y + h * 0.6);
    c.fill();
  }
};
/* 刻線：暗溝加上右下緣的反光 */
export const groove = (c: any, d: any, x: number, y: number, k = 1) => {
  c.save();
  c.lineWidth = 1.1 * k;
  c.strokeStyle = 'rgba(2,4,5,.85)';
  c.stroke(d);
  c.translate(0.75 * k, 0.8 * k);
  c.lineWidth = 0.6 * k;
  c.strokeStyle = css(lit(PAINT, x, y, -0.6, -0.65), 0.75);
  c.stroke(d);
  c.restore();
};
/* 埋頭鉚釘列：沿線等距，航太蒙皮的做法 */
export const rivets = (c: any, P: any, r = 1.25) => {
  const a = new Path2D(),
    b = new Path2D(),
    e = new Path2D();
  for (const [x, y] of P) {
    a.moveTo(x + r + 0.5, y);
    a.arc(x, y, r + 0.5, 0, PI2);
    b.moveTo(x + r, y);
    b.arc(x, y, r, 0, PI2);
    e.moveTo(x - r * 0.7, y + r * 0.3);
    e.arc(x, y, r * 0.75, Math.PI * 0.9, Math.PI * 1.6);
  }
  c.fillStyle = 'rgba(0,0,0,.6)';
  c.fill(a);
  const [x, y] = P[P.length >> 1] || [0, 0];
  c.fillStyle = css(lit(E.sk, x, y, 0.1, 0.12));
  c.fill(b);
  c.strokeStyle = css(lit(E.sk, x, y, -0.65, -0.65), 0.9);
  c.lineWidth = r * 0.45;
  c.stroke(e);
};
export const along = (x0: number, y0: number, x1: number, y1?: any, s = 13) => {
  const l = Math.hypot(x1 - x0, y1 - y0),
    n = Math.max(1, Math.round(l / s)),
    o: any[] = [];
  for (let i = 0; i <= n; i++) o.push([mix(x0, x1, i / n), mix(y0, y1, i / n)]);
  return o;
};
export const around = (x: number, y: number, r: number, a0: number, a1: number, s = 13) => {
  const n = Math.max(1, Math.round(((a1 - a0) * D * r) / s)),
    o: any[] = [];
  for (let i = 0; i <= n; i++) {
    const a = mix(a0, a1, i / n) * D;
    o.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
  }
  return o;
};
/* 圓形多芯接頭 */
export const plug = (c: any, x: number, y: number, r: number, m = IRON) => {
  disc(c, x + r * 0.4, y + r * 0.5, r * 1.25, 'rgba(0,0,0,.45)');
  ring(c, x, y, r * 0.98, r * 1.18, m, 0.4);
  turned(c, x, y, r * 0.74, r, m);
  c.save();
  c.setLineDash([r * 0.09, r * 0.09]);
  c.strokeStyle = 'rgba(0,0,0,.55)';
  c.lineWidth = r * 0.24;
  c.beginPath();
  c.arc(x, y, r * 0.88, 0, PI2);
  c.stroke();
  c.restore();
  ring(c, x, y, r * 0.6, r * 0.74, m, -0.7);
  disc(c, x, y, r * 0.62, '#050708');
  const g = c.createRadialGradient(x + r * 0.2, y + r * 0.25, 0, x, y, r * 0.6);
  g.addColorStop(0, css(lit(RUB, x, y)));
  g.addColorStop(1, '#030404');
  disc(c, x, y, r * 0.55, g);
};
/* 刮痕：一組方向相近的細線 */
export const scratch = (c: any, x: number, y: number, s: number, n = 7, al = 0.14) => {
  const a = R(PI2);
  for (let i = 0; i < n; i++) {
    const b = a + R(-0.12, 0.12),
      l = R(0.2, 1) * s,
      X = x + R(-s, s) * 0.4,
      Y = y + R(-s, s) * 0.4;
    c.strokeStyle = `rgba(205,214,212,${R(0.3, 1) * al})`;
    c.lineWidth = R(0.25, 0.7);
    c.beginPath();
    c.moveTo(X, Y);
    c.lineTo(X + Math.cos(b) * l, Y + Math.sin(b) * l);
    c.stroke();
  }
};
/* 焦痕、汙漬 */
export const stain = (c: any, x: number, y: number, r: number, a = 0.6) => {
  const n = Math.ceil(r * 2 * E.dp),
    v = document.createElement('canvas');
  v.width = v.height = n;
  const g = v.getContext('2d')!;
  g.scale(E.dp, E.dp);
  const q = g.createRadialGradient(r, r, 0, r, r, r);
  q.addColorStop(0, '#000');
  q.addColorStop(0.35, 'rgba(0,0,0,.75)');
  q.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = q;
  g.fillRect(0, 0, r * 2, r * 2);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = pat(g, 'soot', 1.4, R(200), R(200));
  g.fillRect(0, 0, r * 2, r * 2);
  c.globalAlpha = a;
  c.drawImage(v, x - r, y - r, r * 2, r * 2);
  c.globalAlpha = 1;
};
/* 漆塊：先塗色，再讓掉漆磚從邊緣咬回來 */
export const patch = (c: any, p: any, m: any, o = {}) => {
  const q = path(p);
  c.fillStyle = face(c, p, m);
  c.fill(q);
  c.save();
  c.clip(q);
  c.fillStyle = pat(c, 'soot', 1, (o as any).x || 0, 40);
  c.globalAlpha = (o as any).dirt || 0.35;
  c.fill(q);
  c.globalAlpha = 1;
  c.restore();
  wear(c, q, (o as any).wear || 2.4, (o as any).o || 3);
  if ((o as any).all) {
    c.fillStyle = pat(c, 'c3', 1, 11, 60);
    c.fill(q);
  }
};
