// 組裝網站版：把 src/ 打包成 dist/，整個資料夾放上任何 https 網站就能玩、能安裝成 App、能離線。
// 用法：node tools/build.mjs           組裝到 dist/
//       node tools/build.mjs --watch   存檔就自動重組
//       node tools/build.mjs --raw     不壓縮（除錯用）
//       node tools/build.mjs --single  另外產生 worldkiln.html：單一檔案、雙擊即玩，沒有錄音與安裝功能
// 檔名都帶內容雜湊，內容沒變檔名就不變，所以更新時玩家只下載變過的部分。
// 著色器（.frag .vert .glsl）當成模組 import；裡面的 ${名字} 會自動從 src/js/glsl.ts 接進來，GFX 從 core.ts。
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DIST = path.join(ROOT, 'dist');
const SRC = path.join(ROOT, 'src');
const LIMIT = 800_000; // 第一次開啟要下載的程式（壓縮前，不含 Three.js 與字型），超過就警告
const read = f => fs.readFileSync(path.join(SRC, f), 'utf8');
const list = (d, re) => fs.readdirSync(path.join(SRC, d)).filter(f => re.test(f)).map(f => d + '/' + f);
const bytes = s => Buffer.byteLength(s);
const sha = b => crypto.createHash('sha256').update(b).digest('hex').slice(0, 10);

const need = () => {
  try {
    return createRequire(import.meta.url)('esbuild');
  } catch {
    throw new Error('缺少 esbuild。請先在專案資料夾執行 npm ci');
  }
};

