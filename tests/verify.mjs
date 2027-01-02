// 端對端驗收：真實滑鼠／鍵盤／觸控輸入，逐項斷言 SPEC.md 的驗收條件。
// 用法：node tests/verify.mjs [分段名稱…]，不給名稱就全部跑；加 --repeat 6 每段重複六次，用來找偶發失敗。各段開獨立瀏覽器平行執行，調度與輸出在 run.mjs。
// 一段一個檔，在 tests/parts/，檔名就是分段名稱，放進去就會跑；共用的工具在 kit.mjs。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, SEED } from './harness.mjs';
import { live, mark, ok, scene, score } from './kit.mjs';
import { keys, known, passed, run, shards, stamp } from './run.mjs';

const AT = path.join(ROOT, 'tests', 'parts'), NAMES = fs.readdirSync(AT).filter(f => f.endsWith('.mjs')).map(f => f.slice(0, -4)).sort();
const TEXT = Object.fromEntries(NAMES.map(n => [n, fs.readFileSync(path.join(AT, n + '.mjs'), 'utf8')]));

// --repeat 次數：同一段重複跑，找偶發失敗
const want = process.argv.slice(2), rep = want.indexOf('--repeat'), times = rep < 0 ? 1 : +want.splice(rep, 2)[1], me = fileURLToPath(import.meta.url);
// 列出全部分段，給每晚的自動測試分工用（.github/workflows/nightly.yml）
if (want[0] === '--list') { console.log(JSON.stringify(NAMES)); process.exit(0); }
// 這幾段要不要 ffmpeg：直接看它的程式有沒有用到，不必另外維護名單
if (want[0] === '--ffmpeg') { console.log(want.slice(1).some(n => NAMES.includes(n) && /execFileSync\('ffmpeg'/.test(TEXT[n])) ? 'yes' : 'no'); process.exit(0); }
const ask = /^--(shards|left|stamp)$/.test(want[0]) ? want.shift() : '', groups = ask === '--shards' ? +want.shift() : 0;
const odd = want.filter(n => !NAMES.includes(n)); if (odd.length) { console.error(`沒有這個分段：${odd.join('、')}\n有：${NAMES.join(' ')}`); process.exit(1); }
// 真正執行的是由 run() 開出來的子行程，一個行程只跑一段
if (process.env.WK_CHILD) {
  for (const n of want) {
    mark(n);
    try { await (await import(`./parts/${n}.mjs`)).default(); }
    catch (e) { const at = e.stack.match(/(parts\/\w+|kit)\.mjs:(\d+):(\d+)/); ok(false, n + ' 中斷', `${e.message.split('\n')[0]}（${at ? `tests/${at[1]}.mjs 第 ${at[2]} 行第 ${at[3]} 字` : '不知道在哪一行'}）`); for (const p of live) console.log('FAIL 當時：' + await scene(p)); }
  }
  const [pass, fail] = score(); console.log(`#${pass},${fail} ${SEED}`); process.exit(fail ? 1 : 0);
}
const id = keys(TEXT); if (want[0] === undefined) want.push(...NAMES);
// 給 GitHub 用（test.yml）：--shards 組數 分成幾組同時跑，--left 只留還沒通過的，--stamp 通過的分段要記成什麼名字。全都通過過也留一段最短的實際跑一次，確認環境是好的
if (ask) { const done = ask === '--shards' && process.env.WK_REUSE || ask === '--left' ? await known(want, id) : [], left = want.filter(n => !done.includes(n)); if (done.length) console.error(`沿用 ${done.length} 段：${done.join(' ')}`); console.log(ask === '--stamp' ? stamp(want, id) : ask === '--left' ? left.join(' ') : JSON.stringify(shards(left.length ? left : ['seed'], groups))); process.exit(0); }
// npm run check 用：內容沒變、之前通過過的不再跑
const mine = process.env.WK_REUSE ? passed(id).filter(n => want.includes(n)) : [], cloud = process.env.WK_REUSE ? await known(want.filter(n => !mine.includes(n)), id) : [], reuse = [...mine, ...cloud], todo = want.filter(n => !reuse.includes(n));
if (reuse.length) console.log(`沿用 ${reuse.length} 段：內容沒變，之前已經通過${cloud.length ? `，其中 ${cloud.length} 段是在 GitHub 上過的` : ''}（${reuse.join(' ')}）`);
process.exit((await run(me, todo, id, times)).length ? 1 : 0);
