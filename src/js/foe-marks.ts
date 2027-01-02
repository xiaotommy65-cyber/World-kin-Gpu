/* ───────────── 敵人在畫面上的標示 ─────────────
   鎖定框、畫面外的方向、護盾弧、連殺倍率與旗艦血量。位置用 foes.update 算好的螢幕座標。 */
import * as Sim from '../sim/index';
import { $, PI, clamp } from './core';
import { univ } from './universe';
import { ship } from './ship';
import { fort } from './fort';
import { aimAt, input, mid } from './input';
import { foes } from './foes';
import { map } from './map';
import { ui } from './ui';

export const marks = new (class {
  declare el: any;
  declare kk: number;
  declare bs: boolean;
  init() {
    const e = $('#foe');
    e.innerHTML =
      `<svg id="flk" viewBox="-50 -50 100 100"><path class="b" d="M-40 -26V-40H-26M26 -40H40V-26M40 26V40H26M-26 40H-40V26"/><path class="h" d="M-26 47H26" pathLength="1"/><circle r="40" class="w" pathLength="1"/></svg>` +
      '<svg class="far" viewBox="-14 -14 28 28"><path d="M-6 -9 7 0-6 9-2 0z"/></svg>'.repeat(4) +
      `<svg id="shd" viewBox="-60 -60 120 120"><path class="t" d="M-29.700 -29.700A42 42 0 0 0 -29.700 29.700"/><path class="v" d="M-29.700 29.700A42 42 0 0 1 -29.700 -29.700" pathLength="1"/></svg><b id="cmb"></b><div id="boss"><b>聯邦旗艦</b><svg viewBox="0 0 200 4" preserveAspectRatio="none"><path class="t" d="M0 2H200"/><path class="v" d="M0 2H200" pathLength="1"/></svg><span>${'<i></i>'.repeat(4)}</span></div>`;
    this.el = {
      lk: $('#flk'),
      h: $('#flk .h'),
      w: $('#flk .w'),
      far: [...e.querySelectorAll('.far')],
      sh: $('#shd'),
      v: $('#shd .v'),
      c: $('#cmb'),
      b: $('#boss'),
      bv: $('#boss .v'),
      bi: [...e.querySelectorAll('#boss i')],
    };
    this.kk = 0;
  }
  css(e: any, k: any, v: any) {
    const c = e._c || (e._c = {});
    if (c[k] !== v) {
      c[k] = v;
      e.style[k] = v;
    }
  }
  tick(rd: number) {
    const E = this.el;
    if (!E) return;
    const off = ui.on || ui.title || map.on || document.body.classList.contains('over'),
      L = off ? null : foes.lock,
      W = innerWidth,
      H = innerHeight,
      css = this.css;
    // 鎖定框：平時骨白；它要開火時轉橘，外圈收攏的那一刻就是出手的時候
    css(E.lk, 'display', L ? '' : 'none');
    if (L) {
      const s = clamp(L.sr * 2.5, 40, 170),
        hot = L.chg > 0.05;
      E.lk.classList.toggle('hot', hot);
      css(E.lk, 'width', s.toFixed(0) + 'px');
      css(E.lk, 'height', s.toFixed(0) + 'px');
      css(E.lk, 'transform', `translate(${(L.sx - s / 2).toFixed(1)}px,${(L.sy - s / 2).toFixed(1)}px)`);
      css(E.h, 'strokeDasharray', `${clamp(L.hp / L.max, 0, 1).toFixed(2)} 2`);
    }
    // 指示：看不到的敵人，以及正在瞄準玩家、但沒被鎖定的敵人
    let n = 0;
    const [mx, my] = mid(),
      rx = Math.min(W * 0.42, H * 0.62),
      ry = Math.min(H * 0.36, W * 0.62);
    if (!off)
      for (const o of [...foes.list].sort((a, b) => b.chg - a.chg)) {
        if (o.st === 'gone' || n >= 4 || o === L || o.D.moon || !foes.prey(o)) continue;
        const hot = o.chg > 0.05,
          out = !o.vis;
        if (!out && !hot) continue;
        const e = E.far[n++];
        let x = o.sx,
          y = o.sy,
          r;
        if (out) {
          let dx = o.sx - mx,
            dy = o.sy - my;
          if (o.back) {
            dx = -dx;
            dy = -dy;
          }
          const l = Math.hypot(dx / rx, dy / ry) || 1;
          x = mx + dx / l;
          y = my + dy / l;
          r = Math.atan2(dy, dx);
        } else {
          y -= o.sr + 18;
          r = PI / 2;
        }
        e.classList.toggle('hot', hot);
        css(e, 'display', '');
        css(e, 'transform', `translate(${(x - 14).toFixed(1)}px,${(y - 14).toFixed(1)}px) rotate(${r.toFixed(2)}rad)`);
      }
    for (; n < 4; n++) css(E.far[n], 'display', 'none');
    // 旗艦：主砲核心的血量，加上四個零件的燈（護盾產生器、引擎、兩座砲塔）
    const F = fort.s,
      boss = !off && F && !F.die;
    css(E.b, 'display', boss ? '' : 'none');
    if (this.bs !== !!boss) document.body.classList.toggle('boss', (this.bs = !!boss));
    if (boss) {
      css(E.bv, 'strokeDasharray', `${clamp(F.part.core ? F.part.core.hp / F.part.core.max : 0, 0, 1).toFixed(3)} 2`);
      E.b.classList.toggle('hot', F.ch > 0);
      Sim.PARTS.slice(0, 4).forEach(([k], i) => E.bi[i].classList.toggle('x', !F.part[k]));
    }
    const show = !off && univ.focus && (foes.busy || ship.shield < 1 || ship.stun > 0);
    this.kk += ((show ? 1 : 0) - this.kk) * (1 - Math.exp(-rd * 8));
    const vis = this.kk > 0.02 && (input.touch || input.over);
    css(E.sh, 'display', vis ? '' : 'none');
    css(E.c, 'display', vis && foes.chain > 0 ? '' : 'none');
    if (!vis) return;
    const [x, y] = aimAt(),
      st = ship.stun > 0,
      v = st ? 1 - ship.stun / 3 : ship.shield;
    css(E.sh, 'opacity', (this.kk * 0.9).toFixed(2));
    css(E.sh, 'transform', `translate(${(x - 60).toFixed(1)}px,${(y - 60).toFixed(1)}px)`);
    css(E.v, 'strokeDasharray', `${v.toFixed(3)} 2`);
    E.sh.classList.toggle('hot', st || v < 0.34);
    if (foes.chain > 0) {
      css(E.c, 'transform', `translate(${(x + 48).toFixed(1)}px,${(y - 14).toFixed(1)}px)`);
      css(E.c, 'opacity', clamp(foes.ct / 2, 0.25, 1).toFixed(2));
      const t = '×' + foes.mult.toFixed((foes.mult * 10) % 1 > 0.01 ? 2 : 1);
      if (E.c._t !== t) E.c.textContent = E.c._t = t;
    }
  }
})();
