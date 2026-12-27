// 改完程式只跑這個：npm run check
//   依改了哪些檔案，挑出受影響的分段來跑（對照表在 tests/affected.mjs）；內容沒變、之前通過過的直接沿用，所以失敗修好後再跑一次就只跑還沒過的。
//   npm run check -- --all   上線前的完整驗收：全部分段都要通過，一樣會沿用
//   npm run check -- --cloud 把目前的分支推上去，在 GitHub 用十幾台機器跑全部分段，等它跑完並說出哪裡沒過。上線前用這個最快；過了就能直接推 main
//   npm run check -- --list  只說會跑哪些，不真的跑
// 別人（或 GitHub）已經通過、內容一模一樣的分段也直接沿用，所以全新的工作環境不必從零跑起；要全部真的跑，設 WK_FRESH=1。
// 比較的對象是和 origin/main 分開之後的所有改動，加上還沒 commit 的。
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { ROOT } from './build.mjs';
import { affected } from '../tests/affected.mjs';
import { repo } from '../tests/run.mjs';

const has = k => process.argv.includes(k), win = process.platform === 'win32', t0 = Date.now(), VERIFY = path.join(ROOT, 'tests', 'verify.mjs');
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
const base = git('merge-base', 'HEAD', 'origin/main')[0];
// 改名的檔案新舊兩個名字都算；-z 之外的寫法會把中文檔名轉成代碼，所以關掉
const files = [...new Set([...git('-c', 'core.quotepath=off', 'diff', '--name-only', '--no-renames', base), ...git('-c', 'core.quotepath=off', 'ls-files', '--others', '--exclude-standard')])];

