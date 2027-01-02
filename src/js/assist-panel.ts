/* ───────────── 不碰螢幕：設定頁那一組 ─────────────
   開關、滑桿、鏡頭與麥克風的說明。選項本身在 src/data/assist.ts 的 FEATURES。狀態在 assist.ts，這裡只在函式裡用它。 */
import { AIMS, FEATURES, NAME, ORDERS, type Feature } from '../data/assist';
import { cam, type CamState } from './assist-cam';
import { DO } from './assist-do';
import { ear, type EarState, type Where } from './assist-ear';
import { lang, on, put, val } from './assist-opt';
import { kin } from './assist-say';
import { foes } from './foes';
import { fort } from './fort';
import { $ } from './core';
import { map } from './map';
import { game } from './state';
import { flip, ui } from './ui';
import { rig } from './rig';
import { univ } from './universe';
import { assist } from './assist';

export const el = <K extends keyof HTMLElementTagNameMap>(t: K, id = '', html = '') => {
  const e = document.createElement(t);
  if (id) e.id = id;
  e.innerHTML = html;
  return e;
};
export const CAM: Record<CamState, string> = {
  '': '影像只在這台裝置上算，用完就丟，不會存檔也不會上傳。第一次開要下載約 9 MB。',
  ask: '瀏覽器會問能不能用鏡頭，請按允許。',
  load: '正在準備看手的程式…第一次要下載約 9 MB。',
  live: '看得到鏡頭了。把手舉到鏡頭前，畫面上會出現圓形游標。影像只在這台裝置上算，不會上傳。',
  no: '瀏覽器沒有給鏡頭的權限。請到這個網站的設定裡允許，再開一次。',
  none: '找不到能用的鏡頭，或正被別的程式使用。',
  bad: '看手的程式沒有載成功。請確認網路後再開一次，或改用語音。',
};
export const EAR: Record<EarState, string> = {
  '': '',
  ask: '瀏覽器會問能不能用麥克風，請按允許。',
  live: '',
  no: '瀏覽器沒有給麥克風的權限。請到這個網站的設定裡允許，再開一次。',
  none: '這個瀏覽器聽不懂語音，或沒有麥克風。請用 Chrome、Edge 或 Safari，或改用手勢。',
  net: '語音辨識連不上，會自己再試。',
};
export const WHERE: Record<Where, string> = {
  local: '這個瀏覽器能在裝置上辨識，你的聲音不會送出去。',
  cloud:
    '這個瀏覽器會把你的聲音送到瀏覽器廠商的伺服器辨識（例如 Chrome 送給 Google、Safari 送給 Apple），遊戲本身不會存。',
  none: '這個瀏覽器聽不懂語音。請用 Chrome、Edge 或 Safari，或改用手勢。',
};

