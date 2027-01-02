import { ok, open } from '../kit.mjs';

export default async function full() {
  const g = await open({ query: '?q=high&foes=1', width: 320, height: 200 }), { ev } = g; await g.hold(); await ev(async () => { const u = WORLDKILN.univ; WORLDKILN.store.s.guide = 99; await WORLDKILN.gpu.warm(true); for (let i = 0; i < 600 && (u.job || u.low.length); i++) u.step(true); });
  // 最滿的畫面：八顆行星、旗艦、第一人稱，十一種武器同時在場
  const calls = await ev(async () => { const W = WORLDKILN, u = W.univ, I = W.renderer.info, fr = () => new Promise(r => requestAnimationFrame(r)), adv = s => { for (let i = 0; i < s * 60; i++) W.advance(1 / 60); }; I.autoReset = false; let top = 0;
    let best = null; for (const { s } of W.stars.near(u.gal, 600)) { const y = W.systemOf(s), q = y.length + y.filter(p => p.ring).length + (W.info(s).kind === 'binary' ? 3 : 0); if (!best || q > best.q) best = { s, q }; } u.enter(best.s); const q = u.planets.find(p => W.fort.of(best.s) === p) || u.planets[0]; u.finish(q); u.setFocus(q); for (let i = 0; i < 600 && (u.job || u.low.length); i++) u.step(true); W.rig.mode = 'orbit'; W.camera.position.set(1, .4, 1).setLength(3.4); W.ship.morph(true, true); adv(.5);
    if (W.fort.st) { W.fort.st.stage = 3; W.foes.clear(); W.fort.wait = .01; adv(5); } W.cockpit.toggle(true); adv(1); const one = async () => { await fr(); const o = W.post.render, c = []; W.post.render = function (...a) { I.reset(); o.apply(this, a); c.push(I.render.drawCalls); }; W.post.render(W.world.parent, W.shakeCam, 0); W.post.render = o; top = Math.max(top, ...c); }; await one();
    for (let w = 1; w < 12; w++) if (W.game.mode === 'play') { W.game.integrity = 100; const h = W.pick(160 + w * 3 - 18, 100); if (h) W.WEAPONS[w].fire(W.toLocal(h)); adv(.12); await one(); } W.hud.arm(13); Object.assign(W.input, { over: true, touch: false, x: 180, y: 100, cd: 0, down: true }); for (let i = 0; i < 8; i++) { adv(.25); await one(); } W.input.down = false; adv(.2); await one(); I.autoReset = true; return top; });
  ok(calls > 25 && calls < 52, '最滿的畫面，整幀繪圖指令少於 52 道', calls); await g.close('最滿的畫面段');
}
