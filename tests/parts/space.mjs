// 太空中與抬頭看天空：17 把武器都開得了火
import { ok, open } from '../kit.mjs';

export default async function space() {
  const g = await open({ query: '?q=low' }), { p, ev } = g; await g.hold();
  await ev(() => { const W = WORLDKILN, u = W.univ, R = W.rig, V = R.pos.constructor, I = W.input; W.ship.morph(true, true); W.foes.next = 999; window.V = V;
    window.go = (s, f) => { for (let i = 0; i < Math.round(s * 60); i++) { f?.(); W.advance(1 / 60); } };
    window.out = k => { const D = W.belt.def, a = W.belt.ang + .6; if (u.focus) u.dropFocus(); if (R.mode !== 'flight') u.undock(); R.pos.set(Math.cos(a) * D.R * k, 0, -Math.sin(a) * D.R * k); W.camera.position.set(0, 0, 0); W.camera.lookAt(new V(-Math.sin(a), .02, -Math.cos(a))); R.vel.set(0, 0, 0); go(.6); };
    // 用這把武器照平常的按法出手一次；回傳有沒有真的打出去
    window.use = (id, aim) => { let n = 0; const off = W.bus.on('weapon.fire', e => { n += e.id === id; }), hold = { laser: .5, lance: 3.3, grapple: 2.4, rift: 1.6, fist: 2.1, gatling: 1.2 }[id] || .03; W.hud.arm(W.WEAPONS.findIndex(w => w.id === id), true); I.over = true; I.touch = false; I.x = innerWidth / 2; I.y = innerHeight / 2; go(1.2, aim); I.cd = 0; I.fresh = true; I.down = true; let beam = 0, t = 0; go(hold, () => { aim?.(); beam ||= W.laser?.on || W.laser?.k > 0 ? 1 : 0; }); I.down = false; go(1.2, aim); off?.(); return n > 0 || beam > 0; }; });
  const shoot = () => ev(() => WORLDKILN.WEAPONS.map(w => [w.id, use(w.id)]).filter(x => !x[1]).map(x => x[0]));
  const land = await ev(() => { const W = WORLDKILN, u = W.univ, R = W.rig, P = u.focus, bad = [], hurt = []; u.undock(); const n = W.camera.position.clone().normalize(), t = new V(0, 1, 0).cross(n).normalize(), sky = () => { R.vel.set(0, 0, 0); R.pos.copy(P.pos).addScaledVector(n, P.R * 1.3); W.camera.position.copy(n).multiplyScalar(1.3); W.camera.lookAt(n.clone().multiplyScalar(2.3).add(t)); }; for (const w of W.WEAPONS) { const was = W.game.integrity; if (!use(w.id, sky)) bad.push(w.id); go(w.id === 'drones' ? 12 : 3, sky); if (w.id !== 'drones' && was - W.game.integrity > .01) hurt.push(w.id + (was - W.game.integrity).toFixed(2)); } return { bad, hurt, mode: W.game.mode, focus: u.focus === P }; });
  ok(land.mode === 'play' && land.focus && !land.bad.length, '貼著星球抬頭看天空，17 把也都開得了火', JSON.stringify(land)); ok(!land.hurt.length, '打向天空不會傷到腳下的星球（獵機除外，它們自己找地面打）', land.hurt.join());
  await ev(() => out(1.25)); const dry = await shoot(); ok(await ev(() => WORLDKILN.game.mode === 'void') && !dry.length, '太空航行中 17 把武器都開得了火', dry.join());
  const calm = await ev(() => { const W = WORLDKILN; go(12); return { list: W.foes.list.length, n: W.missiles?.logic?.list?.length ?? 0, fin: W.mecha.M.every(m => m.elements.every(Number.isFinite)) }; }); ok(!calm.list && calm.fin, '打完一輪之後太空恢復乾淨，眼前的一點不算敵人', JSON.stringify(calm));
  const rocks = await ev(() => { const W = WORLDKILN, b = W.belt, r = {}, mid = () => b.under(innerWidth / 2, innerHeight / 2)?.R;
    // 前面沒有別顆擋著的、最近的一顆；帶子會轉，石頭離開視野就換一個新的，所以每次出手都重找
    const next = () => b.list.filter(o => o.g > .8 && o.R > .25 && o.R < 1.2 && o.p0.length() < 11).sort((x, y) => x.p0.length() - y.p0.length()).find(o => { W.camera.lookAt(o.p0); go(1 / 60); return mid() === o.R * o.g; });
    for (const id of ['missile', 'rod', 'cutter', 'antimatter', 'asteroid', 'gatling', 'lance', 'fist', 'rift']) { out(1); let shots = 0, f; while (!b.gone.size && shots++ < 8 && (f = next())) use(id, () => W.camera.lookAt(f.p0)); if (!b.gone.size) r[id] = f ? '打不碎' : '附近沒有石頭'; b.gone.clear(); } return r; });
  ok(!Object.keys(rocks).length, '小行星帶的石頭打得碎：飛彈、穿甲棒、切割環、反物質、小行星、機砲、長槍、鐵拳、次元斬', JSON.stringify(rocks));
  await g.close('太空武器');
}
