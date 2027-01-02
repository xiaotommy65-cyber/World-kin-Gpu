/* ───────────── 一鍵測這台裝置 ─────────────
   設定裡按一下，遊戲以「訪客」身分重新載入（不讀也不寫存檔），自動跑完 tuner.ts 的固定流程，最後給一份可以複製的報告。
   probe 是顯示卡實測：同一張畫面連畫好幾次，等它真的做完。手機瀏覽器不開放計時功能，只有這個辦法量得到，
   也不受螢幕每秒 60 張的上限影響，看得出還剩多少餘裕。 */
import * as THREE from './three';
import { $, GFX, clamp } from './core';
import { sfx } from './sound';
import { post, renderer, scene, shakeCam } from './render';
import { PLAIN, aaa, aaaCfg } from './aaa';
import { air, atmo, clouds, globe, skins } from './planet';
import { ship } from './ship';
import { stars } from './stars';
import { fold } from './fold';
import { resize, scale } from './loop';

let full = false; // 連遊戲中每一格另外要準備的（機體影子、大氣表）一起量
/* 等顯示卡真的做完。送出指令很快就回來，只量那一段等於什麼都沒量到 */
function done() {
  const b = (renderer as any).backend;
  if (b.device) return b.device.queue.onSubmittedWorkDone();
  b.gl.readPixels(0, 0, 1, 1, b.gl.RGBA, b.gl.UNSIGNED_BYTE, new Uint8Array(4));
}
// 連畫 n 次到真的做完，一共幾毫秒；cpu 是其中程式自己花的
let cpu = 0;
async function shoot(n: number) {
  const t = performance.now();
  for (let k = n; k--;) {
    if (full) {
      air.update();
      ship.shade();
    }
    post.render(scene, shakeCam, 0);
  }
  cpu = (performance.now() - t) / n;
  await done();
  return performance.now() - t;
}
/* 一張要幾毫秒。「做完了」的通知本身會晚幾十毫秒才到，只量一次就會把它攤進去，而且越快的情況攤得越多、看起來越虛胖。
   所以少畫幾張量一次、多畫幾張再量一次，相減之後只剩多出來的那幾張 */
async function time() {
  await shoot(1); // 換了畫法的第一張要編著色器，不能算進去
  const few = 2,
    rough = (await shoot(few)) / few;
  if (rough > 400) return rough; // 慢成這樣，通知晚一點到已經不算什麼
  const n = clamp(Math.round(400 / Math.max(1, rough)), 6, 30),
    a = await shoot(few),
    b = await shoot(few + n);
  return Math.max(0, (b - a) / n);
}
const hide = (o: { visible: boolean }) => () => {
  const v = o.visible;
  o.visible = false;
  return () => (o.visible = v);
};
const edge = (n: number) => () => {
  const was = post.stage.samples;
  post.edge(n);
  return () => post.edge(was);
};
const half = () => {
  const s = renderer.getDrawingBufferSize(new THREE.Vector2()),
    { width: w, height: h } = post.rt;
  post.size(Math.round(w * Math.SQRT1_2), Math.round(h * Math.SQRT1_2), s.x, s.y);
  return () => post.size(w, h, s.x, s.y);
};
// 不用拿掉多餘部分的地表著色器，回到什麼都會畫的那一支
const plain = () => {
  const m = globe.material;
  globe.material = skins.all[0];
  return () => (globe.material = m);
};
/* 新管線（手機、電腦都有）比原版多出來的幾層，一層一層關掉，就知道各花多少。沒有新管線的裝置關了也沒差，數字會一樣 */
const layer = (k: 'volumetric' | 'anamorphic') => () => {
  const was = aaaCfg[k];
  aaaCfg[k] = false;
  return () => (aaaCfg[k] = was);
};
const unfold = () => {
  fold.part = 0;
  return () => (fold.part = 1);
};
const classic = () => {
  const on = aaa.on;
  aaa.set(false);
  return () => on && aaa.set(true);
};
type Case = [string, () => () => unknown];
const CASES: Case[] = [
  ['全部', () => () => 0],
  ['像素減半', half],
  ['不畫地表', hide(globe)],
  ['不畫雲', hide(clouds)],
  ['不畫天邊大氣', hide(atmo)],
  ['不畫機體', hide(ship.g)],
  ['不畫星星', hide(stars.mesh)], // 一萬八千個小四方形，軟體渲染時佔掉一張畫面的三分之二
  ['不抗鋸齒', edge(0)],
  ['通用地表', plain],
  ['不畫星際薄霧', layer('volumetric')],
  ['不畫鏡頭橫光', layer('anamorphic')],
  ['原版畫面', classic],
  ['連同影子與大氣表', () => ((full = true), () => (full = false))],
];
/** 快速測試只看最要緊的；沒有新光影時，關掉它們的那幾項也不必量 */
const QUICK: Case[] = CASES.slice(0, 2),
  LIST = aaa.on && !PLAIN ? CASES : CASES.filter(c => !['不畫星際薄霧', '不畫鏡頭橫光', '原版畫面'].includes(c[0]));
