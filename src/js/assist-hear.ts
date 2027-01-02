/* ───────────── 聽到一句話之後 ─────────────
   take 收下辨識程式送來的字、follow 照著做、unsure 聽不準時反問。狀態都在 assist.ts，這裡只在函式裡用它。 */
import { normalizeVoiceText } from '../assist/voiceCommandRouter';
import { nudge as short } from '../sim/dial';
import { answer, early, sounds, verdict, plan } from '../sim/heard';
import { called, spoken } from '../sim/assist';
import { DO } from './assist-do';
import { ear } from './assist-ear';
import { lang, on, val } from './assist-opt';
import { adjustHeld, grab, held, revert, adjust, hold, mine, now } from './assist-set';
import { kin } from './assist-say';
import { sfx } from './sound';
import { map } from './map';
import { ui } from './ui';
import { assist } from './assist';
import { LINES, NAME } from '../data/assist';

const hearLen = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, '').length;
/** 畫面上那個東西叫什麼 */
const tagName = (e: Element) =>
  normalizeVoiceText(
    (e.querySelector('b,span')?.textContent || e.textContent || e.getAttribute('aria-label') || '').trim(),
  );
/** soft：字停住不動就先當作講完，辨識程式之後還會再送同一句（可能更長），做過的那段不能再做一次 */
export function take(all: string, final: boolean, also: string[] = [], soft = false): void {
  const over = () => (final && !soft ? assist.say.end() : undefined);
  if (assist.say.same(all)) return over(); // 收尾時整句被改寫：剛才已經照做了
  const words = LINES[kin.last]?.[1]; // 她說的是英文
  // 喇叭放出來的是她自己剛說的話
  if (
    words &&
    !ear.buds &&
    performance.now() < ear.deaf + 2500 &&
    normalizeVoiceText(words).includes(normalizeVoiceText(all)) &&
    all.length > 1
  )
    return ear.jot('擋掉', '像是她自己的聲音');
  let s = assist.say.rest(all);
  if (s !== all && hearLen(s) < 2 && !(held() && short(s))) return over(); // 「停火」在聽到「停」時就做了，剩下的「火」不是換武器
  const c = called(s, [...NAME.zh.ear, ...NAME.en.ear]);
  if (c.hit) {
    if (assist.nap || !c.rest) {
      if (!final) return;
      assist.nap = false;
      kin.say(c.rest ? 'hello' : 'yes');
      assist.near = performance.now() + 6000;
    }
    s = c.rest;
  } else if (assist.nap || (val('listen') === 1 && performance.now() > assist.near)) return over();
  if (s) {
    if (!ear.buds && on('duck')) sfx.heed(1.6, 0.12); // 聽到你開口：遊戲聲音先讓開
    assist.pill(`「${s}」`, 1.8);
    if (assist.obey(s, final, also)) {
      assist.say.took(all);
      assist.spoke = true;
    } else if (final) assist.lost(s, c.hit || val('listen') === 2);
  }
  over();
}
export function unsure(s: string, called: boolean) {
  if (ear.echo()) return ear.jot('擋掉', s); // 多半是喇叭裡她自己的聲音
  const zh = lang('say') === 'zh',
    v = zh ? verdict(s) : null,
    g = v?.g || (zh ? null : assist.maybe);
  if (held() && s.length < 6) {
    // 選好一項卻沒聽懂：別沒反應，告訴他怎麼說比較清楚
    ear.jot('沒聽懂', s);
    assist.pill(`聽到「${s}」。要改${held()!.label}，說「${held()!.kind === 'flip' ? '打開」或「關掉' : '高一點」或「低一點'}」`, 3.5); // prettier-ignore
    return;
  }
  if (g) {
    const name = assist.nameOf(g);
    ear.jot('反問', name);
    assist.wait = { g, until: performance.now() + 9000 };
    kin.tell(zh ? `我聽到「${s}」。是要「${name}」嗎？` : `I heard "${s}". Did you mean "${name}"?`);
    assist.toast(zh ? `是要「${name}」嗎？` : `${name}?`, 9, [
      [zh ? '對' : 'Yes', () => assist.reply(1)],
      [zh ? '不是' : 'No', () => assist.reply(-1)],
    ]);
  } else if (called) kin.say('huh');
  else ear.jot('沒聽懂', s);
  if (!g && !called && s.length < 9)
    assist.pill(zh ? `聽到「${s}」，還聽不懂。可以說「可以說什麼」` : `"${s}"? Say "help"`, 3);
}
export function follow(s: string, final: boolean, also: string[] = []): boolean {
  if (assist.wait) {
    const a = performance.now() < assist.wait.until ? answer(s) : 0;
    if (a && final) return (assist.reply(a), true);
    if (a) return false;
  }
  // 話還沒說完，聽起來像在說選好的那一項：等他說完，別先搶去做別的（「多」像「躲」）
  const tag = assist.show && !!assist.list[spoken(s) - 1]; // 畫面上有這個號碼：是在叫號碼，不是調到多少
  if (!final && ui.on && !tag && held() && short(s)) return false;
  // 已經選好設定裡的一項：「高」「再大一點」「關」就是在說它。選的時候就是要改它，所以比別的意思優先
  if (final && !tag && held() && answer(s) >= 0)
    for (const t of [s, ...also]) {
      const v = verdict(t),
        said = adjustHeld(t, v?.how === 'do' && v.g.whole);
      if (!said) continue;
      ear.jot('改設定', said);
      kin.hush();
      assist.toast();
      assist.pill(`「${s}」→ ${said}`, 3);
      kin.tell(said);
      return true;
    }
  // 「不對」：把剛才改的換回去
  if (final && answer(s) < 0) {
    if (revert) return (kin.tell(revert()), true);
    if (assist.back()) return (kin.say('back'), true);
  }
  // 一口氣說好幾件事：「冰凍，然後閃避」。中間有目標的整句一起看（「瞄主砲然後開火」）
  const L = final && !assist.show && !plan(s)?.p.aim ? s.split(/然後|接著|再來|[，。,]/).filter(Boolean) : [];
  if (L.length > 1 && L.every(x => verdict(x)?.how === 'do')) return (L.forEach(x => assist.obey(x, true)), true);
  // 「三號」隨時是第三把；清單開著時只說「三」也行。選單開著時，數字是選單上的項目
  const num = final && !ui.on && !map.on && (/號/.test(s) || performance.now() < assist.open6) ? spoken(s) : 0;
  if (num && num < 7 && !assist.show && assist.can() && assist.pick(num - 1)) return true;
  if (assist.show) {
    const n = final ? spoken(s) : 0,
      t = normalizeVoiceText(s),
      e = n
        ? assist.list[n - 1]
        : final && t.length > 1
          ? assist.list.find(e => tagName(e).startsWith(t) || (/[^\x00-\x7f]/.test(t) && sounds(tagName(e), t)))
          : undefined;
    if (e) {
      kin.hush();
      assist.pill(`「${s}」→ ${tagName(e) || n}`, 2.4);
      // 滑桿：先報出現在多少，再等他說高低
      const bar = hold(e),
        it = mine(e),
        nm = tagName(e),
        was = e.matches('[role=tab][aria-selected=true],[aria-pressed=true],[aria-current],.on') && it?.kind !== 'flip';
      // 這兩顆可能按了也沒有用，說清楚為什麼
      const own = { pGo: 'dash', pLock: 'lock', bSlash: 'slash', bCam: 'photo' }[e.id];
      if (own) return (kin.say(DO[own]()), true);
      if (!bar) assist.tap(e);
      if (it && !bar) grab(it);
      const same = was && e.isConnected && e.matches('[aria-selected=true],[aria-pressed=true],[aria-current],.on'),
        said = bar || (same ? `已經是「${nm}」了。` : now(it, e)) || (e.closest('#jumps') ? `${nm}。` : '');
      if (said) kin.tell(said);
      return true;
    }
  }
  // 中文照聲音與意思比；純英文的走原本的比對
  if (lang('say') === 'zh' && /[^\x00-\x7f]/.test(s)) {
    let g = early(s);
    if (!g && final)
      // 辨識程式也會附上它猜的其他字：第一個聽不懂，就看別的
      for (const t of [s, ...also]) {
        const v = verdict(t);
        if (v?.how === 'do' && v.g.whole) {
          g = v.g;
          break;
        }
        const said = adjust(t);
        if (said) {
          ear.jot('改設定', said);
          kin.hush();
          assist.wait = null;
          assist.toast();
          assist.pill(`「${s}」→ ${said}`, 3);
          kin.tell(said);
          return true;
        }
        if (v?.how === 'do') {
          g = v.g;
          break;
        }
      }
    // 她正在說話時，句子要乾淨才算，免得把喇叭的聲音當成命令
    if (!g || (ear.echo() && !g.whole && g.p < 0.95)) return false;
    kin.hush();
    assist.wait = null;
    assist.toast();
    assist.pill(`「${s}」→ ${assist.nameOf(g)}`, 2.4);
    assist.act(g);
    return true;
  }
  const r = assist.router.routeLocal({
      transcript: s,
      isFinal: final,
      timestampSec: performance.now() / 1000,
      safety: 'OK',
    }),
    ev = r.event;
  assist.maybe =
    !ev && final && r.bestCandidateId && r.bestScore > 0.55 && s.length < 24
      ? { id: r.bestCandidateId, p: r.bestScore, go: false, whole: false }
      : null;
  if (!ev) return r.deduplicated;
  kin.hush();
  const g = { id: ev.commandId, p: 1, go: ev.triggerMode === 'ACTIVATE', whole: true };
  assist.pill(`「${s}」→ ${assist.nameOf(g)}`, 2.4);
  assist.act(g);
  return true;
}
