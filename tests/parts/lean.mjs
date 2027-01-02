// 執行效率的底線：繪圖指令數、換恆星系不重編著色器、記憶體不會一直長
import { ok, open } from '../kit.mjs';

export default async function lean() {
  const g = await open({ query: '?q=high&foes=1', width: 320, height: 200 }), { ev } = g; await g.hold(); await ev(async () => { const u = WORLDKILN.univ; WORLDKILN.store.s.guide = 99; await WORLDKILN.gpu.warm(true); for (let i = 0; i < 600 && (u.job || u.low.length); i++) u.step(true); });
  // 最近的恆星：和老老實實全部排序的結果相同
  ok(await ev(() => { const W = WORLDKILN, u = W.univ, d = s => Math.hypot(s.x - u.gal.x, s.y - u.gal.y, s.z - u.gal.z), L = [W.HOME, ...W.stars.L.filter(o => o.l < 6 && o.al > .5).flatMap(o => o.list)].filter(s => s.id !== u.star.id).sort((a, b) => d(a) - d(b)).slice(0, 7), N = W.stars.near(u.gal, 7); return N.length === 7 && N.every((n, i) => n.s.id === L[i].id); }), '最近的七顆恆星沒有找錯');
  // 走一格再走回來：星空要和重新生成的一樣
  ok(await ev(() => { const W = WORLDKILN, S = W.stars, g = W.univ.gal.clone(), v = g.clone().set(0, 0, 0), all = () => { for (let i = 0; i < 8; i++) S.update(g, v); return S.A.map((x, i) => S.A[i | 3] ? x : 0); }, a = all(); g.x += 200; g.z -= 90; all(); g.x -= 200; g.z += 90; all(); const b = all(); for (const o of S.L) o.cells.length = 0; S.dirty(); const c = all(); return a.some(x => x) && a.every((x, i) => x === b[i] && x === c[i]); }), '星空只補新的格子，結果和整片重算相同');
  // 連換恆星系
  const go = n => ev(async n => { const W = WORLDKILN, u = W.univ, I = W.renderer.info; if (u.focus) u.dropFocus(); W.rig.mode = 'flight'; window.TRIP ||= W.stars.near(u.gal, 60).map(x => x.s); for (let i = 0; i < n; i++) { u.enter(TRIP[i]); u.step(true); u.low = []; W.rig.pos.copy(u.planets[0].pos).multiplyScalar(1.02); W.rig.vel.set(0, 0, 0); W.advance(1 / 60); await new Promise(r => requestAnimationFrame(r)); } return [I.memory.programs, I.memory.geometries, I.memory.textures]; }, n);
  const m0 = await go(12), m1 = await go(12); ok(m1[1] === m0[1] && m1[2] === m0[2], '同樣 12 個恆星系再走一遍，模型與貼圖數量不變', `${m0.slice(1)} → ${m1.slice(1)}`);
  ok(await ev(() => [...WORLDKILN.systems.recent].flatMap(s => WORLDKILN.systems.peek(s)).every(p => !p.btn || p.star === WORLDKILN.univ.star)), '離開的恆星系不留著按鈕與縮圖');
  ok(await ev(async () => { const W = WORLDKILN, u = W.univ, P = () => W.renderer.info.memory.programs, a = P(); for (const s of TRIP.slice(20, 26)) { u.enter(s); u.low = []; W.advance(1 / 60); await new Promise(r => requestAnimationFrame(r)); } return P() === a; }), '換恆星系不重編任何著色器');
  // 記憶體：只留最近的 64 個，動過手腳的一定留著
  const kept = await ev(() => { const W = WORLDKILN, u = W.univ, L = []; for (let i = 0; L.length < 90; i++) W.stars.cells(2, 100 + i, 0, 70, L); const a = W.systemOf(L[0]); a[0].st.moon = 1; W.systemOf(L[1])[0].name = 'x'; for (const s of L.slice(2, 90)) W.systemOf(s); return { n: W.systems.recent.size, a: W.systems.kept.has(a[0].star) && W.systemOf(L[0]) === a, k: W.systems.kept.size }; });
  ok(kept.n <= 64 && kept.a && kept.k < 5, '走過的恆星系只留 64 個，打掉的衛星不會復活', JSON.stringify(kept));
  await g.close('效率段');
}
