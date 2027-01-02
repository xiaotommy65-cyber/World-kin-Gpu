/* ───────────── 聽懂中文 ─────────────
   語音辨識給的是字，這裡比的是「聲音」和「意思」，不看字是否相同，全部在本機算。
   聲音：每個字換成讀音（src/data/syllables.ts）。同音幾乎滿分；ㄣㄥ、ㄓㄗ、ㄔㄘ、ㄕㄙ、ㄌㄋ、ㄌㄖ、ㄈㄏ 分不清也算對，只扣一點。
   意思：先去掉「幫我」「一下」這種客氣話，再把動詞拆出來，剩下的和名詞比。所以「開啟地圖」「看星圖」「把地圖打開」是同一件事，不必一句一句列。
   judge() 回傳最像的那個動作與把握；夠不夠做、要不要反問，由 verdict() 決定。 */
import { AIMS, ARMS, DEEDS, ORDERS, WORDS } from '../data/assist';
import { SOUNDS } from '../data/syllables';

/** o 是另一個讀音（音樂、快樂；調高、調查） */
export type Syl = { c: string; s: string; f: string; o?: string };
const TWO: Record<string, string> = { 樂: 'le', 調: 'diao', 重: 'chong', 還: 'hai', 度: 'duo' };
export type Way = '' | 'open' | 'shut' | 'use' | 'pick' | 'not';
/** 一句話拆成的三樣：換哪把、瞄哪裡、打不打 */
export interface Plan {
  gun?: string;
  aim?: string;
  go: boolean;
  slash?: boolean;
}
export interface Guess {
  id: string;
  /** 把握，0…1 */
  p: number;
  /** 武器：直接發射，不只是換過去 */
  go: boolean;
  /** 整句剛好就是這個說法 */
  whole: boolean;
  plan?: Plan;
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
    return { c, s, f: fold(s), o: TWO[c] };
  });
  if (memo.size > 3000) memo.clear();
  memo.set(t, L);
  return L;
};
const head = (f: string) => /^[^aeiouv]*/.exec(f)![0];
/** 兩個字的聲音有多像 */
const near = (a: Syl, b: Syl): number => {
  if (a.c === b.c) return 1;
  if (a.s === b.s || (a.o && a.o === b.s) || (b.o && a.s === b.o)) return 0.97;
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
/** 去掉已經認出來的一段 */
const cut = (a: Syl[], i: number, n: number) => [...a.slice(0, i), ...a.slice(i + n)];
/** 從第 i 個字起的 n 個字，是不是落在一個更長的名字裡 */
const covers = (a: Syl[], b: Syl[], i: number, n: number) => {
  for (let j = Math.max(0, i + n - b.length); j <= i; j++) if (starts(a, b, j)) return true;
  return false;
};
/** 這幾個字裡最長的那一個。單字要字也對 */
const longest = (a: Syl[], L: string[]): [string, number] | null => {
  let best: [string, number] | null = null;
  for (const w of L) {
    const i = find(a, hear(w));
    if (i >= 0 && w.length > (best?.[0].length || 0)) best = [w, i];
  }
  return best;
};
/** 目標前面的「那座」「這台」不影響意思 */
const MEAS = '那這哪座顆個台臺架艘位邊的';
/** 辨識常把單獨一個「打」寫成「大」或「達」：緊貼著目標、前面又沒有別的話（或只有武器）時才改回來 */
const SLIP: Record<string, string> = { 大: '打', 達: '打', 搭: '打', 答: '打', 哄: '轟', 烘: '轟', 社: '射', 設: '射', 涉: '射', 攝: '射' }; // prettier-ignore
const armed = (a: Syl[]) => Object.values(ARMS).some(o => o.zh.some(z => z.length > 1 && find(a, hear(z)) >= 0));
const mendVerb = (a: Syl[]): Syl[] => {
  const fix = (a: Syl[], k: number) => {
    const to = k >= 0 && SLIP[a[k].c];
    return to && (k === 0 || armed(a.slice(0, k))) ? [...a.slice(0, k), ...hear(to), ...a.slice(k + 1)] : a;
  };
  if (a.length > 2 && armed(a.slice(0, -1))) a = fix(a, a.length - 1); // 「用黑洞達」
  const t = longest(a, Object.values(AIMS).flatMap(o => o.zh.filter(z => z.length > 1))); // prettier-ignore
  if (!t || t[1] < 1) return a;
  let k = t[1];
  while (k > 1 && MEAS.includes(a[k - 1].c)) k--;
  return fix([...a.slice(0, k), ...a.slice(t[1])], k - 1);
};
/** 一句話裡有目標、武器、動作：「用冰凍瞄主砲」「換黑洞打城市」。三樣各自找，順序不拘，不必把組合一句一句列。
    left 是剩下幾個認不得的字，越多越可能只是在聊天 */
export function plan(text: string): { p: Plan; left: number } | null {
  if (!/[^\x00-\x7f]/.test(text)) return planEn(text);
  let a = mendVerb(bare(hear(text)));
  const all = a,
    said = text;
  if (WORDS.not.some(w => starts(a, hear(w))) || WORDS.shut.some(w => starts(a, hear(w)))) return null;
  // 「發射石頭」是武器，「打石頭」才是目標
  const acts = [...DEEDS.hit.filter(w => w !== '發射'), ...DEEDS.aim, ...DEEDS.both, ...DEEDS.slash];
  const guns = Object.values(ARMS).flatMap(o => o.zh),
    /** 字面上就是武器名字的那幾格：「換成石頭」的成石聽起來像城市 */
    sure = guns.filter(z => z.length > 1 && text.includes(z)),
    mine = (i: number, n: number, z: string) =>
      a.slice(i, i + n).some((x, j) => x.c !== z[j]) &&
      sure.some(w => {
        const k = find(a, hear(w));
        return k >= 0 && k < i + n && k + w.length > i;
      });
  let aim: { id: string; i: number; n: number; v: string } | null = null;
  for (const [id, o] of Object.entries(AIMS))
    for (const z of o.zh) {
      const b = hear(z);
      for (let i = 0; i + b.length <= a.length; i++) {
        if (
          !starts(a, b, i) ||
          sure.some(z => z.length > b.length && covers(a, hear(z), i, b.length)) ||
          mine(i, b.length, z)
        )
          continue; // 微型黑洞的微型聽起來像衛星
        // 動詞緊貼在前面的才是目標；「隕石」「星球」太常出現在別的話裡，一定要有動詞
        const pre = a.slice(0, i),
          v =
            acts
              .filter(w => {
                const k = hear(w),
                  at = pre.length - k.length;
                return (
                  at >= 0 &&
                  (starts(pre, k, at) || (DEEDS.aim.includes(w) && k.every((x, j) => near(pre[at + j], x) > 0.96)))
                );
              })
              .sort((x, y) => y.length - x.length || +said.includes(y) - +said.includes(x))[0] || '';
        if (id === 'rock' && /發射|射出|丟|換/.test(text)) continue;
        // 動詞也可能在後面：「把敵機打下來」「對地表開火」
        const after = DEEDS.hit.some(w => w.length > 1 && text.includes(w)) || /[打轟射炸][下掉爆死]/.test(text),
          lone = id === 'foe' && i === 1 && a.length === b.length + 1;
        if (!v && !after && !lone && ['rock', 'land', 'foe', 'moon'].includes(id)) continue;
        if (!aim || (v && !aim.v) || (!!v === !!aim.v && b.length > aim.n)) aim = { id, i, n: b.length, v };
      }
    }
  const p: Plan = { go: false };
  let verb = aim?.v || '';
  // 「冰凍主砲」的凍是武器名字的一部分，不是叫你動手
  if (aim && DEEDS.both.includes(verb)) {
    const L = a.slice(0, aim.i);
    if (Object.values(ARMS).some(o => o.zh.some(z => z.length > verb.length && z.length <= L.length && !DEEDS.both.includes(z) && find(L, hear(z)) === L.length - z.length))) verb = ''; // prettier-ignore
  }
  if (aim) {
    p.aim = aim.id;
    a = cut(a, aim.i - verb.length, aim.n + verb.length);
  }
  const gun = (L: Syl[]) => {
    let best: [string, string, number] | null = null;
    for (const [id, o] of Object.entries(ARMS)) {
      const w = longest(L, o.zh);
      if (w && w[0].length > (best?.[1].length || 0)) best = [id, ...w];
    }
    return best;
  };
  const hits = (L: string[]) => {
    for (let w; (w = longest(a, L)); a = cut(a, w[1], w[0].length)) {
      if (w[0] === '打' && a[w[1] + 1]?.c === '開') break;
      p.go = true;
    }
  };
  // 字完全一樣的武器名字先留著：「發射機槍」中間聽起來有個「射擊」
  hits(DEEDS.hit.filter(w => w.length > 1 && (!sure.length || text.includes(w)))); // 先拿掉「開火」，火才不會被當成閃焰
  const slot = /([一二兩三四五六1-6])號/.exec(text),
    g = slot ? null : gun(a);
  if (slot) {
    p.gun = '#' + ('一二三四五六'.indexOf(slot[1].replace('兩', '二')) + 1 || slot[1]);
    a = a.filter(x => !slot[0].includes(x.c));
  }
  if (g) {
    p.gun = g[0];
    a = cut(a, g[2], g[1].length);
  } else if (DEEDS.both.includes(verb)) p.gun = Object.keys(ARMS).find(k => ARMS[k].zh.includes(verb)); // 「砸城市」
  // 剩下的字裡再找動詞：「瞄主砲然後開火」「黑洞開火」
  hits(DEEDS.hit);
  if (DEEDS.hit.includes(verb) || DEEDS.both.includes(verb)) p.go = true;
  if (DEEDS.slash.includes(verb)) p.slash = true;
  const w = longest(a, [...WORDS.pick, ...DEEDS.aim]);
  if (w) a = cut(a, w[1], w[0].length);
  verb ||= w?.[0] || '';
  a = bare(a);
  const left = a.filter(x => !'用把的去給再就然後並且來到它那座個顆架艘一下請幫我對著朝向'.includes(x.c)).length;
  // 「聊城市」「做敵機」：一個聽不清楚的字加上目標，當成瞄準。只是轉過去看，不會開火
  const blur = all.length === aim?.n! + 1 && aim!.i === 1;
  if (p.aim) return (verb || p.gun || p.go || blur || all.length === aim!.n) && left < 4 ? { p, left } : null;
  return p.gun && p.go && left < 2 ? { p, left } : null;
}
const planEn = (text: string): { p: Plan; left: number } | null => {
  const t = ` ${text.toLowerCase().replace(/[^a-z ]/g, '')} `,
    pick = (T: Record<string, { en: string[] }>) =>
      Object.entries(T)
        .flatMap(([id, o]) => o.en.map(w => [id, w] as const))
        .filter(x => t.includes(` ${x[1]} `))
        .sort((x, y) => y[1].length - x[1].length)[0]?.[0];
  const verb = / (fire|shoot|hit|attack|destroy|blast) /.test(t),
    look = / (aim|target|lock|look|face) /.test(t),
    aim = pick(AIMS),
    gun = pick(ARMS);
  return aim && (verb || look) && t.split(' ').length < 13 ? { p: { aim, gun, go: verb }, left: 0 } : null;
};
/** 收不回來的：要夠確定才做，差一點就先問 */
const hot = (g: Guess) => g.go || ['fire', 'slash', 'next', 'again'].includes(g.id),
  calm = (g: Guess) => ['stop', 'cease', 'pause', 'halt'].includes(g.id);
/** do＝照做，ask＝先問一聲，null＝不理。
    使用者定的：切錯武器比用不出來好。所以切換類的挑最像的直接做，說「不對」就換回；叫停的最寬。 */
export function verdict(text: string, L = judge(text)): { how: 'do' | 'ask'; g: Guess } | null {
  const g = L[0];
  if (!g?.whole || g.p < 0.96 || text[0] === '打') {
    const q = plan(text);
    // 只有武器加發射：和「發射黑洞」一樣
    if (q && !q.p.aim && q.p.gun && q.p.gun[0] !== '#')
      return { how: 'do', g: { id: 'arm-' + q.p.gun, p: 0.97, go: true, whole: false } };
    if (q)
      return {
        how: q.p.go && q.left > 2 ? 'ask' : 'do',
        g: { id: 'plan', p: 1 - q.left * 0.05, go: q.p.go, whole: false, plan: q.p },
      };
  }
  if (!g) return null;
  const short = bare(hear(text)).length <= 8;
  if (g.id === 'slash' && /[嗎呢了]$/.test(text) && !/[刀砍斬]/.test(text)) return null; // 「到了嗎」不是刀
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
