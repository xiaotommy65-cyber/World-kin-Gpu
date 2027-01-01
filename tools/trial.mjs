// 一個指令做出試玩頁：npm run trial -- [標題]
// 加 --panel 會在最上面放「開始量」：自動轟炸熔岩星、逐段與逐層量顯示卡時間（tools/trial-panel.js），並固定精緻畫質與解析度。
// 產生 .cache/trial/：index.html（單檔版）加 sfx/ 與 music/ 的 .ogg。缺錄音、或有檔案沒寫好就直接失敗，不會做出沒有聲音的試玩頁。
// 印出的 files.json 就是發佈工具要的檔案清單（as＝網頁上的路徑，path＝這台電腦上的檔案），照抄即可。
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROOT, single } from './build.mjs';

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
fs.writeFileSync(path.join(OUT, 'index.html'), panel ? html.replace('<script>', () => `<script>try{const u=new URL(location.href);for(const k in {q:1,start:1,foes:1})u.searchParams.set(k,k==='q'?'high':'0');history.replaceState(null,'',u)}catch{}</script><script>`) + `<script>${fs.readFileSync(path.join(ROOT, 'tools', 'trial-panel.js'), 'utf8')}</script>` : html);
for (const f of have) fs.copyFileSync(path.join(src, f), path.join(OUT, 'sfx', f));
for (const f of songs) fs.copyFileSync(path.join(tunes, f), path.join(OUT, 'music', f));

const files = ['index.html', ...have.map(f => 'sfx/' + f), ...songs.map(f => 'music/' + f)].map(f => ({ as: f, path: path.join(OUT, f) })), size = files.reduce((n, f) => n + fs.statSync(f.path).size, 0);
for (const f of files) if (!fs.statSync(f.path).size) die(f.as + ' 是空的');
fs.writeFileSync(path.join(OUT, 'files.json'), JSON.stringify(files, null, 1));
console.log(`${path.relative(ROOT, OUT)}/：網頁 1 個、錄音 ${have.length} 個、配樂 ${songs.length} 首，共 ${(size / 1e6).toFixed(1)} MB（${git('rev-parse', '--short', 'HEAD')}${git('status', '--porcelain') ? '，含還沒 commit 的改動' : ''}）`);
console.log('發佈清單：' + path.join(OUT, 'files.json'));
