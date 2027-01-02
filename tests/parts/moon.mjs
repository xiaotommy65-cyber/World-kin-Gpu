import { ok, open, redo } from '../kit.mjs';

export default async function moon() {
  const g = await open(), { p, ev, adv, until, snap } = g; await g.hold(); await adv(1.5);
  const again = async () => { await ev(() => WORLDKILN.store.save()); await p.waitForTimeout(400); await p.goto(new URL(p.url()).origin + '/?q=low&start=0'); await p.waitForFunction(() => window.WORLDKILN, null, { timeout: 240000 }); await g.hold(); await adv(1.5); };
  const pick = await ev(() => { const W = WORLDKILN, n = s => W.systemOf(s).filter(p => !p.host).map(p => W.moon.of(p).length), L = W.stars.near(W.univ.gal, 300).map(x => x.s).slice(0, 60), a = L.map(n).flat(), b = L.map(n).flat(); return { home: n(W.univ.star).join(''), same: a.join() === b.join(), some: a.filter(v => v).length / a.length, max: Math.max(...a) }; });
  ok(pick.home === '01121' && pick.same && pick.some > .5 && pick.some < .9 && pick.max === 2, '衛星數量由星球決定，每次算都一樣', `母星系 ${pick.home}，${(pick.some * 100).toFixed(0)}% 的星球有`);
  const at = () => ev(() => { const o = WORLDKILN.moon.L[0]?.o; return o && { x: o.sx, y: o.sy, r: o.sr, v: o.vis, hp: o.hp, max: o.max }; }), m = await at(), disc = await ev(() => innerHeight / 2 / Math.tan(WORLDKILN.camera.fov * Math.PI / 360) / Math.sqrt(WORLDKILN.camera.position.lengthSq() - 1));
  ok(m.v && m.r > 12 && Math.hypot(m.x - 500, m.y - 310) > disc + m.r && m.x > m.r && m.y > 120, '抵達時衛星就在星球旁邊，沒被擋住', `半徑 ${m.r.toFixed(0)} 像素`);
  // 準心壓上去才鎖定；用滑鼠真的開火
  await p.mouse.move(500, 300); await adv(.1); const off = await ev(() => !WORLDKILN.foes.lock && !WORLDKILN.foes.targets().length); await p.mouse.move(m.x, m.y); await adv(.1); const on = await ev(() => WORLDKILN.foes.lock?.kind);
  await p.keyboard.press('1'); await p.mouse.down(); await adv(1); await p.mouse.up(); const m1 = await at(); ok(off && on === 'moon' && m1.hp < m.hp - 60 && (await snap()).integrity === 100, '準心壓到衛星才會鎖定，雷射打的是衛星不是星球', `${m.max} → ${m1.hp.toFixed(0)}`);
  // 真的敵人在前面時優先
  ok(await ev(() => { const W = WORLDKILN, F = W.foes, o = W.moon.L[0].o; const e = F.add('jet', F.into(o.w.clone().lerp(W.camera.position, .5)), 0); W.advance(1 / 60); e.st = 'hold'; e.w.copy(o.w).lerp(W.camera.position, .5); e.vis = true; e.sx = o.sx; e.sy = o.sy; e.sr = 10; const r = F.find(o.sx, o.sy) === e; F.clear(); return r; }), '衛星前面有敵機時先鎖敵機'); await adv(.2);
  const pts = () => ev(() => WORLDKILN.camera.position.length()); await pts();
  // 打碎 → 墜落 → 撞擊
  await ev(() => { const o = WORLDKILN.moon.L[0].o; o.hp = 1; WORLDKILN.foes.hurt(o, 5); }); await adv(1); const f1 = await ev(() => ({ st: WORLDKILN.moon.L[0].st, bit: WORLDKILN.univ.focus.st.moon, i: WORLDKILN.game.integrity, l: WORLDKILN.foes.list.length }));
  ok(f1.st === 'fall' && f1.bit === 1 && f1.i === 100 && !f1.l, '血量歸零後裂開，開始往星球墜落');
  const path = await ev(() => { const W = WORLDKILN, M = W.moon.L[0]; let lo = 9, t = 0, bad = 0; while (!M.big && t < 14) { W.advance(1 / 60); t += 1 / 60; lo = Math.min(lo, M.w.length()); if (!Number.isFinite(M.w.x)) bad++; } const c = W.camera.position.clone().normalize().dot(M.w.clone().normalize()); return { t, lo, bad, c }; });
  ok(!path.bad && path.t > 3 && path.t < 9 && path.lo > .95 && path.c > .6, '沿弧線落下，撞在看得到的那一面', `${(path.t + 1).toFixed(1)} 秒`);
  await adv(3); const e = await snap(); ok(e.integrity < 88 && e.integrity > 40 && e.alive < 8.2e9, '一顆衛星大約打掉四分之一的星球', `完整度 ${e.integrity.toFixed(1)}%`); ok(await ev(() => !WORLDKILN.moon.L.length && WORLDKILN.store.s.moons === 1 && WORLDKILN.game.slow === 1 && !!WORLDKILN.FEATS.find(f => f.id === 'moon').val(WORLDKILN.store.s)), '撞完收乾淨，速度恢復，拿到「月落」');
  await again(); ok(await ev(() => !WORLDKILN.moon.L.length && WORLDKILN.univ.focus.st.moon === 1), '關掉再開，打掉的衛星不會回來'); await redo(p); await adv(2.5); ok(await ev(() => WORLDKILN.moon.L.length === 1 && WORLDKILN.moon.L[0].st === 'orbit' && !WORLDKILN.univ.focus.st.moon), '重建星球後衛星也回來');
  // 每一把武器都打得到，也不會誤傷星球
  const arms = await ev(() => { const W = WORLDKILN, out = []; for (const w of W.WEAPONS) { W.game.integrity = 100; W.univ.focus.st.moon = 0; W.moon.reset(); for (let i = 0; i < 60; i++) W.advance(1 / 60); const o = W.moon.L[0].o; o.hp = o.max = 1e6; W.hud.arm(W.WEAPONS.indexOf(w)); W.input.over = true; for (let i = 0; i < 420; i++) { W.input.x = o.sx; W.input.y = o.sy; if (i === 31) W.input.cd = 0; W.input.down = i > 30 && i < 60; W.advance(1 / 60); } W.input.down = false; out.push([w.name, 1e6 - o.hp, 100 - W.game.integrity]); } W.hud.arm(0); return out; });
  const miss = arms.filter(a => a[1] < 30), hurt = arms.filter(a => a[2] > 3); ok(!miss.length && !hurt.length, '17 把武器都打得到衛星，不會誤傷星球', miss.concat(hurt).map(a => `${a[0]} ${a[1].toFixed(0)}/${a[2].toFixed(1)}`).join('、') || arms.map(a => a[1].toFixed(0)).join(' '));
  // 墜落途中離開、星球先被打爆，都不能卡住
  await ev(() => { const o = WORLDKILN.moon.L[0].o; o.hp = 1; WORLDKILN.foes.hurt(o, 5); }); await adv(2); await ev(() => { const u = WORLDKILN.univ, q = u.planets[3]; u.dropFocus(); u.finish(q); u.setFocus(q); }); await adv(2);
  const gone = await ev(() => ({ n: WORLDKILN.moon.L.length, slow: WORLDKILN.game.slow, st: WORLDKILN.moon.L.map(m => m.st).join() })); ok(gone.n === 2 && gone.slow === 1 && gone.st === 'orbit,orbit', '墜落途中離開不會卡住，大甕有兩顆衛星');
  await ev(() => { const W = WORLDKILN, o = W.moon.L[0].o; o.hp = 1; W.foes.hurt(o, 5); W.advance(1 / 60); W.damage({ area: 0, deep: 0, kill: 0 }, 1e4); }); await until("W.game.mode==='dead'", 14); await adv(8); ok(await ev(() => WORLDKILN.moon.L.length === 1 && WORLDKILN.game.mode === 'dead' && !WORLDKILN.foes.lock), '星球先被打爆，墜落中的衛星跟著收掉，另一顆還在'); await g.close('衛星段');
}
