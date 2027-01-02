import { ok, open } from '../kit.mjs';

export default async function trail() {
  // 尾煙側對鏡頭時是極細的三角形，抗鋸齒的內插值會失控：貼地飛一段，掃描還沒調色的畫面有沒有負值或上萬的亮度
  const h = await open({ query: '?q=high', width: 1280, height: 720 }); await h.hold(); await h.p.mouse.move(430, 300); await h.adv(1); await h.p.mouse.down(); await h.p.mouse.move(750, 320, { steps: 12 }); await h.adv(2); await h.p.mouse.up(); await h.adv(4); await h.p.keyboard.press('f'); await h.adv(10);
  await h.draw(1); const px = await h.ev(async () => { const W = WORLDKILN, f = h => { const e = (h >> 10) & 31, m = h & 1023; return (h >> 15 ? -1 : 1) * (e === 31 ? 1e9 : e ? 2 ** (e - 15) * (1 + m / 1024) : 2 ** -14 * (m / 1024)); }; let lo = 0, hi = 0; for (let k = 0; k < 16; k++) { for (let i = 0; i < 12; i++) W.advance(1 / 60); const drawn = W.renderer.info, was = drawn.frame; do await new Promise(r => requestAnimationFrame(r)); while (drawn.frame === was); /* 推進後真的畫過一張就讀，不多等一張 */ const r = W.post.rt, b = new Uint16Array(r.width * r.height * 4); W.renderer.readRenderTargetPixels(r, 0, 0, r.width, r.height, b); for (let i = 0; i < b.length; i++) if (i % 4 < 3) { const v = f(b[i]); if (v < lo) lo = v; if (v > hi) hi = v; } } return { lo, hi, fly: W.rig.mode, n: W.exodus.ships }; });
  ok(px.fly === 'flight' && px.n > 3 && px.lo > -.5 && px.hi < 400, '貼地飛過撤離船，畫面沒有負值或爆亮的光點', `最暗 ${px.lo.toFixed(2)}、最亮 ${px.hi.toFixed(0)}`); await h.close('撤離低空段');
}
