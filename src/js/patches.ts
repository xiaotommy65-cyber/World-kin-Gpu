/* 任務臂章：29 枚成就標記，全部以程式「繡」出來。
   每塊色面由一排排真的針腳組成（掃描線與輪廓求交點），所以邊緣有線腳、方向可以逐塊指定。
   用法：sewing()(id,on) 取得圖片網址。on 為假時是尚未縫上臂章的絨布底座。
   繡一枚要幾萬個座標，所以平常在背景執行緒繡（ui.ts 的 stitch）。source() 把 sewing 與各支圖樣轉成文字丟過去，裡面不能用到函式外的東西。
   新增一枚：在 patches/ 底下挑一支加一列 {d 輪廓, c 邊線色, g 底布色, a 圖樣, o 壓在邊線上的圖樣}。座標都在 100×100 內。 */
import { blasts } from './patches/blasts';
import { voyages } from './patches/voyages';
import { duels } from './patches/duels';

/** 針線與圖形的小工具，一支支傳給畫臂章的函式 */
export type Tools = Record<string, any>;
export type Arts = Record<string, any>;

const arts = [blasts, voyages, duels];
export function sewing(list: ((t: Tools) => Arts)[] = arts) {
  const K = '#0b0f11',
    W = '#f1f5f4',
    F = '#ff4f14',
    T = '#1f4a45',
    S = '#8d9a9b',
    Y = '#e2b878',
    G = '#9cc7d6',
    V = '#6a5bd0',
    N = '#33496b';
  const rgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)),
    mix = (a: string, b: any, t: number) => {
      b = rgb(b);
      return (
        '#' +
        rgb(a)
          .map((v, i) =>
            Math.round(v + (b[i] - v) * t)
              .toString(16)
              .padStart(2, '0'),
          )
          .join('')
      );
    };
  const n1 = (v: number) => +v.toFixed(1),
    rad = (a: number) => (a * Math.PI) / 180,
    pol = (x: number, y: number, r: number, a: number) => [x + r * Math.cos(rad(a)), y + r * Math.sin(rad(a))];
  const rnd = (i: number) => {
    const v = Math.sin(i * 127.1 + 11.7) * 43758.5;
    return v - Math.floor(v);
  };
  /* 路徑攤平成折線。只認絕對座標的 M L C Q Z */
  const P = (d: string) => {
    if (typeof d !== 'string') return d;
    const out: any[] = [];
    let p: any;
    for (const [, c, s] of d.matchAll(/([MLCQZ])([^MLCQZ]*)/g)) {
      const v = (s.match(/-?[\d.]+/g) || []).map(Number);
      if (c === 'M') {
        out.push((p = [[v[0], v[1]]]));
        v.splice(0, 2);
      }
      if (c === 'Z') {
        (p as any)!.z = 1;
        continue;
      }
      if (c === 'M' || c === 'L') for (let i = 0; i < v.length; i += 2) p.push([v[i], v[i + 1]]);
      else
        for (let i = 0, k = c === 'C' ? 6 : 4; i < v.length; i += k) {
          const a = p![p.length - 1],
            q = v.slice(i, i + k);
          for (let j = 1; j <= 14; j++) {
            const t = j / 14,
              u = 1 - t;
            p.push(
              k === 6
                ? [0, 1].map(
                    m => u * u * u * a[m] + 3 * u * u * t * q[m] + 3 * u * t * t * q[2 + m] + t * t * t * q[4 + m],
                  )
                : [0, 1].map(m => u * u * a[m] + 2 * u * t * q[m] + t * t * q[2 + m]),
            );
          }
        }
    }
    return out;
  };
  const D = (s: any) =>
    typeof s === 'string'
      ? s
      : s
          .map((p: any) => 'M' + p.map((q: any) => n1(q[0]) + ' ' + n1(q[1])).join('L') + (p.z === 0 ? '' : 'Z'))
          .join('');
  /* 造形：橢圓（弧）、圓角多邊形、極座標輪廓、變形 */
  const O = (x: number, y: any, rx: any, ry = rx, rot = 0, a = 0, b = 360) => {
    const k = Math.max(6, Math.ceil(Math.abs(b - a) / 8)),
      c = Math.cos(rad(rot)),
      s = Math.sin(rad(rot)),
      full = Math.abs(b - a) >= 360,
      p: any[] = [];
    for (let i = 0; i < k + (full ? 0 : 1); i++) {
      const t = rad(a + ((b - a) * i) / k),
        u = rx * Math.cos(t),
        v = ry * Math.sin(t);
      p.push([x + u * c - v * s, y + u * s + v * c]);
    }
    (p as any).z = full ? 1 : 0;
    return [p];
  };
  const R = (q: any, r: number) =>
    q
      .map((b: any, i: number) => {
        const a = q[(i + q.length - 1) % q.length],
          c = q[(i + 1) % q.length],
          to = (e: number[]) => {
            const l = Math.hypot(e[0] - b[0], e[1] - b[1]),
              k = Math.min(r, l / 2) / l;
            return n1(b[0] + (e[0] - b[0]) * k) + ' ' + n1(b[1] + (e[1] - b[1]) * k);
          };
        return (i ? 'L' : 'M') + to(a) + 'Q' + n1(b[0]) + ' ' + n1(b[1]) + ' ' + to(c);
      })
      .join('') + 'Z';
  const polar = (x: number, y: number, f: any) => {
    const p: any[] = [];
    for (let a = 0; a < 360; a += 3) p.push(pol(x, y, f(a), a));
    (p as any).z = 1;
    return [p];
  };
  const M = (s: any, x: number, y: number, k = 1, rot = 0) => {
    const c = Math.cos(rad(rot)) * k,
      d = Math.sin(rad(rot)) * k;
    return P(s).map((p: any) => {
      const q = p.map(([u, v]: any) => [x + u * c - v * d, y + u * d + v * c]);
      q.z = p.z;
      return q;
    });
  };
  const burst = (x: number, y: number, l: any, v: number) => {
    const p: any = [];
    l.forEach(([a, r]: any, i: number) => {
      const n = l[(i + 1) % l.length][0] + (i === l.length - 1 ? 360 : 0);
      p.push(pol(x, y, r, a), pol(x, y, v, (a + n) / 2));
    });
    (p as any).z = 1;
    return [p];
  };
  const dk = (c: string, t = 0.42) => mix(c, '#000000', c === K ? 0.6 : c === W ? t * 0.65 : t);
  /* 緞面繡：把色面填滿平行的線。w 線向角度；o.p 針距、o.L 太長的線分段（席紋）、o.s 陰影 0 = 平貼底布 */
  const sew = (s: any, col: string, w = 0, o = {}) => {
    w = ((((w + 90) % 180) + 180) % 180) - 90;
    const ps = P(s),
      p = (o as any).p || 1.5,
      L = (o as any).L || 13,
      c = Math.cos(rad(w)),
      d = Math.sin(rad(w)),
      e = ps.map((q: any) => q.map(([x, y]: any) => [x * c + y * d, y * c - x * d])),
      ys = e.flat().map((q: any) => q[1]),
      lo = Math.max(Math.min(...ys), -105),
      hi = Math.min(Math.max(...ys), 145);
    let t = '',
      i = 0;
    const at = (x: number, y: number) => n1(x * c - y * d) + ' ' + n1(x * d + y * c);
    for (let y = lo + p * 0.45; y < hi; y += p, i++) {
      const xs: any[] = [];
      for (const q of e)
        for (let j = 0; j < q.length; j++) {
          const a = q[j],
            b = q[(j + 1) % q.length];
          if (a[1] <= y !== b[1] <= y) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
        }
      xs.sort((a, b) => a - b);
      for (let j = 0; j + 1 < xs.length; j += 2) {
        let a = xs[j] + p * 0.3 - rnd(i + j) * 0.35,
          b = xs[j + 1] - p * 0.3 + rnd(i + j + 0.5) * 0.35;
        if (b - a < 0.2) {
          if (xs[j + 1] - xs[j] > 0.7) t += 'M' + at((a + b) / 2, y) + 'h0';
          continue;
        }
        t += 'M' + at(a, y);
        for (let k = Math.ceil((a + 2) / L - (i % 3) / 3) * L + ((i % 3) * L) / 3; k < b - 2; k += L)
          t += 'L' + at(k - 0.55, y) + 'M' + at(k + 0.55, y);
        t += 'L' + at(b, y);
      }
    }
    const z = D(ps),
      h = c < 0 ? -1 : 1;
    return (
      ((o as any).s === 0 ? '' : `<path d="${z}" transform="translate(.7 1.1)" fill="#000" opacity=".42"/>`) +
      `<path d="${z}" fill="${dk(col)}"/><path d="${t}" stroke="${col}" stroke-width="${n1(p * 0.84)}"/><path d="${t}" transform="translate(${n1(d * 0.3 * h)} ${n1(-c * 0.3 * h)})" stroke="${col === K ? '#5b6b70' : '#fff'}" stroke-width=".35" opacity=".3"/>`
    );
  };
  /* 沿線取樣：每隔 p 一針，切線用前後各 1.6 平滑，轉角的針腳才會散開成扇形 */
  const walk = (s: any, p: number, m = 1.6) =>
    P(s).flatMap((q: any) => {
      const v = q.z ? [...q, q[0]] : q,
        a = [0];
      for (let i = 1; i < v.length; i++) a.push(a[i - 1] + Math.hypot(v[i][0] - v[i - 1][0], v[i][1] - v[i - 1][1]));
      const len = a[a.length - 1],
        n = Math.max(1, Math.round(len / p));
      const at = (t: number) => {
        t = q.z ? (t + len) % len : Math.min(len, Math.max(0, t));
        let i = 1;
        while (i < a.length - 1 && a[i] < t) i++;
        const k = (t - a[i - 1]) / (a[i] - a[i - 1] || 1);
        return [v[i - 1][0] + (v[i][0] - v[i - 1][0]) * k, v[i - 1][1] + (v[i][1] - v[i - 1][1]) * k];
      };
      return Array.from({ length: q.z ? n : n + 1 }, (_, i) => {
        const t = (i * len) / n,
          b = at(t - m),
          c = at(t + m),
          l = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1;
        return [...at(t), (c[0] - b[0]) / l, (c[1] - b[1]) / l, i / n];
      });
    });
  /* 斜針繡帶：線條與邊線都用它。w 可給 [頭,尾] 漸細 */
  const rope = (s: any, w: any, col: string, o = {}) => {
    const p = (o as any).p || 1.5,
      sl = (o as any).k ?? 0.8,
      q = (o as any).q || walk(s, p),
      seg = (f: number, g: number) =>
        q
          .map(([x, y, a, b, t]: any) => {
            const h = (w[0] ? w[0] + (w[1] - w[0]) * t : w) / 2,
              m = (k: number) => n1(x + b * h * k + a * sl * k) + ' ' + n1(y - a * h * k + b * sl * k);
            const u = (-0.55 * b + 0.83 * a) * 0.45;
            return 'M' + m(u * g + f) + 'l' + n1(-2 * f * (b * h + a * sl)) + ' ' + n1(2 * f * (a * h - b * sl));
          })
          .join(''),
      t = seg(0.86, 0);
    return (
      ((o as any).s === 0
        ? ''
        : `<path d="${t}" transform="translate(.7 1.1)" stroke="#000" stroke-width="${n1(p * 1.3)}" opacity=".42"/>`) +
      `<path d="${t}" stroke="${dk(col, 0.5)}" stroke-width="${n1(p * 1.35)}"/><path d="${t}" stroke="${col}" stroke-width="${n1(p * 0.84)}"/><path d="${seg(0.42, 1)}" stroke="#fff" stroke-width="${n1(p * 0.28)}" opacity="${(o as any).h || 0.4}"/>`
    );
  };
  /* 法式結粒：一條路徑畫完一整群點 */
  const dots = (l: any, w: number, col: string) => {
    const t = l.map((q: any) => 'M' + n1(q[0]) + ' ' + n1(q[1]) + 'h0').join('');
    return (
      `<path d="${t}" transform="translate(.4 .6)" stroke="#000" stroke-width="${w}" opacity=".5"/><path d="${t}" stroke="${col}" stroke-width="${w}"/>` +
      (w > 2
        ? `<path d="${t}" transform="translate(${n1(-w * 0.12)} ${n1(-w * 0.14)})" stroke="#fff" stroke-width="${n1(w * 0.32)}" opacity=".45"/>`
        : '')
    );
  };
  /* 平針：軌道、虛線 */
  const run = (s: any, w: any, col: any, da = '3 2') => {
    const t = D(s);
    return `<path d="${t}" transform="translate(.4 .6)" stroke="#000" stroke-width="${w}" stroke-dasharray="${da}" opacity=".45"/><path d="${t}" stroke="${col}" stroke-width="${w}" stroke-dasharray="${da}"/>`;
  };
  /* 遠看的船：一枚墨線鑲邊的飛鏢 */
  const dartship = (x: number, y: number, k: any, rot: any, a = W, b = S) => {
    const h = (u: number) => M(`M0 -15L${2.8 * u} -5L${3.4 * u} 0L${10 * u} 8L${3.4 * u} 6L0 9Z`, x, y, k, rot),
      l = h(-1),
      r = h(1),
      t = D(l) + D(r);
    return (
      `<path d="${t}" fill="${K}" stroke="${K}" stroke-width="3"/>` +
      sew(r, b, rot + 90, { p: 1.2, s: 0 }) +
      sew(l, a, rot + 90, { p: 1.2, s: 0 }) +
      dots([M([[[0, 1.5]]], x, y, k, rot)[0][0]], 3.2 * k, F)
    );
  };
  /* 自家的船：兩根軌道砲夾著環形窯爐，船頭朝上 */
  const ship = (x: number, y: number, k: any, rot: any, hull = W, ring = S, glow = F) => {
    const m = (s: string) => M(s, x, y, k, rot),
      p = Math.max(1.1, Math.min(1.5, k * 1.2));
    return (
      sew(m('M-4.5 5L4.5 5L6 15L-6 15Z'), ring, rot, { p }) +
      sew(m('M-7.6 2L-7.6 -21L-5.6 -27L-2.6 -24L-2.6 2ZM7.6 2L7.6 -21L5.6 -27L2.6 -24L2.6 2Z'), hull, rot, { p }) +
      sew(m('M-13 6L-13 -5L-9 -9L-6 -4L-6 6ZM13 6L13 -5L9 -9L6 -4L6 6Z'), hull, rot, { p }) +
      sew(O(x, y, 5.5 * k), K, rot, { p, s: 0 }) +
      rope(O(x, y, 7.2 * k), 4.2 * k, ring, { p }) +
      (k > 0.8 ? rope(O(x, y, 4 * k), 1.6 * k, glow, { p: 1.2, s: 0 }) : dots([[x, y]], 4 * k, glow))
    );
  };
  const rock = (x: number, y: number, k: any, rot: any, a = S) =>
    sew(M('M-9 -3L-4 -9L5 -8L10 -1L7 7L-1 9L-8 6Z', x, y, k, rot), a, rot + 20) +
    (k > 0.4 ? sew(M('M-9 -3L-4 -9L5 -8L1 -3L-4 0Z', x, y, k, rot), mix(a, W, 0.62), rot + 80, { s: 0 }) : '') +
    (k > 0.6 ? sew(M('M10 -1L7 7L-1 9L1 2L5 -1Z', x, y, k, rot), mix(a, K, 0.5), rot - 40, { s: 0 }) : ''); // 亮面朝 rot-115°

  /* ── 輪廓 ── */
  const sec = (x: number, y: number, r: number, q: number, a: any, b: any) => {
    const p = [...O(x, y, q, q, 0, a, b)[0], ...(r ? O(x, y, r, r, 0, b, a)[0] : [[x, y]])];
    (p as any).z = 1;
    return [p];
  };
  const cut = [-48, 82, 190],
    bite = polar(50, 50, (a: number) => {
      let r = 45;
      for (const b of cut) {
        const t = rad(a - b),
          q = 12 * 12 - 45 * 45 * Math.sin(t) ** 2;
        if (q > 0 && Math.cos(t) > 0) r = Math.min(r, 45 * Math.cos(t) - Math.sqrt(q));
      }
      return r;
    });
  /* 裂成兩半的圓：左半往左上、右半往右下錯開，兩端各留一個缺口 */
  const split = (() => {
    const p = [...O(45, 46, 41, 41, 0, 96, 276)[0], [53, 17], ...O(55, 54, 41, 41, 0, -84, 96)[0], [47, 84]];
    (p as any).z = 1;
    return [p];
  })();
  const lens = polar(50, 50, (a: number) => {
    const t = rad(a + 14),
      e = 1 / Math.hypot(Math.cos(t) / 47, Math.sin(t) / 13);
    return Math.max(35, e);
  });
  /* 兩圓相減的弦月 */
  const moon = (x: number, y: number, r: number, X: number, Y: number, q: number) => {
    const d = Math.hypot(X - x, Y - y),
      b = (Math.atan2(Y - y, X - x) * 180) / Math.PI,
      t = (Math.acos((r * r + d * d - q * q) / (2 * r * d)) * 180) / Math.PI,
      u = (Math.acos((q * q + d * d - r * r) / (2 * q * d)) * 180) / Math.PI,
      p = [
        ...O(x, y, r, r, 0, b + t + 4, b + 360 - t - 4)[0],
        ...O(X, Y, q, q, 0, b + 180 + u - 5, b + 180 - u + 5)[0],
      ];
    (p as any).z = 1;
    return [p];
  };
  const J = (s: any) => M(s, 55, 40, 0.93, -38); // 閃擊用的斜向座標：+x 是船頭方向
  const fan = (a: number, r: number) => pol(50, 86, r, -90 + a);
  const patchSet: Arts = Object.assign(
    {},
    ...list.map(f =>
      f({
        K,
        W,
        F,
        T,
        S,
        Y,
        G,
        V,
        N,
        rgb,
        mix,
        n1,
        rad,
        pol,
        rnd,
        P,
        D,
        O,
        R,
        polar,
        M,
        burst,
        dk,
        sew,
        walk,
        rope,
        dots,
        run,
        dartship,
        ship,
        rock,
        sec,
        cut,
        bite,
        split,
        lens,
        moon,
        J,
        fan,
      }),
    ),
  );

  /* 鎖邊；c2 讓邊線分成兩色 */
  const edge = (r: any) => {
    const q = walk(P(r.d), 2.1, 3),
      o = { p: 2.1, k: 1.3, s: 0, h: 0.5 },
      f = r.c2 && r.c2[1];
    return f
      ? rope(0, 6.6, r.c, { ...o, q: q.filter((v: any) => !f(...v)) }) +
          rope(0, 6.6, r.c2[0], { ...o, q: q.filter((v: any) => f(...v)) })
      : rope(0, 6.6, r.c, { ...o, q });
  };
  /* 成品：投影 → 底布 → 圖樣（裁在輪廓內）→ 邊線投在布面的影 → 光 → 鎖邊 */
  const full = (id: string) => {
    const r = patchSet[id],
      d = D(P(r.d));
    return `<path d="${d}" transform="translate(.6 1.8)" fill="#000" stroke="#000" stroke-width="8" opacity=".5"/><g clip-path="url(#pt-c-${id})"><path d="${d}" fill="${r.g}"/><path d="${d}" fill="url(#pt-twill)"/>${r.a()}<path d="${d}" stroke="#000" stroke-width="13" opacity=".2"/><path d="${d}" transform="translate(.8 1.4)" stroke="#000" stroke-width="9.5" opacity=".3"/><path d="${d}" fill="url(#pt-lit)"/></g>${edge(r)}<path d="${d}" stroke="url(#pt-rim)" stroke-width="8.4"/>${r.o ? r.o() : ''}`;
  };
  /* 底座：凹下去的絨布，只留輪廓和一圈虛線 */
  const mount = (id: any) => {
    const d = D(P(patchSet[id].d));
    return `<path d="${d}" transform="translate(.5 1)" stroke="#fff" stroke-width="8" opacity=".09"/><path d="${d}" fill="#12181a" stroke="#12181a" stroke-width="7.6"/><path d="${d}" fill="url(#pt-loop)" stroke="url(#pt-loop)" stroke-width="7"/><path d="${d}" stroke="#7d8b8e" stroke-width="1.3" stroke-dasharray="3.6 2.6"/>`;
  };
  const wrap = (s: any) =>
    `<g fill="none" stroke="none" stroke-width="1" stroke-linecap="round" stroke-linejoin="round">${s}</g>`;
  const art: Record<string, any> = {};
  for (const id in patchSet) {
    let s: string;
    Object.defineProperty(art, id, { enumerable: true, get: () => s || (s = full(id)) });
  } // 第一次用到才繡
  const defs = `<svg width="0" height="0" style="position:absolute;width:0;height:0" aria-hidden="true"><defs>
<pattern id="pt-twill" width="2.4" height="2.4" patternUnits="userSpaceOnUse" patternTransform="rotate(38)"><path d="M0 .6H2.4" fill="none" stroke="#fff" stroke-width=".5" opacity=".13"/><path d="M0 1.6H2.4" fill="none" stroke="#000" stroke-width=".7" opacity=".2"/></pattern>
<pattern id="pt-loop" width="7" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(12)"><path d="M.5 2c.4-1.9 2.4-1.6 2.1 0M4 1.5c.6-1.5 2.3-.9 1.9.7M2 5c.3-1.9 2.2-1.7 2.2-.1M5.4 5.2c.2-1.6 1.5-1.5 1.5-.2" fill="none" stroke="#46545a" stroke-width=".55" opacity=".75"/><path d="M1 3.2c.8.5 1.5.3 2-.4M4.5 3.5c.8.4 1.5.2 2-.5" fill="none" stroke="#000" stroke-width=".6" opacity=".5"/></pattern>
<linearGradient id="pt-lit" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".2"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".28"/></linearGradient>
<linearGradient id="pt-rim" gradientUnits="userSpaceOnUse" x1="15" y1="8" x2="85" y2="95"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".34"/></linearGradient>
${Object.keys(patchSet)
  .map(id => `<clipPath id="pt-c-${id}"><path d="${D(P(patchSet[id].d))}"/></clipPath>`)
  .join('')}</defs></svg>`;
  return (id: string, on: boolean) =>
    `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="208" height="208" class="patch" viewBox="0 0 100 100" aria-hidden="true">${defs}${wrap(on ? art[id] : mount(id))}</svg>`)}`;
}
/** 給背景執行緒用的同一份程式 */
export const source = () => `(${sewing})([${arts}])`;
