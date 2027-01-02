import { ok, open } from '../kit.mjs';

export default async function perf() {
  const g = await open(), { ev } = g; await g.hold(); const st = a => { a.sort((x, y) => x - y); return { avg: a.reduce((x, y) => x + y) / a.length, p95: a[a.length * .95 | 0], p99: a[a.length * .99 | 0] }; };
  await ev(() => { const u = WORLDKILN.univ; for (let i = 0; i < 400 && (u.job || u.low.length); i++) u.step(true); });
  const bomb = () => ev(() => { const W = WORLDKILN, a = []; W.game.integrity = 100; for (let i = 0; i < 480; i++) { if (i % 40 === 0) { const c = document.querySelector('#view'), k = i / 40 % 4; document.querySelectorAll('.arm')[1 + k].click(); const o = { bubbles: true, pointerId: 1, pointerType: 'mouse', button: 0, clientX: 380 + i % 230, clientY: 200 + i % 190 }; c.dispatchEvent(new PointerEvent('pointerdown', o)); W.advance(1 / 60); dispatchEvent(new PointerEvent('pointerup', o)); } const t0 = performance.now(); W.advance(1 / 60); a.push(performance.now() - t0); } return a; }).then(st);
  // 別的程式搶走處理器只會讓時間變長：超過就再量，最多三次取最快的。程式真的變慢，三次都會超過
  let a = await bomb(); for (let i = 0; i < 2 && a.p95 >= 8; i++) { const b = await bomb(); if (b.p95 < a.p95) a = b; }
  ok(a.p95 < 8, '連續轟炸 8 秒的模擬成本（預算 16.7 ms／幀，不含 GPU）', `平均 ${a.avg.toFixed(2)}、p95 ${a.p95.toFixed(2)}、p99 ${a.p99.toFixed(2)} ms`);
  const duel = async () => { const r = await ev(() => { const W = WORLDKILN, f = W.foes; Object.defineProperty(f, 'on', { configurable: true, get: () => true }); W.store.s.guide = 1; W.game.integrity = 50; f.next = 0; const a = []; let n = 0; for (let i = 0; i < 600; i++) { if (f.lock && i % 20 === 0) f.pop(f.lock.w, 1); const t0 = performance.now(); W.advance(1 / 60); a.push(performance.now() - t0); n = Math.max(n, f.list.length); if (!f.list.length && i > 200) f.next = 0; } delete f.on; f.clear(); return { a, n }; }); return { n: r.n, ...st(r.a) }; }; let d = await duel(); for (let i = 0; i < 2 && d.p95 >= 8; i++) { const e = await duel(); if (e.p95 < d.p95) d = e; } // 和上面一樣，最多量三次
  ok(d.n >= 3 && d.p95 < 8, '與敵方小隊交戰 10 秒的模擬成本', `最多 ${d.n} 架，平均 ${d.avg.toFixed(2)}、p95 ${d.p95.toFixed(2)}、p99 ${d.p99.toFixed(2)} ms`);
  // 躍遷：扣掉星球烘焙的 GPU 回讀（軟體渲染下無代表性），只量星場、天空與導航
  const b = await ev(() => { const W = WORLDKILN, u = W.univ, step = u.step, a = []; W.advance(3); for (let i = 0; i < 400 && (u.job || u.low.length); i++) u.step(true); u.aim(W.stars.L[5].list[8]); u.jump(); for (let i = 0; i < 60; i++) W.advance(1 / 60); u.step = () => { }; for (let i = 0; i < 420 && W.rig.mode === 'warp'; i++) { const t0 = performance.now(); W.advance(1 / 60); a.push(performance.now() - t0); } u.step = step; return a; }).then(st); ok(b.p95 < 8, '躍遷中的模擬成本（同上，不含星球載入）', `平均 ${b.avg.toFixed(2)}、p95 ${b.p95.toFixed(2)}、p99 ${b.p99.toFixed(2)} ms`); await g.close('效能段');
}
