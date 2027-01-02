/* ───────────── 旗艦的造船工具 ─────────────
   基本形狀、艦殼與貼在艦殼上的東西、斷口的鋸齒，以及前後段共用的三個大量體。
   每造一艘就開一座新的船塢：斷口的亂數與鋸齒的形狀在同一艘裡前後兩半要對得上。 */
import * as Sim from '../../sim/index';
import * as THREE from '../three';
import { PI } from '../core';

const { FLAG } = Sim;

export const yard = (add: any, L: any) => {
  const H = PI / 2,
    SPLIT = -FLAG.split,
    GAP = 0.052; // GAP：斷口兩側各留這麼寬給鋸齒
  const turn = ([x, y, z]: any) => [-x, y, -z]; // 成品座標 ↔ 設計座標
  const T = (m: number, S: any, x: number, y: number, z: number) => L(m, S, -x, y, -z, 0, PI);
  const V = (x: any, y: any, z: any) => new THREE.Vector3(x, y, z);
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;

  // 固定種子的亂數：每次生成的艦都一樣
  let seed = 20571;
  const rnd = (a = 0, b = 1) => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return a + (b - a) * (((t ^ (t >>> 14)) >>> 0) / 4294967296);
  };

  /* ── 基本形狀 ── */
  // 三角形清單 → 幾何。cx：凸的零件，讓每一面都朝外（邊緣的反光靠它判斷哪邊是外側）
  const put = (m: number, tris: any, cx?: any) => {
    const g = new THREE.BufferGeometry(),
      P: any[] = [];
    if (cx) {
      const c = tris.reduce((a: any, p: any) => a.add(p), V(0, 0, 0)).divideScalar(tris.length),
        n = V(0, 0, 0),
        e = V(0, 0, 0);
      for (let i = 0; i < tris.length; i += 3) {
        const [p, q, r] = tris.slice(i, i + 3);
        n.subVectors(q, p).cross(e.subVectors(r, p));
        if (n.dot(e.copy(p).add(q).add(r).divideScalar(3).sub(c)) < 0) {
          tris[i + 1] = r;
          tris[i + 2] = q;
        }
      }
    }
    for (const p of tris) P.push(-p.x, p.y, -p.z);
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    add(g, m);
  };
  const quad = (o: any, a: any, b?: any, c?: any, d?: any) => o.push(a, b, c, a, c, d);

  // 兩點之間的樑，可以一頭粗一頭細；cap=false 省掉端面
  const beam = (m: number, A: any, B: any, w: number, h = w, k = 1, cap = true) => {
    const a = V(...(A as [any, any, any])),
      b = V(...(B as [any, any, any])),
      d = b.clone().sub(a).normalize();
    const u = Math.abs(d.y) > 0.9 ? V(0, 0, 1) : V(0, 1, 0),
      s = d.clone().cross(u).normalize(),
      n = s.clone().cross(d),
      o: any = [];
    const R = [
      [a, 1],
      [b, k],
    ].map(([p, q]) =>
      [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([i, j]) =>
        (p as any)
          .clone()
          .addScaledVector(s, i * w * (q as any))
          .addScaledVector(n, j * h * (q as any)),
      ),
    );
    for (let i = 0; i < 4; i++) quad(o, R[0][i], R[0][(i + 1) % 4], R[1][(i + 1) % 4], R[1][i]);
    if (cap) {
      quad(o, ...(R[0] as [any, any, any]));
      quad(o, ...(R[1] as [any, any, any]));
    }
    put(m, o, 1);
  };

  // 旋轉體：輪廓 [軸向, 半徑]，半徑 0 會收成一點；ax 是軸向
  const spin = (m: number, prof: any, x = 0, y = 0, z = 0, n = 12, ax = 'z') => {
    const o: any[] = [],
      at = (s: number, r: number, k: number) => {
        const a = ((k + 0.5) / n) * PI * 2,
          c = Math.cos(a) * r,
          d = Math.sin(a) * r;
        return ax === 'z' ? V(x + c, y + d, z + s) : ax === 'y' ? V(x + c, y + s, z + d) : V(x + s, y + c, z + d);
      };
    for (let i = 1; i < prof.length; i++)
      for (let k = 0; k < n; k++) {
        const [s0, r0] = prof[i - 1],
          [s1, r1] = prof[i],
          a = at(s0, r0, k),
          b = at(s0, r0, k + 1),
          c = at(s1, r1, k + 1),
          d = at(s1, r1, k);
        if (r0 > 0) o.push(a, b, r1 > 0 ? c : d);
        if (r1 > 0) o.push(a, c, d);
      }
    put(m, o);
  };

  // 斜邊薄板：多邊形四周磨成刃，鰭與散熱片用
  const slab = (m: number, pts: any, t: number, bevel = 0.82) => {
    const P = pts.map((p: any) => V(...(p as [any, any, any]))),
      c = P.reduce((a: any, p: any) => a.add(p), V(0, 0, 0)).divideScalar(P.length),
      o: any = [];
    const n = P[1].clone().sub(P[0]).cross(P[2].clone().sub(P[0])).normalize();
    for (const s of [-1, 1]) {
      const Q = P.map((p: any) =>
        c
          .clone()
          .lerp(p, bevel)
          .addScaledVector(n, s * t),
      );
      P.forEach((p: any, i: number) => quad(o, p, P[(i + 1) % P.length], Q[(i + 1) % P.length], Q[i]));
      for (let i = 1; i < P.length - 1; i++) o.push(Q[0], Q[i], Q[i + 1]);
    }
    put(m, o, 1);
  };

  /* ── 艦殼與貼在艦殼上的東西 ──
     殼的每一列是 [軸向位置, 半寬, 半高, 切角, 橫移, 上移]。ax='z' 沿艦身，ax='x' 沿左右懸臂。
     面（設計座標）：l 是 -X＝右舷、r 是 +X＝左舷、t 頂、b 底、tl tr bl br 是四個切角。側面的 v 由下往上，頂底由 -X 往 +X。 */
  const E = { l: [1, 0], r: [4, 5], t: [7, 6], b: [2, 3], tl: [0, 7], tr: [5, 6], bl: [1, 2], br: [4, 3] };
  const shell = (rows: any, ax = 'z') => {
    rows = [...rows].sort((a, b) => a[0] - b[0]);
    const row = (s: number) => {
      let i = 1;
      while (i < rows.length - 1 && rows[i][0] < s) i++;
      const a = rows[i - 1],
        b = rows[i],
        t = Math.min(1, Math.max(0, (s - a[0]) / (b[0] - a[0])));
      return [0, 1, 2, 3, 4, 5].map(k => (k ? mix(a[k] || 0, b[k] || 0, t) : s));
    };
    const at = (s: any, a: any, b: any) => (ax === 'z' ? V(a, b, s) : V(s, b, a));
    const ring = (s: number) => {
      const [, w, h, c, x, y] = row(s),
        k = Math.min(w, h) * c;
      return [
        [-w, h - k],
        [-w, k - h],
        [k - w, -h],
        [w - k, -h],
        [w, k - h],
        [w, h - k],
        [w - k, h],
        [k - w, h],
      ].map(([a, b]) => at(s, a + x, b + y));
    };
    const mid = (s: any) => {
      const r = row(s);
      return at(s, r[4], r[5]);
    };
    // 面上的一點，沿法線抬高 up
    const pt = (f: any, s: number, v: number, up = 0) => {
      const e = 0.002,
        S = Math.min(rows.at(-1)[0] - e, Math.max(rows[0][0] + e, s)),
        R = ring(s),
        A = R[(E as any)[f][0]],
        B = R[(E as any)[f][1]],
        p = A.clone().lerp(B, v);
      const R0 = ring(S - e),
        R1 = ring(S + e),
        d = R1[(E as any)[f][0]]
          .clone()
          .lerp(R1[(E as any)[f][1]], v)
          .sub(R0[(E as any)[f][0]].clone().lerp(R0[(E as any)[f][1]], v));
      const n = d.cross(B.clone().sub(A)).normalize();
      if (n.dot(p.clone().sub(mid(s))) < 0) n.negate();
      return p.addScaledVector(n, up);
    };
    const wide = (f: any, s: number) => {
      const R = ring(s);
      return R[(E as any)[f][0]].distanceTo(R[(E as any)[f][1]]);
    };
    const stops = (a: number, b: number) => [
      a,
      ...rows.map((r: any) => r[0]).filter((s: number) => s > a + 0.004 && s < b - 0.004),
      b,
    ];
    // 殼本體，只畫 a 到 b 這一段
    const body = (m: any, a = rows[0][0], b = rows.at(-1)[0], cap = 3) => {
      const o: any = [],
        R = stops(a, b).map(ring);
      for (let i = 1; i < R.length; i++)
        for (let k = 0; k < 8; k++) quad(o, R[i - 1][k], R[i - 1][(k + 1) % 8], R[i][(k + 1) % 8], R[i][k]);
      if (cap & 1) for (let k = 1; k < 7; k++) o.push(R[0][0], R[0][k], R[0][k + 1]);
      if (cap & 2) for (let k = 1; k < 7; k++) o.push(R.at(-1)![0], R.at(-1)![k], R.at(-1)![k + 1]);
      put(m, o, 1);
    };
    // 一塊貼著殼面的裝甲板：厚 t、斜邊 b、兩端可以斜切 sk
    const plate = (
      m: number,
      f: any,
      a: number,
      b: any,
      v0: number,
      v1: number,
      t: any,
      bv = 0.004,
      sk = 0,
      ends = true,
    ) => {
      const S = stops(a, b),
        o: any = [],
        n = S.length - 1,
        B: any = [],
        T: any = [];
      S.forEach((s, i) => {
        const w = Math.max(0.01, wide(f, s)),
          iv = Math.min(bv / w, (v1 - v0) * 0.3),
          is = i === 0 ? bv : i === n ? -bv : 0;
        B.push([pt(f, s, v0, -0.002), pt(f, s + sk, v1, -0.002)]);
        T.push([pt(f, s + is, v0 + iv, t), pt(f, s + is + sk, v1 - iv, t)]);
      });
      for (let i = 0; i < n; i++) {
        quad(o, T[i][0], T[i + 1][0], T[i + 1][1], T[i][1]);
        if (t < 0.0035 || !ends) continue; // 薄片只畫表面
        quad(o, B[i][0], B[i + 1][0], T[i + 1][0], T[i][0]);
        quad(o, B[i][1], B[i + 1][1], T[i + 1][1], T[i][1]);
      }
      if (t >= 0.0035) quad(o, B[0][0], B[0][1], T[0][1], T[0][0]);
      if (t >= 0.0035) quad(o, B[n][0], B[n][1], T[n][1], T[n][0]);
      put(m, o, 1);
    };
    // 不規則地切成大小、厚薄不同的甲板；縫裡露出底下的殼
    const clad = (f: any, a: number, b: number, v0 = 0.03, v1 = 0.97, big = 0.2, thick = 1) => {
      const w = wide(f, (a + b) / 2) * (v1 - v0),
        len = b - a;
      if (len > big * rnd(0.75, 1.25)) {
        const k = mix(a, b, rnd(0.34, 0.66));
        clad(f, a, k - 0.003, v0, v1, big, thick);
        clad(f, k + 0.003, b, v0, v1, big, thick);
        return;
      }
      if (w > big * rnd(0.5, 0.9)) {
        const k = mix(v0, v1, rnd(0.32, 0.68)),
          g = 0.003 / wide(f, (a + b) / 2);
        clad(f, a, b, v0, k - g, big, thick);
        clad(f, a, b, k + g, v1, big, thick);
        return;
      }
      const q = rnd();
      if (q < 0.1) return;
      plate(0, f, a, b, v0, v1, (q < 0.45 ? 0.0045 : q < 0.8 ? 0.008 : 0.0125) * thick, 0.0045);
    };
    // 百葉散熱口
    const vent = (f: any, a: number, b: number, v0: number, v1: number, n: number, up = 0) => {
      plate(1, f, a, b, v0, v1, 0.003 + up, 0.002);
      for (let i = 0; i < n; i++) {
        const s = mix(a, b, (i + 0.5) / n),
          d = ((b - a) / n) * 0.27;
        plate(1, f, s - d, s + d, v0 + 0.05, v1 - 0.05, 0.01 + up, 0.002, 0, false);
      }
    };
    // 一排亮著的小窗，有幾扇是暗的
    const lit = (f: any, a: any, b: any, v: number, n: number, up = 0.004, r = 0.0028) => {
      const o: any = [],
        w = (r * 0.8) / wide(f, (a + b) / 2);
      for (let i = 0; i < n; i++) {
        if (rnd() < 0.28) continue;
        const s = mix(a, b, (i + 0.5) / n);
        quad(o, pt(f, s - r, v - w, up), pt(f, s + r, v - w, up), pt(f, s + r, v + w, up), pt(f, s - r, v + w, up));
      }
      if (o.length) put(3, o);
    };
    // 艙蓋：一圈框加一塊蓋
    const hatch = (f: any, s: number, v: number, r: number, up = 0.012) => {
      const w = r / wide(f, s);
      plate(1, f, s - r, s + r, v - w, v + w, up, r * 0.3);
      plate(0, f, s - r * 0.62, s + r * 0.62, v - w * 0.62, v + w * 0.62, up + 0.004, r * 0.2);
    };
    // 欄杆
    const rail = (f: any, a: any, b: any, v: any, n: number, up = 0.008) => {
      const P = (s: any, h: number) => {
        const p = pt(f, s, v, up + h);
        return [p.x, p.y, p.z];
      };
      for (let i = 0; i < n; i++) {
        const s = mix(a, b, i / (n - 1));
        beam(1, P(s, 0), P(s, 0.016), 0.0011, 0.0011, 1, false);
      }
      beam(1, P(a, 0.016), P(b, 0.016), 0.0012, 0.0012, 1, false);
    };
    return { ring, mid, pt, wide, body, plate, clad, vent, lit, hatch, rail, row };
  };

  /* ── 斷面 ── 兩半共用同一條鋸齒，合起來時接縫剛好密合；分開後各自往內凹成封閉的破口 */
  const RIP = new Map(); // 每個截面一份：輪廓上的點 [邊, 位置, 裂口偏移]，長邊的齒多、短邊少
  const rip = (sh: any) => {
    if (!RIP.has(sh)) {
      const R = sh.ring(SPLIT),
        o: any[] = [];
      let side = 1,
        run = 1;
      for (let e = 0; e < 8; e++) {
        const n = Math.max(1, Math.round(R[e].distanceTo(R[(e + 1) % 8]) / 0.036));
        for (let k = 0; k < n; k++) {
          o.push([e, (k + (k ? rnd(-0.28, 0.28) : 0)) / n, side * rnd(0.01, 0.048)]);
          if (--run < 1) {
            side = -side;
            run = rnd() < 0.35 ? 2 : 1;
          }
        }
      }
      RIP.set(sh, o);
    }
    return RIP.get(sh);
  };
  const tear = (sh: any, dir: number) => {
    // dir=1 是前半（往艦首凹），-1 是後半
    const z = SPLIT,
      a: any[] = [],
      b: any = [],
      pts = rip(sh),
      RIM = pts.length,
      teeth = pts.map((p: any) => p[2]);
    // 截面輪廓上的第 i 點，往中心縮 k 倍後落在 s 平面
    const rim = (i: any, q: number, k = 1, s = q) => {
      const R = sh.ring(q),
        [e, t] = pts[i],
        p = R[e]
          .clone()
          .lerp(R[(e + 1) % 8], t)
          .lerp(sh.mid(q), 1 - k);
      p.z = s;
      return p;
    };
    const all = (f: any) => Array.from({ length: RIM }, (_, i) => f(i));
    const out = all((i: any) => rim(i, z + dir * GAP)),
      lip = all((i: any) => rim(i, z + teeth[i])),
      wall = all((i: any) => rim(i, z, rnd(0.86, 0.95), z + teeth[i] * 0.5 + dir * rnd(0.034, 0.07)));
    const c = sh.mid(z);
    c.z = z + dir * 0.095;
    for (let i = 0; i < RIM; i++) {
      const j = (i + 1) % RIM;
      quad(a, out[i], out[j], lip[j], lip[i]);
      quad(b, lip[i], lip[j], wall[j], wall[i]);
      a.push(wall[i], wall[j], c);
    }
    put(0, a);
    put(1, b); // 只有撕開的邊緣露出底鋼，裡面是暗的
    // 斷掉的甲板層與管線，長短不一
    const [, w, h, , x, y] = sh.row(z),
      deep = z + dir * 0.1;
    for (const k of h > w ? [-0.5, -0.05, 0.42] : [-0.38, 0.3]) {
      const Y = y + h * k,
        W = w * 0.8,
        N = h > w ? 3 : 5,
        top: any[] = [],
        o: any = [],
        e = 0.0045;
      for (let i = 0; i <= N; i++) top.push(z + dir * rnd(-0.018, 0.046));
      for (let i = 0; i < N; i++) {
        const x0 = x + mix(-W, W, i / N),
          x1 = x + mix(-W, W, (i + 1) / N);
        for (const s of [-e, e])
          quad(o, V(x0, Y + s, deep), V(x1, Y + s, deep), V(x1, Y + s, top[i + 1]), V(x0, Y + s, top[i]));
        quad(o, V(x0, Y - e, top[i]), V(x1, Y - e, top[i + 1]), V(x1, Y + e, top[i + 1]), V(x0, Y + e, top[i]));
      }
      put(1, o);
    }
    {
      const X = x + rnd(-0.6, 0.6) * w,
        Y = y + rnd(-0.7, 0.7) * h;
      beam(
        1,
        [X, Y, deep],
        [X + rnd(-0.014, 0.014), Y + rnd(-0.014, 0.014), z + dir * rnd(-0.018, 0.022)],
        rnd(0.003, 0.006),
        rnd(0.003, 0.005),
        0.8,
      );
    }
  };
  // 斷口兩側的接合環：平常看起來是兩段艦體的對接框
  const collar = (sh: any, dir: number, faces: string[]) => {
    for (const f of faces) {
      const a = SPLIT + dir * (GAP + 0.002),
        b = SPLIT + dir * (GAP + 0.016);
      sh.plate(1, f, Math.min(a, b), Math.max(a, b), 0, 1, 0.011, 0.003);
    }
  };

  /* ── 三個大量體 ── */
  const deck = shell([
    // 上層甲板
    [0.765, 0.04, 0.012, 0.5, 0.01, 0.12],
    [0.66, 0.098, 0.036, 0.5, 0.006, 0.133],
    [0.4, 0.16, 0.062, 0.5, 0, 0.152],
    [0.22, 0.176, 0.072, 0.5, 0, 0.158],
    [-0.32, 0.2, 0.094, 0.5, 0, 0.168],
    [-0.6, 0.172, 0.092, 0.5, 0, 0.165],
    [-0.72, 0.135, 0.074, 0.5, 0, 0.155],
  ]);
  const keel = shell([
    // 刀形龍骨
    [1.1, 0.007, 0.02, 0.5, 0, -0.195],
    [0.98, 0.026, 0.056, 0.5, 0, -0.208],
    [0.72, 0.046, 0.092, 0.5, 0, -0.236],
    [0.4, 0.062, 0.122, 0.5, 0, -0.262],
    [-0.26, 0.082, 0.15, 0.5, 0, -0.282],
    [-0.52, 0.07, 0.118, 0.5, 0, -0.245],
    [-0.72, 0.05, 0.066, 0.5, 0, -0.185],
  ]);
  const waist = shell([
    // 後段把上下兩層接在一起的機艙
    [-0.2, 0.088, 0.1, 0.45, 0, -0.04],
    [-0.3, 0.128, 0.125, 0.45, 0, -0.03],
    [-0.62, 0.134, 0.13, 0.45, 0, -0.028],
    [-0.74, 0.108, 0.11, 0.45, 0, -0.015],
  ]);

  // 砲塔的位置（設計座標）
  const [ta, tb] = FLAG.turrets.map(turn);
  // 斜切的腰帶裝甲：左舷一整片，右舷留一個露出桁架的維修口
  const belt = (m: number, sh: any, f: string, P: any, up: number, t: number, k = 0.9) =>
    slab(
      m,
      P.map(([s, v]: any) => {
        const p = sh.pt(f, s, v, up);
        return [p.x, p.y, p.z];
      }),
      t,
      k,
    );
  // 肋骨框架：從甲板兩側彎下來夾住主砲，再接到龍骨
  const rib = (z: number, w = 0.01, lean = 0.03) => {
    for (const s of [-1, 1]) {
      const a = deck.row(z + lean),
        x = a[1] * 0.78,
        y = a[5] - a[2] * 0.7;
      beam(1, [s * x, y, z + lean], [s * 0.108, -0.004, z], w * 0.7, w * 1.5, 1, false);
      beam(
        1,
        [s * 0.108, 0.006, z],
        [s * 0.042, keel.row(z)[5] + keel.row(z)[2] - 0.012, z - lean],
        w * 0.7,
        w * 1.5,
        1,
        false,
      );
      beam(0, [s * 0.108, 0.026, z], [s * 0.108, -0.026, z], w * 1.2, w * 1.9);
      beam(1, [s * 0.106, 0, z], [s * 0.055, 0, z], w * 0.5, w * 0.8, 1, false);
    }
  };
  return {
    H,
    SPLIT,
    GAP,
    turn,
    T,
    V,
    mix,
    rnd,
    put,
    quad,
    beam,
    spin,
    slab,
    shell,
    tear,
    collar,
    deck,
    keel,
    waist,
    ta,
    tb,
    belt,
    rib,
  };
};
export type Yard = ReturnType<typeof yard>;
