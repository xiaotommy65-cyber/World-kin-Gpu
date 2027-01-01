// 圖鑑（gallery.mjs）、展示間（play.mjs）、成本（cost.mjs）與畫面比對（tests/stills.mjs）共用的清單與鏡頭位置。VIEW 裡的函式都在遊戲網頁裡執行，不能用到外面的變數。
export const PLANETS = [['p0', '類地行星', 1], ['p1', '熔岩星', 0], ['p2', '冰封行星', 4], ['p3', '荒岩星', 2], ['p4', '氣態巨行星', 3], ['p5', '海洋星', 5, 1], ['p6', '結晶星', 6, 1], ['p7', '都市星', 7, 1], ['p8', '裸核星', 8, 1], ['p9', '甲烷星', 9, 1], ['p10', '空殼星', 10, 1], ['p11', '晨昏星', 11, 1]]; // 代號、名稱、母星系第幾顆；第四欄有值時，第三欄是型態，到最近有這一型的恆星系去拍
export const STARS = [['sun', '翻騰的太陽', [[9, .25], [5, .1], [2.6, .5], [1.45, .1]]], ['pulsar', '脈衝星', [[90, .3], [45, .2], [20, .5], [8, .1]]], ['hole', '黑洞', [[60, -.3], [34, -.33], [24, .1], [16, -.36]]],
  ['binary', '雙星', [[3.4, .5], [2.6, .25], [1.7, .4], [1.1, .2]]], ['giant', '紅巨星', [[8, .25], [3.4, .1], [2.2, .4], [1.4, .1]]], ['dwarf', '白矮星', [[2200, .3], [1100, .35], [100, .35], [9, .2]]], ['magnetar', '磁星', [[80, .3, 1.6], [28, .25, 7], [26, .2, .16], [8, .2, 4]]],
  ['belt', '小行星帶', [[.72, 5], [1, 0], [1.02, .1], [.99, .2]]]]; // 前兩個數字是距離（恆星半徑的倍數）與高度；磁星第三個是週期裡的秒數；小行星帶是（帶子半徑的倍數，厚度的倍數）
