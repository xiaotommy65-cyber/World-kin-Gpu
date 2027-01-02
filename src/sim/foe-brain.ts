/* ───────────── 敵機的動作：進場、待命、各種出手與撤退 ─────────────
   一個狀態一支函式，做完用 to() 換到下一個；要加新動作就在 ACTS 加一列，會出手的再登記到 STRIKING。
   座標都是戰場座標（見 foes.ts 開頭）。這裡只決定想往哪飛、什麼時候開火，真正移動與受傷在 foes.ts。 */
import { clamp, rnd, sstep, TAU, type P3 } from './math';
import { rv, Vec3 } from './vec';
import type { Foe } from './foe-types';
import type { Squad } from './foes';

/** 正在對玩家出手的狀態：輪流進攻、警示與鎖定框都看這個 */
export const STRIKING = new Set(['attack', 'aim', 'rush', 'swoop', 'rack']);

/** 暫存：X 是方向，T 是這一幀想去的位置 */
const X = new Vec3(),
  T = new Vec3();

const isMech = (o: Foe) => o.kind === 'mech';
const isSwarm = (o: Foe) => o.kind === 'swarm';
/** 飛彈艇與護盾艦：慢、重、待在後排 */
const isHeavy = (o: Foe) => !!o.D.big && !isMech(o);

