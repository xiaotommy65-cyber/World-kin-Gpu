// 畫面原本是同一段，拆成四段才能分給不同機器同時跑。改外觀時 affected.mjs 會把四段一起列進來
import { ok, open } from '../kit.mjs';

export default async function ultra() {
  // 極致畫質：另一套大氣、雲、地表。軌道、夜面日出、低空各畫一張，沒有錯誤、沒有壞掉的像素，也真的有內容
  { const g = await open({ query: '?q=ultra', width: 640, height: 360 }); await g.hold(); const r = await g.ev(() => { const W = WORLDKILN, u = W.univ, V = W.camera.position.constructor, f = h => { const e = (h >> 10) & 31, m = h & 1023; return (h >> 15 ? -1 : 1) * (e === 31 ? NaN : e ? 2 ** (e - 15) * (1 + m / 1024) : 2 ** -14 * (m / 1024)); }, out = []; for (let i = 0; i < 900 && (u.job || u.low.length); i++) u.step(true); W.rig.pos.copy(u.focus.pos);
      const shot = () => { W.shakeCam.copy(W.camera); W.post.render(W.world.parent, W.shakeCam, 0); const r = W.post.rt, b = new Uint16Array(r.width * r.height * 4); W.renderer.readRenderTargetPixels(r, 0, 0, r.width, r.height, b); let bad = 0, lit = 0; for (let i = 0; i < b.length; i++) if (i % 4 < 3) { const v = f(b[i]); if (!(v > -.5 && v < 2000)) bad++; else if (v > .05) lit++; } out.push([bad, lit / (b.length * .75)]); };
      for (const [a, y, d] of [[-.55, .2, 3], [2.76, .05, 3], [-.9, .3, 1.75]]) { const s = u.focus.pos.clone().negate().setY(0).normalize(); W.camera.position.copy(s.applyAxisAngle(new V(0, 1, 0), a).setY(y).setLength(d)); W.advance(1 / 60); W.camera.position.setLength(d); W.advance(1 / 60); shot(); } return { out, name: W.GFX.name, map: W.U.tA.value.image.width }; });
    ok(r.name === '極致' && r.map === 4096 && r.out.every(o => !o[0]) && r.out[0][1] > .15 && r.out[1][1] > .003 && r.out[2][1] > .5, '極致畫質：軌道、日出、貼近都畫得出來，沒有壞掉的像素', r.out.map(o => `${o[0]} 壞點／亮 ${(o[1] * 100).toFixed(1)}%`).join('、')); await g.close('極致畫質'); }
}
