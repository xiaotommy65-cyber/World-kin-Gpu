/* ───────────── 不碰螢幕也能玩 ─────────────
   手勢與語音都接到同一套遊戲，不另做簡化模式：游標停在按鈕上就是點它、停在星球上就是開火，所以選單、武器、暫停都自動能用。
   兩邊可以互相代替，也可以一起用。全部預設關閉，開了才下載（late.ts）。
   規則在 src/sim/assist.ts、說法與開關在 src/data/assist.ts、鏡頭 assist-cam、聽 assist-ear、回話 assist-say、指令做什麼 assist-do。
   手離開畫面、抽動、切走、開選單：一律當作放開，不留下自己一直開火的輸入。 */
import { EnvelopeCalibrator, type HandObservation } from '../assist/hands';
import { VoiceCommandRouter } from '../assist/voiceCommandRouter';
import { AIMS, ARMS, ORDERS } from '../data/assist';
import { type Guess, type Plan } from '../sim/heard';
import { Dwell, edge, Pointer, Utterance } from '../sim/assist';
import { copilot } from './assist-aim';
import { cam } from './assist-cam';
import { DO, nudge } from './assist-do';
import { ear, puff, type Where } from './assist-ear';
import { lang, on, put, val } from './assist-opt';
import { touch, HAND } from './assist-set';
import { kin, wake } from './assist-say';
import { blade } from './blade';
import { bus } from './bus';
import { $, TUNE } from './core';
import { sfx } from './sound';
import { hud } from './hud';
import { hitAt, input, mid, press } from './input';
import { pace } from './loop';
import { late } from './late';
import { line } from './line';
import { music } from './music';
import { map } from './map';
import { soon } from './moves';
import { store } from './store';
import { game } from './state';
import { stick } from './touch';
import { ui } from './ui';
import { flight } from './flight';
import { rig } from './rig';
import { charger, unwind, WEAPONS } from './weapons';
import { take, unsure, follow } from './assist-hear';
import { CAM, EAR, el, draw, notes, sayable } from './assist-panel';

type Why = 'dwell' | 'sign' | 'voice' | 'once';
const PLANET = 'planet',
  HEAVY = ['lance', 'grapple', 'rift', 'fist'], // 按住蓄力、放開才出手的
  SEL = 'button,a[href],input[type=range],input[type=checkbox],[role=button]',
  GAP = 30; // 沒指準時，游標周圍幾個像素內的按鈕也算

const fire = { why: '' as Why | '', wait: 0, left: 0 };
const box = el(
    'div',
    'aid',
    '<svg id="aidc" viewBox="-30 -30 60 60"><circle r="20"/><circle class="k" r="20" pathLength="1" transform="rotate(-90)"/><circle class="o" r="3"/></svg><div id="aidt"></div><div id="aidh"></div><div id="aidn"></div><i id="aidv"></i><p id="aids"></p>',
  ),
  q = (s: string) => box.querySelector(s) as HTMLElement;

