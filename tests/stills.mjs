// 固定鏡位的畫面比對：亂數、時間、鏡頭都固定，拍下每個場景，和 tests/stills/ 裡的樣張比。用來抓「改甲壞乙」：動了雲，結果夜面也變了。
// 沒過不代表做錯，只代表畫面變了：先看 .shots/stills/場景.png（左樣張、右現在）。是故意的就更新樣張再一起 commit：
//   WK_KEEP=1 npm test -- stills vistas        全部更新
//   WK_KEEP=night,gas npm test -- stills vistas 只更新這幾張
// 兩條分支都換了同一張而衝突時，任選一邊，合併後再更新一次。
import fs from 'node:fs';
import path from 'node:path';
import { start, ROOT } from './harness.mjs';
import { freeze, settle, setup, ready, pic, VIEW } from '../tools/scenes.mjs';

const DIR = path.join(ROOT, 'tests', 'stills'), OUT = path.join(ROOT, '.shots', 'stills');
// 一個遊戲接著拍一串，所以順序也是固定的；會留下傷痕或換裝的放在最後
export const REEL = {
  stills: { orbit: '軌道', night: '夜面', helm: '頭盔視角', battle: '轟炸中' },
  vistas: { low: '低空', pitlow: '坑洞低空', gas: '氣態星低空', belt: '小行星帶', cloud: '滿天星雲', ocean: '海洋星低空', crystal: '結晶星低空', city: '都市星低空' },
};
// 縮成一半再分成小格，比每格的平均顏色：不受抗鋸齒與不同處理器的細小誤差影響，但看得出變色、變暗、少了東西
const LIMIT = { cell: 10, part: 0.01 }; // 一格差多少（滿分 255）算變了；變了的格子最多佔幾成
const compare = async ([now, was, cell]) => {
  const load = async (b, type) => { const i = new Image(); i.src = `data:image/${type};base64,` + b; await i.decode(); return i; };
  const N = await load(now, 'png'), w = N.width >> 1, h = N.height >> 1, half = i => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, w, h); return c; };
  const a = half(N), jpg = a.toDataURL('image/jpeg', 0.88).split(',')[1], out = { jpg };
  if (!was) return out;
  // 現在這張也過一次 JPEG，兩邊的壓縮誤差才相同
  const O = await load(was, 'jpeg'), b = half(await load(jpg, 'jpeg')), c = half(O), B = 8, cols = Math.floor(w / B), rows = Math.floor(h / B);
  const cells = q => { const d = q.getContext('2d').getImageData(0, 0, w, h).data, r = new Float64Array(cols * rows * 3); for (let y = 0; y < rows * B; y++) for (let x = 0; x < cols * B; x++) for (let k = 0; k < 3; k++) r[(((y / B) | 0) * cols + ((x / B) | 0)) * 3 + k] += d[(y * w + x) * 4 + k] / (B * B); return r; };
  const p = cells(b), q = cells(c); let n = 0; out.max = 0; out.same = O.width === w && O.height === h;
  for (let i = 0; i < p.length; i += 3) { const e = Math.max(...[0, 1, 2].map(k => Math.abs(p[i + k] - q[i + k]))); out.max = Math.max(out.max, e); if (e > cell) n++; }
  out.part = n / (cols * rows);
  const s = document.createElement('canvas'), x = s.getContext('2d'); s.width = w * 2 + 8; s.height = h; x.drawImage(c, 0, 0); x.drawImage(b, w + 8, 0); out.pair = s.toDataURL().split(',')[1];
  return out;
};

export async function stills(ok, reel) {
  fs.mkdirSync(DIR, { recursive: true }); fs.mkdirSync(OUT, { recursive: true });
  const keep = process.env.WK_KEEP || '', g = await start({ query: '?q=mid&wear=0&foes=0', width: 393, height: 852, hasTouch: true, isMobile: true, init: freeze }), p = g.page;
  await p.waitForFunction(() => window.parked, null, { polling: 50 }); await p.evaluate(settle);
  // 爆炸的火焰貼圖平常在開場後一幀才去載；慢機器上那一幀會被 freeze 攔掉，爆炸就變成另一種樣子
  await p.evaluate(() => WORLDKILN.vfx.load()); if (!await p.evaluate(() => WORLDKILN.vfx.ready)) ok(false, '特效貼圖載好了');
  for (const [id, name] of Object.entries(REEL[reel])) {
    // 上一張停在飛行中的話，先回到軌道，和剛開遊戲時一樣
    const at = await p.evaluate(() => { const W = WORLDKILN, u = W.univ; return W.rig.mode === 'orbit' ? -1 : u.planets.indexOf(u.focus || u.near?.p || u.planets[0]); }); if (at >= 0) await p.evaluate(VIEW.planet, [at, false]);
    await p.evaluate(() => { if (WORLDKILN.cockpit.on) WORLDKILN.cockpit.toggle(false); });
    await p.evaluate(setup, [id, false]); await p.evaluate(ready);
    const f = path.join(DIR, id + '.jpg'), was = fs.existsSync(f) && fs.readFileSync(f, 'base64'), r = await p.evaluate(compare, [await p.evaluate(pic), was, LIMIT.cell]);
    if (keep === '1' || keep.split(',').includes(id)) { fs.writeFileSync(f, Buffer.from(r.jpg, 'base64')); ok(true, name + '：樣張已更新'); continue; }
    if (!was) { ok(false, name + '：還沒有樣張', `先看過畫面，再用 WK_KEEP=${id} npm test -- ${reel} 存下來`); continue; }
    const good = r.same && r.part <= LIMIT.part; if (!good) fs.writeFileSync(path.join(OUT, id + '.png'), Buffer.from(r.pair, 'base64'));
    ok(good, name + '：和樣張一樣', `變了的格子 ${(r.part * 100).toFixed(1)}%，最多差 ${r.max.toFixed(0)}${good ? '' : `；看 .shots/stills/${id}.png（左樣張、右現在），是故意改的就 WK_KEEP=${id} npm test -- ${reel}`}`);
  }
  ok(!g.log.errors.length, '畫面比對：console error 數', g.log.errors.length + (g.log.errors[0] ? ' ' + g.log.errors[0].slice(0, 300) : '')); await g.stop();
}
