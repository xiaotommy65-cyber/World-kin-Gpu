/* ───────────── 副駕代瞄 ─────────────
   「瞄主砲」「打城市」：找到那個東西、把鏡頭轉過去，說了「打」的就在對準後開火。
   敵機、旗艦零件、衛星用現成的軟鎖定（latch）；城市、地面、隕石沒有鎖定，飛行時交給 latch.at，環繞時推著鏡頭繞過去。
   能瞄什麼與說法在 src/data/assist.ts 的 AIMS。玩家一推搖桿或拖曳就讓開。 */
import { V3, clamp } from './core';
import { assist } from './assist';
import { foes } from './foes';
import { fort } from './fort';
import { toLocal, toWorld } from './fx';
import { latch } from './latch';
import { camera, orbit } from './render';
import { scars } from './planet';
import { game } from './state';
import { hand, stick } from './touch';
import { rig } from './rig';
import { univ } from './universe';

/** 敵機、砲台、衛星；地上的城市也放在同一個名單 */
type Mark = (typeof foes.list)[number];

const GONE = 8; // 秒。這麼久還對不準就不等了
/** 城市：人多、又在眼前的優先。flying 時只找地平線以內的 */
const city = (flying: boolean): V3 | null => {
  const eye = toLocal(camera.position),
    lim = flying ? 1 / Math.max(1.0001, camera.position.length()) : -2;
  let best: V3 | null = null,
    top = 0;
  for (let i = 0; i < 2400; i++) {
    const y = 1 - (2 * i + 1) / 2400,
      r = Math.sqrt(1 - y * y),
      a = i * 2.399963,
      n = new V3(Math.cos(a) * r, y, Math.sin(a) * r),
      c = n.dot(eye);
    if (c < lim || Math.abs(y) > 0.9) continue;
    const k = scars.folk(n) * (1.4 + c);
    if (k > top) {
      top = k;
      best = n;
    }
  }
  return best;
};
const part = (...L: string[]) => {
  for (const k of L) {
    const o = foes.list.find(o => o.D.part && o.kind === k && latch.alive(o));
    if (o) return o;
  }
  return null;
};
const close = () => !!univ.focus && (rig.mode === 'orbit' || camera.position.length() < 14);

