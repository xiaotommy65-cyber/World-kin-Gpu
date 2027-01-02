import { ok, paint, skim, looks } from '../kit.mjs';

export default async function fine() {
  const H = await looks('high'); ok(H.s.sh, '精緻：開啟自陰影');
  // 低空立體雲：只有精緻畫質、只在低空；鏡頭鑽進雲層的高度也要收回
  { const vol = (g, d) => g.ev(d => { const W = WORLDKILN; W.U.uCam.value.setLength(d); W.post.render(W.world.parent, W.camera, 0); return W.U.uVol.value; }, d);
    await skim(H.g, 0, .8); await paint(H.g, 2); const v = [await vol(H.g, 3), await vol(H.g, 1.11), await vol(H.g, 1.03)]; ok(!v[0] && v[1] > .99 && !v[2], '立體雲：低空才長出厚度，貼進雲裡會收回', v.map(x => x.toFixed(2)).join('／'));
      const diff = await H.g.ev(() => { const W = WORLDKILN, r = W.renderer, t = W.post.rt, shot = k => { W.deck.k = k; W.post.render(W.world.parent, W.camera, 0); const b = new Uint16Array(t.width * t.height * 4); r.readRenderTargetPixels(t, 0, 0, t.width, t.height, b); return b; }; W.U.uCam.value.setLength(1.11); const a = shot(1), c = shot(0); W.deck.k = 1; let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - c[i]) > 40) n++; return n / (a.length / 4); }); ok(diff > .05, '立體雲：真的畫得出差別', `${(diff * 100).toFixed(0)}% 的畫面有變化`); }
  await H.g.close('畫面段（精緻）');
}
