/* ───────────── 飛行要去哪 ─────────────
   準心對著誰、目的地在哪個方向、還要幾秒。只回答問題，不改變飛行；要飛過去是 flight 的事。 */
import * as Sim from '../sim/index';
import { LY, info } from '../sim/index';
import { TUNE, V3 } from './core';
import { camera } from './render';
import { G2W, W2G, rig } from './rig';
import { stars } from './stars';
import { univ } from './universe';
import { belt } from './belt';
import { comet } from './comet';
import { course } from './course';
import { input, ray } from './input';
import { flight } from './flight';

export const heading = {
  // 推進要去哪：準心（滑鼠時是游標）附近最近的一顆；附近沒有就去標示中的目的地。貼地時一定要自己指向天空，才不會掃射到一半被帶走
  seek(f: V3, h: number, wide = 0.3, strict = false): any {
    const n = univ.near,
      skip = n && n.d < 4 * n.p.R ? n.p : null,
      cur = !input.touch && input.over ? ray(input.x, input.y).d.clone() : f,
      T = course.goal(),
      // 按「飛往」時不自作主張帶去殘骸；自己選的、或自己對準按住衝刺的不管
      wreck = (t: any) => wide > 0.3 && t !== T && t.pos && course.gone(t),
      ok = (t: any) => t && t !== skip && t !== univ.focus && t.id !== univ.star.id && !wreck(t);
    if (h < 0.35 && cur.dot(flight.up) < 0.12) return null;
    let best = null,
      b = wide;
    for (const t of new Set([
      ...univ.planets,
      ...univ.nearStars.slice(0, 5).map(x => x.s),
      ...(belt.spot ? [belt.spot] : []),
      ...(comet.spot ? [comet.spot] : []),
      ...(T ? [T] : []),
    ])) {
      if (!ok(t)) continue;
      const v = this.way(t),
        a =
          Math.min(v.angleTo(cur), v.angleTo(f) + 0.06) -
          (t === T ? 0.08 : 0) +
          (wide > 0.3 && !t.pos && !t.belt ? 0.55 : 0); // 放寬範圍找時以行星優先，恆星要幾乎對準才算
      if (a < b) {
        b = a;
        best = t;
      }
    }
    // 準心沒有貼著哪顆行星，就看壓著天上的哪顆星、哪片星雲：看得到的都飛得過去
    if (!best || this.way(best).angleTo(cur) > 0.16) {
      const s = this.gaze(cur);
      if (ok(s)) return s;
    }
    return best || (!strict && h > 0.35 && ok(T) ? T : null); // strict：沒看著就不算，不拿目的地頂替
  },
  // 這個方向的天上是哪片星雲、哪顆恆星。被眼前的星球擋住就沒有
  gaze(f: V3): any {
    const n = univ.near;
    if (n) {
      const l = n.p.pos.clone().sub(rig.pos),
        k = l.dot(f);
      if (k > 0 && l.lengthSq() - k * k < n.p.R * n.p.R) return null;
    }
    const old = flight.eye; // 已經框著的那顆多黏一點，手晃一下不會換來換去
    if (old && !old.pos && !old.belt && old.id !== univ.star.id && this.way(old).angleTo(f) < 0.07) return old;
    for (const { n, d } of univ.clouds.slice(0, 3))
      if (d > n.R && this.way(n.heart).angleTo(f) < Math.min(0.12, (n.R / d) * 0.35)) return n.heart;
    return stars.along(univ.gal, f.clone().applyMatrix3(W2G), 0.045);
  },
  // 正在直飛別的恆星系，而且還很遠
  away(): boolean {
    const t = flight.goal;
    return !!t && !t.belt && (t.pos ? t.star : t).id !== univ.star.id && univ.distTo(t) > 3 * LY;
  },
  // 按下的那一刻已經對準標示中的目的地：記住它，貼得再低也直接拉起來飛過去（不然機頭會被貼地輔助壓下去，永遠認不出目標）
  lead(): any {
    const T = course.goal(),
      n = univ.near,
      c =
        !input.touch && input.over
          ? ray(input.x, input.y).d.clone()
          : new V3(0, 0, -1).applyQuaternion(camera.quaternion);
    if (!T || (n && n.p === T && n.d < 4 * n.p.R) || T === univ.focus || T.id === univ.star.id) return null;
    const v = this.way(T);
    return v.angleTo(c) < 0.2 && !(n && n.d < n.p.R && v.dot(flight.up) < -0.3) ? T : null;
  },
  // 從這裡到某顆行星或恆星的方向
  way(t: any): V3 {
    if (t.pos && t.star === univ.star) return t.pos.clone().sub(rig.pos).normalize();
    const s = t.pos ? t.star : t;
    return new V3(s.x - univ.gal.x, s.y - univ.gal.y, s.z - univ.gal.z).applyMatrix3(G2W).normalize();
  },
  // 還要幾秒：前半程由起點天體的距離、後半程由終點的距離決定，都是對數
  eta(to?: any): number {
    const t = to || flight.goal,
      n = univ.near;
    if (!t || !n) return 0;
    const D = univ.distTo(t),
      R = (t.pos ? t.R : info(t).R) * 1.6,
      K = Sim.PUSH * TUNE.fly;
    return Math.max(
      0,
      (n.p === t
        ? Math.log(D / R)
        : Math.log(Math.max(1, D / 2 / Math.max(n.d, 0.3 * n.p.R))) + Math.log(Math.max(1, D / 2 / R))) /
        K +
        0.9,
    );
  },
};
