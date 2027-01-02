import { ok, open } from '../kit.mjs';

export default async function react() {
  const g = await open({ query: '?foes=0' }), { ev } = g; await g.hold(); await g.adv(1);
  const r = await ev(async () => { const W = WORLDKILN, u = W.univ, out = []; const go = async q => { if (u.focus !== q) { u.dropFocus(); u.finish(q); u.setFocus(q); } u.finish(q); await W.scars.wait(); /* 雜訊還沒讀回來時坑是整整齊齊的圓，面積會多算一半 */ for (let k = 0; k < 90; k++) W.advance(1 / 60); };
    const far = i => { const s = W.stars.near(u.gal, 400).map(x => x.s).find(s => !W.info(s).kind && W.systemOf(s).some(p => p.type === i)); u.dropFocus(); u.enter(s); return u.planets.find(p => p.type === i); };
    const home = u.planets.slice(); for (let i = 0; i < W.PLANETS.length; i++) { const q = i < 5 ? home.find(p => p.type === i) : far(i); await go(q); W.game.integrity = 100; W.react.reset(q); const n0 = W.react.count, n = W.scars.last.clone(); const hot = W.PLANETS[i].forge ? { warm: 1 } : {}, less = (W.PLANETS[i].forge ? .45 : 1) * q.tough; W.damage({ area: 0, deep: 0, kill: 0, ...hot }, 5 * less); W.advance(1 / 60); const early = W.react.count - n0; W.damage({ area: 0, deep: 0, kill: 0, ...hot }, 13 * less); const i0 = W.game.integrity, s0 = W.scars.stamps; for (let k = 0; k < 480; k++) W.advance(1 / 60);
      out.push({ type: u.focus.type, early, hit: W.react.count - n0, lost: i0 - W.game.integrity, dug: W.scars.stamps - s0, tip: Object.keys(W.store.s.ev).length === i + 1, left: W.react.q.length, sum: W.react.sum, last: n.angleTo(W.scars.last) }); } return out; });
  ok(r.every((x, i) => x.type === i && x.early === 0 && x.hit === 1 && x.dug > 0), '每一型星球打到一定程度各觸發一次反應，沒打夠不會觸發', r.map(x => `${x.type}:${x.early}/${x.hit}/${x.dug}`).join('、'));
  ok(r.every(x => x.lost > .2 && x.lost < (x.type === 9 ? 13 : 5)), '反應的傷害只是點綴，單次不超過 5%；甲烷星燒掉天空一生一次，不超過 13%', r.map(x => x.lost.toFixed(2)).join('、'));
  ok(r.every(x => x.sum < 1.5 && x.left === 0 && x.last < 1e-4), '反應不會自己引發下一次（只有落石算一點點），也不會改變最後中彈的位置', r.map(x => `${x.sum.toFixed(2)}/${x.left}/${x.last.toFixed(3)}`).join('、')); ok(r.every(x => x.tip), '每型第一次都有提示');
  ok(await ev(() => { const W = WORLDKILN; W.game.integrity = 100; W.react.cd = 0; W.damage({ area: 0, deep: 0, kill: 0 }, 9 * W.game.planet.tough); for (let k = 0; k < 6; k++) W.advance(1 / 60); const a = W.react.q.length, p = W.univ.focus; dispatchEvent(new KeyboardEvent('keydown', { key: 'r' })); W.advance(1 / 60); return a > 0 && W.react.q.length === 0 && W.react.sum === 0; }), '重建星球會立刻停掉進行中的反應');
  await g.close('星球反應段');
}
