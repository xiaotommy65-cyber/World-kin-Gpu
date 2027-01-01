/* ───────────── 用說的改設定 ─────────────
   不另外列一張設定清單：直接讀設定頁上有的東西（滑桿、開關、幾選一），所以以後加了設定，說它的名字就能改。
   句子＝項目＋動作：「配樂調高」「音量調到五十」「畫質精緻」「關掉無線電」。不提項目時，接著改剛才那一個。
   改完一定回報新的值；值沒變就照實說，不假裝有用。說法在 src/data/assist.ts 的 SETS 與 TURNS。 */
import { SETS, TURNS, type Turn } from '../data/assist';
import { spoken } from '../sim/assist';
import { bare, find, hear, like, type Syl } from '../sim/heard';
import { ui } from './ui';

type Item = { name: string[]; label: string; at: HTMLElement[]; kind: 'bar' | 'flip' | 'pick' | 'do' };
/** 瀏覽器規定一定要真的用手按的：不給號碼，叫到名字就老實說 */
export const HAND = '#bImp,#fImp,#bExp,#bFull,#bInst,#bWipe,#gNew,#aidlog';
const text = (e: Element) => {
    const c = e.cloneNode(true) as Element;
    c.querySelectorAll('small,em,i').forEach(x => x.remove());
    return (c.textContent || '').replace(/\s+/g, '').trim();
  },
  also = (k: string) => SETS[k] || [];
export const items = (): Item[] => {
  const P = document.querySelector<HTMLElement>('#t-set-p')!,
    out: Item[] = [];
  for (const r of P.querySelectorAll<HTMLInputElement>('input[type=range]')) {
    const n = r.getAttribute('aria-label') || text(r.closest('label')!.querySelector('span')!);
    out.push({ name: [n, ...also(r.id.replace(/^s-/, '') || n)], label: n, at: [r], kind: 'bar' });
  }
  for (const g of P.querySelectorAll<HTMLElement>('[role=group],.aidr')) {
    const at = [...g.querySelectorAll<HTMLElement>('button')],
      n = g.getAttribute('aria-label') || text(g.querySelector('span')!);
    if (at.length) out.push({ name: [n, ...also(g.id || n)], label: n, at, kind: 'pick' });
  }
  for (const b of P.querySelectorAll<HTMLButtonElement>('button')) {
    if (b.hidden || b.closest('[role=group],.aidr')) continue;
    const n = text(b.querySelector('span') || b);
    out.push({ name: [n, ...also(b.id)], label: n, at: [b], kind: b.closest('.flips') ? 'flip' : 'do' });
  }
  return out;
};
const pct = (r: HTMLInputElement) => (r.id.startsWith('s-') ? `${Math.round(+r.value * 100)}%` : (r.nextElementSibling?.textContent || r.value).trim()), // prettier-ignore
  lit = (b: Element) => b.getAttribute('aria-pressed') === 'true';
let last: { it: Item; t: number } | null = null;
export const held = () => (last && performance.now() - last.t < 25000 ? last.it : null);
/** 指到一個滑桿：記住它，接著說高低就是改它 */
export const hold = (e: Element): string => {
  const it = items().find(i => i.at.includes(e as HTMLElement));
  if (!it || it.kind !== 'bar') return '';
  last = { it, t: performance.now() };
  return `${it.label} ${pct(e as HTMLInputElement)}。可以說高一點、低一點、一半、最大、最小，或調到多少。`;
};
/** 它屬於哪一項。按下去之後設定頁可能整個重畫，所以要先問 */
export const mine = (e: Element) =>
  (e.closest('#t-set-p') && items().find(i => i.at.includes(e as HTMLElement))) || null;
