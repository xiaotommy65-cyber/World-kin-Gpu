/* ───────────── 設定裡的畫質與光影 ─────────────
   兩樣都在編譯著色器前就決定，換了要重新載入；進度先存好，回來直接接著玩。 */
import { Q, TOUCH, gfxPref } from './core';
import { aaa, wantFx } from './aaa';
import { store } from './store';
import { sessionSet } from './ui';

function swap(key: string, v: string) {
  try {
    localStorage.setItem('worldkiln.' + key, v);
  } catch {}
  store.save();
  sessionSet('go');
  const u = new URL(location.href);
  for (const k of ['q', 'aaa', 'legacy']) u.searchParams.delete(k);
  if (u.href !== location.href) location.replace(u);
  else location.reload();
}
function pick(box: string, data: string, key: string, now: string) {
  for (const b of document.querySelectorAll<HTMLButtonElement>(`#${box} button`)) {
    const v = b.dataset[data]!;
    b.setAttribute('aria-pressed', String(v === now));
    b.onclick = () => v !== now && swap(key, v);
  }
}
export function look() {
  pick('gfx', 'q', 'gfx', gfxPref);
  pick('lux', 'x', 'fx', wantFx || aaa.on ? '1' : '0');
  // 電腦一律用新光影；不支援 WebGPU 的手機、省電畫質也沒有新光影可開
  document.querySelector<HTMLElement>('#luxbox')!.hidden =
    !TOUCH || !aaa.isWebGPU || Q.get('q') === 'low' || gfxPref === 'low';
}
