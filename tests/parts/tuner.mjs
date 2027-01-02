import { ok, open, redo } from '../kit.mjs';

export default async function tuner() {
  const g = await open(), { p, ev, adv, fire, until, snap } = g; await g.hold();
  await fire('3', 500, 300); await adv(3); const a = 100 - (await snap()).integrity; await redo(p); await adv(1.6);
  await p.keyboard.press('p'); ok(await p.locator('#tune').waitFor({ timeout: 120000 }).then(() => true, () => false), 'P 開啟調整面板'); await p.focus('#t-crater'); for (let i = 0; i < 10; i++) await p.keyboard.press('ArrowRight');
  ok(await ev(() => WORLDKILN.TUNE.crater) === 1.5 && await ev(() => WORLDKILN.game.weapon) === 2, '方向鍵可拉滑桿，且不會觸發遊戲按鍵'); await p.click('#tcopy'); ok(await p.inputValue('#tout') === '星窯設定 {"crater":1.5}', '複製設定只含改過的項目'); await p.click('#tx');
  await fire('3', 500, 300); await adv(3); const b = 100 - (await snap()).integrity; ok(b > a * 1.25, '坑洞調大 1.5 倍後傷害明顯增加（基礎傷害與落石不隨之放大）', `${a.toFixed(2)}% → ${b.toFixed(2)}%`);
  await p.reload(); await p.waitForFunction(() => window.WORLDKILN?.game.mode === 'play', null, { timeout: 240000 }); ok(await ev(() => WORLDKILN.TUNE.crater) === 1.5, '重新整理後設定還在');
  await p.click('#bMenu'); await p.click('[data-tab=set]'); await p.click('#bTune'); await p.locator('#tune').waitFor(); await p.click('#treset'); ok(await ev(() => WORLDKILN.TUNE.crater) === 1, '全部還原');
  await g.close('調整面板段');
}
