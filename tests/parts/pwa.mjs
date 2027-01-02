import { ok, open } from '../kit.mjs';
import { singleFile, ROOT } from '../harness.mjs';
import { build } from '../../tools/build.mjs';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export default async function pwa() {
  const wav = fs.mkdtempSync(path.join(os.tmpdir(), 'snd-')); for (const x of ['ogg', 'm4a']) execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=330:duration=1', path.join(wav, 'rod.' + x)]);
  const real = fs.mkdtempSync(path.join(os.tmpdir(), 'pwa-')); await build(real); const miss = fs.readdirSync(path.join(ROOT, 'sfx')).filter(f => /\.(ogg|m4a)$/.test(f) && !(fs.existsSync(path.join(real, 'sfx', f)) && fs.readFileSync(path.join(real, 'sw.js'), 'utf8').includes('sfx/' + f))); ok(miss.length === 0, '每一個錄音檔都進了網站版與離線快取', miss.join(' ')); fs.rmSync(real, { recursive: true });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pwa-')); await build(dir, { sfx: wav }); const man = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.webmanifest'), 'utf8')), size = f => { const b = fs.readFileSync(path.join(dir, f)); return b.readUInt32BE(16) + 'x' + b.readUInt32BE(20); }; ok(man.icons.length === 3 && man.icons.every(i => size(i.src) === i.sizes) && man.icons.some(i => i.purpose === 'maskable'), '安裝資訊與圖示尺寸相符');
  ok(!fs.readFileSync(await singleFile(), 'utf8').includes('rel="manifest"'), '單檔版不含安裝資訊'); const g = await open({ root: dir, sw: true, width: 700, height: 440 }), { p, ev } = g;
  await p.waitForFunction(() => WORLDKILN.pwa.state === 'ready' && navigator.serviceWorker.controller, null, { timeout: 120000 }); const c = await p.context().newCDPSession(p), err = (await c.send('Page.getInstallabilityErrors')).installabilityErrors.map(e => e.errorId).filter(e => e !== 'in-incognito'); ok(err.length === 0, '瀏覽器判定可以安裝', err.join('、'));
  await p.context().setOffline(true); await p.reload(); await p.waitForFunction(() => window.WORLDKILN?.game.mode === 'play', null, { timeout: 240000 }); ok(true, '斷網後重新開啟，遊戲照常啟動'); const kept = await ev(async () => { await WORLDKILN.sfx.ready; const k = (await (await caches.open((await caches.keys())[0])).keys()).map(r => r.url.split('/').pop().split('?')[0]).filter(u => u.startsWith('rod')); return [WORLDKILN.sfx.source.rod, k.join()]; }); ok(kept[0] === 'file' && kept[1] === 'rod.ogg', '斷網時照樣用錄音檔，而且只存一種格式', kept.join(' ')); await p.context().setOffline(false);
  // 換一個版本：下次開啟要拿到新內容，舊快取要清掉。瀏覽器自己的更新檢查隨時會來，剛好搶在重新整理之前裝好時，打開就已經是新版
  const f = path.join(dir, 'index.html'), s = path.join(dir, 'sw.js'), V = fs.readFileSync(s, 'utf8').match(/'worldkiln-' \+ '(\w+)'/)[1], ver = () => ev(() => document.querySelector('meta[name=build]').content), names = () => ev(async () => (await caches.keys()).sort().join());
  const ship = (a, b, more = '') => { for (const x of [f, s]) fs.writeFileSync(x, fs.readFileSync(x, 'utf8').replaceAll(a, b) + (x === s ? more : '')); };
  // 照畫面說的「關掉再開」：離開頁面，等瀏覽器讓新版接手，再打開
  const sw = new Map(), url = p.url(); c.on('ServiceWorker.workerVersionUpdated', e => e.versions.forEach(v => sw.set(v.versionId, v.status))); await c.send('ServiceWorker.enable');
  const reopen = async () => { await p.goto('about:blank'); for (let i = 0; [...sw.values()].some(v => v === 'installing' || v === 'installed' || v === 'activating'); i++) { if (i > 300) throw Error('新版一直沒接手：' + [...sw.values()]); await new Promise(r => setTimeout(r, 100)); } await p.goto(url); await p.waitForFunction(() => window.WORLDKILN?.pwa.state === 'ready', null, { timeout: 240000 }); };
  ok(await ver() === V, '頁面與離線快取寫的是同一個版本', V); ship(V, 'v2'); await p.reload(); await p.waitForFunction(() => window.WORLDKILN?.pwa.state === 'new' || window.WORLDKILN?.pwa.state && document.querySelector('meta[name=build]').content === 'v2', null, { timeout: 120000 }); await reopen();
  ok(await ver() === 'v2' && await names() === 'worldkiln-v2', '有新版時，下次開啟就會換上並清掉舊快取', await names());
  // 新版裝到一半時重新整理：舊版不能把新版剛存的檔案清掉，裝好後要說有新版
  ship('v2', 'v3', "\nself.addEventListener('install', e => e.waitUntil((async () => { while (!await caches.has('go')) await new Promise(r => setTimeout(r, 100)); })()));"); await ev(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update(); const c = await caches.open('worldkiln-v3'); while (!await c.match('./')) await new Promise(r => setTimeout(r, 100)); });
  await p.reload(); await p.waitForFunction(() => window.WORLDKILN, null, { timeout: 240000 }); const half = [await ver(), await names(), await ev(async () => !!await (await caches.open('worldkiln-v3')).match('./'))].join(' '); ok(half === 'v2 worldkiln-v2,worldkiln-v3 true', '新版裝到一半時重新整理，舊版不會刪掉它剛存的檔案', half);
  await ev(() => caches.open('go')); await p.waitForFunction(() => WORLDKILN.pwa.state === 'new', null, { timeout: 120000 }); ok(await ver() === 'v2', '裝好之後，開著的頁面說有新版'); await reopen(); await ev(() => caches.delete('go')); ok(await ver() === 'v3', '再打開就是新版');
  // 換手剛好發生在頁面打開的瞬間，程式還沒執行、聽不到通知：離線快取給的已經是另一版，也要說得出來
  await p.addInitScript(() => { const get = window.fetch; window.fetch = async (...a) => { await window.early; return get(...a); }; /* 電腦忙時布置會比遊戲慢，讓遊戲等它 */ document.addEventListener('readystatechange', () => { window.early = (async () => { const first = !window.WORLDKILN, c = await caches.open('worldkiln-v3'), h = await (await c.match('./')).text(); await c.put('./', new Response(h.replaceAll('v3', 'v4'), { headers: { 'content-type': 'text/html' } })); return first; })(); }, { once: true }); }); await p.reload(); await p.waitForFunction(() => window.WORLDKILN?.pwa.state, null, { timeout: 240000 });
  const ea = [await ev(() => window.early), await ver(), await ev(() => WORLDKILN.pwa.state)].join(); ok(ea === 'true,v3,new', '新版在頁面打開的瞬間接手，選單照樣說有新版', ea); g.t.log.errors = g.t.log.errors.filter(e => !/sfx|ERR_INTERNET_DISCONNECTED/.test(e)); await g.close('PWA 段'); fs.rmSync(dir, { recursive: true });
}