/** 特效滿天飛的那一刻只量和特效有關的 */
const FIRE: Case[] = fold.on
  ? [CASES[0], ['特效不分段', unfold], ['不抗鋸齒', edge(0)]]
  : [CASES[0], ['不抗鋸齒', edge(0)]];
export const probe = {
  list: CASES,
  i: 0,
  /** 上一次量「全部」要幾毫秒 */
  base: 0,
  at: '',
  out: [] as [string, string[]][],
  size: '',
  busy: false,
  quick: false,
  start(at: string) {
    this.at = at;
    this.i = 0;
    this.list = this.quick ? QUICK : at === '轟炸' ? FIRE : LIST;
    WORLDKILN.hold = true; // 每種情況都畫同一刻
    this.out.push([at, []]);
  },
  /** 每幀量一種情況，全部量完回傳 true。一律用這個畫質的完整解析度量，每台才比得起來 */
  step() {
    if (this.busy) return false;
    const c = this.list[this.i++];
    if (!c) {
      WORLDKILN.hold = false;
      resize();
      return true;
    }
    this.busy = true;
    this.measure(c).finally(() => (this.busy = false));
    return false;
  },
  async measure(c: Case) {
    if (this.i === 1) {
      const s = renderer.getDrawingBufferSize(new THREE.Vector2()),
        k = GFX.scale / scale;
      post.size(Math.round(post.rt.width * k), Math.round(post.rt.height * k), s.x, s.y);
      this.size = `${post.rt.width}×${post.rt.height}`;
      await shoot(12); // 顯示卡閒著時會降速，先讓它熱起來
    }
    const out = this.out[this.out.length - 1][1];
    if (this.i === 1) {
      this.base = await time();
      out.push(`${c[0]} ${this.base.toFixed(1)}（其中程式 ${cpu.toFixed(1)}）`);
      return;
    }
    // 手機越跑越燙會降速，前後差可以比要量的東西還大：每一項的前後都量一次「全部」，只報和它們平均差多少
    const back = c[1]();
    let ms = 0;
    try {
      ms = await time();
    } finally {
      back();
    }
    const was = this.base;
    this.base = await time();
    const d = ms - (was + this.base) / 2;
    out.push(`${c[0]} ${d > 0 ? '+' : ''}${d.toFixed(1)}（全部 ${this.base.toFixed(1)}）`);
  },
  lines() {
    return this.out.map(
      ([at, L]) => `顯示卡實測・${at}（${this.size}，每張毫秒；+ 是比「全部」慢，- 是比「全部」快）：${L.join('、')}`,
    );
  },
};

/** 測試時蓋在最上面的一層：擋住誤觸，最後放報告 */
export const lab = {
  el: null as HTMLElement | null,
  lock: null as { release(): Promise<void> } | null,
  async open() {
    const e = (this.el = document.createElement('section'));
    e.id = 'lab';
    e.innerHTML =
      '<div><h2>測試這台裝置</h2><p role="status"></p><textarea readonly hidden aria-label="測試報告"></textarea>' +
      '<div class="acts"><button data-a="copy" hidden>複製報告</button><button data-a="quit">結束，回到遊戲</button></div></div>';
    document.body.append(e);
    e.onpointerdown = () => sfx.unlock(); // 瀏覽器不准自己開聲音時，點一下就有，報告才量得到聲音斷沒斷
    e.querySelector<HTMLElement>('[data-a=quit]')!.onclick = () => location.reload();
    e.querySelector<HTMLElement>('[data-a=copy]')!.onclick = () => this.copy();
    this.say('準備中…');
    try {
      this.lock = await (navigator as any).wakeLock.request('screen');
    } catch {} // 不能保持螢幕亮著的瀏覽器，畫面上已經請玩家偶爾點一下
  },
  say(s: string) {
    if (this.el) $('#lab p').textContent = s;
  },
  tick(sec: number, what: string) {
    this.say(
      `正在測試：${what}（第 ${Math.floor(sec)} 秒，全程約${probe.quick ? '四十秒' : '兩分鐘'}）。螢幕快暗掉時點一下就好，不要切到別的程式。`,
    );
  },
  done(report: string, note: string) {
    this.lock?.release().catch(() => {});
    if (!this.el) return;
    this.el.className = 'done';
    this.say(note);
    if (!report) return;
    const t = $('#lab textarea') as HTMLTextAreaElement;
    t.hidden = false;
    t.value = report;
    $('#lab [data-a=copy]').hidden = false;
  },
  copy() {
    const t = $('#lab textarea') as HTMLTextAreaElement,
      no = () => {
        t.focus();
        t.select();
        this.say('瀏覽器不允許自動複製，請長按上面的文字，全選後複製。');
      };
    try {
      navigator.clipboard.writeText(t.value).then(() => this.say('已複製，直接貼給 Claude 就可以。'), no);
    } catch {
      no();
    }
  },
};
