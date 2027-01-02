// 立體的城市：蓋得出來、只多一道繪圖指令、被炸掉就不見、重建會回來、同一顆星球每次都一樣
import { ok, open, redo } from '../kit.mjs';

export default async function city() {
  const g = await open(), { ev, adv } = g; await g.hold(); // 人口要等顯示卡讀回來才算得出來，城在那之後才蓋：讀回與背景工作輪流做到蓋完
  const built = () => ev(async () => { const W = WORLDKILN, u = W.univ; for (let k = 0; k < 20 && (W.scars.owed || W.city.due(u.focus)); k++) { for (let i = 0; i < 900 && (u.job || u.low.length || !W.scars.owed && W.city.due(u.focus)); i++) u.step(true); await W.scars.wait(); } for (let i = 0; i < 90; i++) W.advance(1 / 60); }); await built();
  const go = id => ev(id => { const W = WORLDKILN, u = W.univ; for (const { s } of W.stars.near(u.gal, 900)) { const q = W.systemOf(s).find(p => W.civOf(p)?.id === id); if (q && !W.info(s).kind) { u.dropFocus(); u.enter(s); const p = u.planets.find(o => o.key === q.key); u.finish(p); u.setFocus(p); W.rig.pos.copy(p.pos); return p.name; } } }, id).then(async r => (await built(), r));
  const sum = () => ev(() => { const T = WORLDKILN.city.town; let h = 0; for (const a of [T.tall.data, T.low.data]) for (let i = 0; i < a.length; i += 7) h = (h * 31 + a[i] * 1e6) % 1e9; return [T.civ.id, T.tall.data.length, T.low.data.length, h].join(); });
  ok(await ev(() => { const T = WORLDKILN.city.town; return T?.civ.id === 'colony' && T.hubs.length > 8 && T.hubs.every(h => WORLDKILN.scars.folk({ x: h.n[0], y: h.n[1], z: h.n[2] }) > 20); }), '母星系的類地行星有海岸城市，都蓋在有人住的地方');
  ok(await go('crown'), '附近找得到尖塔之都'); const a = await sum(); ok(a.startsWith('crown'), '都市星蓋出自己的城', a);
  // 停在一個市區的正上方看：回傳城市畫出來的像素比例，以及多幾道繪圖指令
  const look = () => ev(() => { const W = WORLDKILN, V = W.camera.position.constructor, I = W.renderer.info, gl = W.renderer.getContext(), n = new V(...W.city.town.hubs[0].n).applyQuaternion(W.world.quaternion), C = W.shakeCam, was = window.DRAW; window.DRAW = 1; C.position.copy(n).multiplyScalar(1.16); C.up.set(0, 1, 0); C.lookAt(0, 0, 0); C.updateMatrixWorld(true); I.autoReset = false; const sun = W.U.uSun.value, sun0 = sun.clone(); sun.set(...W.city.town.hubs[0].n); // 固定在正午，不然時間走過去天黑了就不能比
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, m = W.city.mesh, pic = on => { m.scale.setScalar(on ? 1 : 1e-6); m.layers.mask = on ? 1 : 0; I.reset(); W.post.fresh = true; W.post.render(W.world.parent, C, 0); W.renderer.setRenderTarget(null); const b = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b); return [b, I.render.drawCalls]; };
    pic(true); const [A, x] = pic(true), [B, y] = pic(false); pic(true); I.autoReset = true; window.DRAW = was; sun.copy(sun0); let d = 0; for (let i = 0; i < A.length; i += 4) if (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]) > 24) d++; return { seen: d / (w * h), calls: x - y, n: W.city.count }; });
  const v0 = await look(); ok(v0.seen > .15 && v0.n > 500, '低空看得到滿滿的樓', JSON.stringify(v0)); ok(v0.calls === 1, '整座城只多一道繪圖指令', v0.calls);
  await ev(() => { const W = WORLDKILN, V = W.camera.position.constructor; W.scars.stamp(new V(...W.city.town.hubs[0].n), { r: .3, depth: 1, heat: 0, dark: 2 }); W.scars.flush(); }); const v1 = await look(); ok(v1.seen < v0.seen * .35, '大坑裡的樓全部不見', `${v0.seen.toFixed(2)} → ${v1.seen.toFixed(2)}`);
  await ev(() => { const u = WORLDKILN.univ, f = u.focus; u.dropFocus(); u.finish(f); u.setFocus(f); }); await built(); ok(await sum() === a, '離開再回來，還是同一座城'); ok((await look()).seen < v0.seen * .35, '回來時坑裡仍然沒有樓');
  await redo(g.p); await g.until("W.game.mode==='play'&&W.game.integrity===100", 8); await built(); const v2 = await look(); ok(Math.abs(v2.seen - v0.seen) < .08, '重建後樓都回來了', v2.seen.toFixed(2));
  await go('anvil'); ok((await sum()).startsWith('anvil') && await sum() !== a, '換一顆都市星就是另一種城');
  ok(await ev(() => { const W = WORLDKILN, m = W.stars.marks(W.HOME).map(x => x.s).find(s => W.info(s).name === '長明渡'); return new Set(W.systemOf(m).filter(p => W.civOf(p)?.ground).map(p => W.civOf(p).id)).size; }) === 3, '長明渡的三顆都市星是三種不同的城'); await g.close('城市段');
}