export const CRAFT = [['ship', '星艦'], ['mech', '機甲'], ['boost', '機甲噴射', null, '八個方向各噴一次。遊戲裡是 Shift＋方向鍵，或連按兩下方向鍵；手機把搖桿往任何方向輕甩'], ['swap', '武裝重組', null, '十三把武器輪流換裝並開火'], ['slash', '三連斬', null, '右上劈下、反手撩起、轉身橫斬。遊戲裡連按三次 X'], ['pike', '長槍三段蓄力', null, '自動示範：三段各蓄一次再擲出，最後短刺。按「慢四倍」看槍頭怎麼張開。遊戲裡按 V 變機甲、按 [ 選長槍，按住滑鼠蓄力'], ['foe', '敵方小隊'], ['swarm', '蜂群機', { jet: 1, swarm: 6 }, '整群一起掠過，用範圍武器或旋管機砲最快'], ['boat', '飛彈艇', { boat: 2, jet: 2 }, '停在後面放追蹤飛彈；飛彈可以打掉，也可以側閃'], ['aegis', '護盾艦', { aegis: 1, jet: 4 }, '替同伴擋傷害，先打它，或用穿甲棒、光刃'], ['moon', '衛星墜落', null, '打碎衛星，它會裂開砸在星球上。遊戲裡把準心壓到衛星上開火'], ['fort', '聯邦駐軍', { fort: 0 }, '艦隊在巡邏，你開火才會開戰：先兩波敵機，再來是旗艦'], ['flag', '聯邦旗艦', { fort: 3 }, '先打護盾產生器，再打主砲核心；主砲蓄力時打它可以打斷，或在發射前噴射閃開']]; // 第三欄是直接叫出來的編隊（fort 是駐軍的第幾波），第四欄是展示間的說明
export const VIEW = {
  // 在駐軍星球直接從第 k 波開始（要先換到那顆星球、打開敵人）
  fort: k => { const W = WORLDKILN, F = W.fort; W.store.s.fort = {}; W.game.integrity = 100; W.advance(1 / 60); F.mem.clear(); W.foes.clear(); F.st.stage = k; F.wait = .01; },
  // 衛星復原，再立刻打碎
  moon: () => { const W = WORLDKILN; W.game.integrity = 100; W.univ.focus.st.moon = 0; W.moon.reset(); for (let i = 0; i < 60; i++) W.advance(1 / 60); const o = W.moon.L[0].o; o.hp = 1; W.foes.hurt(o, 5); },
  // 換到第 i 顆行星；far 為真時 i 是型態，到最近有這一型的恆星系
  planet: ([i, far]) => { const W = WORLDKILN, u = W.univ; if (far) { const s = W.stars.near(u.gal, 400).map(x => x.s).find(s => !W.info(s).kind && W.systemOf(s).some(p => p.type === i)); u.dropFocus(); u.enter(s); i = u.planets.findIndex(p => p.type === i); } const q = u.planets[i]; if (u.focus !== q) { u.dropFocus(); u.finish(q); u.setFocus(q); } if (W.rig.mode !== 'orbit') { W.rig.pos.copy(q.pos).addScaledVector(q.pos.clone().normalize(), -q.R * 3.4); u.dock(true); for (let k = 0; k < 240 && W.rig.mode !== 'orbit'; k++) W.advance(1 / 60); } W.rig.pos.copy(q.pos); },
  // 繞著行星擺鏡頭：方位、高度、距離（星球半徑）
  look: ([a, y, d]) => { const W = WORLDKILN, f = W.univ.focus, V = W.camera.position.constructor, s = f.pos.clone().negate().setY(0).normalize(); W.camera.position.copy(s.applyAxisAngle(new V(0, 1, 0), a).setY(y).setLength(d)); for (let i = 0; i < 90; i++) W.advance(1 / 60); W.camera.position.setLength(d); W.advance(1 / 60); },
  // 飛到某種恆星旁；找不到時回傳 false
  star: id => { const W = WORLDKILN, u = W.univ; if (id === 'sun' || id === 'belt') { u.dropFocus(); u.undock(); return true; } const x = W.stars.wonders(u.gal).find(x => W.info(x.s).kind === id); if (!x) return false; u.dropFocus(); u.enter(x.s); u.undock(); return true; },
  // 對著恆星（或小行星帶，k 是第幾個角度）擺鏡頭
  near: ([d, y, t, k]) => { const W = WORLDKILN, R = W.info(W.univ.star).R, V = W.rig.pos.constructor; if (t) W.univ.t = Math.floor(W.univ.t / 11 + 1) * 11 + t; W.rig.pos.copy(new V(.8, y, .6).normalize().multiplyScalar(R * d)); const f = W.rig.pos.clone().negate();
      if (k) { const b = W.belt, a = b.ang + .6; W.rig.pos.set(Math.cos(a) * d * b.def.R, y * b.def.h, -Math.sin(a) * d * b.def.R); f.copy(W.rig.pos).negate(); if (d > .9) f.set(Math.sin(a), .02 * k, Math.cos(a)); }
      W.camera.up.set(0, 1, 0); W.camera.position.set(0, 0, 0); W.camera.lookAt(f); W.rig.vel.set(0, 0, 0); W.rig.thr = 0; for (let i = 0; i < 2; i++) W.advance(1 / 60); },
};

