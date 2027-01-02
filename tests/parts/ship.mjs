import { ok, open, ORBIT } from '../kit.mjs';

export default async function ship() {
  const g = await open(), { p, ev, adv, fire, until, snap } = g; await g.hold(); await adv(.5);
  // 用雷射光束與彈體的實際起點，確認武器由艦艇射出
  await p.keyboard.press('1'); await p.mouse.move(450, 280); await p.mouse.down(); await adv(.3); const d = await ev(() => WORLDKILN.ship.bow().distanceTo(WORLDKILN.laser.beam.material.uniforms.A.value)); await p.mouse.up(); ok(d < 1e-6, '光束起點＝艦艏', d.toExponential(1)); await adv(.5);
  await fire('2', 450, 280); const m = await ev(() => { const W = WORLDKILN, o = W.missiles.list.find(o => o.p0); return o.p0.distanceTo(W.ship.g.position) / W.ship.g.scale.x; }); ok(m < .13, '飛彈由彈艙離架', `離艦體中心 ${m.toFixed(3)} 艦長單位`); await adv(3);
  // 寬翼機體：變形時先收翼、換成共用零件，變回來倒著走；塗裝是原廠時只有星艦穿白瓷
  const wing = await ev(() => { const W = WORLDKILN, F = W.frames, S = W.ship, at = () => [S.hull.geometry !== F.base, S.u.uPaint?.value ?? W.paint.id, S.u.uB.value[41].elements[0]], step = () => { const o = []; for (let i = 0; i < 80; i++) { W.advance(1 / 60); o.push(at()); } return o; }, a = at(); S.morph(true); const up = step(), b = at(); S.morph(false); const down = step(), c = at(), flips = o => o.filter((x, i) => i && x[0] !== o[i - 1][0]).length; return { a, b, c, flips: [flips(up), flips(down)], fold: Math.min(...up.filter(x => x[0]).map(x => x[2])), bone: S.hull.geometry.attributes.aB.array.reduce((m, v) => Math.max(m, v), 0) }; });
  ok(wing.a[0] && !wing.b[0] && wing.c[0] && wing.flips.join() === '1,1' && wing.fold < .4 && Math.abs(wing.c[2] - 1) < 1e-6, '變形時機翼先收起來再換成機甲，變回來完整張開', JSON.stringify(wing));
  // 目標靠近地平線：光束必須繞過地表
  const arc = await ev(() => { const W = WORLDKILN; let low = 9, bent = 0, n = 0; for (let i = 0; i < 48; i++) for (let k = .2; k <= 1; k += .1) { const a = i / 48 * Math.PI * 2, d = W.camera.position.length(), r = Math.sqrt(1 - 1 / d / d) * k * .999, e = W.camera.matrixWorld.elements, V = W.camera.position.constructor, u = new V(e[0], e[1], e[2]), v = new V(e[4], e[5], e[6]), f = W.camera.position.clone().normalize(), B = u.multiplyScalar(Math.cos(a) * r).addScaledVector(v, Math.sin(a) * r).addScaledVector(f, Math.sqrt(1 - r * r)), A = W.ship.bow(), M = W.laser.arc(A, B), o = new V(); n++; if (M.distanceTo(A.clone().add(B).multiplyScalar(.5)) > 1e-6) bent++; for (let s = 0; s <= .96; s += .02) low = Math.min(low, W.laser.bez(o, A, M, B, s).length()); } return { low, bent, n }; });
  ok(arc.low > .985, '從艦艏射向可見半球 432 個落點，彈道不穿過地表', `最低半徑 ${arc.low.toFixed(3)}，其中 ${arc.bent} 條自動繞彎`);
  // 自由飛行：真實按鍵
  await p.keyboard.press('f'); await adv(.2); ok(await ev(() => WORLDKILN.rig.mode) === 'flight', 'F 離軌'); await p.mouse.move(500, 300); await p.mouse.down({ button: 'right' }); for (let i = 1; i <= 12; i++) { await p.mouse.move(500 - i * 40, 300); await adv(.05); } await p.mouse.up({ button: 'right' }); await p.mouse.move(500, 310);
  await p.keyboard.down('w'); await p.keyboard.down('Shift'); const v = []; for (let i = 0; i < 10; i++) { await adv(.5); v.push(await ev(() => WORLDKILN.rig.speed / 47.06)); } await p.keyboard.up('w'); await p.keyboard.up('Shift'); ok(v.at(-1) > 100 && v.every((x, i) => isFinite(x) && (!i || i > 8 || x > v[i - 1])) /* 最後半秒可能已經過了中點，開始為抵達減速 */, '推進後離星球越遠越快', v.map(x => x.toFixed(1)).join(' → ') + ' 倍光速'); await p.waitForTimeout(600);
  await p.keyboard.down('s'); await adv(3); await p.keyboard.up('s'); ok(await ev(() => WORLDKILN.rig.thr) <= .01, 'S 煞車'); await p.waitForTimeout(600);
  ok(await ev(() => !WORLDKILN.univ.focus && WORLDKILN.game.mode === 'void') && await p.locator('#marks button').count() > 5 && await p.locator('#marks .mk:visible').count() > 0, '離開星球後進入星際空間，出現天體標記', `${await p.locator('#marks button').count()} 個，畫面內 ${await p.locator('#marks .mk:visible').count()} 個`);
  await p.keyboard.press('f'); await until(ORBIT); ok((await snap()).mode === 'play', 'F 返回最近行星的軌道', await p.textContent('#pname'));
  // 往星球直衝不會穿進地表
  await p.keyboard.press('f'); await p.keyboard.down('w'); await p.keyboard.down('Shift'); await adv(6); const r = await ev(() => WORLDKILN.camera.position.length()); await p.keyboard.up('w'); await p.keyboard.up('Shift'); ok(r >= 1.1 && r < 1.3, '全速衝向星球會貼著低空飛，不會穿進地表', '離中心 ' + r.toFixed(2) + ' 半徑'); await g.close('艦艇段');
}
