// 一個指令做出試玩頁：npm run trial -- [標題]
// 加 --panel 會在最上面放「開始量」：自動轟炸熔岩星、逐段與逐層量顯示卡時間（tools/trial-panel.js），並固定精緻畫質與解析度。
// 產生 .cache/trial/：index.html（單檔版）加 sfx/ 與 music/ 的 .ogg。缺錄音、或有檔案沒寫好就直接失敗，不會做出沒有聲音的試玩頁。
// 印出的 files.json 就是發佈工具要的檔案清單（as＝網頁上的路徑，path＝這台電腦上的檔案），照抄即可。
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROOT, assist, single } from './build.mjs';

const OUT = path.join(ROOT, '.cache', 'trial'), git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' }).trim();
const args = process.argv.slice(2), panel = args.includes('--panel');
const title = args.filter(a => a !== '--panel').join(' ') || '星窯 WORLDKILN 試玩';
const die = m => { console.error('做不出試玩頁：' + m); process.exit(1); };

// 遊戲要的錄音有沒有漏，由 tests/sim.mjs 與 files 分段把關；這裡只確認放進來的完整
const src = path.join(ROOT, 'sfx'), have = fs.existsSync(src) ? fs.readdirSync(src).filter(f => f.endsWith('.ogg')) : [];
if (!have.length) die('sfx/ 裡沒有 .ogg 錄音，做出來只會有合成音');
const twin = fs.readdirSync(src).filter(f => f.endsWith('.m4a') && !have.includes(f.replace('.m4a', '.ogg')));
if (twin.length) die('這些錄音只有 .m4a、沒有 .ogg：' + twin.join('、'));

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'sfx'), { recursive: true });
fs.mkdirSync(path.join(OUT, 'music'));
const tunes = path.join(ROOT, 'music'), songs = fs.existsSync(tunes) ? fs.readdirSync(tunes).filter(f => f.endsWith('.ogg')) : [];
const html = (await single({ files: new Map(songs.map(f => [`music/${f}`, { to: `music/${f}` }])) })).replace(/<title>.*?<\/title>/, () => `<title>${title.replace(/[<&]/g, c => ({ '<': '&lt;', '&': '&amp;' })[c])}</title>`);
// 試玩頁要先問過主機才拿得到陀螺儀：同意後頁面會重新載入一次，遊戲記得開關、下一次點擊會再要一次
const tilt = () => {
  const D = window.DeviceMotionEvent; if (!D) return;
  const own = D.requestPermission?.bind(D), host = Promise.resolve(window.claude?.use?.('permissions')).catch(() => null);
  D.requestPermission = () => {
    const mine = own ? own().catch(() => 'denied') : Promise.resolve('granted');
    return (async () => { const h = await Promise.race([host, new Promise(r => setTimeout(r, 1500))]); if (h?.request) await h.request(['motion']).catch(() => {}); return mine; })();
  };
};
const page = html.replace('<script>', () => `<script>(${tilt})()</script><script>`);
fs.writeFileSync(path.join(OUT, 'index.html'), panel ? html.replace('<script>', () => `<script>try{const u=new URL(location.href);for(const k in {q:1,start:1,foes:1})u.searchParams.set(k,k==='q'?'high':'0');history.replaceState(null,'',u)}catch{}</script><script>`) + `<script>${fs.readFileSync(path.join(ROOT, 'tools', 'trial-panel.js'), 'utf8')}</script>` : page);
for (const f of have) fs.copyFileSync(path.join(src, f), path.join(OUT, 'sfx', f));
for (const f of songs) fs.copyFileSync(path.join(tunes, f), path.join(OUT, 'music', f));

// 手勢與語音要的檔案：單檔版裡用沒有雜湊的名字
const aid = new Map([...(await assist())].filter(([f]) => !f.endsWith('.m4a')));
fs.mkdirSync(path.join(OUT, 'assist/vesper'), { recursive: true });
// 試玩頁的主機只送得出網頁常見的格式，.task（兩個模型裝在一起）會被退回：拆開成兩個模型、用文字存，看手的程式讀的時候再裝回去
{
  const t = aid.get('assist/hand.task').b, M = [];
  for (let i = t.readUInt32LE(t.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6])) + 16); t.readUInt32LE(i) === 0x02014b50;) {
    const n = t.readUInt32LE(i + 20), w = t.readUInt16LE(i + 28), o = t.readUInt32LE(i + 42), at = o + 30 + t.readUInt16LE(o + 26) + t.readUInt16LE(o + 28);
    if (t.readUInt16LE(i + 10)) die('hand.task 壓縮過，拆不開');
    M.push({ name: t.toString('latin1', i + 46, i + 46 + w), crc: t.readUInt32LE(i + 16), b64: t.subarray(at, at + n).toString('base64') });
    i += 46 + w + t.readUInt16LE(i + 30) + t.readUInt16LE(i + 32);
  }
  if (M.length !== 2) die('hand.task 裡不是兩個模型');
  const join = () => {
    const get = self.fetch, pack = L => {
      const out = [], dir = []; let at = 0;
      for (const m of L) {
        const b = Uint8Array.from(atob(m.b64), c => c.charCodeAt(0)), name = new TextEncoder().encode(m.name), h = new DataView(new ArrayBuffer(30)), d = new DataView(new ArrayBuffer(46));
        for (const [v, o] of [[h, 0], [d, 2]]) { v.setUint32(0, o ? 0x02014b50 : 0x04034b50, true); if (o) v.setUint16(4, 20, true); v.setUint16(4 + o, 20, true); v.setUint32(14 + o, m.crc, true); v.setUint32(18 + o, b.length, true); v.setUint32(22 + o, b.length, true); v.setUint16(26 + o, name.length, true); }
        d.setUint32(42, at, true); dir.push(d, name); out.push(h, name, b); at += 30 + name.length + b.length;
      }
      const e = new DataView(new ArrayBuffer(22)), size = dir.reduce((n, x) => n + x.byteLength, 0);
      e.setUint32(0, 0x06054b50, true); e.setUint16(8, L.length, true); e.setUint16(10, L.length, true); e.setUint32(12, size, true); e.setUint32(16, at, true);
      return new Response(new Blob([...out, ...dir, e]));
    };
    self.fetch = async u => String(u).endsWith('hand.task') ? pack(await (await get(String(u).replace('.task', '.json'))).json()) : get(u);
  };
  aid.delete('assist/hand.task');
  aid.set('assist/hand.json', { b: Buffer.from(JSON.stringify(M)) });
  aid.set('assist/hands.js', { b: Buffer.from(`(${join})();${aid.get('assist/hands.js').b}`) });
}
for (const [f, { b }] of aid) fs.writeFileSync(path.join(OUT, f), b);
const files = ['index.html', ...have.map(f => 'sfx/' + f), ...songs.map(f => 'music/' + f), ...aid.keys()].map(f => ({ as: f, path: path.join(OUT, f) })), size = files.reduce((n, f) => n + fs.statSync(f.path).size, 0);
for (const f of files) if (!fs.statSync(f.path).size) die(f.as + ' 是空的');
fs.writeFileSync(path.join(OUT, 'files.json'), JSON.stringify(files, null, 1));
console.log(`${path.relative(ROOT, OUT)}/：網頁 1 個、錄音 ${have.length} 個、配樂 ${songs.length} 首，共 ${(size / 1e6).toFixed(1)} MB（${git('rev-parse', '--short', 'HEAD')}${git('status', '--porcelain') ? '，含還沒 commit 的改動' : ''}）`);
console.log('發佈清單：' + path.join(OUT, 'files.json'));
