/* ───────────── 聽懂中文 ─────────────
   語音辨識給的是字，這裡比的是「聲音」和「意思」，不看字是否相同，全部在本機算。
   聲音：每個字換成讀音（src/data/sounds.ts）。同音幾乎滿分；ㄣㄥ、ㄓㄗ、ㄔㄘ、ㄕㄙ、ㄌㄋ、ㄌㄖ、ㄈㄏ 分不清也算對，只扣一點。
   意思：先去掉「幫我」「一下」這種客氣話，再把動詞拆出來，剩下的和名詞比。所以「開啟地圖」「看星圖」「把地圖打開」是同一件事，不必一句一句列。
   judge() 回傳最像的那個動作與把握；夠不夠做、要不要反問，由 verdict() 決定。 */
import { ARMS, ORDERS, WORDS } from '../data/assist';
import { SOUNDS } from '../data/sounds';

export type Syl = { c: string; s: string; f: string };
export type Way = '' | 'open' | 'shut' | 'use' | 'pick' | 'not';
export interface Guess {
  id: string;
  /** 把握，0…1 */
  p: number;
  /** 武器：直接發射，不只是換過去 */
  go: boolean;
  /** 整句剛好就是這個說法 */
  whole: boolean;
}

/** 把容易混的音併成一個 */
export const fold = (s: string) =>
  s
    .replace(/^([zcs])h/, '$1')
    .replace(/^hui$/, 'fei')
    .replace(/^hun$/, 'fen')
    .replace(/^hu(?=.)/, 'f')
    .replace(/^hu$/, 'fu')
    .replace(/^[nr]/, 'l')
    .replace(/([aei])ng$/, '$1n');
const say = new Map<string, string>();
const learn = () => {
  if (!say.size)
    for (const l of SOUNDS.split('\n')) {
      const k = /^[a-z]+/.exec(l)![0];
      for (const c of l.slice(k.length)) say.set(c, k);
    }
};
const memo = new Map<string, Syl[]>();
export const hear = (t: string): Syl[] => {
  learn();
  let L = memo.get(t);
  if (L) return L;
  L = [...t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')].map(c => {
    const s = say.get(c) || c;
    return { c, s, f: fold(s) };
  });
  if (memo.size > 3000) memo.clear();
  memo.set(t, L);
  return L;
};
const head = (f: string) => /^[^aeiouv]*/.exec(f)![0];
/** 兩個字的聲音有多像 */
const near = (a: Syl, b: Syl): number => {
  if (a.c === b.c) return 1;
  if (a.s === b.s) return 0.97;
  if (a.f === b.f) return 0.9;
  const x = head(a.f),
    y = head(b.f);
  return (x && x === y) || a.f.slice(x.length) === b.f.slice(y.length) ? 0.4 : 0;
};
/** 整句比整句 */
export const like = (a: Syl[], b: Syl[]): number => {
  const n = a.length,
    m = b.length;
  if (!n || !m || Math.abs(n - m) > 2) return 0;
  let row = b.map((_, j) => j + 1);
  row.unshift(0);
  for (let i = 1; i <= n; i++) {
    const now = [i];
    for (let j = 1; j <= m; j++)
      now[j] = Math.min(row[j] + 1, now[j - 1] + 1, row[j - 1] + 1 - near(a[i - 1], b[j - 1]));
    row = now;
  }
  return 1 - row[m] / Math.max(n, m);
};
/** 句子裡夾著它：佔得越少越沒把握 */
const within = (a: Syl[], b: Syl[]): number => {
  const m = b.length;
  if (a.length <= m) return 0;
  if (m < 2) return a.length < 4 && a.some(x => x.c === b[0].c) ? 0.64 : 0; // 單獨一個字：短句裡有同一個字才算
  let best = 0,
    n = 0;
  for (let i = 0; i + m <= a.length; i++) {
    let q = 0;
    for (let j = 0; j < m; j++) q += near(a[i + j], b[j]);
    q /= m;
    if (q < 0.88) continue;
    best = Math.max(best, q);
    n++;
    i += m - 1;
  }
  return best * (0.8 + (0.18 * Math.min(a.length, n * m)) / a.length);
};
const starts = (a: Syl[], b: Syl[], at = 0) =>
  a.length >= at + b.length && b.every((s, j) => near(a[at + j], s) >= (b.length > 1 ? 0.97 : 1)); // 單獨一個字的太容易撞音，要字也對
