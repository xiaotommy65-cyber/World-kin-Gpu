// 同一顆星球、同一個鏡頭，把舊色盤與新色盤（?pal=1）各拍一張：整顆與低空。用真的 WebGPU（軟體顯示卡）畫。
// 用法：node tools/palette.mjs [型態 0–11…]　　加 --flat 只拍攤平的地表貼圖，快很多，調顏色時用。輸出在 .shots/palette/
import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http';
import { chromium } from 'playwright';
import { build, ROOT } from './build.mjs';
import { PLANETS, VIEW, setup } from './scenes.mjs';

const args = process.argv.slice(2), flat = args.includes('--flat'), want = args.filter(a => /^\d+$/.test(a)).map(Number), ids = want.length ? want : PLANETS.map((_, i) => i);
const OUT = path.join(ROOT, '.shots', 'palette'), DIST = path.join(ROOT, '.cache', 'palette-' + process.pid); fs.mkdirSync(OUT, { recursive: true });
await build(DIST, {});
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => { const p = decodeURIComponent(q.url.split('?')[0]), f = path.join(DIST, p === '/' ? 'index.html' : p); if (p.startsWith('/sfx/') || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
await new Promise(r => srv.listen(0, r));
// 攤平的貼圖只看顏色，用 WebGL2 就夠，編著色器快很多；真正的對照照片才用 WebGPU
const br = await chromium.launch({ args: flat ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-webgpu-adapter=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await br.newPage({ viewport: { width: 640, height: 640 } }), errs = new Set();
page.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) errs.add(m.text().slice(0, 600)); }); page.on('pageerror', e => errs.add(String(e).slice(0, 600)));
await page.addInitScript(() => {
  let s = 1234567; Math.random = () => (s = s * 16807 % 2147483647) / 2147483647;
  // 軟體顯示卡把畫布送上螢幕會卡死：換成自己的貼圖，要看時再讀回來
  const C = window.GPUCanvasContext?.prototype || {}; C.configure = function (o) { this.$o = o; }; C.unconfigure = () => {};
  C.getCurrentTexture = function () { const { width: w, height: h } = this.canvas, o = this.$o; if (!this.$t || this.$t.width !== w || this.$t.height !== h) { this.$t?.destroy(); this.$t = o.device.createTexture({ size: [w, h], format: o.format, usage: 0x10 | 1 | 4 }); } window.SCREEN = { t: this.$t, d: o.device }; return this.$t; };
  Object.defineProperty(window, 'WORLDKILN', { configurable: true, set(W) { Object.defineProperty(window, 'WORLDKILN', { value: W, writable: true }); W.hold = true; Object.defineProperty(W.ship.g, 'visible', { get: () => false, set() {} }); const P = W.post, f = P.render; P.render = function (...a) { if (window.DRAW) { f.apply(this, a); window.DRAW--; } }; } });
});
const T0 = Date.now(); await page.goto(`http://localhost:${srv.address().port}/?q=high&${flat ? 'backend=webgl&aaa=1&' : ''}taau=0&start=0&foes=0&cine=0&hush=0&dawn=0&wear=2`);
await page.waitForFunction(() => { try { return WORLDKILN.univ.focus; } catch { return false; } }, null, { timeout: 300000, polling: 500 });
console.log('開機', ((Date.now() - T0) / 1000).toFixed(0) + ' 秒'); console.log('引擎', await page.evaluate(() => WORLDKILN.renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2'), await page.evaluate(() => WORLDKILN.aaa.tier));
const save = (b64, n) => fs.writeFileSync(path.join(OUT, n), Buffer.from(b64, 'base64'));
// 只重畫地表顏色那一張；地形、水、城市、雲都不變，兩張才比得準
const dye = on => page.evaluate(on => { const W = WORLDKILN, p = W.univ.focus, er = W.wear.of(p); W.hues.on = on; for (let s = 0; s < 8; s++) W.bake(W.land.on[0], p, 0, s, 8, 0, er); }, on);
// 畫八張：時間性抗鋸齒要疊幾張才乾淨
const shot = () => page.evaluate(async () => {
  window.DRAW = 8; while (window.DRAW > 0) await new Promise(r => setTimeout(r, 50));
  const { t, d } = window.SCREEN, w = t.width, h = t.height, bpr = Math.ceil(w * 4 / 256) * 256, b = d.createBuffer({ size: bpr * h, usage: 9 }), e = d.createCommandEncoder();
  e.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: bpr }, [w, h]); d.queue.submit([e.finish()]); await b.mapAsync(1);
  const s = new Uint8Array(b.getMappedRange()), c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'), im = x.createImageData(w, h), sw = t.format[0] === 'b';
  for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) { const a = y * bpr + i * 4, o = (y * w + i) * 4; im.data[o] = s[a + (sw ? 2 : 0)]; im.data[o + 1] = s[a + 1]; im.data[o + 2] = s[a + (sw ? 0 : 2)]; im.data[o + 3] = 255; }
  x.putImageData(im, 0, 0); b.destroy(); return c.toDataURL('image/png').split(',')[1];
});
const sheet = (i, far, on) => page.evaluate(async ([i, far, on]) => {
  const W = WORLDKILN, u = W.univ, p = far ? W.stars.near(u.gal, 400).map(x => x.s).filter(s => !W.info(s).kind).map(s => W.systemOf(s).find(p => p.type === i)).find(Boolean) : u.planets[i], t = window.FLAT ||= new W.land.on[0].constructor(1024, 512, { depthBuffer: false });
  W.hues.on = on; W.bake(t, p, 0, 0, 1, 0, W.wear.of(p)); const r = await W.renderer.readRenderTargetPixelsAsync(t, 0, 0, 1024, 512), c = document.createElement('canvas'); c.width = 1024; c.height = 512; const x = c.getContext('2d'), im = x.createImageData(1024, 512);
  im.data.set(r.subarray(0, 1024 * 512 * 4)); for (let i = 3; i < im.data.length; i += 4) im.data[i] = 255; x.putImageData(im, 0, 0); return c.toDataURL('image/jpeg', .9).split(',')[1]; }, [i, far, on]);
for (const id of ids) {
  const P = PLANETS[id], t0 = Date.now();
  if (flat) { for (const on of [false, true]) save(await sheet(P[2], !!P[3], on), `${id}-flat-${on ? 'new' : 'old'}.jpg`); console.log(P[1], ((Date.now() - t0) / 1000).toFixed(0) + ' 秒', [...errs].join('\n')); errs.clear(); continue; }
  await page.evaluate(VIEW.planet, [P[2], !!P[3]]);
  await page.evaluate(() => { const W = WORLDKILN, u = W.univ; for (let i = 0; i < 900 && (u.job || u.low.length); i++) u.step(true);; });
  for (const [n, a, y, d] of [['orbit', -.55, 1.1, 3.1], ['low']]) {
    if (n === 'low') await page.evaluate(setup, ['low', false]); else await page.evaluate(VIEW.look, [a, y, d]);
    for (const on of [false, true]) { const t1 = Date.now(); await dye(on); const t2 = Date.now(); save(await shot(), `${id}-${n}-${on ? 'new' : 'old'}.png`); if (process.env.TIME) console.log(n, on, '烤', t2 - t1, '拍', Date.now() - t2); }
  }
  console.log(P[1], ((Date.now() - t0) / 1000).toFixed(0) + ' 秒', errs.size ? [...errs].join('\n') : ''); errs.clear();
}
await br.close(); srv.close(); fs.rmSync(DIST, { recursive: true, force: true });
