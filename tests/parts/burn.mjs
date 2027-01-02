import { ok, open } from '../kit.mjs';

export default async function burn() {
  const h = await open({ query: '?foes=0' }); await h.hold(); await h.adv(1); await h.p.keyboard.press('1'); await h.p.mouse.move(420, 300); await h.p.mouse.down(); await h.adv(14); await h.p.mouse.up(); const c = await h.ev(() => [WORLDKILN.react.count, WORLDKILN.game.integrity]); ok(c[0] >= 1, '持續照射的雷射也會觸發', c.map(v => +v.toFixed(1)).join('、')); await h.close('雷射反應');
}
