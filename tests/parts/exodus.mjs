import { ok, open } from '../kit.mjs';

export default async function exodus() {
  const g = await open(), { p, ev, adv, fire } = g; await g.hold(); await p.mouse.move(500, 300);
  // 人口分布讀回來之前不能先挑城市，否則整顆星都不會有船
  const early = await ev(() => { const W = WORLDKILN, X = W.exodus; W.scars.owed++; X.p = null; W.advance(1 / 60); const none = !X.p; W.scars.owed--; return none; }); ok(early, '人口還沒讀齊時先不挑城市'); await ev(() => WORLDKILN.scars.wait()); await adv(20);
  const a = await ev(() => { const X = WORLDKILN.exodus, k = X.at[2].array; let hop = 0, out = 0; for (let i = 0; i < X.max; i++) if (X.at[0].array[i * 4 + 3] >= 0) k[i * 4 + 3] ? hop++ : out++; return { city: X.city.length, hop, out, vis: X.mesh.visible, off: X.city.filter(c => Math.abs(c.n.length() - 1) > 1e-3).length }; });
  ok(a.city === 220 && !a.off && a.hop > 4 && !a.out && a.vis, '平時城市之間有航班，沒有人在逃', `${a.hop} 班`);
  await fire('3', 480, 300); await adv(3.2); const alive = await ev(() => WORLDKILN.game.alive), tip = await ev(() => document.querySelector('#tip')?.textContent || ''); await adv(9);
  const b = await ev(() => { const W = WORLDKILN, X = W.exodus, N = X.at[0].array, K = X.at[2].array, S = W.scars.scar.d; let near = 0, n = 0, bad = 0; for (let i = 0; i < X.max; i++) if (N[i * 4 + 3] >= 0 && K[i * 4 + 3] === 0) { n++; const d = N[i * 4] * W.scars.last.x + N[i * 4 + 1] * W.scars.last.y + N[i * 4 + 2] * W.scars.last.z; if (d > .2) near++; } for (const at of X.at) for (const v of at.array) if (!Number.isFinite(v)) bad++; return { n, near, bad, ships: X.ships, alive: W.game.alive, told: W.store.s.guideFolk, dead: X.city.filter(c => !X.up(c)).length }; });
  ok(b.ships >= 5 && b.near / b.n > .6 && !b.bad, '挨打後撤離船從附近還在的城市起飛', `${b.ships} 艘，${b.near}／${b.n} 在附近`); ok(b.alive <= alive && b.alive > alive * .97, '撤離只是畫面，不會改人口數字'); ok(b.told === 1, '第一次撤離有提示', tip); ok(b.dead > 0, '被打中的城市不再起飛', `${b.dead}／220 座`);
  const c = await ev(() => { const W = WORLDKILN, X = W.exodus; X.fear = 0; W.game.integrity = 40; const s = X.ships; for (let i = 0; i < 600; i++) W.advance(1 / 60); const flow = X.ships - s; W.scars.scar.d.fill(255); const t = X.ships; for (let i = 0; i < 300; i++) W.advance(1 / 60); const none = X.ships - t; W.scars.clear(); return { flow, none }; }); ok(c.flow > 4 && c.none === 0, '傷重的星球持續有人離開；城市全毀就不再有船', `10 秒 ${c.flow} 艘`);
  const d = await ev(async () => { const W = WORLDKILN, X = W.exodus, u = W.univ, q = u.planets[0]; u.dropFocus(); X.update(0); const off = !X.mesh.visible && !X.p; u.finish(q); u.setFocus(q); await W.scars.wait(); W.advance(1 / 60); return { off, p: X.p === q, fear: X.fear, ships: X.ships }; }); ok(d.off && d.p && !d.fear && !d.ships, '離開星球就收乾淨，換一顆重新開始'); await g.close('撤離段');
}