// 著色器瘦身：拿掉註解與多餘空白。# 開頭的行與 ${…} 前後要保留換行；「- -」「+ +」中間的空白不能省
const squeeze = s =>
  s
    .replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '')
    .split(/\n|(\$\{\w+\})/)
    .filter(l => l && l.trim())
    .map(l =>
      /^\s*#|^\$\{/.test(l)
        ? '\n' + l.trim() + '\n'
        : l
            .trim()
            .replace(/\s+/g, ' ')
            .replace(/ ?([{}()[\];,=*/<>!&|?:]) ?/g, '$1')
            .replace(/([\w.)\]]) ([+-]) (?![+-])/g, '$1$2') + ' ',
    )
    .join('')
    .replace(/ ?\n+/g, '\n')
    .replace(/([;{},(]) /g, '$1');

// models/、music/ 裡的檔案：'models/x.glb' → 帶雜湊的實際檔名與內容
const LOAD = { models: /^[\w-]+\.(glb|wkm)$/, music: /^[\w-]+\.(ogg|m4a|mp3)$/ };
const gather = dirs => {
  const out = new Map();
  for (const k in LOAD) {
    const d = dirs[k];
    if (d && fs.existsSync(d)) for (const f of fs.readdirSync(d).sort()) if (LOAD[k].test(f)) {
      const b = fs.readFileSync(path.join(d, f)), { name, ext } = path.parse(f);
      out.set(`${k}/${f}`, { to: `${k}/${name}-${sha(b)}${ext}`, b });
    }
  }
  return out;
};

/** 手勢要的大檔：手部模型、MediaPipe 的執行檔、看手的背景程式。開了手勢才下載，不放進離線快取。
    版本固定 0.10.32：1.0 起會把使用統計送到 Google，換版本前先確認 vision_bundle.mjs 裡沒有對外網址 */
export async function assist(raw = false) {
  const mp = path.join(ROOT, 'node_modules/@mediapipe/tasks-vision'), own = path.join(ROOT, 'assist'), out = new Map();
  if (!fs.existsSync(own)) return out;
  if (/odml\.pa|googleapis\.com\/v1\/log/.test(fs.readFileSync(path.join(mp, 'vision_bundle.mjs'), 'utf8'))) throw new Error('這一版 MediaPipe 會把使用統計送出去，請換回 0.10.32');
  const w = await need().build({ entryPoints: [path.join(SRC, 'js/assist-hands.worker.ts')], bundle: true, write: false, format: 'iife', minify: !raw, target: 'esnext', charset: 'utf8', legalComments: 'none', tsconfigRaw: {}, logLevel: 'silent' });
  const all = { 'hands.js': Buffer.from(w.outputFiles[0].contents), 'vision.js': fs.readFileSync(path.join(mp, 'wasm/vision_wasm_internal.js')), 'vision.wasm': fs.readFileSync(path.join(mp, 'wasm/vision_wasm_internal.wasm')) };
  for (const f of fs.readdirSync(own)) if (f.endsWith('.task')) all[f] = fs.readFileSync(path.join(own, f));
  const talk = path.join(own, 'vesper'); // 她的錄音：沒放就只有字幕
  if (fs.existsSync(talk)) for (const f of fs.readdirSync(talk)) if (/\.(ogg|m4a)$/.test(f)) all['vesper/' + f] = fs.readFileSync(path.join(talk, f));
  for (const [f, b] of Object.entries(all)) { const { dir, name, ext } = path.parse(f); out.set('assist/' + f, { to: path.posix.join('assist', dir, `${name}-${sha(b)}${ext}`), b }); }
  return out;
}

const plugin = (raw, files) => ({
  name: 'worldkiln',
  setup(b) {
    b.onLoad({ filter: /\.(frag|vert|glsl)$/ }, a => {
      const text = fs.readFileSync(a.path, 'utf8'), names = [...new Set([...text.matchAll(/\$\{(\w+)/g)].map(m => m[1]))];
      if (text.includes('`')) return { errors: [{ text: path.basename(a.path) + ' 不能含有反引號' }] };
      const from = f => JSON.stringify(path.join(SRC, 'js', f)), G = names.filter(n => n !== 'GFX');
      const head = (G.length ? `import {${G}} from ${from('glsl.ts')};` : '') + (names.includes('GFX') ? `import {GFX} from ${from('core.ts')};` : '');
      return { contents: `${head}export default \`${(raw ? text : squeeze(text)).replace(/\\/g, '\\\\')}\`;`, loader: 'js', resolveDir: path.dirname(a.path) };
    });
    b.onLoad({ filter: /src[\\/]js[\\/]files\.ts$/ }, () => ({ contents: `export const FILES=${JSON.stringify(Object.fromEntries([...files].map(([k, v]) => [k, v.to])))};`, loader: 'js' }));
    // 確保 addons（OrbitControls、GLTFLoader 等）與主程式共用同一份 three.webgpu / three.core
    b.onResolve({ filter: /^three$/ }, a => (/[\\/]jsm[\\/](loaders|utils|controls)[\\/]/.test(a.importer) ? { path: path.join(ROOT, 'node_modules/three/build/three.webgpu.js') } : undefined));
  },
});

const options = (raw, single, files) => ({
  entryPoints: { main: path.join(SRC, 'js/main.ts'), style: path.join(SRC, 'app.css'), ...(single ? {} : { three: path.join(SRC, 'js/three.ts') }) },
  bundle: true,
  write: false,
  metafile: true,
  outdir: DIST,
  format: 'esm',
  splitting: !single,
  minify: !raw,
  target: 'esnext',
  charset: 'utf8',
  legalComments: 'none',
  tsconfigRaw: {},
  logLevel: 'silent',
  absWorkingDir: ROOT,
  logOverride: { 'import-is-undefined': 'error' },
  entryNames: single ? '[name]' : '[name]-[hash]',
  chunkNames: 'part-[hash]',
  assetNames: '[ext]/[name]-[hash]',
  loader: { '.woff2': single ? 'dataurl' : 'file', '.webp': single ? 'dataurl' : 'file' },
  plugins: [plugin(raw, files)],
});

const pack = async (raw, single, files = new Map()) => {
  try {
    return await need().build(options(raw, single, files));
  } catch (e) {
    if (!e.errors) throw e;
    throw new Error(e.errors.map(x => `${x.location ? `${x.location.file}:${x.location.line}　` : ''}${x.text}`).join('\n'));
  }
};

// 介面用到、但內嵌字體沒有的字（給開發者看的錯誤訊息不算），會變成系統字體而顯得突兀；沒人用的著色器直接擋下
function check(meta) {
  const css = read('fonts/fonts.css'), have = new Set(css.slice(css.lastIndexOf('/*chars:')));
  const text = [...list('js', /\.ts$/), ...list('sim', /\.ts$/), ...list('data', /\.ts$/).filter(f => !f.endsWith('syllables.ts')), 'index.html'].map(read).join('').replace(/\/\*[\s\S]*?\*\/|\/\/ .*/g, '').replace(/\b(Error|warn|bad)\((['`]).*?\2/g, '');
  const miss = new Set([...text].filter(c => c > '\x7f' && !have.has(c)));
  if (miss.size) console.warn('內嵌字體缺少：' + [...miss].join('') + '。請重跑 tools/bundle-fonts.py');
  if (fs.existsSync(path.join(SRC, 'shaders'))) {
    const spare = fs.readdirSync(path.join(SRC, 'shaders')).filter(f => !meta.inputs['src/shaders/' + f]);
    if (spare.length) throw new Error('沒有用到的著色器：' + spare.join('、'));
  }
}

/** 組裝網站版到 dir。sfx、models、music 是素材資料夾，給 null 就不放。回傳各部分的位元組數 */
export async function build(dir = DIST, { raw = false, sfx = path.join(ROOT, 'sfx'), models = path.join(ROOT, 'models'), music = path.join(ROOT, 'music') } = {}) {
  const extra = new Map([...gather({ models, music }), ...(await assist(raw))]), r = await pack(raw, false, extra), out = r.metafile.outputs, name = f => path.relative(DIST, path.resolve(ROOT, f)).replaceAll('\\', '/');
  check(r.metafile);
  const files = new Map(r.outputFiles.map(f => [name(f.path), f.contents])), entry = k => Object.keys(out).find(f => out[f].entryPoint === k);
  // 從進入點往下找：first 是一開始就要的，其餘用到才抓
  const first = [], all = new Set(), walk = (f, now) => {
    if (all.has(f) && !(now && !first.includes(f))) return;
    all.add(f);
    if (now) first.push(f);
    for (const i of out[f].imports) if (out[i.path]) walk(i.path, now && i.kind !== 'dynamic-import');
  };
  const main = entry('src/js/main.ts'), css = entry('src/app.css');
  walk(main, true);
  walk(css, true);
  const fonts = first.filter(f => f.endsWith('.woff2')), html = read('index.html')
    .replace('<!--@head-->', () => [
      read('pwa/head.html').trim(),
      ...fonts.map(f => `<link rel="preload" as="font" type="font/woff2" crossorigin href="${name(f)}">`),
      ...first.filter(f => f !== main && f.endsWith('.js')).map(f => `<link rel="modulepreload" href="${name(f)}">`),
      `<script>BOOTSIZE=${JSON.stringify(Object.fromEntries(first.map(f => [name(f), gzipSync(files.get(name(f))).length])))}</script>`, // 載入畫面用來算下載了幾成
    ].join('\n'))
    // 樣式表放在載入畫面後面：放在 <head> 的話，它下載完之前整頁都是空白
    .replace('<!--@css-->', () => `<link rel="stylesheet" href="${name(css)}">`)
    .replace('<!--@main-->', () => `<script type="module" src="${name(main)}"></script>`);

  fs.rmSync(dir, { recursive: true, force: true });
  const put = (f, c) => {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), c);
  };
  for (const f of all) put(name(f), files.get(name(f)));
  const icons = list('pwa', /\.png$/).map(f => path.basename(f));
  for (const f of icons) put(f, fs.readFileSync(path.join(SRC, 'pwa', f)));
  put('fonts/OFL.txt', read('fonts/OFL.txt'));
  put('manifest.webmanifest', read('pwa/manifest.webmanifest'));
  // 錄音帶著內容的雜湊：沒換過的，更新時直接沿用玩家手上那份
  const sounds = [];
  if (sfx && fs.existsSync(sfx)) {
    fs.mkdirSync(path.join(dir, 'sfx'));
    for (const f of fs.readdirSync(sfx).sort()) if (/^[a-z0-9_]+\.(ogg|m4a)$/.test(f)) {
      const b = fs.readFileSync(path.join(sfx, f));
      put('sfx/' + f, b);
      sounds.push(`sfx/${f}?v=${sha(b)}`);
    }
  }
  for (const [k, { to, b }] of extra) {
    fs.mkdirSync(path.join(dir, path.dirname(k)), { recursive: true });
    put(to, b);
  }
  for (const f of ['CREDITS.txt', 'LICENSE-Apache-2.0.txt']) put('assist/' + f, fs.readFileSync(path.join(ROOT, 'assist', f)));
  // 沒有 .glb 時不必把讀檔器存進離線快取；配樂太大，也只在播的時候抓
  const glb = [...extra.keys()].some(k => k.endsWith('.glb')), reader = f => Object.keys(out[f].inputs).some(i => /GLTFLoader|three\.core\.js\?gltf/.test(i));
  const shapes = [...extra].filter(([k]) => k.startsWith('models/')).map(([, v]) => v.to);
  const aid = f => Object.keys(out[f].inputs).some(i => /src\/js\/assist/.test(i)); // 手勢與語音：開的人才需要
  const hashed = [...all].filter(f => (glb || !reader(f)) && !aid(f)).map(name), plain = ['./', 'manifest.webmanifest', ...icons];
  const version = sha([html, read('pwa/manifest.webmanifest'), ...hashed, ...shapes, ...sounds, ...icons.map(f => sha(fs.readFileSync(path.join(SRC, 'pwa', f))))].join('\n'));
  put('index.html', html.replace('content="@version"', `content="${version}"`)); // 頁面靠它認出自己是不是最新的那一版
  put('sw.js', read('pwa/sw.js').replace("'@version'", `'${version}'`).replace("['@hashed']", JSON.stringify(hashed)).replace("['@files']", JSON.stringify(plain)).replace("['@models']", JSON.stringify(shapes)).replace("['@sounds']", JSON.stringify(sounds)));

  const size = f => files.get(name(f)).length, sum = L => L.reduce((n, f) => n + size(f), 0), three = [...all].find(f => Object.keys(out[f].inputs).some(i => /three\.(webgpu|core)\.js/.test(i)));
  return {
    遊戲程式: sum(first.filter(f => f.endsWith('.js') && f !== three)),
    用到才載: sum([...all].filter(f => !first.includes(f))),
    'Three.js': three ? size(three) : 0,
    ...(shapes.length ? { 模型: [...extra].filter(([k]) => k.startsWith('models/')).reduce((n, [, v]) => n + v.b.length, 0) } : {}),
    字型: sum(fonts),
    樣式: size(css),
    頁面骨架: bytes(html),
  };
}

/** 精簡的單檔版：全部塞進一個 html，雙擊就能玩。files 是放在 html 旁邊的素材（試玩頁的配樂），雙擊版沒有 */
export async function single({ raw = false, files } = {}) {
  const r = await pack(raw, true, files), get = x => r.outputFiles.find(f => f.path.endsWith(x)).text;
  return read('index.html')
    .replace('<!--@head-->', () => `<style>${get('.css')}</style>`)
    .replace('<!--@main-->', () => `<script type="module">${get('.js').replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--')}</script>`);
}

export function report(s) {
  console.log('體積：' + Object.entries(s).map(([k, n]) => `${k} ${(n / 1000).toFixed(0)} KB`).join('、'));
  if (s.遊戲程式 > LIMIT) console.warn(`${process.env.GITHUB_ACTIONS ? '::warning::' : '警告：'}一開始要載的遊戲程式 ${(s.遊戲程式 / 1000).toFixed(0)} KB，超過 ${LIMIT / 1000} KB 門檻`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const has = k => process.argv.includes(k), raw = has('--raw');
  const make = async () => {
    try {
      report(await build(DIST, { raw }));
      if (has('--single')) fs.writeFileSync(path.join(ROOT, 'worldkiln.html'), await single({ raw }));
      console.log(`${new Date().toLocaleTimeString()} 已組裝 dist/${has('--single') ? ' 與 worldkiln.html' : ''}`);
    } catch (e) {
      console.error(e.message);
      process.exitCode = 1;
    }
  };
  await make();
  if (has('--watch')) {
    let t;
    fs.watch(SRC, { recursive: true }, () => {
      clearTimeout(t);
      t = setTimeout(make, 80);
    });
    console.log('監看 src/ 中，Ctrl+C 結束');
  }
}