export const assist = {
  copilot,
  ptr: new Pointer(),
  dwell: new Dwell(),
  router: new VoiceCommandRouter([], { localAcceptThreshold: 0.78, interimAcceptThreshold: 0.95 }),
  live: false,
  seen: false,
  x: 0,
  y: 0,
  /** 現在指著什麼：按鈕、星球，或沒有 */
  on: null as Element | typeof PLANET | null,
  turn: { x: 0, y: 0, t: 0 },
  nap: false,
  talk: false, // 正按著說話鍵
  where: '' as Where | '',
  ask: false, // 語音：說明已經給看過，等他再按一次
  sign: false,
  say: new Utterance(),
  cal: null as EnvelopeCalibrator | null,
  show: false, // 號碼開著
  list: [] as Element[],
  scan: 0,
  tagT: 0,
  heard: 0,
  lostT: 0,
  held: false,
  told: 'lost',
  was: '',
  kin,
  cam,
  ear,
  fire,

  boot() {
    if (!this.live) {
      this.live = true;
      wake();
      document.body.append(box);
      const hit = el('button', 'pHit', '開火');
      hit.onclick = () => this.trig();
      $('#pad').append(hit);
      // 手機沒有鍵盤：選「按住說話鍵」時畫面上有一顆
      const k = el('button', 'aidk', '按住說話');
      k.hidden = true;
      k.onpointerdown = e => {
        e.preventDefault();
        k.setPointerCapture(e.pointerId);
        this.hold(true);
      };
      k.onpointerup = k.onpointercancel = () => this.hold(false);
      document.body.append(k);
      box.setAttribute('popover', 'manual');
      for (const s of ['#aidc', '#aidt', '#aidv']) q(s).setAttribute('aria-hidden', 'true');
      q('#aidn').setAttribute('role', 'status');
      cam.see = (o, t) => this.feed(o, t);
      cam.note = ear.note = () => this.notes();
      ear.text = (s, f, also, soft) => this.hear(s, f, also, soft);
      ear.next = () => this.say.end();
      touch();
      puff.hit = () => this.blip();
      addEventListener('resize', () => this.spin());
      addEventListener('blur', () => this.loose());
      addEventListener('pagehide', () => this.off());
      document.addEventListener('visibilitychange', () => (document.hidden ? this.off() : this.sync()));
      addEventListener('keydown', e => {
        if (e.key.toLowerCase() === 't' && !e.repeat && !e.ctrlKey && !e.metaKey) this.hold(true);
      });
      addEventListener('keyup', e => e.key.toLowerCase() === 't' && this.hold(false));
      bus.table({
        // 說「發射黑洞」只發一次：發出去就放手
        'weapon.fire': () => {
          if (fire.why === 'once' && !fire.left) this.loose();
        },
        'planet.critical': () => this.loose(),
      });
      this.words();
    }
    if (!this.greeted) {
      this.greeted = true;
      this.greet();
    }
    if (on('cam')) this.sync();
  },
  greeted: false,
  /** 照目前的開關把鏡頭、麥克風、規則都對上 */
  sync() {
    if (!this.live || document.hidden) return;
    const s = store.s.aid;
    this.ptr.set(
      { steady: on('steady'), held: on('hold'), spasm: on('spasm'), drift: on('drift'), reach: val('reach') },
      s.sx ? { sx: s.sx, sy: s.sy } : {},
    );
    this.tall ??= tall();
    if (on('cam'))
      cam.state && cam.state !== 'no' && cam.state !== 'bad' ? cam.use(val('part')) : cam.open(val('part'));
    else if (cam.state) cam.stop();
    this.listen();
    puff.set((on('pop') || on('puff')) && (on('cam') || on('mic')));
    if (!on('mic')) this.tags(false);
    this.notes();
  },
  off() {
    this.loose();
    this.seen = false;
    if (cam.state !== 'no' && cam.state !== 'bad') cam.stop();
    ear.close();
    puff.set(false);
  },
  async listen() {
    const l = lang('say') === 'en' ? 'en-US' : 'zh-TW';
    if (!on('mic')) return ear.close();
    this.where ||= await ear.where(l);
    if (!on('mic') || document.hidden) return;
    if (val('listen') === 2 && !this.talk) {
      if (ear.state && ear.want) ear.close();
      return;
    }
    if (ear.want && ear.lang === l) return;
    ear.open(l, this.where === 'local');
  },
  /** 按住說話：T 鍵、或握拳 */
  hold(v: boolean) {
    if (!on('mic') || val('listen') !== 2 || v === this.talk) return;
    this.talk = v;
    sfx.heed(v ? 30 : 0, 0.12);
    if (v) this.listen();
    else ear.rest();
    this.pill(v ? '在聽…' : '', v ? 30 : 0);
  },

  /* ── 手 ── */
  feed(o: HandObservation | null, t: number) {
    if (this.cal && o) {
      const c = this.cal.sample(o, true);
      if (c) {
        this.cal = null;
        // 繞出來的範圍留一點餘裕，才碰得到螢幕角落
        Object.assign(store.s.aid, { sx: c.halfSpanX * 0.85, sy: c.halfSpanY * 0.85 });
        store.mark = '';
        this.ptr.set(
          { steady: on('steady'), held: on('hold'), spasm: on('spasm'), drift: on('drift'), reach: val('reach') },
          { x: c.centerX, y: c.centerY, sx: store.s.aid.sx, sy: store.s.aid.sy },
        );
        kin.say('tuned');
      }
      return;
    }
    const a = this.ptr.step(o, t);
    this.seen = a.seen;
    if (!a.seen) return;
    if (on('grip') && val('listen') === 2) this.hold(a.fist);
    const s = !a.held && ((on('pinch') && a.pinch) || (on('fist') && !on('grip') && a.fist));
    if (s !== this.sign) this.press((this.sign = s));
  },
  /** 手勢按下與放開：對著按鈕是點它，對著星球是開火 */
  press(v: boolean) {
    if (!v) return fire.why === 'sign' && this.loose();
    if (this.on instanceof Element) this.tap();
    else if (this.can()) this.grip('sign');
    this.dwell.used(this.ptr.at.x, this.ptr.at.y);
  },
  /** 噗一聲、吹一口氣：點一下 */
  blip() {
    if (this.on instanceof Element) this.tap();
    else if (this.can()) this.grip('once');
  },
  tune() {
    if (cam.state !== 'live') return false;
    this.loose();
    (this.cal = new EnvelopeCalibrator()).start(performance.now() / 1000 + 1.2, 4);
    return true;
  },
  /** 現在能不能開火。太空中（沒有靠著星球）也可以 */
  can: () =>
    (game.mode === 'play' || rig.mode === 'flight') &&
    !!game.time &&
    !ui.on &&
    !ui.title &&
    !map.on &&
    !document.body.classList.contains('dock') &&
    !late.drone.now?.drone.on,
  grip(why: Why) {
    if (fire.why && why === 'dwell') return;
    fire.why = why;
    fire.wait = 0;
    // 一直射的那兩把沒有「一發」可言：射三秒
    fire.left = why === 'once' && WEAPONS[game.weapon].hold < 0.1 && !HEAVY.includes(WEAPONS[game.weapon].id) ? 3 : 0;
  },
  loose() {
    if (!fire.why) return;
    fire.why = '';
    if (input.down) {
      if (!this.can()) unwind(); // 被選單打斷不是放手出招
      input.down = false;
    }
  },
  arm(i: number) {
    if (ui.title) return 'cant';
    if (ui.on) ui.close();
    if (map.on) map.open(false);
    hud.arm(i);
    return WEAPONS[i].id;
  },
  /** 點一下現在指著的東西 */
  tap(what?: unknown) {
    const e = what ?? this.on;
    if (!(e instanceof HTMLElement || e instanceof SVGElement)) return false;
    this.ripple();
    if (e instanceof HTMLInputElement && e.type === 'range') {
      const r = e.getBoundingClientRect();
      nudge(e, this.seen && e === this.on ? (this.x - r.left) / r.width : undefined);
    } else if (e.id === 'pGo')
      DO.dash(); // 這幾顆只認按住，點了沒反應
    else if (e.id === 'bCam') DO.photo();
    else if (e.id === 'bFire') this.trig();
    else if (e instanceof HTMLCanvasElement)
      map.pick(this.x - e.getBoundingClientRect().left, this.y - e.getBoundingClientRect().top);
    else {
      (e as HTMLElement).click?.();
      // 橫拿手機的武器卡要點兩次：第一次只是看說明
      if (e.matches('.card') && ui.on) (e as HTMLElement).click();
    }
    this.tagT = 0;
    return true;
  },
  /** 飛行時的開火鍵：按一下開始，再按一下停 */
  trig() {
    if (fire.why) this.loose();
    else if (this.can()) this.grip('voice');
  },
  ripple() {
    if (this.seen) q('#aidc').animate([{ scale: 0.7 }, { scale: 1 }], 180);
  },
  /** 游標底下是什麼。沒指準就找旁邊最近的按鈕 */
  under(x: number, y: number): Element | typeof PLANET | null {
    const hit = (x: number, y: number) => {
      const e = document.elementFromPoint(x, y),
        b = e?.closest(SEL);
      return b && !(b as HTMLButtonElement).disabled ? b : null;
    };
    const b = hit(x, y);
    if (b) return b;
    if (this.on instanceof Element && this.on.isConnected) {
      const r = this.on.getBoundingClientRect(),
        g = GAP * 0.8;
      if (
        r.width &&
        x > r.left - g &&
        x < r.right + g &&
        y > r.top - g &&
        y < r.bottom + g &&
        !this.on.matches('canvas')
      )
        return this.on; // 手抖滑出去一點點還是同一顆
    }
    for (const r of [GAP * 0.5, GAP])
      for (let i = 0; i < 8; i++) {
        const e = hit(x + Math.cos(i * 0.785) * r, y + Math.sin(i * 0.785) * r);
        if (e) return e;
      }
    if (map.on) return document.elementFromPoint(x, y)?.matches('#map canvas') ? map.c : null;
    if (!this.can()) return null;
    if (rig.mode === 'flight') return on('hover') ? PLANET : null; // 飛行時手一直在轉方向，停著不算開火
    return hitAt(x, y) ? PLANET : null;
  },

  tick(rd: number) {
    if (!this.live) return;
    document.body.classList.toggle('aiding', on('cam'));
    $('#pHit').setAttribute('aria-pressed', String(!!fire.why));
    const menu = ui.on
      ? 'menu'
      : map.on
        ? 'map'
        : ui.title
          ? 'title'
          : document.body.classList.contains('dock')
            ? 'dock'
            : '';
    if (menu !== this.was) {
      this.was = menu;
      if (box.matches(':popover-open')) box.hidePopover();
      box.showPopover(); // 選單在最上層：重新叠到它上面
      this.dwell.used(this.ptr.at.x, this.ptr.at.y);
      if (on('mic') && this.spoke) this.tags(!!menu); // 沒開口過的人不必看到滿滿的號碼
      if (menu) this.loose();
    }
    if (!box.matches(':popover-open')) box.showPopover();
    if (on('cam')) this.point(rd);
    else if (this.seen) this.seen = false;
    this.steer(rd);
    this.shoot(rd);
    if (flight.keep && (stick.id !== null || rig.mode !== 'flight')) flight.keep = false;
    // 晃個不停：多半是拿在手上
    if (
      coarse.matches &&
      cam.state === 'live' &&
      !on('hold') &&
      !this.handy &&
      cam.sway > 0.12 &&
      (this.wob += rd) > 6
    ) {
      this.handy = true;
      kin.say('handy');
    } else if (cam.sway < 0.06) this.wob = 0;
    kin.tick(rd);
    this.meter();
    if (this.show && (this.tagT -= rd) < 0) this.paint();
    if (this.toastT > 0 && (this.toastT -= rd) <= 0) this.toast();
    if (this.heard > 0 && (this.heard -= rd) <= 0) this.pill();
  },
  point(rd: number) {
    const a = this.ptr.at,
      c = q('#aidc');
    c.classList.toggle('on', this.seen);
    c.classList.toggle('held', a.held);
    if (!this.seen) {
      if (fire.why === 'dwell' || fire.why === 'sign') this.loose();
      this.sign = false;
      this.on = null;
      this.dwell.reset();
      if ((this.lostT += rd) > 1.5 && this.told === 'found' && cam.state === 'live') kin.say((this.told = 'lost'));
      return;
    }
    if (this.told === 'lost' && cam.state === 'live') kin.say((this.told = 'found'));
    this.lostT = 0;
    const W = innerWidth,
      H = innerHeight,
      k = 1 - Math.exp(-rd * 22),
      tx = Math.min(W - 2, Math.max(1, (a.x * 0.52 + 0.5) * W)),
      ty = Math.min(H - 2, Math.max(1, (a.y * 0.52 + 0.5) * H)),
      far = Math.hypot(tx - this.x, ty - this.y);
    if (far > 6) pace.act = performance.now(); // 手有在動：介面別收起來、畫面別降速
    this.x += (tx - this.x) * k;
    this.y += (ty - this.y) * k;
    c.style.transform = `translate(${this.x.toFixed(1)}px,${this.y.toFixed(1)}px)`;
    if (!menuish()) {
      // 畫面上的準心就是這個游標
      input.touch = false;
      input.over = true;
      input.x = this.x;
      input.y = this.y;
      const free = !(this.on instanceof Element); // 指著按鍵時不轉彎
      input.nx = free ? (this.x / W) * 2 - 1 : 0;
      input.ny = free ? 1 - (this.y / H) * 2 : 0;
    }
    if (a.held !== this.held) {
      this.held = a.held;
      if (a.held) kin.mood('ease');
      else if (kin.last === 'ease') kin.say('calm');
    }
    if (a.held) {
      if (fire.why === 'dwell' || fire.why === 'sign') this.loose();
      return;
    }
    if ((this.scan -= rd) < 0) {
      this.scan = 0.04;
      const was = this.on;
      this.on = this.under(this.x, this.y);
      if (was !== this.on) {
        if (was instanceof Element) was.classList.remove('aimed');
        if (this.on instanceof Element) this.on.classList.add('aimed');
      }
    }
    // 停在星球上開火以後，滑到按鈕或星球外就停
    if (fire.why === 'dwell') {
      if (this.on !== PLANET) this.loose();
    } else if (on('dwell') && !this.cal && !this.sign && this.dwell.step(this.on, a.x, a.y, rd, val('wait')))
      this.on === PLANET ? this.grip('dwell') : this.tap();
    c.style.setProperty('--k', String(on('dwell') ? Math.min(1, this.dwell.k) : 0));
  },
  /** 推到邊緣：遊戲裡轉視角，選單裡捲動。停在按鈕上時不轉 */
  steer(rd: number) {
    const pilot = menuish() ? null : copilot.step(rd);
    let x = 0,
      y = 0;
    if (this.turn.t > 0) {
      this.turn.t -= rd;
      ({ x, y } = this.turn);
    } else if (pilot) ({ x, y } = pilot);
    else if (this.seen && on('edge') && !this.ptr.at.held && !(this.on instanceof Element && !ui.on)) {
      x = edge(this.ptr.at.x);
      y = edge(this.ptr.at.y);
    }
    if (ui.on) {
      if (y && this.turn.t <= 0) $('#sbody').scrollTop += y * rd * 700;
    } else if (x || y || this.turned) {
      if (menuish()) x = y = 0;
      if (rig.mode === 'flight') {
        if (!this.seen) {
          input.touch = false;
          input.over = !!(x || y);
          input.nx = x * 0.8;
          input.ny = -y * 0.8;
        }
        x = y = 0;
      }
      stick.x = x;
      stick.y = y;
      this.turned = !!(x || y);
    }
  },
  turned: false,
  wob: 0,
  handy: false,
  asking: false, // 手機第一次開鏡頭：先問架著還是拿著
  /** 替玩家按住開火。要蓄力的武器：蓄滿就放，收好再來一次 */
  shoot(rd: number) {
    if (!fire.why) return;
    if (!this.can()) return this.loose();
    if (!this.seen) {
      // 只用語音：朝畫面中央。拿著手機時照手機的規矩，準心在中央，傾斜手機就是瞄準
      [input.x, input.y] = mid();
      input.nx = input.ny = 0;
      input.touch = coarse.matches;
      input.over = !input.touch;
    }
    if (fire.left && (fire.left -= rd) <= 0) return this.loose();
    if ((fire.wait -= rd) > 0) return;
    const c = charger(),
      heavy = HEAVY.includes(WEAPONS[game.weapon].id);
    if (!input.down) {
      if (!heavy || (!c.on && !c.busy)) press();
    } else if (heavy && c.on && c.e > 2.95) {
      input.down = false;
      fire.wait = 0.5;
      if (fire.why === 'once') fire.why = '';
    }
  },

  /* ── 話 ── */
  /** 最上緣的一小條：暗的是在聽、亮起來是有收到聲音、沒有就是麥克風沒開著 */
  meter() {
    const e = q('#aidv'),
      t = performance.now();
    e.classList.toggle('on', on('mic') && ear.mic);
    e.classList.toggle('loud', ear.loud);
    sfx.lull(on('duck') && !ear.buds && ear.want && ear.state === 'live' && val('listen') !== 2 ? 0.4 : 1);
    const k = $('#aidk');
    k.hidden = !(on('mic') && val('listen') === 2 && this.can());
    if (!on('mic') || ear.state !== 'live') return;
    ear.watch();
    if (this.hinted || !this.can() || this.toastT > 0) return;
    const near = coarse.matches ? '請靠近手機說話：戴藍牙耳機時，多半還是手機本身的麥克風在聽。' : '請確認系統選的是哪一支麥克風。'; // prettier-ignore
    const s = !ear.heard && ear.t0 && t - ear.t0 > 30000 ? '還沒收到任何聲音。' : ear.blank > 3 ? '有收到聲音，但聽不出是什麼字。' : ''; // prettier-ignore
    if (!s) return;
    this.hinted = true;
    this.toast(s + near, 10, [['知道了', () => this.toast()]]);
  },
  hinted: false,
  report: () =>
    [
      '星窯語音診斷',
      `${navigator.userAgent}`,
      `在哪辨識 ${assist.where}，狀態 ${ear.state}，聽到 ${ear.got} 次字，認得耳機 ${ear.buds ? '是' : '否'}，音效 ${Math.round(TUNE.vol * 100)}%，配樂 ${Math.round(TUNE.music * 100)}%，壓低遊戲聲 ${on('duck') ? '開' : '關'}`,
      `最近一分鐘重接 ${ear.often()} 次。${line.report(sfx.ctx, music.c)}`,
      ...ear.log.slice(-160),
    ].join('\n'),
  nameOf(g: Guess) {
    if (g.plan) {
      const p = g.plan,
        w = p.gun?.startsWith('#') ? WEAPONS[this.six()[+p.gun[1] - 1]]?.name : p.gun && ARMS[p.gun].zh[0];
      return [w, p.aim && '瞄' + AIMS[p.aim].zh[0], p.slash ? '斬擊' : p.go ? '開火' : ''].filter(Boolean).join('、');
    }
    const o = ORDERS[g.id] || ARMS[g.id.slice(4)],
      l = lang('say');
    return (l === 'zh' && (o as { q?: string }).q) || (l === 'zh' && g.go ? '發射' : '') + o[l][0];
  },
  /** 手機轉向：鏡頭畫面的長寬跟著對調，動作範圍換算過去，再把手現在的位置當中央 */
  tall: undefined as boolean | undefined,
  spin() {
    if (!coarse.matches || this.tall === undefined || tall() === this.tall) return;
    this.tall = tall();
    const s = store.s.aid,
      v = cam.video,
      k = v.videoWidth && v.videoHeight ? Math.max(v.videoWidth, v.videoHeight) / Math.min(v.videoWidth, v.videoHeight) : 4 / 3; // prettier-ignore
    if (s.sx) {
      s.sx *= this.tall ? k : 1 / k;
      s.sy *= this.tall ? 1 / k : k;
      store.mark = '';
    }
    this.ptr.center();
    this.sync();
  },
  words() {
    const l = 'en'; // 中文在 src/sim/heard.ts；說中文時夾英文也聽得懂
    this.router.setCommands([
      ...Object.entries(ORDERS).map(([id, o]) => ({ id, label: o[l][0], aliases: o[l] })),
      ...Object.entries(ARMS).map(([id, o]) => ({
        id: 'arm-' + id,
        label: o[l][0],
        aliases: o[l],
        defaultTrigger: 'SELECT' as const,
      })),
    ]);
  },
  spoke: false,
  /** soft：字停住不動就先當作講完，辨識程式之後還會再送同一句（可能更長），做過的那段不能再做一次 */
  hear(all: string, final: boolean, also: string[] = [], soft = false): void {
    take(all, final, also, soft);
  },
  near: 0,
  /** 聽不準：說出聽到什麼，猜最像的一個問。說「對」或點「對」才做 */
  wait: null as { g: Guess; until: number } | null,
  lost(s: string, called: boolean): void {
    unsure(s, called);
  },
  reply(n: number) {
    const w = this.wait;
    this.wait = null;
    this.toast();
    if (n > 0 && w) this.act(w.g);
    else kin.tell(lang('say') === 'zh' ? '好，那再說一次。' : 'Okay. Say it again.');
  },
  /** 畫面上方的一小塊：一句話加上可以點的按鈕（用手指、停留、說號碼都行） */
  toastT: 0,
  toast(text = '', sec = 0, acts: [string, () => void][] = []) {
    const e = q('#aidn');
    e.textContent = '';
    this.toastT = sec;
    e.classList.toggle('on', !!text);
    e.classList.remove('big');
    if (!text) return;
    e.append(el('p'));
    e.firstElementChild!.textContent = text;
    for (const [n, f] of acts) {
      const b = el('button');
      b.textContent = n;
      b.onclick = f;
      e.append(b);
    }
  },
  act(g: Guess) {
    ear.jot('照做', this.nameOf(g));
    const t = performance.now();
    if (t - (this.did[g.id] ?? -1e9) < 750) return; // 同一句被送來兩次
    this.did[g.id] = t;
    q('#aidh').textContent = '';
    if (g.plan) return this.combo(g.plan);
    if (!g.id.startsWith('arm-')) return kin.say(DO[g.id]());
    const i = WEAPONS.findIndex(w => w.id === g.id.slice(4));
    if (i < 0) return;
    this.prior = { gun: game.weapon, t };
    kin.say(this.arm(i));
    if (g.go && this.can()) this.grip('once');
  },
  /** 一句話好幾件事：先換武器，再瞄，最後才打 */
  combo(p: Plan) {
    if (ui.title) return kin.say('cant');
    if (ui.on) ui.close();
    if (map.on) map.open(false);
    if (game.mode !== 'play' && rig.mode !== 'flight' && p.aim) return kin.say('gone');
    if (!game.time) hud.time(hud.lastT || 1);
    const i = p.gun?.startsWith('#') ? this.six()[+p.gun[1] - 1] : WEAPONS.findIndex(w => w.id === p.gun);
    if (i !== undefined && i >= 0) {
      this.prior = { gun: game.weapon, t: performance.now() };
      this.arm(i);
    }
    if (!p.aim) {
      kin.say(i !== undefined && i >= 0 ? WEAPONS[i].id : 'fire');
      if (p.go && this.can()) this.grip('once');
      return;
    }
    if (!this.can()) return kin.say('away');
    this.loose();
    const r = copilot.aim(p.aim, p.go);
    kin.say(r);
    if (p.slash && copilot.on) soon.put(() => blade.go(), 2);
  },
  /** 剛才用說的換掉的是哪一把 */
  prior: null as { gun: number; t: number } | null,
  back() {
    const w = this.prior;
    this.prior = null;
    if (!w || performance.now() - w.t > 20000 || w.gun === game.weapon) return false;
    this.arm(w.gun);
    return true;
  },
  /** 「清單」：六把武器配大號碼，說號碼就換、換完自己收起來。平常說「三號」也是這六把 */
  six: () => (hud.slots as number[]).slice(0, 6),
  wheel() {
    this.toast(
      '說號碼就換',
      12,
      this.six().map((w, i) => [`${i + 1}　${WEAPONS[w].name}`, () => this.pick(i)] as [string, () => void]),
    );
    this.open6 = performance.now() + 12000;
    q('#aidn').classList.add('big');
  },
  open6: 0,
  pick(i: number) {
    const w = this.six()[i];
    if (w === undefined) return false;
    this.open6 = 0;
    this.toast();
    this.prior = { gun: game.weapon, t: performance.now() };
    kin.say(this.arm(w));
    return true;
  },
  did: {} as Record<string, number>,
  maybe: null as Guess | null,
  obey(s: string, final: boolean, also: string[] = []): boolean {
    return follow(s, final, also);
  },
  /** 每個能按的東西標一個號碼，說號碼就是按它 */
  tags(v: boolean) {
    this.show = v;
    this.tagT = 0;
    if (!v) {
      this.list = [];
      q('#aidt').textContent = '';
    }
  },
  paint() {
    this.tagT = 0.6;
    const root = ui.on ? $('#sheet') : map.on ? $('#map') : ui.title ? $('#title') : document.body,
      L: [Element, number, number][] = [];
    for (const e of root.querySelectorAll(SEL)) {
      const r = e.getBoundingClientRect(),
        x = r.left + r.width / 2,
        y = r.top + r.height / 2;
      if (r.width < 8 || r.height < 8 || x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
      if (e.matches(HAND) || (e as HTMLButtonElement).disabled) continue; // 說了也沒用的不標
      if (document.elementFromPoint(x, y)?.closest(SEL) !== e) continue;
      L.push([e, Math.max(13, r.left), Math.max(12, r.top + Math.min(12, r.height / 2))]);
    }
    const now = L.map(l => l[0]);
    this.list = now;
    q('#aidt').innerHTML = L.map(
      ([, x, y], i) => `<i style="left:${x.toFixed(0)}px;top:${y.toFixed(0)}px">${i + 1}</i>`,
    ).join('');
  },
  /** 「可以說什麼」：只列現在真的做得到的 */
  help() {
    const L = sayable();
    const e = q('#aidh');
    e.textContent = '';
    for (const t of L) e.append(el('span', '', t));
    setTimeout(() => (e.textContent = ''), 12000);
  },
  /** 上方的一小行字：聽到什麼、看不看得到手 */
  pill(s = '', sec = 0) {
    this.heard = sec;
    const bad = on('cam') && ['ask', 'load', 'no', 'none', 'bad'].includes(cam.state) ? CAM[cam.state] : '',
      e = q('#aids');
    e.textContent = s || (ui.on ? '' : bad || EAR[ear.state]);
    e.classList.toggle('on', !!e.textContent);
    // 玩的時候貼在她回話的上面，不擋上排按鈕；選單與開始畫面在正上方
    const r = !ui.on && !ui.title && !map.on ? document.querySelector('#radio')!.getBoundingClientRect() : null,
      mid = document.body.matches('.helm,.cabin');
    e.style.cssText = r
      ? `top:auto;bottom:${Math.round(innerHeight - r.top + 6)}px;` +
        (mid ? '' : `left:${Math.round(r.left)}px;transform:none`)
      : '';
  },

  /* ── 設定頁 ── */
  /** 主開關：手勢 cam、語音 mic。語音會把聲音送出去的瀏覽器，要先看過說明再按一次才開 */
  async flip(id: 'cam' | 'mic') {
    this.boot();
    if (id === 'mic' && !(on('mic') && ear.want)) {
      this.where = await ear.where(lang('say') === 'en' ? 'en-US' : 'zh-TW');
      if (this.where === 'none' || (this.where === 'cloud' && !this.ask)) {
        this.ask = this.where === 'cloud';
        return this.panel();
      }
    }
    if (id === 'cam' && !on('cam') && coarse.matches && !this.asking) {
      this.asking = true;
      return this.panel();
    }
    this.ask = this.asking = false;
    // 開關顯示開著、其實沒在聽（之前沒允許）：按下去是再試一次，不是關掉
    const retry = id === 'mic' && on('mic') && !ear.want;
    if (retry) delete store.s.aid.no;
    else put(id, on(id) ? 0 : 1);
    if (id === 'cam' && on('cam')) this.ptr.center();
    if (on(id)) kin.warm();
    this.sync();
    this.panel();
  },
  /* 一進遊戲就在聽。瀏覽器第一次一定會問麥克風，這繞不過；問過一次它會記住。
     不支援、沒有允許、之前就拒絕過：安靜地照一般玩法，不跳錯誤，也不一直問 */
  auto: false,
  async greet() {
    if (!on('mic') || this.auto) return;
    const l = lang('say') === 'en' ? 'en-US' : 'zh-TW',
      st = await navigator.permissions?.query({ name: 'microphone' as PermissionName }).then(
        p => p.state,
        () => '',
      );
    this.where = await ear.where(l);
    if (!on('mic') || this.where === 'none' || st === 'denied' || (store.s.aid.no && st !== 'granted')) return;
    this.auto = true;
    ear.plug(false);
    this.notice(st !== 'granted');
    this.sync();
    // Safari 要先碰一下畫面才准聽：進遊戲本來就要按一下，順便再試一次
    const again = () => {
      removeEventListener('click', again, true);
      if (on('mic') && ear.state === 'no')
        ((store.s.aid.no = 1), (store.mark = ''), ear.open(l, this.where === 'local'));
    };
    addEventListener('click', again, true);
  },
  /** 正在聽的提示：聲音會不會送出去、怎麼關 */
  notice(ask: boolean) {
    const out = this.where === 'cloud' ? '這個瀏覽器會把聲音送到瀏覽器廠商（例如 Google 或 Apple）辨識成文字，遊戲不會存。' : '聲音只在這台裝置上辨識，不會送出去。'; // prettier-ignore
    this.toast(
      `${ask ? '可以用說的玩：瀏覽器會問麥克風，按允許就好。' : '正在聽你說話。'}說「開火」「開星圖」「下一站」都行。${out}不想用就說「關閉語音」，或按這裡。`,
      ask ? 20 : 9,
      [
        ['關掉語音', () => (this.mute(), kin.say('micOff'))],
        ['知道了', () => this.toast()],
      ],
    );
  },
  mute() {
    put('mic', 0);
    this.ask = false;
    this.wait = null;
    this.toast();
    this.sync();
    if (ui.on) this.panel();
  },
  /** 手機架著還是拿著。拿著時一隻手要扶手機，鏡頭又跟著晃：改用說的加傾斜手機 */
  how(k: 'stand' | 'tilt' | 'hand') {
    put('hold', k === 'stand' ? 0 : 1);
    if (k !== 'tilt') return this.flip('cam');
    this.asking = false;
    if (!store.s.gyro) $('#bGyro').click(); // iPhone 要在點擊的當下問權限，前面不能等
    if (!on('mic')) this.flip('mic');
    else this.panel();
    kin.say('tilt');
  },
  notes(): void {
    notes();
  },
  panel(): void {
    draw();
  },
  set(id: string, v: number) {
    put(id, v);
    if (id === 'say') {
      this.where = '';
      this.words();
      ear.close();
    }
    if (id === 'listen') ear.close();
    if (id === 'speak' && v) kin.warm();
    this.sync();
    const at = document.activeElement?.id;
    this.panel();
    if (at) document.getElementById(at)?.focus();
    if (['hear', 'speak', 'loud'].includes(id) && v) kin.say('hello');
  },
};
const coarse = matchMedia('(pointer:coarse)'),
  tall = () => innerHeight > innerWidth,
  menuish = () => ui.on || ui.title || map.on;
