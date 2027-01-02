// 程式本身的規矩：沒人用的東西、著色器容易寫錯的地方、測試登記、說明文件、棘輪。由 tests/sim.mjs 呼叫，只讀檔案
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
import { audit } from './affected.mjs'; import { ratchet } from './ratchet.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function tidy(ok) {
{ // 頂層的名稱全專案只出現一次，就是沒人用（檔案內的變數由 npm run types 抓）。物件裡的欄位不查：有些名稱是用字串拼出來的，例如 kit.ts 的 'c' + 2，只搜名字會誤刪
  const all = d => fs.readdirSync(path.join(ROOT, d), { recursive: true }).filter(f => /\.(ts|mjs|frag|vert|glsl|html)$/.test(f) && !/vendor/.test(f)).map(f => fs.readFileSync(path.join(ROOT, d, f), 'utf8')), src = ['src/js', 'src/sim', 'src/data'].flatMap(all), text = [...all('src'), ...all('tests'), ...all('tools')].join('\n').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, ''), count = new Map();
  for (const [w] of text.matchAll(/[\w$]+/g)) count.set(w, (count.get(w) || 0) + 1); const idle = src.flatMap(s => [...s.matchAll(/^(?:export |  (?=type ))?(?:const|let|function\*?|class|type|interface) ([\w$]+)/gm)].map(m => m[1])).filter(n => (count.get(n) || 0) < 2);
  ok(!idle.length, '沒有寫了卻沒人用的東西', idle.join('、')); }
{ // 著色器宣告了卻沒讀的輸入：每次畫都要白送一次。全數遷至 src/tsl/ 後若無舊 GLSL 檔則直接通過
  const at = path.join(ROOT, 'src/shaders'), F = fs.existsSync(at) ? fs.readdirSync(at).map(f => [f, fs.readFileSync(path.join(at, f), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '')]) : [], names = s => s.match(/\w+/g), lib = new Set(names(fs.readFileSync(path.join(ROOT, 'src/js/glsl.ts'), 'utf8') + F.filter(([f]) => f.endsWith('.glsl')).map(x => x[1]).join(' ')));
  const idle = F.filter(([f]) => !f.endsWith('.glsl')).flatMap(([f, s]) => [...s.matchAll(/\b(?:uniform|varying|attribute) \w+ ([^;]+);/g)].flatMap(m => m[1].split(',').map(v => v.replace(/\[.*/, '').trim())).filter(v => names(s).filter(w => w === v).length < 2 && !(s.includes('${') && lib.has(v))).map(v => `${f} 的 ${v}`)); ok(!idle.length, '著色器沒有宣告了卻沒讀的輸入', idle.join('、')); }
{ // TSL 的 mat3(九個數字) 是一列一列讀，和 GLSL 相反，照抄過來會整個轉置；常數矩陣一律用 glMat3
  const bad = fs.readdirSync(path.join(ROOT, 'src/tsl'), { recursive: true }).filter(f => f.endsWith('.ts')).filter(f => /\bmat[234]\([-+*\d.,\s]+\)/.test(fs.readFileSync(path.join(ROOT, 'src/tsl', f), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '').replace(/glMat3\(/g, '('))); ok(!bad.length, '常數矩陣都走 glMat3', bad.join('、')); }
{ // WGSL 沒規定負數的次方是多少：高通手機會算成 0，整顆星球因此發光。平方一律用 square()
  const bad = fs.readdirSync(path.join(ROOT, 'src/tsl'), { recursive: true }).filter(f => f.endsWith('.ts')).filter(f => /,\s*(?:float\()?2(?:\.0*)?\)?\s*\)/.test([...fs.readFileSync(path.join(ROOT, 'src/tsl', f), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '').matchAll(/\bpow\(/g)].map(m => { const s = m.input; let n = 1, j = m.index + 4, c = j; for (; n && j < s.length; j++) { if (s[j] === '(') n++; else if (s[j] === ')') n--; else if (s[j] === ',' && n === 1) c = j; } return s.slice(c, j); }).join('\n'))); ok(!bad.length, '平方都用相乘（square），不用 pow', bad.join('、')); }
{ // 每個原始檔都登記了要跑哪些測試分段，npm run check 才不會漏跑或白跑
  const PARTS = fs.readdirSync(path.join(ROOT, 'tests/parts')).map(f => 'parts/' + f), all = PARTS.map(f => f.slice(6, -4)), bad = audit(all); ok(!bad.length, '每個檔案都登記了受影響的測試分段（tests/affected.mjs）', bad.join('、'));
  // 說明文件每個新對話都會讀：`xxx` 裡的檔名要真的存在，寫了 src/ 開頭的路徑也要對
  const names = new Set(execFileSync('git', ['-c', 'core.quotepath=off', 'ls-files', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(f => f && fs.existsSync(path.join(ROOT, f))).map(f => path.basename(f))), PLAN = ['files.json']; // PLAN：產生出來的，或還沒做的
  const RULES = fs.readdirSync(path.join(ROOT, '.claude/rules')).map(f => '.claude/rules/' + f), gone = [...fs.readdirSync(ROOT).filter(f => f.endsWith('.md')), ...RULES].flatMap(f => [...new Set([...fs.readFileSync(path.join(ROOT, f), 'utf8').matchAll(/`([^`\n]*?)([\w-]+\.(?:ts|mjs|js|frag|vert|glsl|css|py|json|yml|md))`/g)].filter(m => !PLAN.includes(m[2]) && (!names.has(m[2]) || (/^(src|tests|tools)\/[\w/-]*$/.test(m[1]) && !fs.existsSync(path.join(ROOT, m[1] + m[2]))))).map(m => `${f}：${m[1]}${m[2]}`))]);
  ok(!gone.length, '說明文件提到的檔案都存在', gone.join('、'));
  // 規則檔靠開頭的 paths 決定什麼時候載入：檔案改名後對不到，那份坑就再也沒人看到。大括號先展開，一個名字一個名字查
  const spread = p => { const m = p.match(/\{([^}]*)\}/); return m ? m[1].split(',').flatMap(x => spread(p.replace(m[0], x))) : [p]; };
  const lost = RULES.flatMap(f => { const L = [...(fs.readFileSync(path.join(ROOT, f), 'utf8').match(/^---\npaths:\n([\s\S]*?)\n---/)?.[1] ?? '').matchAll(/- "(.*)"/g)].flatMap(m => spread(m[1])); return L.length ? L.filter(p => !fs.globSync(p, { cwd: ROOT }).length).map(p => `${f}：${p}`) : [`${f} 沒寫 paths`]; }); ok(!lost.length, '規則檔的 paths 都對得到檔案', lost.join('、'));
  // 只肯等幾秒就放棄的檢查，換到慢機器就會誤報。條件成立時本來就會馬上往下走，等久一點不花時間
  const hasty = [...PARTS, 'kit.mjs'].flatMap(f => fs.readFileSync(path.join(ROOT, 'tests', f), 'utf8').split('\n').flatMap((l, i) => [...l.matchAll(/timeout: (\d+)/g)].filter(m => +m[1] < 60000).map(m => `${f} 第 ${i + 1} 行 ${m[1]} 毫秒`))); ok(!hasty.length, '等條件成立的檢查都至少肯等一分鐘', hasty.join('、')); }
{ // 字型每個人一開遊戲就要載。曾經把讀音表的幾千個字也裁進去，一次多了 1.4 MB
  const at = path.join(ROOT, 'src/fonts'), big = fs.readdirSync(at).filter(f => f.endsWith('.woff2')).map(f => [f, Math.round(fs.statSync(path.join(at, f)).size / 1024)]).filter(x => x[1] > 240); ok(!big.length, '字型只裝畫面上會出現的字', big.map(x => x.join(' ')).join('、') + ' KB'); }
{ // 棘輪：any、太大的檔、解析度下限、沒人讀的設定，只准變好。數字與放寬的做法見 tests/ratchet.mjs
  const bad = ratchet(); ok(!bad.length, '棘輪：沒有數字變差', bad.join('；')); }
}