// 說明文件每次都會被讀進去，過時或太長都會拖累後面的工作。只提醒，不擋；`xxx` 裡的檔名要真的存在
const names = new Set(git('-c', 'core.quotepath=off', 'ls-files', '--cached', '--others', '--exclude-standard').map(f => path.basename(f))), PLAN = ['files.json', 'kit.mjs']; // PLAN：產生出來的，或還沒做的
for (const f of git('ls-files', '*.md').filter(f => !f.includes('/'))) {
  const s = fs.readFileSync(path.join(ROOT, f), 'utf8'), gone = [...new Set([...s.matchAll(/`[^`\n]*?([\w-]+\.(?:ts|mjs|js|frag|vert|glsl|css|py|json|yml|md))`/g)].map(m => m[1]))].filter(n => !names.has(n) && !PLAN.includes(n));
  if (gone.length) console.log(`！${f} 提到不存在的檔案：${gone.join('、')}`);
}
if (fs.readFileSync(path.join(ROOT, 'CLAUDE.md'), 'utf8').split('\n').length > 200) console.log('！CLAUDE.md 超過 200 行，先刪過時的再加新的');
if (fs.readFileSync(path.join(ROOT, 'HANDOFF.md'), 'utf8').split('\n## 各功能的坑')[0].length > 6000) console.log('！HANDOFF.md 開頭（每個新對話都會讀）超過 6000 字，做完的事請縮到「各功能的坑」');

// 先跑幾秒的：格式、型別、純邏輯。沒過就不必開瀏覽器
if (!has('--list')) {
  const quick = [['格式', 'npx', ['prettier', '--check', 'src/{js,sim,data}/*.ts']], ['型別', 'npm', ['run', '-s', 'types']], ['純邏輯', 'node', ['tests/sim.mjs']]];
  const bad = (await Promise.all(quick.map(([n, c, a]) => new Promise(done => {
    let o = '';
    const p = spawn(c, a, { cwd: ROOT, shell: win });
    p.stdout.on('data', d => (o += d)); p.stderr.on('data', d => (o += d));
    p.on('close', s => { console.log(`${s ? '✗' : '✓'} ${n}`); if (s) console.log(o.split('\n').filter(l => l.trim() && !/^PASS/.test(l)).slice(0, 20).map(l => '    ' + l.slice(0, 300)).join('\n')); done(s); });
  })))).some(Boolean);
  if (bad) { console.log('先修好上面這些（格式用 npm run format），再跑瀏覽器測試'); process.exit(1); }
}

// 送到 GitHub 跑：和每晚測試同一份流程，過去通過、內容一樣的分段會沿用
if (has('--cloud')) {
  const gh = (...a) => execFileSync('gh', ['api', ...a], { encoding: 'utf8', maxBuffer: 1e8 }), [branch] = git('branch', '--show-current'), [sha] = git('rev-parse', 'HEAD'), zzz = s => new Promise(r => setTimeout(r, s * 1000));
  const R = 'repos/' + repo(), stop = s => { console.log(s); process.exit(1); };
  if (!branch || branch === 'main') stop('請先切到自己的分支');
  if (git('status', '--porcelain', '--untracked-files=no').length) stop('還有沒 commit 的改動，GitHub 上看不到，請先 commit');
  execFileSync('git', ['push', '-q', '-u', 'origin', branch], { cwd: ROOT, stdio: 'inherit' });
  const runs = () => JSON.parse(gh(`${R}/actions/workflows/nightly.yml/runs?branch=${encodeURIComponent(branch)}&event=workflow_dispatch&per_page=10`)).workflow_runs, seen = new Set(runs().map(r => r.id));
  gh('-X', 'POST', `${R}/actions/workflows/nightly.yml/dispatches`, '-f', 'ref=' + branch);
  let id; for (let i = 0; i < 24 && !id; i++) { await zzz(5); id = runs().find(r => !seen.has(r.id) && r.head_sha === sha)?.id; }
  if (!id) stop('GitHub 兩分鐘內沒有開始跑，請到 Actions 頁面看看');
  console.log(`GitHub 開始跑了：https://github.com/${repo()}/actions/runs/${id}`);
  // 查詢偶爾會斷線，斷了下一輪再問；真的一直問不到才放棄
  let r, miss = 0; do { await zzz(15); try { r = JSON.parse(gh(`${R}/actions/runs/${id}`)); miss = 0; } catch (e) { if (++miss > 8) throw e; } } while (r?.status !== 'completed');
  const s = Math.round((Date.parse(r.updated_at) - Date.parse(r.run_started_at)) / 1000), took = `${Math.floor(s / 60)} 分 ${s % 60} 秒`;
  if (r.conclusion === 'success') { console.log(`GitHub 上全部通過（${sha.slice(0, 7)}，${took}），可以上線`); process.exit(0); }
  for (const j of JSON.parse(gh(`${R}/actions/runs/${id}/jobs?per_page=100`)).jobs.filter(j => j.conclusion === 'failure')) {
    console.log('✗ ' + j.name);
    try { console.log(gh(`${R}/actions/jobs/${j.id}/logs`).split('\n').map(l => l.replace(/^\S+ /, '')).filter(l => /^✗|^ {4}[\d.]+ +FAIL|WK_SEED/.test(l)).map(l => '  ' + l.slice(0, 400)).join('\n')); } catch { console.log('  紀錄還拿不到，請開上面的網址'); }
  }
  stop(`GitHub 上沒有全過：${r.conclusion}（${took}）`);
}

const all = JSON.parse(execFileSync(process.execPath, [VERIFY, '--list'], { encoding: 'utf8' }).trim().split('\n').pop());
let { parts, unknown } = affected(files, all);
if (unknown.length) console.log('沒登記在 tests/affected.mjs，所以跑全部：' + unknown.join('、'));
// 測試本身改了：只有內容和 main 不同的那幾段要跑
if (files.includes('tests/verify.mjs')) {
  const old = spawnSync('git', ['show', `${base}:tests/verify.mjs`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e8 }).stdout, now = fs.readFileSync(VERIFY, 'utf8');
  const cut = s => { const m = new Map(), L = s.split('\n'); let n = null; for (const l of L) { const k = l.match(/^  async (\w+)\(\)/); if (k) n = k[1]; else if (l === '};') n = null; if (n) m.set(n, (m.get(n) || '') + l + '\n'); } return m; }, a = cut(old), b = cut(now);
  parts = all.filter(n => parts.includes(n) || a.get(n) !== b.get(n));
}
if (has('--all')) parts = all;
console.log(files.length ? `改了 ${files.length} 個檔案，要跑 ${parts.length}／${all.length} 段${parts.length && parts.length < all.length ? '：' + parts.join(' ') : ''}` : '和 origin/main 相同');
if (has('--list') || !parts.length) process.exit(0);
const r = spawnSync(process.execPath, [VERIFY, ...parts], { cwd: ROOT, stdio: 'inherit', env: { ...process.env, WK_REUSE: process.env.WK_FRESH ? '' : '1' } });
if (!r.status) console.log(has('--all') ? `完整驗收通過（${git('rev-parse', '--short', 'HEAD')[0]}${git('status', '--porcelain').length ? '，含還沒 commit 的改動' : ''}），可以上線` : `受影響的都通過，共 ${Math.round((Date.now() - t0) / 1000)} 秒。上線前再跑 npm run check -- --cloud`);
process.exit(r.status ?? 1);