export const copilot = {
  /** 環繞時要繞到正上方的地點（星球上的方向） */
  spot: null as V3 | null,
  go: false,
  /** 對準之後打到停：敵人打到沒了為止，地面打一輪 */
  many: false,
  on: false,
  t: 0,
  /** 環繞時慢慢繞 */
  tour: false,
  pull: 0,
  /** 回傳要說的那一句 */
  aim(id: string, go: boolean): string {
    this.free();
    let say = '';
    const lock = (o: Mark) => {
      latch.on(o);
      this.many = true;
    };
    if (['core', 'gen', 'tur', 'eng', 'flag'].includes(id)) {
      if (!fort.s || fort.s.die) return 'noflag';
      const o =
        id === 'flag' ? part('gen', 'turA', 'turB', 'eng', 'core') : id === 'tur' ? part('turA', 'turB') : part(id);
      if (!o) return 'nopart';
      if (o.kind === 'core' && fort.s.part.gen) say = 'shielded';
      lock(o);
    } else if (id === 'foe') {
      const o = latch.best();
      if (!o || o.D.moon) return 'nofoe';
      lock(o);
    } else if (id === 'moon') {
      const o = foes.list.find(o => o.D.moon && latch.alive(o));
      if (!o) return 'nomoon';
      lock(o);
    } else if (id === 'rock') {
      const at = (f: { c?: Mark['c'] }) => new V3().copy(f.c!).sub(camera.position),
        o = foes.rocks.filter(f => f.R! > 0.05 && f.hp > 0).sort((a, b) => at(a).length() - at(b).length())[0];
      if (!o || rig.mode !== 'flight') return 'norock';
      latch.free();
      this.many = true;
      latch.at = () => (foes.rocks.includes(o) ? at(o).normalize() : null);
    } else {
      if (!close() || game.mode !== 'play') return id === 'city' ? 'nocity' : 'noland';
      const fly = rig.mode === 'flight',
        n = id === 'city' ? city(fly) : toLocal(camera.position);
      if (!n) return 'nocity';
      latch.free();
      if (fly) latch.at = () => (close() ? toWorld(n).sub(camera.position).normalize() : null);
      else this.spot = n;
    }
    this.go = go;
    this.on = true;
    this.t = 0;
    return say || (go ? 'aimgo' : 'aimed');
  },
  free() {
    this.spot = null;
    latch.at = null;
    this.on = this.go = this.many = this.tour = false;
    this.pull = 0;
  },
  /** 低空：先壓低機頭，貼著地平線飛；轉向、暫停都照平常 */
  skim(up: boolean) {
    if (!close()) return 'noland';
    this.free();
    latch.free();
    if (rig.mode === 'orbit') univ.undock();
    const want = up ? 1.2 : 0.14;
    latch.at = () => {
      const u = camera.position.clone().normalize(),
        f = new V3(0, 0, -1).applyQuaternion(camera.quaternion),
        h = camera.position.length() - 1;
      if (!univ.focus || (up && h > want)) return null;
      f.addScaledVector(u, -f.dot(u));
      if (f.lengthSq() < 1e-3) f.set(0, 1, 0).applyQuaternion(camera.quaternion).addScaledVector(u, -f.dot(u));
      return f
        .normalize()
        .addScaledVector(u, clamp((want - h) * 5, -1.1, 0.9))
        .normalize();
    };
    return up ? 'high' : 'skim';
  },
  /** 環繞時拉近、拉遠 */
  zoom(k: number) {
    if (rig.mode !== 'orbit') return 'cant';
    const l = camera.position.length(),
      to = clamp(l * k, orbit.minDistance, orbit.maxDistance);
    if (Math.abs(to / l - 1) < 0.02) return 'end';
    this.pull = Math.log(to / l);
    return 'zoom';
  },
  /** 每幀一次。回傳要推哪個方向（環繞時），null 是不管 */
  step(rd: number): { x: number; y: number } | null {
    if (this.pull && rig.mode === 'orbit') {
      const d = this.pull * (1 - Math.exp(-rd * 5));
      camera.position.multiplyScalar(Math.exp(d));
      if (Math.abs((this.pull -= d)) < 0.002) this.pull = 0;
    }
    const mine = stick.id !== null || hand.mode === 'look';
    if (this.tour) {
      if (mine || rig.mode !== 'orbit') this.tour = false;
      else return { x: 0.32, y: 0 };
    }
    if (!this.on) return null;
    if (mine || !['orbit', 'flight'].includes(rig.mode) || (game.mode !== 'play' && rig.mode !== 'flight')) {
      this.free();
      return null;
    }
    this.t += rd;
    let off = 9,
      out = null;
    if (this.spot) {
      if (rig.mode !== 'orbit') {
        this.free();
        return null;
      }
      const c = camera.position.clone().normalize(),
        n = toWorld(this.spot),
        t = n.clone().addScaledVector(c, -n.dot(c)),
        l = t.length(),
        R = new V3(1, 0, 0).applyQuaternion(camera.quaternion),
        U = new V3(0, 1, 0).applyQuaternion(camera.quaternion);
      off = c.angleTo(n);
      const k = clamp(off * 3.2, 0, 1) / (l || 1);
      out = l < 1e-4 ? { x: off > 1 ? 1 : 0, y: 0 } : { x: t.dot(R) * k, y: -t.dot(U) * k };
    } else {
      const a = latch.aim();
      if (!a && !latch.o) {
        // 目標沒了
        if (this.many && assist.fire.why) assist.loose();
        this.free();
        return null;
      }
      if (a) off = a.from.clone().applyQuaternion(camera.quaternion).angleTo(a.dir);
    }
    if (this.go && (off < 0.05 || this.t > GONE)) {
      this.go = false;
      if (assist.can()) assist.grip(this.many ? 'voice' : 'once');
      this.t = 0;
    } else if (!this.go && !this.many && this.spot && !assist.fire.why && (off < 0.02 || this.t > 2.5)) this.free();
    return out;
  },
};