/** 句子裡從第幾個字開始是它，沒有就是 -1 */
export const find = (a: Syl[], b: Syl[]): number => {
  for (let i = 0; i + b.length <= a.length; i++) if (starts(a, b, i)) return i;
  return -1;
};
const LEAD = ['請', '快', '把', '再', '先', '給', '嗯']; // 只會在句首，放在句尾的多半是別的字（射線的線聽起來像先）
/** 去掉頭尾的客氣話 */
export const bare = (a: Syl[]): Syl[] => {
  for (let again = true; again;) {
    again = false;
    for (const w of WORDS.fill) {
      const b = hear(w);
      if (a.length <= b.length) continue;
      if (starts(a, b)) ((a = a.slice(b.length)), (again = true));
      else if (!LEAD.includes(w) && starts(a, b, a.length - b.length)) ((a = a.slice(0, -b.length)), (again = true));
    }
  }
  return a;
};
/** 拆出動詞：[哪一類, 剩下的] */
const split = (a: Syl[]): [Way, Syl[]][] => {
  const out: [Way, Syl[]][] = [['', a]];
  for (const way of ['not', 'open', 'shut', 'use', 'pick'] as const)
    for (const w of WORDS[way]) {
      const b = hear(w);
      if (a.length <= b.length) continue;
      if (starts(a, b)) out.push([way, bare(a.slice(b.length))]);
      else if (way !== 'not' && starts(a, b, a.length - b.length)) out.push([way, bare(a.slice(0, -b.length))]);
    }
  return out;
};
const PAGES = ['map', 'arms', 'set', 'codex'];
export function judge(text: string): Guess[] {
  const all = hear(text),
    a = bare(all),
    best = new Map<string, Guess>(),
    put = (id: string, p: number, go = false, whole = false) => {
      const k = best.get(id);
      if (p > 0.3 && (!k || p > k.p)) best.set(id, { id, p, go, whole });
    };
  if (!a.length) return [];
  const ways = split(a),
    no = ways.filter(w => w[0] === 'not');
  for (const [id, o] of Object.entries(ORDERS))
    for (const z of o.zh) {
      const b = hear(z),
        p = Math.max(like(all, b), like(a, b));
      put(id, p, false, p > 0.96);
      if (!no.length) put(id, within(a, b));
    }
  // 「不要開火」「別用雷射」：說的是停
  for (const r of no.flatMap(w => split(w[1]).map(x => x[1])))
    for (const z of [...ORDERS.fire.zh, ...Object.values(ARMS).flatMap(o => o.zh)])
      put('cease', like(r, hear(z)) * 0.98);
  for (const [way, r] of ways) {
    if (way === 'not' || !r.length) continue;
    for (const [id, o] of Object.entries(ORDERS))
      for (const n of o.n || []) {
        const b = hear(n),
          p = Math.max(like(r, b), no.length ? 0 : within(r, b)) * (way ? 0.98 : 0.96);
        if (way === 'shut') {
          if (PAGES.includes(id)) put('close', p);
          else if (o.shut) put(o.shut, p);
        } else if (!way || way === 'open' || way === 'pick') put(id, p);
      }
    for (const [id, o] of Object.entries(ARMS))
      for (const n of o.zh) {
        const b = hear(n),
          p = like(r, b);
        if (way !== 'shut')
          put(
            'arm-' + id,
            Math.max(p, no.length ? 0 : within(r, b)) * (way ? 0.99 : 1),
            way === 'use',
            !way && p > 0.96,
          );
      }
  }
  return [...best.values()].sort((x, y) => y.p - x.p);
}
/** 收不回來的：要夠確定才做，差一點就先問 */
const hot = (g: Guess) => g.go || ['fire', 'slash', 'next', 'again'].includes(g.id),
  calm = (g: Guess) => ['stop', 'cease', 'pause', 'halt'].includes(g.id);
/** do＝照做，ask＝先問一聲，null＝不理。
    使用者定的：切錯武器比用不出來好。所以切換類的挑最像的直接做，說「不對」就換回；叫停的最寬。 */
export function verdict(text: string, L = judge(text)): { how: 'do' | 'ask'; g: Guess } | null {
  const g = L[0];
  if (!g) return null;
  const short = bare(hear(text)).length <= 8;
  if (hot(g)) {
    const gap = g.p - (L[1]?.p ?? 0);
    if (g.p >= 0.88 && (gap > 0.03 || g.p > 0.96)) return { how: 'do', g };
    return g.p >= 0.6 && short ? { how: 'ask', g } : null;
  }
  return g.p >= 0.86 || (short && g.p >= (calm(g) ? 0.58 : 0.62)) ? { how: 'do', g } : null;
}
/** 還沒說完的時候能不能先做：整句剛好是一個說法，而且後面不會再接成別的 */
export function early(text: string): Guess | null {
  const g = judge(text)[0];
  if (!g?.whole || g.p < (hot(g) ? 0.999 : 0.97)) return null; // 草稿常會改字：收不回來的要字也對
  if (calm(g)) return g; // 叫停的不等
  const a = hear(text),
    more = (w: string) => {
      const b = hear(w);
      return b.length > a.length && starts(b, a);
    };
  for (const k of ['fill', 'open', 'shut', 'use', 'pick', 'not'] as const)
    if (WORDS[k].some(w => starts(a, hear(w)) && a.length === hear(w).length)) return null;
  for (const o of [...Object.values(ORDERS), ...Object.values(ARMS)]) if (o.zh.some(more)) return null;
  return g;
}
const is = (t: string, L: string[]) => {
  const a = hear(t);
  return L.some(w => like(a, hear(w)) > 0.94);
};
/** 回答「是要……嗎」：1 對，-1 不是，0 沒在回答 */
export const answer = (t: string): number => (is(t, WORDS.no) ? -1 : is(t, WORDS.yes) ? 1 : 0);
/** 聽起來是不是以這個開頭（選單裡用名字點按鈕） */
export const sounds = (name: string, t: string) => starts(hear(name), bare(hear(t)));
