// 異常與復原：把會出事的狀況真的做出來（連線斷掉、空間滿、寫到一半、檔案缺損、切到背景、顯示卡在讀資料時中斷、檔案抓不到）
import { ok, open, mender } from '../kit.mjs';

export default async function mend() {
  const g = await open({ query: '?q=low&start=0' }), { p, ev } = g; await g.hold();
  const { again, save, now, note } = mender(g);
  await save(70, 1); await ev(() => WORLDKILN.store.db.close()); await save(60, 2); await again(); ok(await now() === '60,2', '資料庫連線被瀏覽器切斷後，之後的進度照樣存得進去', await now());
  // 資料庫滿了：交易做到一半被退回
  await ev(() => { const P = IDBObjectStore.prototype, f = P.put; window.fix = () => { P.put = f; }; P.put = function (...a) { const r = f.apply(this, a); this.transaction.abort(); return r; }; window.said = 0; WORLDKILN.bus.on('save.fail', () => said++); });
  await save(50, 3); await save(45, 4); const full = await note(); ok(full.includes('沒有存進去') && await ev(() => said) === 1, '資料庫寫不進去時如實告知，而且只說一次', full);
  await ev(async () => { fix(); WORLDKILN.store.tick(21); await new Promise(r => setTimeout(r, 300)); }); const fine = await note(); await again(); ok(fine.includes('自動存在') && await now() === '45,4', '有空間之後自己補寫，中間的進度不會少', await now());
  // localStorage 滿了（同一個網域的別的網站也會佔用）
  await ev(() => { const f = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'worldkiln.data') throw new DOMException('滿了', 'QuotaExceededError'); return f.call(this, k, v); }; }); await save(40, 5); const spare = await note(); await again(); ok(spare.includes('自動存在') && await now() === '40,5', '統計寫不進主要那份時改用備用的，不會倒退', await now());
  await save(40, 6); await ev(() => { WORLDKILN.store.off = true; const t = localStorage.getItem('worldkiln.data'); localStorage.setItem('worldkiln.data', t.slice(0, t.length / 2)); }); await again(); ok(await now() === '40,6' && await ev(() => !!localStorage.getItem('worldkiln.data.bad')), '統計只剩半截時用備用的接回來，並留下原文', await now());
  await ev(async () => { await WORLDKILN.store.db.close(); await WORLDKILN.store.wipe(); }); await again(); ok(await now() === '100,0', '清除進度時備用那份也一起清掉', await now());
  // 切到背景：有些手機不會送 blur
  await p.mouse.move(500, 300); await p.mouse.down(); await p.keyboard.down('w'); const held = await ev(() => { const I = WORLDKILN.input, a = I.down && !!I.keys.w; Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); return [a, I.down, !!I.keys.w].join(); }); await p.mouse.up(); await p.keyboard.up('w'); ok(held === 'true,false,false', '開火中切到背景，回來不會自己一直開火或移動', held);
  await g.close('異常段');
}
