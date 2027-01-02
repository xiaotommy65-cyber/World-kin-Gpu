// 驗收分段共用的工具：開一個遊戲、斷言、等條件。每一段在 tests/parts/，檔名就是分段名稱；怎麼跑見 verify.mjs。
import { start, ROOT } from './harness.mjs';
import fs from 'node:fs'; import path from 'node:path';
export const SHOTS = path.join(ROOT, '.shots'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
/** 到目前為止 [通過, 失敗] */
export const score = () => [pass, fail];
export const ok = (c, name, info = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${info !== '' ? '  → ' + info : ''}`); };
export const min = a => Math.min(...a), max = a => Math.max(...a);
// 武器轉輪停穩才量版面：轉動途中，快淡出的按鈕會從武器庫鍵旁邊滑過
export const still = p => p.waitForFunction(() => WORLDKILN.wheel.p === WORLDKILN.wheel.goal, null, { timeout: 120000 });
// 看 3D 畫面的分段。其餘一律不畫圖、並沿用烘焙快取，快好幾倍；新分段不必登記，忘了開 draw 就讀畫面會直接失敗。改了外觀一定要跑 render、core、exotic
const SEEN = new Set(['render', 'ultra', 'skins', 'fine', 'core', 'pace', 'lean', 'full', 'perf']);
// 也看畫面，但只在量的時候畫（自己呼叫 draw 或 shot）；地表一律真的算，不用快取
const LAZY = new Set(['exotic']); let part = '';
/** 接下來跑哪一段（verify.mjs 呼叫） */
export const mark = n => { part = n; };
// 中途斷掉時說清楚：停在哪一行、那一刻遊戲在做什麼、最後幾次觸控與點擊。在 GitHub 上才會壞的，靠這幾行就能查
export const live = new Set(); export const scene = p => Promise.race([p.evaluate(() => { const W = window.WORLDKILN; if (!W) return '遊戲還沒啟動'; const r = W.rig, f = W.flight; return JSON.stringify({ 模式: W.game.mode, 鏡頭: r.mode, 星球: W.univ.focus?.name, 完整度: +W.game.integrity.toFixed(2), 機甲: W.ship.mech, 武器: W.game.weapon, 自動飛: !!f.auto, 選單: !!document.querySelector('#sheet')?.open, 幀: W.renderer.info.render.frame, 現在: Math.round(performance.now()), 輸入: window.PAWS }); }), new Promise(r => setTimeout(r, 8000, '頁面 8 秒沒有回應'))]).catch(e => e.message.split('\n')[0]);
// 「再按一次」只等四秒，機器慢時兩次點擊會隔五秒以上，第二次又被當成第一次。測試時把這段等待拉長，按的還是真的按鈕
export const sure = p => p.evaluate(() => { const f = window.setTimeout; window.setTimeout = (h, t, ...a) => f(h, t === 4000 ? 120000 : t, ...a); });
export async function open(opt = {}) {
  const t = await start({ width: 1000, height: 620, blind: !SEEN.has(part), real: LAZY.has(part), ...opt }), p = t.page; live.add(p); p.on('close', () => live.delete(p));
  return { t, p, snap: t.snap, ev: (f, a) => p.evaluate(f, a), hold: () => p.evaluate(() => { WORLDKILN.hold = true; }),
    adv: (s, h = 1 / 60) => p.evaluate(([s, h]) => { for (let i = 0; i < s; i += h) WORLDKILN.advance(h); }, [s, h]),
    draw: on => p.evaluate(on => { window.DRAW = on; }, on), // 不畫圖的分段裡，要看畫面的幾項前後各呼叫一次
    shot: async n => { const was = await p.evaluate(() => { const w = window.DRAW; window.DRAW = 1; return w; }); await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); await p.evaluate(() => { window.DRAW = 'still'; }); /* 一直重畫會把顯示卡佔滿，截圖排不進去而逾時 */ await p.screenshot({ path: path.join(SHOTS, n + '.png') }); await p.evaluate(w => { window.DRAW = w; }, was); },
    fire: async (k, x, y) => { if (k) await p.keyboard.press(k); await p.mouse.move(x, y); await p.mouse.down(); await p.evaluate(() => WORLDKILN.advance(1 / 60)); await p.mouse.up(); },
    until: (js, max = 25) => p.evaluate(([js, max]) => { const f = new Function('W', 'return ' + js); let t = 0; while (!f(WORLDKILN) && t < max) { WORLDKILN.advance(1 / 60); t += 1 / 60; } return t; }, [js, max]),
    close: async n => { ok(t.log.errors.length === 0, `${n}：console error 數`, t.log.errors.length + (t.log.errors[0] ? ' ' + t.log.errors[0].slice(0, 300) : '')); await t.stop(); } };
}
export const ORBIT = "W.rig.mode==='orbit'";
// 等顯示卡做完手上的事。真的遊戲一格一格等著畫，測試卻能一口氣推進好幾格：機器慢時顯示卡跟不上，背景準備的東西會被誤判成來不及
export const keepUp = p => p.evaluate(async () => { const g = WORLDKILN.renderer.getContext(), f = g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE, 0), z = ms => new Promise(r => setTimeout(r, ms)); g.flush(); while (g.clientWaitSync(f, 0, 0) === g.TIMEOUT_EXPIRED) await z(2); g.deleteSync(f); await z(8); });
// 重建：打到一半的要按兩次才算，多按一次沒有影響
export const redo = async p => { await p.keyboard.press('r'); await p.keyboard.press('r'); };

// 畫質分段共用：一種畫質開一個遊戲，軌道與五種星球低空各看一次。半精度浮點貼圖讀回來檢查：指數位全滿就是 NaN 或無限大
export const broken = g => g.ev(() => { const W = WORLDKILN, r = W.renderer, t = W.post.rt, b = new Uint16Array(t.width * t.height * 4); r.readRenderTargetPixels(t, 0, 0, t.width, t.height, b); let n = 0, s = 0; for (let i = 0; i < b.length; i++) if (i % 4 < 3) { if ((b[i] & 0x7c00) === 0x7c00) n++; else if (b[i] > 0x2c00) s++; } return { n, lit: s / b.length }; });
export const paint = (g, n = 3) => g.ev(n => new Promise(r => { let i = 0; const f = () => ++i > n ? r() : requestAnimationFrame(f); f(); }), n);
export const skim = (g, i, a) => g.ev(([i, a]) => { const W = WORLDKILN, u = W.univ, q = u.planets[i], V = W.camera.position.constructor; if (u.focus !== q) { u.dropFocus(); u.finish(q); u.setFocus(q); } W.rig.mode = 'orbit'; const s = q.pos.clone().negate().setY(0).normalize().applyAxisAngle(new V(0, 1, 0), a); W.camera.position.copy(s).setLength(1.11); W.camera.up.copy(s); W.camera.lookAt(s.clone().applyAxisAngle(new V(0, 1, 0), .6)); W.camera.updateMatrixWorld(true); W.ship.update(1 / 60, .11, 0, 0); W.U.uCam.value.copy(W.camera.position).applyQuaternion(W.world.quaternion.clone().invert()); }, [i, a]);
export const looks = async q => {
  const g = await open({ query: '?q=' + q, width: 320, height: 420, deviceScaleFactor: 2 }); await g.hold(); await g.adv(.3); await paint(g); const o = await broken(g); let worst = 0; const lit = [];
  for (const [i, a] of [[1, .8], [0, 2], [2, 1.2], [3, 2.3], [4, .8]]) { await skim(g, i, a); await paint(g, 2); const b = await broken(g); worst += b.n; lit.push(b.lit); }
  const s = await g.ev(() => { const W = WORLDKILN, r = W.renderer, t = W.post.rt; return { name: W.GFX.name, in: [t.width, t.height], out: [r.domElement.width, r.domElement.height], sh: W.ship.u.uShOn.value }; });
  ok(!o.n && !worst && Math.min(...lit) > .05, `${s.name}：軌道與五種星球低空都沒有壞掉的像素`, `內部 ${s.in.join('×')} → 畫布 ${s.out.join('×')}`); return { g, s };
};
// 坑洞視差：沒炸過、氣態星、省電畫質都不能花力氣；炸過的地方要真的看得出差別，也不能有壞掉的像素
export const dig = async g => { const was = await g.ev(() => WORLDKILN.U.uPit.value); await skim(g, 2, 1); await paint(g, 2); const clean = await g.ev(() => WORLDKILN.U.uPit.value);
    await g.ev(() => { const W = WORLDKILN, c = W.camera, V = c.position.constructor, f = c.getWorldDirection(new V()); for (const [a, r] of [[.12, .06], [.3, .12]]) W.scars.stamp(W.toLocal(c.position.clone().normalize().addScaledVector(f, a)), { r, depth: .95, heat: 0 }); W.scars.flush(); }); await paint(g, 2); const b = await broken(g);
    const diff = await g.ev(() => { const W = WORLDKILN, r = W.renderer, t = W.post.rt, G = W.GFX, keep = G.pit, shot = k => { G.pit = k; W.post.render(W.world.parent, W.camera, 0); const b = new Uint16Array(t.width * t.height * 4); r.readRenderTargetPixels(t, 0, 0, t.width, t.height, b); return b; }, a = shot(keep), c = shot(0); G.pit = keep; let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - c[i]) > 40) n++; return n / (a.length / 4); });
    return { was, clean, on: await g.ev(() => WORLDKILN.U.uPit.value), n: b.n, diff }; };

// mend 與 lost 共用：重新載入、寫存檔、讀現在的進度與設定頁的說明
// 弄斷顯示卡再接回來：繪圖引擎不能原地重建，遊戲會存檔後自己重新載入
export const cutGpu = async ({ p, ev, t }) => { await Promise.all([p.waitForEvent('load', { timeout: 60000 }), ev(() => { sessionStorage.clear(); const c = WORLDKILN.renderer.getContext().getExtension('WEBGL_lose_context'); c.loseContext(); setTimeout(() => c.restoreContext(), 300); })]); await p.waitForFunction(() => window.WORLDKILN?.game.mode && document.querySelector('#boot').classList.contains('off'), null, { timeout: 240000 }); t.log.errors = t.log.errors.filter(e => !/context lost/i.test(e)); };
export const mender = g => {
  const { p, ev } = g;
  const boot = async () => { await p.waitForFunction(() => window.WORLDKILN?.game.mode && document.querySelector('#boot').classList.contains('off'), null, { timeout: 240000 }); await g.hold(); };
  // 重新載入，而且離開前不再存一次：讀到的一定是先前寫進去的
  const again = async () => { await ev(() => { WORLDKILN.store.off = true; }); await p.reload(); await boot(); };
  const save = (v, shots) => ev(async ([v, shots]) => { const W = WORLDKILN; W.game.integrity = v; W.store.s.shots = shots; W.store.save(); await new Promise(r => setTimeout(r, 300)); }, [v, shots]);
  const now = () => ev(() => [WORLDKILN.game.integrity, WORLDKILN.store.s.shots].join()), note = () => ev(() => { WORLDKILN.ui.open('set'); const t = document.querySelector('#sstat').textContent; WORLDKILN.ui.close(); return t; });
  return { boot, again, save, now, note };
};

// 重開要等整顆星球重新烤好，GitHub 的機器忙起來會慢八倍，三分鐘也不夠（2026-12-26 整組都慢四到八倍那次），所以肯等六分鐘
export const saver = ({ p, ev, hold }) => async (q = '?q=low&start=0') => { await ev(() => WORLDKILN.store.save()); await p.waitForTimeout(400); await p.goto(new URL(p.url()).origin + '/' + q); await p.waitForFunction(() => window.WORLDKILN, null, { timeout: 360000 }); await hold(); };

export const VOLS = () => { let d; WORLDKILN.world.traverse(o => { if (o.renderOrder === 2 && o.material?.uniforms === WORLDKILN.U) d = o.material.defines; }); return d?.VOL || 0; }; // 立體雲編了幾段

// 假的語音辨識：測試用 SAY() 說話
export const EARS = () => { class R { start() { window.EAR = this; setTimeout(() => { this.onstart?.(); for (const s of LATE.splice(0)) SAY(s); }, 0); } stop() { this.onend?.(); } abort() {} } R.available = async () => 'available'; Object.defineProperty(navigator, 'userAgentData', { configurable: true, value: { brands: [{ brand: 'Google Chrome' }] } }); window.SpeechRecognition = window.webkitSpeechRecognition = R; window.LATE = []; window.SAY = s => { /* 安靜超過 25 秒遊戲會重接一次麥克風，慢機器準備下一句常超過：重接好再說，不然這句話沒有人聽到 */ if (!EAR.onresult) return void LATE.push(s); const e = (t, f) => ({ resultIndex: 0, results: [Object.assign([{ transcript: t }], { isFinal: f })] }); EAR.onresult?.(e(s.slice(0, -1), false)); EAR.onresult?.(e(s, false)); EAR.onresult?.(e(s, true)); }; };