/** 按了之後，它現在是什麼狀態 */
export const now = (it: Item | null, e: Element): string => {
  if (!it) return '';
  const b = (e.id && document.getElementById(e.id)) || e;
  return it.kind === 'flip'
    ? `${it.label}：${lit(b) ? '開' : '關'}`
    : it.kind === 'pick'
      ? `${it.label}：${text(e)}`
      : '';
};
const slide = (r: HTMLInputElement, a: Turn, n: number): boolean => {
  const lo = +r.min,
    hi = +r.max,
    full = r.id.startsWith('s-'), // 這些的 100% 是原本的大小，不是拉到底
    v = { up: +r.value + (full ? 0.2 : (hi - lo) / 6), down: +r.value - (full ? 0.2 : (hi - lo) / 6), max: hi, min: lo, off: lo, on: full ? 1 : +r.value, half: full ? 0.5 : (lo + hi) / 2, to: full ? n / 100 : n }[a]; // prettier-ignore
  const was = r.value;
  r.value = String(Math.min(hi, Math.max(lo, v)));
  for (const t of ['input', 'change']) r.dispatchEvent(new Event(t, { bubbles: true }));
  return r.value !== was;
};
/** 句子裡的動作：[動作, 去掉動作剩下的, 數字] */
const turn = (s: string): [Turn | '', Syl[], number][] => {
  const m = /^(.*?)(?:調到|設成|設為|設到|改成|改到|變成|到)?(?:百分之)?([\d零〇一二兩三四五六七八九十百]+)(?:%|％|趴|分)?$/.exec(s.replace(/[\s，。,.]/g, '')), // prettier-ignore
    out: [Turn | '', Syl[], number][] = [];
  if (m && !/[一]$/.test(s)) {
    const n = m[2] === '一百' ? 100 : /百/.test(m[2]) ? 100 * (spoken(m[2][0]) || 1) : spoken(m[2]);
    if (n || /^[0零〇]$/.test(m[2])) out.push(['to', bare(hear(m[1])), n]);
  }
  const a = bare(hear(s));
  for (const [k, L] of Object.entries(TURNS) as [Turn, string[]][])
    for (const w of L) {
      const i = find(a, hear(w));
      if (i < 0) continue;
      const n = hear(w).length;
      out.push([k, bare([...a.slice(0, i), ...a.slice(i + n)]), 0]);
    }
  out.push(['', a, 0]);
  // 動作說得越長越明確：「大聲一點」不要只當成「大」
  return out.sort((x, y) => x[1].length - y[1].length);
};
const match = (r: Syl[], L: Item[], min = 0.84): [Item, number] | null => {
  let best: [Item, number] | null = null;
  for (const it of L)
    for (const n of it.name) {
      const p = like(r, hear(n));
      if (p > (best?.[1] ?? min)) best = [it, p];
    }
  return best;
};
/** 照做，回傳要說的話；不是在講設定就回傳空字串 */
/** 「不對」：剛改的那一項改回去 */
export let revert: (() => string) | null = null;
const keep = (r: HTMLInputElement, was: string, it: Item) => {
  revert = () => {
    r.value = was;
    for (const t of ['input', 'change']) r.dispatchEvent(new Event(t, { bubbles: true }));
    return `改回來了，${it.label} ${pct(r)}`;
  };
};
export function adjust(s: string): string {
  revert = null;
  const L = items(),
    say = (it: Item, done: boolean) => {
      last = { it, t: performance.now() };
      const r = it.at[0] as HTMLInputElement;
      return `${it.label} ${pct(r)}${done ? '' : +r.value >= +r.max ? '，已經最大了' : +r.value <= +r.min ? '，已經最小了' : '，沒有變'}`;
    };
  if (!ui.on) ui.set(); // 沒打開過設定頁：先讓每一項顯示目前的值
  // 「畫質精緻」「流暢度三十」：項目加選項；選項名字夠特別時，單獨說也可以
  const a = bare(hear(s));
  for (const it of L)
    if (it.kind === 'pick')
      for (const b of it.at)
        for (const n of it.name)
          for (const mid of ['', '調成', '改成', '換成', '設成', '調到', '切換到', '用'])
            if (like(a, hear(n + mid + text(b))) > 0.9) {
              b.click();
              return `${it.label}：${text(b)}`;
            }
  for (const [k, r, n] of turn(s)) {
    if (!k) continue;
    if (SETS.all.some(w => like(r, hear(w)) > 0.9)) {
      // 只說「音量」：音效與配樂一起
      const two = L.filter(i => ['s-vol', 's-music'].includes(i.at[0].id));
      const did = two.map(i => slide(i.at[0] as HTMLInputElement, k, n));
      return two.map((i, j) => say(i, did[j])).join('，');
    }
    const hit = r.length ? match(r, L, 0.69) : null,
      it = hit?.[0] || (!r.length ? held() : null);
    if (!it) continue;
    if (it.kind === 'bar') {
      const r = it.at[0] as HTMLInputElement;
      keep(r, r.value, it);
      return say(it, slide(r, k, n));
    }
    if (it.kind === 'flip') {
      const want = k === 'on' ? true : k === 'off' ? false : null;
      if (want === null) continue;
      const b = it.at[0];
      if (b.matches(HAND)) return `「${it.label}」要用手按，這是瀏覽器的規定。`;
      if (lit(b) !== want) {
        b.click();
        revert = () => (b.click(), `改回來了，${now(it, b)}`);
      }
      return now(it, b) || `${it.label}：${want ? '開' : '關'}`;
    }
  }
  // 只說名字：滑桿報出現在多少；開關與按鈕要整個名字都對才按
  const only = match(a, L);
  if (only && only[1] > 0.93) {
    const [it] = only;
    if (it.kind === 'bar') return hold(it.at[0]);
    if (it.at[0].matches(HAND)) return `「${it.label}」要用手按，這是瀏覽器的規定。`;
    if (it.kind === 'pick')
      return `${it.label}現在是${text(it.at.find(lit) || it.at[0])}。可以說${it.at.map(text).join('、')}。`;
    if (it.kind === 'flip') return `${it.label}現在是${lit(it.at[0]) ? '開' : '關'}的。可以說打開或關掉${it.label}。`;
  }
  return '';
}
