// 顯示卡中斷、資料庫沒回應、檔案沒下載到
import { ok, open, cutGpu, mender } from '../kit.mjs';

export default async function lost() {
  const g = await open({ query: '?q=low&start=0' }), { p, ev } = g; await g.hold(); const { boot, again, save, now, note } = mender(g);
  // 人口分布是從顯示卡讀回來的：中斷後重新載入，要和原本一樣
  const folk = () => ev(async () => { await WORLDKILN.scars.wait(); const S = WORLDKILN.scars; return [S.popK, S.pop.reduce((a, b) => a + b, 0), S.owed]; }), pa = await folk(); await cutGpu(g); await g.hold(); const pop = { a: pa, c: await folk() };
  ok(pop.a[1] > 0 && pop.a[2] === 0 && pop.a.every((v, i) => Math.abs(v - pop.c[i]) <= Math.abs(v) * .001), '顯示卡中斷再重新載入後，人口分布正確', JSON.stringify(pop));
  // 顯示卡一直沒回來：點畫面就能重新載入（裝成 App 時沒有重新整理鈕）
  await ev(() => { const f = window.setTimeout; window.setTimeout = (h, t, ...a) => f(h, t === 8000 ? 50 : t, ...a); WORLDKILN.renderer.getContext().getExtension('WEBGL_lose_context').loseContext(); }); await p.waitForFunction(() => document.querySelector('#bootmsg').textContent.includes('點一下')); await Promise.all([p.waitForEvent('load', { timeout: 60000 }), p.click('#boot')]); await boot(); ok(await ev(() => WORLDKILN.game.mode) === 'play', '顯示卡沒有回來時，點一下畫面就重新載入');
  // 資料庫很久沒有回應：照常開始，不能用空白的蓋掉舊的
  await save(33, 7); await ev(() => { WORLDKILN.store.off = true; sessionStorage.stuck = 1; }); await p.addInitScript(() => { if (!sessionStorage.stuck) return; delete sessionStorage.stuck; const f = window.setTimeout; window.setTimeout = (h, t, ...a) => f(h, t === 8000 ? 50 : t, ...a); const o = IDBFactory.prototype.open; IDBFactory.prototype.open = function (n, ...a) { return n === 'worldkiln-data' ? {} : o.call(this, n, ...a); }; }); await p.reload(); await boot();
  const slow = [await now(), await note()]; await ev(async () => { const W = WORLDKILN; W.game.integrity = 90; W.store.save(); await new Promise(r => setTimeout(r, 300)); }); await again(); ok(slow[0] === '100,7' && slow[1].includes('重新整理') && await now() === '33,7', '資料庫沒回應時照常可玩並說明，重新整理後舊的損傷還在', JSON.stringify([slow[0], await now()]));
  g.t.log.errors = g.t.log.errors.filter(e => !/context lost|關掉繪圖時讀了畫面/i.test(e));
  // 後來才下載的檔案抓不到：要說一聲，恢復連線後再按就好
  const main = new Set(await ev(() => [...document.querySelectorAll('script[src],link[rel=modulepreload]')].map(e => e.src || e.href))); let cut = true; const refetch = []; await p.route(u => u.pathname.endsWith('.js'), r => (!cut && refetch.push(r.request().url().split('/').pop()), cut && !main.has(r.request().url()) ? r.abort() : r.fallback())); await p.reload(); await boot(); await ev(() => { window.miss = 0; WORLDKILN.bus.on('part.miss', () => miss++); }); await p.keyboard.press('k'); const told = await p.waitForFunction(() => miss).then(() => true, () => false); cut = false; await p.keyboard.press('k'); const shown = await p.waitForFunction(() => WORLDKILN.late.drone.now?.drone.on, null, { timeout: 120000 }).then(() => true, () => false); ok(told && shown, '功能的檔案沒下載到時會說明，連線恢復後再按就能用', `${told}、${shown}，連線恢復後重抓了 ${refetch.join(' ') || '零個檔案'}`);
  // 一開始的主程式就抓不到：載入畫面要說明，點一下能重來，成功後進度走滿才淡出
  await p.unrouteAll(); const entry = await ev(() => document.querySelector('script[type=module][src]').src); await p.route(entry, r => r.abort()); await p.reload(); const halted = await p.waitForFunction(() => document.querySelector('#boot').classList.contains('halt') && document.querySelector('#bootmsg').textContent).then(h => h.jsonValue(), () => ''); await p.unroute(entry);
  await Promise.all([p.waitForEvent('load', { timeout: 120000 }), p.click('#boot')]); await boot(); const filled = await ev(() => document.querySelector('#bootbar b').style.transform); ok(halted.includes('網路') && filled === 'scaleX(1)', '主程式沒下載到時載入畫面會說明，點一下就能重來', `${halted}、${filled}`);
  g.t.log.errors = g.t.log.errors.filter(e => !/ERR_FAILED/.test(e)); await g.close('中斷段');
}