export function notes() {
  assist.pill();
  if (!ui.on) return;
  const m = [CAM[cam.state]];
  if (assist.where) m.push(assist.ask ? WHERE[assist.where] + '同意的話，再按一次就會開。' : WHERE[assist.where]);
  if (on('mic'))
    m.push(EAR[ear.state] || `直接說「開火」「黑洞」「下一站」，或說「可以說什麼」。想找${NAME.zh.say}就叫她的名字。`);
  $('#aidm').textContent = m.filter(Boolean).join('\n');
}
/** 整組重畫 */
export function draw(): void {
  flip('#bCamOn', '手勢（用鏡頭）', on('cam'));
  flip('#bMicOn', assist.ask ? '語音（我知道了，打開）' : '語音（用麥克風）', on('mic') && ear.want);
  const P = $('#aidp'),
    want = (f: Feature) =>
      f.of === 'voice' ? on('mic') : f.of === 'press' ? on('cam') || (on('mic') && !!f.note) : on('cam');
  P.textContent = '';
  if (assist.asking && !on('cam')) {
    const d = el('div', 'aidq', '<p>手機現在怎麼擺？</p>');
    for (const [k, n, s] of [
      ['stand', '架著或放在桌上', '用鏡頭看手'],
      ['tilt', '拿在手上', '用說的下令，傾斜手機瞄準（建議）'],
      ['hand', '拿在手上，還是想用鏡頭', '會濾掉手機的晃動'],
    ] as const) {
      const b = d.appendChild(el('button', '', `<b>${n}</b><small>${s}</small>`));
      b.onclick = () => assist.how(k);
    }
    P.append(d);
  }
  for (const f of FEATURES) {
    if (!want(f) || f.id === 'mic') continue;
    if (f.pick || f.hi) {
      const d = el('div', '', `<span>${f.name}</span>`);
      d.className = 'aidr';
      if (f.pick)
        f.pick.forEach((n, i) => {
          const b = d.appendChild(el('button', '', n));
          b.setAttribute('aria-pressed', String(val(f.id) === i));
          b.onclick = () => assist.set(f.id, i);
        });
      else {
        const r = d.appendChild(el('input')),
          o = d.appendChild(el('output'));
        Object.assign(r, { type: 'range', min: f.lo, max: f.hi, step: 0.05 });
        r.value = String(val(f.id));
        r.setAttribute('aria-label', f.name);
        const write = () => (o.textContent = `${+(+r.value).toFixed(2)} ${f.unit}`);
        write();
        r.oninput = () => {
          put(f.id, +(+r.value).toFixed(2));
          write();
          assist.sync();
        };
      }
      P.append(d);
      continue;
    }
    const b = el('button', 'aid-' + f.id),
      w = el('div');
    w.className = 'flips';
    w.append(b);
    P.append(w);
    flip('#aid-' + f.id, f.name + (f.note ? `<small>${f.note}</small>` : ''), on(f.id));
    b.onclick = () => assist.set(f.id, on(f.id) ? 0 : 1);
  }
  if (on('cam')) {
    const b = el('button', '', '校準我的動作範圍');
    b.onclick = () => kin.say(DO.tune());
    const w = el('div');
    w.className = 'acts';
    w.append(b);
    P.append(w);
  }
  if (on('mic')) {
    const b = el('button', 'aidlog', '複製語音診斷紀錄'),
      w = el('div');
    w.className = 'acts';
    b.onclick = async () => {
      const t = assist.report();
      const ok = await navigator.clipboard?.writeText(t).then(
        () => 1,
        () => 0,
      );
      if (ok) return void (b.textContent = '複製好了，貼給 Claude 就行');
      const a = el('textarea');
      a.value = t;
      a.rows = 8;
      w.append(a);
      a.select();
      b.textContent = '請長按下面的字，全選後複製';
    };
    w.append(b);
    P.append(w, el('p', '', '紀錄裡有最近聽到的字、有沒有收到聲音、中斷了多久。只留在這台裝置，關掉就沒了。'));
  }
  if (on('cam') || on('mic')) P.append(el('p', '', `${NAME.zh.say}（${NAME.en.say}）的聲音是 AI 合成的，不是真人。`));
  assist.notes();
}

/** 現在真的做得到、可以說的 */
export function sayable(): string[] {
  const zh = lang('say') === 'zh',
    o = (...L: string[]) => L.map(id => ORDERS[id][zh ? 'zh' : 'en'][0]),
    aim = (...L: string[]) => L.map(id => (zh ? '打' + AIMS[id].zh[0] : 'hit the ' + AIMS[id].en[0]));
  return ui.title
    ? [...o('resume', 'set', 'codex'), zh ? '關閉語音' : 'voice off']
    : ui.on
      ? [...(zh ? ['三號', '配樂調高', '音量調低', '關掉無線電'] : ['number three']), ...o('down', 'up', 'close')]
      : map.on
        ? [zh ? '三號' : 'number three', ...o('next', 'close')]
        : game.mode === 'dead' && rig.mode === 'orbit'
          ? o('next', 'film', 'again', 'photo', 'map', 'far')
          : [
              ...o('fire', 'cease'),
              ...(zh ? ['雷射', '黑洞', '三號', '清單', '不對'] : ['laser', 'black hole']),
              ...(fort.s ? aim('core', 'gen') : []),
              ...(foes.crew().length ? aim('foe') : []),
              ...(univ.focus && game.mode === 'play' ? aim('city') : []),
              ...(foes.rocks.length ? aim('rock') : []),
              ...o('dodge', 'mech', 'view', 'map', 'next'),
              ...(rig.mode === 'flight'
                ? o('ahead', 'halt', 'dash', 'left', 'low')
                : o('cruise', 'near', 'far', 'orbit')),
              ...o('photo', 'set'),
            ];
}
