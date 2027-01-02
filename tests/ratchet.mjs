// 棘輪：這幾個數字只准變好，不准變差。基準在 tests/ratchet.json，由 tests/sim.mjs 一起檢查（npm run check 與 GitHub 都會跑到）
//   npm run tighten   變好之後收緊基準。這個指令只會收緊，不會放寬
// 真的需要放寬：手動改 ratchet.json 的數字，並在同一個檔的「放寬」寫上「名稱: 理由」，沒寫理由會被擋下。
// 每張畫面畫幾趟也算棘輪，但要開遊戲才數得到，所以在 tests/parts/passes.mjs，基準放同一個檔。
// 幀率不在這裡：雲端沒有顯示卡，量出來的不能信。
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), FILE = 'tests/ratchet.json', LIMIT = 800;
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const walk = (d, re) => fs.readdirSync(path.join(ROOT, d), { recursive: true }).map(f => `${d}/${f.replaceAll('\\', '/')}`).filter(f => re.test(f));
/** 拿掉註解與字串，只留程式 */
const bare = s => s.replace(/\/\*[\s\S]*?\*\/|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|(?<![:\w])\/\/.*/g, m => (m[0] === '/' ? ' ' : "''"));
/** 行數：import 不算（拆檔時一定會多）；超過 120 字的長行照長度折算，把幾行擠成一行不會變少 */
export const rows = s => s.replace(/^import\b[^;]*;\n/gm, '').replace(/\n$/, '').split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 120)), 0);
const anys = s => (bare(s).match(/(?:[:<>|&(=]|\bas|\bextends)\s*any\b(?!\s*[:(.])|,\s*any\b(?!\s*[:(=.])/g) || []).length;
/** 一張設定表：大括號裡的內容 */
function table(src, name) {
  const at = src.search(new RegExp(`const ${name}\\b`)), from = src.indexOf('{', src.indexOf('=', at));
  if (at < 0) throw Error(`ratchet.mjs 找不到設定表 ${name}`);
  let i = from, deep = 0;
  do deep += src[i] === '{' ? 1 : src[i] === '}' ? -1 : 0; while (i++ < src.length && deep);
  return src.slice(from, i);
}

/** 現在的數字 */
export function measure() {
  const code = new Map(walk('src', /(?<!\.d)\.ts$/).map(f => [f, read(f)])), now = { any: {}, big: {}, floor: {}, idle: [] };
  const sum = (d, fn) => [...code].filter(([f]) => f.startsWith(d)).reduce((n, [, s]) => n + fn(s), 0);
  now.any['src/js'] = sum('src/js', anys);
  now.any['src/sim 與 src/data'] = sum('src/sim', anys) + sum('src/data', anys);
  // 著色器的節點目前沒有好用的型別，寫新的一定會多；所以看每百行有幾個，不看總數
  now.any['src/tsl 每百行'] = Math.round((sum('src/tsl', anys) / sum('src/tsl', rows)) * 1000) / 10;
  // 太大的檔。純資料（src/data）與字型不算：加內容本來就會變長
  for (const f of [...walk('src', /(?<!\.d)\.(ts|css)$/).filter(f => !/^src\/(data|fonts)\//.test(f)), ...walk('tests', /\.mjs$/), ...walk('tools', /\.mjs$/)]) { const n = rows(read(f)); if (n > LIMIT) now.big[f] = n; }
  // 自動降解析度最低降到幾成（每一檔畫質）
  for (const [, k, body] of table(bare(code.get('src/js/core.ts')), 'QUALITY').matchAll(/(\w+): \{([^{}]*)\}/g)) { const n = body.match(/\bfloor: ([\d.]+)/); if (n) now.floor[k] = +n[1]; }
  // 設定表裡寫了、卻沒有任何地方讀的欄位
  const all = [...code.values()].map(s => s.replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/.*/g, '$1')).join('\n');
  for (const [f, name] of [['src/js/core.ts', 'QUALITY'], ['src/js/aaa.ts', 'TIER_PRESETS']])
    for (const k of new Set([...table(bare(code.get(f)), name).matchAll(/[{,]\s*(\w+):(?! \{)/g)].map(m => m[1]))) if (!new RegExp(`\\.${k}\\b|'${k}'`).test(all)) now.idle.push(`${name}.${k}`);
  return now;
}

/** 逐項比對。up：數字越大越好。回傳 [名稱, 基準, 現在, 沒變差嗎] */
function rowsOf(base, now) {
  const out = [], cmp = (name, was, is, up) => out.push([name, was, is, up ? is >= was : is <= was]);
  for (const k in now.any) cmp(`any：${k}`, base.any[k] ?? 0, now.any[k]);
  for (const f in now.big) cmp(f, base.big[f] ?? LIMIT, now.big[f]);
  for (const k in base.floor) cmp(`解析度下限：${k}`, base.floor[k], now.floor[k] ?? 0, true);
  for (const k of now.idle) cmp(k, base.idle.includes(k) ? 1 : 0, 1);
  return out;
}

/** 回傳沒過的說明；空的就是全過 */
export function ratchet() {
  const base = JSON.parse(read(FILE)), bad = rowsOf(base, measure()).filter(r => !r[3]).map(([n, was, is]) => (n.includes('.') && !n.includes('/') && !n.includes('：') ? `${n} 沒有地方讀：接上或刪掉` : `${n} 從 ${was} 變成 ${is}`));
  // 基準本身被放寬時要有理由。GitHub 上只抓一個版本，比不了就跳過，本機的 npm run check 會擋
  let old;
  try { old = JSON.parse(execFileSync('git', ['show', `origin/main:${FILE}`], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })); } catch { return bad; }
  const looser = rowsOf(old, { any: base.any, big: base.big, floor: base.floor, idle: base.idle }).filter(r => !r[3] && !base['放寬']?.[r[0]]);
  return [...bad, ...looser.map(([n, was, is]) => `基準 ${n} 從 ${was} 放寬到 ${is}，請在 ${FILE} 的「放寬」寫理由`)];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const now = measure();
  if (!process.argv.includes('--tighten')) { console.log(JSON.stringify(now, null, 2)); process.exit(0); }
  const base = JSON.parse(read(FILE)), next = { any: {}, big: {}, floor: {}, idle: base.idle.filter(k => now.idle.includes(k)), 趟數: base['趟數'], 放寬: base['放寬'] || {} };
  for (const k in now.any) next.any[k] = Math.min(base.any[k] ?? now.any[k], now.any[k]);
  for (const f of Object.keys(base.big).sort()) if (now.big[f]) next.big[f] = Math.min(base.big[f], now.big[f]);
  for (const k in now.floor) next.floor[k] = Math.max(base.floor[k] ?? 0, now.floor[k]);
  fs.writeFileSync(path.join(ROOT, FILE), JSON.stringify(next, null, 2) + '\n');
  const bad = ratchet();
  console.log(bad.length ? '還有變差的，沒有放寬：\n  ' + bad.join('\n  ') : '已收緊，目前的數字就是新的基準');
}