/** 把速度往 want 調整，一次最多改變 k */
function steer(o: Foe, want: Vec3, k: number) {
  const m = want.sub(o.v).length();
  if (m > k) want.multiplyScalar(k / m);
  o.v.add(want);
}
/** 往 t 飛：最高速 sp、加速度 ac */
function go(o: Foe, t: P3, sp: number, ac: number, dt: number) {
  const d = X.subVectors(t, o.p),
    l = d.length() || 1;
  d.multiplyScalar((sp * Math.min(1, l / 0.35)) / l);
  steer(o, d, ac * dt);
}
/** 換一個動作，從 0 秒開始 */
export function to(o: Foe, st: string, cd?: number) {
  o.st = st;
  o.t = 0;
  o.chg = 0;
  if (cd !== undefined) o.cd = cd;
}
/** 蜂群的位置：整群繞著共同的中心，各自在外圈打轉 */
function nest(S: Squad, o: Foe, T: Vec3) {
  const f = o.flock!,
    c = f.ph + f.t * 0.62 * f.s,
    a = (o.slot / f.n) * TAU + f.t * 2.1;
  return T.set(
    Math.cos(c) * S.hw * 0.85 + Math.cos(a) * 0.17,
    0.2 + Math.sin(c * 1.7) * S.hh * 0.8 + Math.sin(a) * 0.12,
    -S.dz + Math.sin(c) * 0.4 + Math.sin(a * 0.7) * 0.12,
  );
}
/** 飛彈艇放出一枚追蹤飛彈：先往外彈開，再點火轉向玩家 */
function seek(S: Squad, o: Foe) {
  if (S.list.filter(f => f.D.minor).length >= (S.port.tier ? 8 : 4)) return;
  const s = o.n % 2 ? 1 : -1,
    m = S.add('seeker', o.p.clone().add(new Vec3(s * 0.07, 0.03, 0.06)), 0);
  m.st = 'home';
  m.v.copy(o.v).add(new Vec3(s * 0.85, 0.75, 0.35));
  m.fw.copy(m.v).normalize();
  m.chg = 0.6;
  S.port.sound('missile', { gain: 0.3, rate: 1.5, at: o.w });
}
/** 被咬住的那架開完火不從玩家身邊掠過，改在前方往外拉開再回來：貼身掠過時鏡頭得每秒甩三百多度，跟不上也會暈 */
function peel(S: Squad, o: Foe, dt: number) {
  T.set(o.side * (S.hw + 0.55), 0.5, -1.7);
  go(o, T, 2, 6, dt);
  if (o.t > 0.9) to(o, 'hold', rnd(2.4, 4.6) / S.rate);
}
/** 待命：在前方遊走、被打痛就閃，輪到自己就出手 */
function hold(S: Squad, o: Foe, dt: number) {
  const mech = isMech(o),
    swarm = isSwarm(o),
    heavy = isHeavy(o),
    W = S.hw,
    Z = S.dz,
    t = o.t,
    P = S.port;
  if (mech) {
    T.set(
      Math.sin(t * 0.75 + o.ph) * W * 0.75,
      0.1 + 0.16 * Math.sin(t * 1.1 + o.ph),
      -Z * 0.95 - 0.25 * Math.sin(t * 0.4),
    );
    go(o, T, 1.3, 3.4, dt);
    // 被瞄準太久就側閃
    if ((o.seen > 0.55 || o.stung > 0) && o.dc <= 0) {
      o.dc = 2.6;
      o.v.x += (o.p.x > 0 ? -1 : 1) * 2.5;
      o.v.y += rnd(-0.4, 0.6);
      P.sound('dash', { gain: 0.22, rate: 1.5, at: o.w });
    }
  } else if (swarm) {
    go(o, nest(S, o, T), 2.4, 7, dt);
    if (o.stung > 0.4 && o.dc <= 0) {
      o.dc = 1.2;
      o.v.addScaledVector(rv(1), 1.4);
    }
  } else if (heavy) {
    // 護盾艦靠近同伴的中心；飛彈艇待在側後方
    const F = o.kind === 'aegis' ? S.crew().filter(f => f !== o && f.kind !== 'aegis') : [];
    if (F.length) {
      T.set(0, 0, 0);
      for (const f of F) T.addScaledVector(f.p, 1 / F.length);
      T.x = clamp(T.x, -W * 0.7, W * 0.7);
      T.y = Math.max(0.12, T.y * 0.6 + 0.1);
      T.z = Math.min(T.z - 0.35, -Z * 0.85);
    } else
      T.set(o.side * W * (0.62 + 0.18 * Math.sin(t * 0.5 + o.ph)), 0.2 + 0.12 * Math.sin(t * 0.8 + o.ph), -Z * 1.12);
    go(o, T, 0.95, o.v.lengthSq() > 1.4 ? 9 : 2.2, dt);
  } else {
    const f = o.ph + t * o.sp * 1.15;
    T.set(Math.cos(f) * W * 1.05, 0.14 + Math.sin(f * 1.31 + o.slot) * S.hh, -Z + Math.sin(f) * 0.62);
    go(o, T, 1.75, 4.2, dt);
    if (o.stung > 0.4 && o.dc <= 0) {
      o.dc = 1.7;
      o.v.addScaledVector(rv(1), 1.5);
    }
  }
  if (o.cd > 0 || !S.token()) return;
  S.gap = 1.7 / S.rate;
  o.t = 0;
  o.n = 0;
  o.side = o.p.x >= 0 ? 1 : -1;
  o.st = mech
    ? Math.random() < 0.45
      ? 'rush'
      : 'aim'
    : swarm
      ? 'swoop'
      : o.kind === 'boat'
        ? 'rack'
        : heavy
          ? 'aim'
          : 'attack';
  // 蜂群整群一起衝，一架接一架
  if (swarm) {
    let i = 0;
    for (const f of S.list)
      if (f.flock === o.flock && f !== o && f.st === 'hold' && f.ice <= 0) {
        f.st = 'swoop';
        f.t = -0.13 * ++i;
        f.n = 0;
        f.side = o.side;
      }
  }
  if (o.st !== 'rush') P.sound('warn', { gain: 0.3, at: o.w });
  else P.sound('morph', { gain: 0.3, rate: 1.6, at: o.w });
}