/* 每次都拍到同一刻：成本比較與畫面比對用 */
// 亂數與時間都固定，開機後只跑固定的影格數就停住，兩個版本才會停在同一刻
// 引擎自己也用 requestAnimationFrame 等顯示卡讀回、等著色器編好，那兩種要放行，不然永遠等不到
export const freeze = () => { let s = 1234567, vt = 0, n = 0; Math.random = () => (s = s * 16807 % 2147483647) / 2147483647; const raf = requestAnimationFrame.bind(window); window.requestAnimationFrame = f => /clientWaitSync|COMPLETION_STATUS/.test(f) ? raf(f) : raf(() => { let up = false; try { up = !!WORLDKILN; } catch { /* 還沒載入完 */ } if (up && ++n > 3) { window.parked = true; return; } f(vt += 1000 / 60); }); };
// 停住之後，把背景還沒烤完的貼圖做完
export const settle = () => { const W = WORLDKILN, u = W.univ; W.hold = true; W.store.s.guide = 99; for (let i = 0; i < 600 && (u.job || u.low.length); i++) u.step(true); W.game.t = 5; };
// 人口分布要等顯示卡讀回來才算得出來，大樓跟著晚一步：等齊、蓋完、長好
export const ready = async () => { const W = WORLDKILN, u = W.univ; if (!W.scars.wait) return; await W.scars.wait(); const grow = u.focus && W.city.due(u.focus); for (let i = 0; i < 900 && (u.job || !W.scars.owed && u.focus && W.city.due(u.focus)); i++) u.step(true); if (grow) W.city.born = 1e9; W.shakeCam.copy(W.camera); W.air.update(); };
// 擺好一個場景：[代號, 是否機甲]
export const setup = ([id, mech]) => { const W = WORLDKILN, u = W.univ, V = W.camera.position.constructor, R = W.rig, adv = s => { for (let i = 0; i < s * 60; i++) W.advance(1 / 60); };
  if (mech) W.ship.morph(true, true); let seed = 99; Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  if (W.exodus) { W.exodus.p = null; W.exodus.clear(); } // 航班的排程從開遊戲就在走，那一小段時間每次不同，重來一次
  const go = i => { const q = u.planets[i]; if (u.focus !== q) { u.dropFocus(); u.finish(q); u.setFocus(q); } R.pos.copy(q.pos); }, drain = () => { for (let i = 0; i < 600 && (u.job || u.low.length); i++) u.step(true); }, far = k => { const s = W.stars.near(u.gal, 400).map(x => x.s).find(s => !W.info(s).kind && W.systemOf(s).some(p => p.type === k)); u.dropFocus(); u.enter(s); go(u.planets.findIndex(p => p.type === k)); drain(); };
  const cam = (a, y, d) => { const s = u.focus.pos.clone().negate().setY(0).normalize(); W.camera.position.copy(s.applyAxisAngle(new V(0, 1, 0), a).setY(y).setLength(d)); adv(1); W.camera.position.setLength(d); adv(1 / 60); };
  const low = () => { cam(-.6, .2, 2.4); u.undock(); const P = u.near.p, n = W.camera.position.clone().normalize(), t = new V(0, 1, 0).cross(n).normalize(); R.pos.copy(P.pos).addScaledVector(n, P.R * 1.13); W.camera.position.set(0, 0, 0); W.camera.up.copy(n); W.camera.lookAt(t.addScaledVector(n, -.35)); W.camera.up.set(0, 1, 0); W.input.over = false; adv(1); };
  if (id === 'orbit') cam(-.55, .2, 3.4); else if (id === 'night') cam(-2.4, .15, 2.6); else if (id === 'low') low(); else if (id === 'gas') { go(3); low(); } else if (id === 'ocean' || id === 'crystal' || id === 'city') { far({ ocean: 5, crystal: 6, city: 7 }[id]); low(); }
  else if (id === 'battle') { cam(-.55, .2, 3.4); for (const [w, x, y] of [[3, 160, 330], [2, 240, 400], [1, 200, 300], [7, 150, 420], [5, 230, 330]]) { W.WEAPONS[w].fire(W.toLocal(W.pick(x, y))); for (let i = 0; i < 30; i++) { adv(1 / 60); W.scars.drain?.(); } } } // 坑洞在背景算，等它當場做完，每次才會落在同一格
  else if (id === 'lance') { cam(-.55, .2, 3.4); W.ship.morph(true, true); W.hud.arm(12); adv(2); Object.assign(W.input, { over: true, x: 196, y: 330, cd: 0, down: true }); adv(3.5); }
  else if (id === 'burst') { cam(-.55, .2, 3.4); W.ship.morph(true, true); W.hud.arm(12); adv(2); Object.assign(W.input, { over: true, x: 196, y: 330, cd: 0, down: true }); adv(3.5); W.input.down = false; adv(.5); for (let i = 0; i < 300 && !W.ink.k; i++) adv(1 / 60); W.ink.stop(); adv(.35); }
  else if (id === 'pits' || id === 'pitlow') { if (id === 'pits') cam(-.8, .2, 2.1); else low(); for (const [x, y, r] of [[195, 330, .13], [95, 470, .075], [320, 470, .062], [70, 390, .047], [330, 370, .038], [190, 680, .05]]) { const p = W.pick(x, y); if (p) W.scars.stamp(W.toLocal(p), { r, depth: .95, heat: 0, dark: 2 }); } adv(1 / 30); }
  else if (id === 'dwarf') { const x = W.stars.wonders(u.gal).find(x => W.info(x.s).kind === 'dwarf'); u.dropFocus(); u.enter(x.s); drain(); u.undock(); R.pos.copy(new V(.8, .35, .6).normalize().multiplyScalar(W.info(x.s).R * 1100)); W.camera.position.set(0, 0, 0); W.camera.lookAt(R.pos.clone().negate()); R.vel.set(0, 0, 0); R.thr = 0; adv(1 / 30); }
  else if (id === 'belt') { u.dropFocus(); u.undock(); const b = W.belt, a = b.ang + .6; R.pos.set(Math.cos(a) * b.def.R, .1 * b.def.h, -Math.sin(a) * b.def.R); W.camera.position.set(0, 0, 0); W.camera.lookAt(new V(Math.sin(a), .04, Math.cos(a))); R.vel.set(0, 0, 0); R.thr = 0; adv(1 / 30); }
  else if (id === 'cruise' || id === 'cloud') { u.dropFocus(); u.undock(); R.pos.set(9e4, 3e3, 2e4); R.vel.set(0, 0, 0); R.thr = 0; W.camera.position.set(0, 0, 0); W.camera.up.set(0, 1, 0); const f = R.pos.clone().negate().normalize().applyAxisAngle(new V(0, 1, 0), id === 'cloud' ? 2.75 : .5); f.y += .2; W.camera.lookAt(f); adv(1); }
  else if (id === 'foes') { cam(-.55, .2, 3.4); W.game.integrity = 50; adv(8); }
  else if (id === 'helm') { cam(-.55, .2, 3.4); W.ship.morph(true, true); W.hud.arm(1); W.cockpit.toggle(true); adv(4); }
  else if (id === 'fort') { go(4); cam(-.55, .2, 3.4); if (W.fort) { W.fort.st.stage = 3; W.foes.clear(); W.fort.wait = .01; adv(6); } else adv(6); } // 舊版沒有駐軍時，等於量「多了一場大戰」要多少
  W.scars.drain?.(); W.shakeCam.copy(W.camera); W.ship.light?.(); W.air.update(); W.ship.shade?.(); };
// 畫一張，回傳 PNG 的 base64
export const pic = () => { const W = WORLDKILN, R = W.renderer, gl = R.getContext(); W.post.fresh = true; W.post.render(W.world.parent, W.shakeCam, 0); R.setRenderTarget(null); const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, b = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b); const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'), im = x.createImageData(w, h); for (let y = 0; y < h; y++) im.data.set(b.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4); for (let i = 3; i < im.data.length; i += 4) im.data[i] = 255; x.putImageData(im, 0, 0); return c.toDataURL().split(',')[1]; };
