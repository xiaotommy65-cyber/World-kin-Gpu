// 一鍵測試：顯示卡實測要真的畫，視窗開小一點；檢查的是流程與報告，不是速度
import { ok, open } from '../kit.mjs';

export default async function bench() {
  const g = await open({ width: 480, height: 300 }), { p, ev } = g; await ev(() => WORLDKILN.store.save()); await p.keyboard.press('p'); await p.locator('#tune').waitFor({ timeout: 120000 });
  await ev(() => Object.defineProperty(window, 'DRAW', { configurable: true, get: () => !!WORLDKILN.bench?.ph?.includes('實測') })); /* 顯示卡實測要真的畫 */ await ev(() => { WORLDKILN.bench.most = 1e9; }); await p.click('#tbench'); await p.waitForFunction(() => !WORLDKILN.bench.on, null, { timeout: 3000000 }); const rep = await ev(() => WORLDKILN.bench.report || document.querySelector('#tmsg').textContent); ok(['靜止：', '轟炸：', '躍遷：', '抵達：', '低空：', '縮放：', '小行星帶：', '換星系：', '回程：', '繪圖指令：', '換星系時新增的著色器：', '流暢度：', '顯示卡：', '顯示卡耗時：'].every(s => rep.includes(s)), '效能測試產生完整報告', '\n' + rep); ok(['軌道', '低空'].every(s => new RegExp(`顯示卡實測・${s}.*全部 [\\d.]+（.*、像素減半 [-+]?[\\d.]+（.*不抗鋸齒 [-+]?[\\d.]+（`).test(rep)) && await ev(() => !WORLDKILN.hold), '報告有顯示卡實測，量完遊戲照常走');
  ok(await ev(() => { const s = document.documentElement.style; return [...s].every(k => s.getPropertyValue(k).length < 200); }), '介面材質只放短網址，換樣式時不必重讀整張圖');
  // 一鍵測試：以訪客身分重新載入，不動存檔；開場沿用上次跑得順的清晰度
  await ev(() => { window.old = 1; }); await p.evaluate(() => document.querySelector('#bLab').click()); await p.waitForFunction(() => !window.old && document.querySelector('#lab') && window.WORLDKILN, null, { timeout: 300000 });
  ok(await ev(() => { const S = WORLDKILN.store, a = localStorage.getItem('worldkiln.data'); S.s.guide = 5; S.mark = ''; S.save(); return !!a && S.off && !S.pl.size && localStorage.getItem('worldkiln.data') === a; }), '一鍵測試不讀也不寫存檔'); await p.click('#lab [data-a=quit]'); await p.waitForFunction(() => !document.querySelector('#lab') && window.WORLDKILN?.game.mode === 'play', null, { timeout: 300000 }); ok(await ev(() => !WORLDKILN.store.off), '結束後回到自己的進度');
  // 重新載入後要先把著色器編完才有回應，本機要 16 秒，GitHub 慢的機器要好幾倍，所以肯等五分鐘
  // 快速測試與光影都會重新載入，號碼那兩段不按，在這裡真的按一次
  const press = async (sel, js) => { await ev(s => { window.old = 1; document.querySelector(s).click(); }, sel); await p.waitForFunction(js => !window.old && window.WORLDKILN && new Function('return ' + js)(), js, { timeout: 300000 }); };
  await press('#lux [data-x="1"]', `document.querySelector('#lux [data-x="1"]').getAttribute('aria-pressed') === 'true'`); await press('#lux [data-x="0"]', `document.querySelector('#lux [data-x="0"]').getAttribute('aria-pressed') === 'true'`); ok(true, '光影按下去真的會換，也換得回來');
  await press('#bQuick', `document.querySelector('#lab')`); ok(true, '快速測試按了會開始');
  await g.close('效能測試段');
}
