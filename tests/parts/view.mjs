// 視角方向：環繞與飛行時拖曳方向一致、放開不會被游標拉回去、躍遷全程機頭朝前
import { ok, open, ORBIT } from '../kit.mjs';

export default async function view() {
  const g = await open(), { p, ev, adv, until } = g; await g.hold(); await ev(() => { WORLDKILN.store.s.guide = 99; }); await adv(1);
  // 記住畫面中央看到的方向（環繞時是地表的一點），拖曳後看它在畫面上往哪移；x 往右為正，y 往下為正
  const mark = () => ev(() => { const W = WORLDKILN, c = W.camera, V = c.position.constructor; window.pt = W.rig.mode === 'orbit' ? c.position.clone().normalize() : new V(0, 0, -1).applyQuaternion(c.quaternion).multiplyScalar(1e4); });
  const moved = () => ev(() => { const W = WORLDKILN, c = W.camera, v = window.pt.clone(); if (W.rig.mode !== 'orbit') v.add(c.position); c.updateMatrixWorld(true); v.project(c); return [v.x, -v.y]; });
  const drag = async (dx, dy) => { await p.mouse.move(500, 310); await adv(.8); await mark(); await p.mouse.down({ button: 'right' }); for (let i = 1; i <= 6; i++) { await p.mouse.move(500 + dx * i / 6, 310 + dy * i / 6); await adv(1 / 60); } await p.mouse.up({ button: 'right' }); await adv(.25); return moved(); };
  // 方向鍵：往右看，景物往左。環繞時推搖桿是繞著星球移動，畫面也是同一個方向；飛行時搖桿是平移，在 fingers 分段測
  const push = async (x, y, key) => { await p.mouse.move(500, 310); await adv(.8); await mark(); await ev(([x, y, k]) => { const W = WORLDKILN; W.stick.x = x; W.stick.y = y; if (k) W.input.keys[k] = true; }, [x, y, key]); await adv(.25); const r = await moved(); await ev(k => { const W = WORLDKILN; W.stick.x = W.stick.y = 0; if (k) delete W.input.keys[k]; }, key); return r; };
  const steer = async fly => [...(fly ? [] : [(await push(.8, 0))[0], (await push(0, .8))[1]]), (await push(0, 0, 'arrowright'))[0], -(await push(0, 0, 'arrowleft'))[0]], so = await steer();
  const o = [await drag(90, 0), await drag(0, 60)]; await p.mouse.move(500, 310); await p.keyboard.press('f'); await adv(.3); await ev(() => { const W = WORLDKILN; W.rig.pos.addScaledVector(W.camera.position.clone().normalize(), W.univ.focus.R * 6); W.rig.hold = 0; W.flight.rest = true; }); await adv(1.5);
  const f = [await drag(90, 0), await drag(0, 60)], say = a => a.map(v => v.map(x => x.toFixed(2)).join(',')).join(' ／ ');
  ok([o, f].every(([h, v]) => h[0] > .05 && v[1] > .05), '環繞與飛行時，拖曳都是景物跟著手走', `環繞 ${say(o)}；飛行 ${say(f)}`);
  const sf = await steer(true), num = a => a.map(x => x.toFixed(2)).join('、'); ok([...so, ...sf].every(x => x < -.03), '環繞與飛行時，左右方向鍵同向；環繞的搖桿也同向', `環繞 ${num(so)}；飛行 ${num(sf)}`);
  await drag(200, 0); await adv(.6); await mark(); await adv(1.5); const rest = await moved(); ok(Math.abs(rest[0]) < .06, '拖完放開後，機頭不會被停在旁邊的游標拉走', rest[0].toFixed(3));
  await p.mouse.move(500, 310); await adv(.3); await ev(() => { const W = WORLDKILN, u = W.univ; W.ship.morph(false, true); W.cockpit.toggle(false); u.jump(u.planets.find(q => q !== u.focus && q !== u.near.p)); }); let nose = 1, late = false;
  for (let i = 0; i < 80 && await ev(() => WORLDKILN.rig.mode) === 'warp'; i++) { const s = await ev(() => { const W = WORLDKILN, V = W.camera.position.constructor, d = o => new V(0, 0, -1).applyQuaternion(o.quaternion), w = W.rig.w; return [d(W.ship.g).dot(d(W.camera)), !!w && w.t > w.ta]; }); nose = Math.min(nose, s[0]); late ||= s[1]; await adv(.2); }
  ok(late && nose > .7, '躍遷全程機頭朝前，切換第一人稱不會前後相反', `最小 ${nose.toFixed(2)}`); await until(ORBIT); await g.close('視角段');
}
