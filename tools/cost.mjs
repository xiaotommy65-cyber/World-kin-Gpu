// 繪圖成本與畫面對照：同一個場景交錯畫很多次取中位數，並逐像素比較兩個版本。改著色器或繪圖順序前後都要跑。
// 用法：node tools/cost.mjs [場景…] [--vs 舊版資料夾] [--parts]
//   --vs    資料夾裡要有舊的 index.html或 dist/（例：git worktree add /tmp/old HEAD，再到那裡組裝），會列出省了幾成、畫面差多少，並把兩張圖存到 .shots/cost/
//   --mech  改用機甲形態量（預設是星艦形態）
//   Q=high  環境變數，改用別的畫質量（預設標準；立體雲只有精緻才有）
//   --parts 逐一藏起場景裡的東西，看各佔多少
// 只有軟體渲染，絕對數字沒有意義，只看比例。預設一倍解析度，DPR=2 較慢但接近真機。一次只跑一個，其他工作會干擾結果。
import { start, ROOT, DIST } from '../tests/harness.mjs'; import { freeze as init, settle, setup, pic } from './scenes.mjs';
import fs from 'node:fs'; import path from 'node:path';
const av = process.argv.slice(2), at = av.indexOf('--vs'), old = at >= 0 ? path.resolve(av.splice(at, 2)[1]) : null, parts = av.includes('--parts'), mech = av.includes('--mech'), want = av.filter(a => !a.startsWith('--')), N = 7;
const SCENES = { orbit: '軌道', low: '低空', night: '夜面', battle: '轟炸中', pits: '滿地坑洞', pitlow: '坑洞低空', ocean: '海洋星低空', crystal: '結晶星低空', city: '都市星低空', gas: '氣態星低空', dwarf: '白矮星', belt: '小行星帶', cruise: '兩顆行星之間', cloud: '滿天星雲', foes: '交戰', helm: '機甲頭盔', fort: '旗艦戰', lance: '長槍蓄滿', burst: '長槍引爆' };
const names = Object.keys(SCENES).filter(n => !want.length || want.includes(n)), DIR = path.join(ROOT, '.shots', 'cost'); fs.mkdirSync(DIR, { recursive: true });
const open = async (root, foes) => { const g = await start({ query: `?q=${process.env.Q || 'mid'}&wear=${process.env.WEAR ?? 2}&foes=${foes ? 1 : 0}`, width: 393, height: 852, deviceScaleFactor: +process.env.DPR || 1, hasTouch: true, isMobile: true, root, init }); await g.page.waitForFunction(() => window.parked, null, { polling: 50 }); await g.page.evaluate(settle); return g; };
// 畫 n 次，讀一個像素逼顯示卡做完；回傳每次的毫秒數
const draw = ([n, hide]) => { const W = WORLDKILN, R = W.renderer, gl = R.getContext(), b = new Uint8Array(4), s = W.world.parent, a = []; if (hide != null) window.hideAll[hide].visible = false; for (let i = 0; i < n; i++) { const t = performance.now(); if (hide === undefined || hide === null) W.post.render(s, W.shakeCam, 0); else W.post.render(s, W.shakeCam, 0); R.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); a.push(performance.now() - t); } if (hide != null) window.hideAll[hide].visible = true; return a; };
const mid = a => a.sort((x, y) => x - y)[a.length >> 1];
for (const id of names) {
  const G = await Promise.all((old ? [DIST, fs.existsSync(path.join(old, 'dist')) ? path.join(old, 'dist') : old] : [DIST]).map(r => open(r, id === 'foes' || id === 'fort'))); for (const g of G) { await g.page.evaluate(setup, [id, mech]); await g.page.evaluate(draw, [2]); }
  const T = G.map(() => []); for (let i = 0; i < N; i++) for (const k of i % 2 ? [...G.keys()].reverse() : G.keys()) T[k].push(...await G[k].page.evaluate(draw, [1])); const m = T.map(mid); let out = `${SCENES[id]}：${m[0].toFixed(0)} ms`;
  if (old) {
    const F = []; for (const [k, g] of G.entries()) { const b = await g.page.evaluate(pic), f = path.join(DIR, `${id}_${k ? 'old' : 'new'}.png`); fs.writeFileSync(f, Buffer.from(b, 'base64')); F.push(b); }
    const d = await G[0].page.evaluate(async F => { const D = await Promise.all(F.map(async b => { const i = new Image(); i.src = 'data:image/png;base64,' + b; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; })); let s = 0, n = 0, mx = 0; for (let i = 0; i < D[0].length; i += 4) { const e = Math.max(...[0, 1, 2].map(k => Math.abs(D[0][i + k] - D[1][i + k]))); s += e; if (e > 8) n++; mx = Math.max(mx, e); } const N = D[0].length / 4; return { avg: s / N, big: n / N * 100, mx }; }, F);
    out += `（舊版 ${m[1].toFixed(0)}，省 ${((1 - m[0] / m[1]) * 100).toFixed(0)}%）　畫面差：平均 ${d.avg.toFixed(2)}／255，差超過 8 的像素 ${d.big.toFixed(2)}%，最大 ${d.mx}`;
  }
  if (parts) {
    const L = await G[0].page.evaluate(() => { const W = WORLDKILN, a = []; W.world.parent.traverseVisible(o => { if (o.isMesh || o.isPoints) a.push(o); }); window.hideAll = a; const n = o => { const f = o.material.fragmentShader || ''; return f.includes('uBoreD') && f.includes('lamp') ? '地表' : f.includes('uCloudRot') ? '雲' : f.includes('airUV') && f.includes('discard') ? '大氣' : (o.name || '') + 'ro' + o.renderOrder; }; return a.map(n); });
    const r = []; for (const [i, n] of L.entries()) r.push([n, m[0] - mid(await G[0].page.evaluate(draw, [3, i]))]); out += '　其中 ' + r.sort((a, b) => b[1] - a[1]).slice(0, 6).map(([n, t]) => `${n} ${(t / m[0] * 100).toFixed(0)}%`).join('、');
  }
  const err = G.flatMap(g => g.log.errors); console.log(out + (err.length ? '　錯誤：' + err[0].slice(0, 200) : '')); await Promise.all(G.map(g => g.stop()));
}
