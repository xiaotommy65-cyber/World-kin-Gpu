/* ───────────── 調高調低 ─────────────
   把「調高一點」「太小聲了」「弄大聲」「再來一點」這些話變成往上、往下。只管聽懂，要改哪一項由 assist-set.ts 決定。
   一個字的（「高」「大」）太容易撞音：句子裡要字一樣又在最後才算；已經選好一項時，同音的「搞」「糕」也算（nudge）。 */
import { TURNS, NUDGES, type Turn } from '../data/assist';
import { bare, find, hear, like, type Syl } from './heard';
import { spoken } from './assist';

const UP = '高大強亮多響加升快',
  DOWN = '低小弱暗少輕減降慢',
  sounds = (L: string) => new Set(hear(L).map(x => x.s)),
  /** 接在前面的動詞：「弄」大聲、「調」高 */
  MAKE = '調較弄開放轉變加拉提升用更再要關減降增往把',
  OVER = '太好超';
let S: Record<'up' | 'down' | 'make' | 'over' | 'on' | 'off', Set<string>> | null = null;
const set = () =>
  (S ||= { up: sounds(UP), down: sounds(DOWN), make: sounds(MAKE), over: sounds(OVER), on: sounds('開'), off: sounds('關') }); // prettier-ignore
/** 從第 i 個字起是「聲」「一點」「一些」「了」的話，跳到後面 */
const tail = (a: Syl[], i: number) => {
  const is = (c: string) => a[i]?.s === hear(c)[0].s;
  if (is('聲')) i++;
  if (is('一') && a[i + 1] && /^(dian|xie)$/.test(a[i + 1].s)) i++;
  while (is('點') || is('些')) i++;
  while (a[i] && '了啦吧喔啊囉'.includes(a[i].c)) i++;
  return i;
};
/** 句子裡的動作：[動作, 去掉動作剩下的, 數字]。剩得越少的排越前面 */
export const turns = (s: string): [Turn | '', Syl[], number][] => {
  const m = /^(.*?)(?:調到|設成|設為|設到|改成|改到|變成|到)?(?:百分之)?([\d零〇一二兩三四五六七八九十百]+)(?:%|％|趴|分)?$/.exec(s.replace(/[\s，。,.]/g, '')), // prettier-ignore
    out: [Turn | '', Syl[], number][] = [];
  if (m && !/[一]$/.test(s)) {
    const n = m[2] === '一百' ? 100 : /百/.test(m[2]) ? 100 * (spoken(m[2][0]) || 1) : spoken(m[2]);
    if (n || /^[0零〇]$/.test(m[2])) out.push(['to', bare(hear(m[1])), n]);
  }
  const all = hear(s),
    a = bare(all),
    { up, down, make, over } = set(),
    cut = (i: number, n: number) => bare([...a.slice(0, i), ...a.slice(n)]);
  for (const [k, L] of Object.entries(TURNS) as [Turn, string[]][])
    for (const w of L) {
      const i = find(a, hear(w));
      if (i >= 0) out.push([k, cut(i, tail(a, i + hear(w).length)), 0]);
    }
  for (let i = 0; i < a.length; i++) {
    let j = i;
    while (j - i < 3 && j + 1 < a.length && make.has(a[j].s)) j++;
    for (; j >= i; j--) {
      const k = up.has(a[j].s) ? 'up' : down.has(a[j].s) || (j > i && a[j].f === 'luo') ? 'down' : ''; // 調弱常聽成掉落
      if (!k) continue;
      const n = tail(a, j + 1),
        too = j === i && i > 0 && over.has(a[i - 1].s) && !/[好]/.test(a[i].c);
      // 前面沒有動詞：字要一樣，後面也不能再接別的（「大廳」「小螢」不是）
      if (j === i && !(UP + DOWN).includes(a[j].c)) continue;
      if (j === i && !too && n < a.length) {
        // 「配樂高一點」聽成「配樂高預言」：最後兩個字糊掉
        if ('高低大小'.includes(a[j].c) && i > 1 && a.length - i < 4) out.push([k, bare(a.slice(0, i)), 0]);
        continue;
      }
      out.push(too ? [k === 'up' ? 'down' : 'up', cut(i - 1, n), 0] : [k, cut(i, n), 0]);
      break;
    }
  }
  out.push(['', a, 0]);
  return out.sort((x, y) => x[1].length - y[1].length);
};
export type Nudge = Turn | 'again' | 'back' | 'done';
/** 已經選好一項時，整句就是在說它要怎麼動：「高」「再大一點」「太小聲了」「還要」。不是就回傳空字串 */
export function nudge(text: string): { k: Nudge; n: number } | null {
  const t = text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  if (!t) return null;
  const a = hear(t),
    { up, down, on, off } = set(),
    hit = (L: string[]) => L.some(w => w === t || (/[^\x00-\x7f]/.test(w) && like(a, hear(w)) > 0.94));
  for (const [k, L] of Object.entries(NUDGES) as [Nudge, string[]][]) if (hit(L)) return { k, n: 0 };
  // 只有一個字，或同一個字連說幾次
  if (a.every(x => x.s === a[0].s)) {
    const s = a[0].s,
      k = up.has(s) ? 'up' : down.has(s) ? 'down' : on.has(s) ? 'on' : off.has(s) ? 'off' : '';
    if (k) return { k, n: 0 };
  }
  for (const [k, r, n] of turns(t)) if (k && !r.length) return { k, n };
  // 短短幾個字、後面多聽出一個字：「還不夠癮」「最大爺」
  if (a.length > 2 && a.length < 6) {
    const b = text.slice(0, -1);
    for (const [k, L] of [...Object.entries(NUDGES), ...Object.entries(TURNS)] as [Nudge, string[]][])
      if (L.some(w => w.length === a.length - 1 && w.length > 1 && like(hear(b), hear(w)) > 0.94)) return { k, n: 0 };
  }
  // 兩三個字裡夾著一個高低大小（「賽高」「太高冷」「小生意」），或最後一個字同音（「警告」）
  if (a.length < 4) {
    const i = a.findIndex(x => (UP + DOWN).includes(x.c) && x.c !== '快' && x.c !== '慢');
    if (i >= 0) {
      const k = UP.includes(a[i].c) !== (i > 0 && a[i - 1].c === '太');
      return { k: k ? 'up' : 'down', n: 0 };
    }
    if (a.length === 2 && /^(gao|di)$/.test(a[1].s)) return { k: a[1].s === 'gao' ? 'up' : 'down', n: 0 };
    if (a.length === 1 && /^(gou|xiu)$/.test(a[0].s)) return { k: a[0].s === 'gou' ? 'up' : 'down', n: 0 };
  }
  return null;
}
