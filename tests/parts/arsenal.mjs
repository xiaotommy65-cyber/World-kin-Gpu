// 內容工廠：光束貫穿，以及配方表裡每一種武器
import { ok, open, redo } from '../kit.mjs';

export default async function arsenal() {
  const g = await open(), { p, ev, adv, shot, fire, until, snap } = g; await g.hold();
  const bore = () => ev(() => { const b = WORLDKILN.surf.bores[0]; return b ? { d: b.d, n: WORLDKILN.surf.bores.length } : { d: 0, n: 0 }; }), width = () => ev(() => WORLDKILN.laser.beam.material.uniforms.uW.value);
  await p.keyboard.press('1'); await p.mouse.move(430, 270); await p.mouse.down(); await adv(.2); const w0 = await width(); await adv(2.2); const w1 = await width(), b1 = await bore(); await adv(1); const b2 = await bore();
  ok(w1 < w0 * .8, '光束停在同一點會聚焦變細', `${w0.toFixed(4)} → ${w1.toFixed(4)}`); ok(b1.d > .05 && b2.d > b1.d && b2.d < 1, '孔洞越鑽越深、尚未打穿', `${b1.d.toFixed(2)} → ${b2.d.toFixed(2)}`);
  const back = () => ev(() => { const W = WORLDKILN, n = W.surf.bores[0].n; return W.scars.scarAt(n.clone().negate())[0]; }), k0 = await back(), i0 = (await snap()).integrity, t = await until('W.surf.bores[0].d>=1', 6); await adv(.4); const k1 = await back(), i1 = (await snap()).integrity;
  ok(t < 6 && k0 === 0 && k1 > 100 && i1 < i0 - 4, '打穿地核後從背面噴出', `再 ${t.toFixed(2)}s 打穿；背面焦化 ${k0} → ${k1}，完整度 ${i0} → ${i1}`); await shot('v11_pierce');
  await p.mouse.move(620, 330, { steps: 4 }); await adv(.3); ok(await ev(() => WORLDKILN.laser.drill < .35) && (await bore()).n === 1, '移開準心就重新聚焦，不會留下新孔'); await p.mouse.up(); await adv(1);
  const keep = await ev(() => { const W = WORLDKILN, u = W.univ, f = u.focus; u.dropFocus(); u.setFocus(f); return W.surf.bores.length; }); ok(keep === 1, '離開星球再回來，貫穿孔仍在');
  await redo(p); await until("W.game.mode==='play'&&W.game.integrity===100", 6); ok((await bore()).n === 0, '重建後貫穿孔消失');
  // 每張配方都要能開火、造成傷害、收尾乾淨
  for (const [i, w] of (await ev(() => WORLDKILN.WEAPONS.map(w => w.name))).entries()) { if (!i) continue; const a = await snap(), e0 = await ev(() => WORLDKILN.entities.length); await ev(i => WORLDKILN.hud.arm(i), i); await fire('', 470, 290); await adv(await ev(i => WORLDKILN.WEAPONS[i].id, i) === 'drones' ? 13 : 6.6); const b = await snap(), left = await until('W.entities.length<=' + e0, 4), e1 = await ev(() => WORLDKILN.entities.length); ok(b.integrity < a.integrity && e1 <= e0, `配方「${w}」開火、造成傷害、特效回收`, `完整度 ${a.integrity} → ${b.integrity}，再 ${left.toFixed(1)} 秒收完，剩 ${e1 - e0}`); if (b.integrity < 45) { await redo(p); await until("W.game.mode==='play'&&W.game.integrity===100", 6); } }
  await redo(p); await until("W.game.mode==='play'&&W.game.integrity===100", 6);
  const hit = async () => { const a = (await snap()).integrity; await fire('3', 470, 290); await adv(3); return a - (await snap()).integrity; }, dry = await hit(); await redo(p); await until("W.game.mode==='play'&&W.game.integrity===100", 6); await fire('8', 470, 290); await adv(3); const ice = await hit(); ok(ice > dry * 1.4, '結凍後再命中，傷害更高', `${dry.toFixed(2)} → ${ice.toFixed(2)}`);
  await g.close('武器配方段');
}
