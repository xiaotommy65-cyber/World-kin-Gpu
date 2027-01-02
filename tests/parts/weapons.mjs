import { ok, min, max, open, redo } from '../kit.mjs';

export default async function weapons() {
  const g = await open(), { p, ev, adv, shot, fire, until, snap } = g;
  ok((await snap()).mode === 'play', '網頁啟動進入可遊玩狀態');
  const dia = await ev(() => { const c = WORLDKILN.camera, d = c.position.length(); return 1 / Math.sqrt(d * d - 1) / Math.tan(c.fov * Math.PI / 360); });
  ok(dia >= .8, '星球直徑佔畫面高度 ≥ 80%', (dia * 100).toFixed(1) + '%');
  ok(await p.locator('.arm').count() === 17 && await ev(() => WORLDKILN.WEAPONS.length) === 17 && await p.locator('.world').count() === 7, '武器列掛滿 17 把武器、母星系 5 顆行星加 2 顆伴星');
  { const r = []; for (const [w, h] of [[1920, 1080], [1366, 768], [1024, 600], [1000, 500], [960, 600]]) { await p.setViewportSize({ width: w, height: h }); const look = () => ev(() => { const q = s => [...document.querySelectorAll(s)].filter(e => getComputedStyle(e).visibility !== 'hidden' && e.getBoundingClientRect().width > 0).map(e => [e, e.getBoundingClientRect()]), A = [...q('.arm'), ...q('#bArms')], B = [...A, ...q('#nb button'), ...q('#nt'), ...q('#time button')]; return A.filter(([a, x]) => x.top < 0 || x.bottom > innerHeight || x.right > innerWidth + 1 || B.some(([b, y]) => a !== b && x.left < y.right - 3 && y.left < x.right - 3 && x.top < y.bottom - 3 && y.top < x.bottom - 3)).length; }); let bad = 1; for (const t = Date.now(); bad && Date.now() - t < 60000;) { /* 等武器列排好，慢機器要好幾秒 */ await p.waitForTimeout(150); bad = await look(); } if (bad) r.push(`${w}×${h}：${bad}`); }
    ok(!r.length, '五種視窗大小，17 把武器都在畫面內，也不壓到其他按鍵', r.join('、')); const got = []; for (const k of ['1', '9', '0', '-', '=', '[', ']', ';', '\\', "'"]) { await p.keyboard.press(k); got.push(await ev(() => WORLDKILN.game.weapon)); } ok(got.join() === '0,8,9,10,11,12,13,14,15,16', '數字鍵 1–9、0、−、=、[、]、;、＼、’ 選到 17 把武器', got.join()); await p.keyboard.press('1'); }
  ok(await ev(() => { const { scar: a, heat: b } = WORLDKILN.scars; return a.t !== b.t && a.d.length === 2048 * 1024 * 4 && b.d.length === 1024 * 512 * 4; }), '破壞遮罩與熱度圖是兩張獨立貼圖');
  { const g0 = await ev(() => WORLDKILN.game.t); await p.keyboard.press('1'); await p.mouse.move(420, 300); await p.mouse.down(); for (let i = 0; i < 10; i++) { await p.mouse.move(420 + i * 12, 300 + i * 3); await p.waitForTimeout(150); } await p.mouse.up(); await p.waitForTimeout(500);
    const r = await snap(), g1 = await ev(() => WORLDKILN.game.t); ok(g1 > g0 && r.stamps > 8 && r.integrity < 100, '真實主迴圈（不凍結、不快轉）下光束正常燒灼', `模擬前進 ${(g1 - g0).toFixed(2)}s，${r.stamps} 次燒灼，${r.integrity}%`);
    await redo(p); await p.waitForFunction(() => WORLDKILN.game.mode === 'play' && WORLDKILN.game.integrity === 100, null, { timeout: 60000 }); await g.hold(); }
  { const r = await ev(async () => { const S = WORLDKILN.scars, c = S._plan({ x: 0, y: .6, z: .8 }, { r: .3 }), s = S.shape(c, 4); if (!s) return '沒有派工'; const t = performance.now(); while (!(s.heat && s.parts[3]) && performance.now() - t < 20000) await new Promise(r => setTimeout(r, 20)); const K = S.K, eq = (a, b) => a && a.length === b.length && a.every((v, i) => v === b[i]); return eq(s.heat, K.warm(c, S.nA)) && [0, 1, 2, 3].every(i => eq(s.parts[i], K.dig(c, S.nA, S.nB, i, 4))); }); ok(r === true, '大坑真的交給背景執行緒算，結果和主執行緒相同', r === true ? '' : String(r)); }
  await p.keyboard.press('1'); await p.mouse.move(400, 250); await p.mouse.down();
  const track = []; for (let i = 0; i <= 20; i++) { const x = 400 + i * 11, y = 250 + Math.sin(i / 3) * 60; await p.mouse.move(x, y); track.push(await ev(([x, y]) => { WORLDKILN.advance(1 / 60); return WORLDKILN.toLocal(WORLDKILN.pick(x, y)).toArray(); }, [x, y])); }
  await shot('v1_laser'); const probe = () => ev(tr => { const V = WORLDKILN.camera.position.constructor, a = tr.map(q => new V(...q)); return { heat: a.map(n => WORLDKILN.scars.heatAt(n)), scar: a.map(n => WORLDKILN.scars.scarAt(n)) }; }, track);
  let q = await probe(), s = await snap(); ok(min(q.heat) > .5, '拖曳路徑 21 個取樣點全部熾熱（溝槽連續）', '最低熱度 ' + min(q.heat).toFixed(2));
  ok(s.integrity < 100 && s.alive < s.total, '完整度與人口即時下降', `${s.integrity}%，死亡 ${(s.total - s.alive).toLocaleString()}`);
  await p.mouse.up(); await adv(3); const mid = await probe(); await adv(6); q = await probe();
  ok(max(mid.heat) < .6 && max(mid.heat) > .05, '3 秒後降溫成暗紅', '最高熱度 ' + max(mid.heat).toFixed(2));
  ok(max(q.heat) === 0 && min(q.scar.map(c => c[0])) > 150 && min(q.scar.map(c => c[2])) > 200, '9 秒後熱度歸零、焦黑且停電', '焦化最低 ' + min(q.scar.map(c => c[0])) + '/255');
  for (const [k, name, x, y] of [['2', '飛彈齊射', 430, 330], ['3', '小行星', 590, 260]]) { const a = await snap(); await fire(k, x, y); await adv(2.6); const b = await snap(); ok(b.integrity < a.integrity && b.alive < a.alive && b.stamps > a.stamps, name, `完整度 ${a.integrity} → ${b.integrity}，坑洞 +${b.stamps - a.stamps}`); }
  let a = await snap(); await fire('4', 470, 380); await until('W.post.comp.uniforms.uDim.value<1'); const imp = await until('W.post.comp.uniforms.uDim.value===1'); await adv(.12); let b = await snap(); // 坑洞分幾幀寫完，損傷約 0.07 秒後結算
  ok(Math.abs(imp - .35) < .04, '反物質內吸階段約 0.35 秒', imp.toFixed(3) + 's'); ok(b.integrity < a.integrity - 4, '反物質大範圍撕裂', `完整度 ${a.integrity} → ${b.integrity}`); await adv(3);
  a = await snap(); await fire('5', 560, 260); await until('W.U.uBH.value.some(b=>b.w>0)'); const life = await until('!W.U.uBH.value.some(b=>b.w>0)'); await adv(.3); b = await snap();
  ok(Math.abs(life - 4) < .08, '黑洞懸浮 4 秒後蒸發', life.toFixed(2) + 's'); ok(b.integrity < a.integrity - 4, '黑洞吞噬與引爆傷害', `完整度 ${a.integrity} → ${b.integrity}`); await adv(11);
  a = await snap(); const c0 = await ev(() => WORLDKILN.camera.position.toArray()); await p.mouse.move(500, 300); await p.mouse.down({ button: 'right' }); await p.mouse.move(640, 340, { steps: 5 }); await p.mouse.up({ button: 'right' }); await adv(.5);
  const c1 = await ev(() => WORLDKILN.camera.position.toArray()); b = await snap(); ok(Math.hypot(...c0.map((v, i) => v - c1[i])) > .2 && b.stamps === a.stamps, '右鍵環繞且不會開火');
  const clock = async () => { const x = await ev(() => WORLDKILN.game.t); await adv(1); return (await ev(() => WORLDKILN.game.t)) - x; };
  await p.click('[data-t="2"]'); const x2 = await clock(); await p.click('[data-t="0"]'); const x0 = await clock(); await p.keyboard.press(' '); await p.click('[data-t="1"]'); const x1 = await clock();
  ok(x0 === 0 && x1 > .9 && x1 < 1.4 && x2 > 1.9 && x2 < 2.6, '暫停／1x／2x', `${x0} / ${x1.toFixed(2)} / ${x2.toFixed(2)}`);
  await p.keyboard.press('m'); const m1 = await ev(() => WORLDKILN.sfx.muted); await p.keyboard.press('m'); ok(m1 && !await ev(() => WORLDKILN.sfx.muted), 'M 鍵靜音切換'); await g.close('武器段');
}