/** 每個狀態每幀做什麼；o.t 是進入這個狀態幾秒 */
const ACTS: Record<string, (S: Squad, o: Foe, dt: number) => void> = {
  enter(S, o, dt) {
    const W = S.hw,
      Z = S.dz,
      t = o.t,
      mech = isMech(o),
      swarm = isSwarm(o),
      heavy = isHeavy(o);
    T.set(
      (o.slot % 2 ? 1 : -1) * Math.ceil(o.slot / 2) * Math.min(0.36, W * 0.55) * (mech ? 1.6 : 1),
      0.3 + o.slot * 0.06 + (mech ? 0.1 : 0),
      -Z - 0.5,
    );
    if (swarm) nest(S, o, T);
    else if (heavy) T.set(o.side * W * 0.6, 0.34, -Z - 0.7);
    // 大型機煞不住，快到定位就先減速
    if (heavy) go(o, T, Math.min(4.6, 0.3 + o.p.distanceTo(T) * 1.5), 11, dt);
    else go(o, T, 4.6, 7, dt);
    if (o.p.distanceTo(T) < 0.45 || t > 4) to(o, 'hold');
  },
  // 駐軍的巡邏隊：排成一列在遠處繞圈，不出手
  patrol(S, o, dt) {
    const W = S.hw,
      Z = S.dz,
      t = o.t,
      heavy = isHeavy(o);
    const f = t * 0.17 - o.slot * 0.42 - (heavy ? 0 : 0.5);
    T.set(Math.cos(f) * W * 0.95, (S.tall ? 0.04 : 0.24) + 0.08 * Math.sin(f * 2), -Z * 0.95 + Math.sin(f) * 0.3);
    go(o, T, 1.3, 3, dt);
  },
  hold,
  // 攔截機：轉頭對準（機首亮起 0.75 秒）→ 俯衝連發三發 → 從玩家身邊掠過 → 繞回前方
  attack(S, o, dt) {
    const W = S.hw,
      t = o.t;
    T.set(o.side * W * 0.45, 0.22, -1.15);
    go(o, T, t < 0.5 ? 0.6 : 1.9, 4, dt);
    o.chg = sstep(0, 0.75, t);
    if (t > 0.8 + o.n * 0.13 && o.n < 3) {
      S.shoot(o);
      if (++o.n === 3) to(o, 'pass');
    }
  },
  pass(S, o, dt) {
    const W = S.hw,
      t = o.t;
    if (o === S.held) {
      peel(S, o, dt);
      return;
    }
    T.set(o.side * (0.34 + W * 0.25), 0.24, 1.1);
    go(o, T, 3.6, 8, dt);
    if (o.p.z > 0.35 || t > 2) to(o, 'loop');
  },
  loop(S, o, dt) {
    const W = S.hw,
      t = o.t;
    T.set(o.side * (W * 1.5 + 0.35), 0.55, -1.4);
    go(o, T, 3.4, 9, dt);
    if (o.p.z < -1 || t > 2.2) to(o, 'hold', rnd(2.4, 4.6) / S.rate);
  },
  // 蜂群：排成一串掠過玩家身邊，每架只開一發小的
  swoop(S, o, dt) {
    const W = S.hw,
      t = o.t;
    if (t < 0) go(o, nest(S, o, T), 2.4, 7, dt);
    else if (t < 0.7) {
      T.set(o.side * W * 0.5 + (o.slot - 2) * 0.05, 0.2 + (o.slot % 3) * 0.07, -1.35);
      go(o, T, 2.6, 9, dt);
      o.chg = sstep(0, 0.6, t);
    } else {
      if (!o.n) {
        o.n = 1;
        S.shoot(o);
      }
      if (o === S.held) {
        to(o, 'pass');
        return;
      }
      T.set(o.side * (0.36 + W * 0.2) + (o.slot - 2) * 0.03, 0.2 + (o.slot % 3) * 0.06, 1.1);
      go(o, T, 3.9, 11, dt);
      if (o.p.z > 0.35 || t > 2.4) to(o, 'loop');
    }
  },
  // 飛彈艇：打開艙門 1.1 秒，放出兩枚追蹤飛彈
  rack(S, o, dt) {
    const W = S.hw,
      Z = S.dz,
      t = o.t;
    T.set(o.side * W * 0.6, 0.24, -Z * 1.05);
    go(o, T, 0.5, 2.4, dt);
    o.chg = sstep(0, 1, t);
    if (t > 1.1 + o.n * 0.3 && o.n < 2) {
      seek(S, o);
      o.n++;
      o.v.z -= 0.25;
    }
    if (t > 2) to(o, 'hold', rnd(4.5, 7) / S.rate);
  },
  // 飛彈：先滑行 0.35 秒再追。轉彎有極限，側閃或急轉就會甩開
  home(S, o, dt) {
    const t = o.t,
      P = S.port;
    if (t > 0.35) {
      const d = X.subVectors(S.ship, o.p),
        l = d.length() || 1;
      steer(o, d.multiplyScalar(1.5 / l), 2.9 * dt);
      if (l < 0.15) {
        if (S.strike(0.14, o.p)) {
          P.pop(o.w, 0.6);
          o.hp = 0;
        } else o.st = 'lost';
      }
    }
    o.p.addScaledVector(S.ev, dt * 0.45);
    if (t > 6.5) {
      o.hp = 0;
      P.pop(o.w, 0.35);
    }
  },
  lost(_, o) {
    o.chg = 0;
    if (o.p.z > 1.2 || o.t > 7) o.hp = 0;
  },
  // 機甲：舉砲瞄準 1 秒，連開兩發重彈；護盾艦只開一發
  aim(S, o, dt) {
    const W = S.hw,
      Z = S.dz,
      t = o.t,
      mech = isMech(o);
    T.set(o.side * W * 0.5, 0.12, -Z * 0.9);
    go(o, T, 0.5, 3, dt);
    o.chg = sstep(0, 0.9, t);
    if (t > 1 + o.n * 0.32 && o.n < (mech ? 2 : 1)) {
      S.shoot(o, true);
      o.n++;
      o.v.z -= 0.5;
    }
    if (t > 1.75) to(o, 'hold', (rnd(2.6, 4.4) * (mech ? 1 : 1.8)) / S.rate);
  },
  // 機甲：往後一沉、亮刃，再衝上來砍。這一刀被閃掉就會露出破綻
  rush(S, o, dt) {
    const Z = S.dz,
      t = o.t,
      P = S.port;
    if (t < 0.75) {
      o.mark = undefined;
      T.copy(o.p).z = -Z - 0.6;
      go(o, T, 1, 4, dt);
      o.chg = sstep(0, 0.7, t);
    } else {
      // 被咬住的那架衝向出手當下機體所在的地方，不能一路追：鏡頭盯著它、機體跟著鏡頭移開、它再追，畫面會轉個不停
      const goal = o === S.held ? (o.mark ||= S.ship.clone()) : S.ship;
      go(o, goal, 5, 17, dt);
      if (o.p.distanceTo(goal) < 0.3) {
        if (P.pilot.inv > 0 || P.blade) {
          o.stag = 1.7;
          P.sound('blade', { gain: 0.4, rate: 1.3, at: o.w });
          P.emit('foe.whiff', { foe: o });
        } else {
          S.strike(0.3, o.p);
          P.sound('blade', { gain: 0.8, rate: 0.8, at: o.w });
        }
        to(o, 'back');
        o.v.set(o.side * 1.2, 0.7, -2.2);
      } else if (t > 2.3 || o.p.z > 0.1) to(o, 'back');
    }
  },
  back(S, o, dt) {
    const W = S.hw,
      Z = S.dz,
      t = o.t;
    if (o.stag <= 0) {
      T.set(o.side * W * 0.7, 0.2, -Z);
      go(o, T, 1.7, 5, dt);
    } else o.v.multiplyScalar(Math.exp(-dt * 2.2));
    if (t > 1.2 && o.stag <= 0) to(o, 'hold', rnd(2.4, 4));
  },
  gone(_, o, dt) {
    const t = o.t;
    T.set(o.side * 6, 3.5, -9);
    go(o, T, 6, 6, dt);
    if (t > 2.2) o.hp = 0;
  },
};
/** 照現在的狀態做一幀 */
export const act = (S: Squad, o: Foe, dt: number) => ACTS[o.st]?.(S, o, dt);
