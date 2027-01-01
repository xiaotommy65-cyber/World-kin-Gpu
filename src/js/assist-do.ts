/* 語音指令各自做什麼。id 在 src/data/assist.ts 的 ORDERS；回傳要說的那一句（LINES 的 id），空字串是不說話 */
import { $, clamp } from './core';
import { assist } from './assist';
import { put } from './assist-opt';
import { flight } from './flight';
import { hud } from './hud';
import { input, slash } from './input';
import { latch } from './latch';
import { snapView, openReplay } from './late';
import { map } from './map';
import { askRebuild } from './ruin';
import { ship } from './ship';
import { cockpit } from './cockpit';
import { game } from './state';
import { ui } from './ui';
import { rig, univ } from './universe';

const free = () => !ui.on && !ui.title && !map.on,
  play = () => free() && ['orbit', 'flight'].includes(rig.mode),
  page = (tab: string) => () => {
    if (map.on) map.open(false);
    ui.on ? ui.show(tab) : ui.open(tab);
    return ui.on ? 'open' : 'cant';
  },
  gun = (d: number) => {
    const L = hud.slots as number[],
      i = L.indexOf(game.weapon);
    return assist.arm(L[(i + d + L.length) % L.length]);
  },
  /** 選單裡是捲動，遊戲裡是轉視角 */
  go = (x: number, y: number) => () => {
    if (ui.on) {
      if (y) $('#sbody').scrollBy({ top: y * $('#sbody').clientHeight * 0.7, behavior: 'smooth' });
      return '';
    }
    if (!play()) return 'cant';
    assist.turn = { x, y, t: 1.1 };
    return '';
  };
export const DO: Record<string, () => string> = {
  fire() {
    if (!play() || game.mode !== 'play') return 'cant';
    if (!game.time) hud.time(hud.lastT || 1);
    assist.grip('voice');
    return 'fire';
  },
  cease() {
    assist.loose();
    return 'cease';
  },
  pause() {
    if (!free()) return 'cant';
    assist.loose();
    hud.time(0);
    return 'pause';
  },
  resume() {
    if (ui.title && !ui.on) {
      $('#go').click();
      return 'hello';
    }
    if (ui.on) ui.close();
    if (map.on) map.open(false);
    if (ui.title) return 'close';
    if (!game.time) hud.time(hud.lastT || 1);
    return 'resume';
  },
  fast: () => (free() ? (hud.time(2), 'fast') : 'cant'),
  slow: () => (free() ? (hud.time(1), 'slow') : 'cant'),
  arms: page('arms'),
  set: page('set'),
  codex: page('codex'),
  close() {
    if (ui.on) ui.close();
    else if (map.on) map.open(false);
    else return 'cant';
    return 'close';
  },
  next() {
    if (map.on) map.open(false);
    if (ui.on) ui.close();
    if (!free()) return 'cant';
    assist.loose();
    if (!game.time) hud.time(hud.lastT || 1);
    hud.jump();
    return 'next';
  },
  again() {
    if (!free()) return 'cant';
    const sure = $('#again').classList.contains('sure') || game.integrity >= 90 || game.mode !== 'play';
    askRebuild();
    return sure ? 'ok' : 'again';
  },
  film() {
    if (game.mode !== 'dead') return 'cant';
    openReplay();
    return 'film';
  },
  mech: () => (play() ? (ship.morph(), 'mech') : 'cant'),
  view: () => (play() ? (cockpit.next(), 'view') : 'cant'),
  slash: () => (play() ? (slash(), '') : 'cant'),
  gunNext: () => gun(1),
  gunPrev: () => gun(-1),
  map() {
    if (ui.title) return 'cant';
    if (ui.on) ui.close();
    map.open(true);
    return map.on ? 'map' : 'cant';
  },
  orbit: () => (play() ? (univ.toggle(), 'orbit') : 'cant'),
  ahead() {
    if (!play()) return 'cant';
    input.touch = false;
    flight.keep = true; // 手機放開搖桿就會停住，用說的要一直飛，直到說停或自己去推搖桿
    if (rig.mode === 'orbit') univ.toggle();
    else {
      flight.rest = false;
      rig.hold = Math.max(rig.hold, flight.CRUISE);
      hud.nav(true);
    }
    return 'ahead';
  },
  halt() {
    if (!play() || rig.mode !== 'flight') return 'cant';
    flight.auto = flight.keep = false;
    flight.stop();
    hud.nav(true);
    return 'halt';
  },
  dash: () => (play() && flight.burst(0, 1) !== false ? '' : 'cant'),
  lock: () => (play() ? (latch.toggle(), latch.o ? 'lock' : '') : 'cant'),
  left: go(-1, 0),
  right: go(1, 0),
  up: go(0, -1),
  down: go(0, 1),
  click: () => (assist.seen && assist.tap() ? 'ok' : 'cant'),
  marks() {
    assist.tags(true);
    return '';
  },
  clean() {
    assist.tags(false);
    return '';
  },
  center() {
    assist.ptr.center();
    return 'center';
  },
  tune: () => (assist.tune() ? 'tune' : 'cant'),
  photo() {
    if (!play()) return 'cant';
    snapView();
    return 'photo';
  },
  quiet() {
    put('speak', 0);
    return '';
  },
  talk() {
    put('speak', 1);
    return 'ok';
  },
  sleep() {
    assist.nap = true;
    return 'sleep';
  },
  help() {
    assist.help();
    return 'help';
  },
};
/** 選單裡的拉桿用號碼選到時：往右加一格，到底就回最左邊 */
export const nudge = (r: HTMLInputElement, x?: number) => {
  const a = +r.min,
    b = +r.max,
    k = x === undefined ? (+r.value - a) / (b - a) + 0.1 : x;
  r.value = String(a + (b - a) * (k > 1.001 ? 0 : clamp(k, 0, 1)));
  for (const t of ['input', 'change']) r.dispatchEvent(new Event(t, { bubbles: true }));
};
