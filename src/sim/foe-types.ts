/* 敵機、敵彈的資料長相，以及戰鬥要向外面問什麼、通知誰（FoePort）。規則在 foes.ts，動作在 foe-brain.ts。 */
import type { Emit } from './bus';
import type { FoeKind } from '../data/foes';
import type { P3 } from './math';
import type { Rock } from './mark';
import type { Pilot } from './pilot';
import type { P4, Vec3 } from './vec';

interface Flock {
  id: number;
  n: number;
  ph: number;
  s: number;
  t: number;
}
export interface Foe {
  id: number;
  /** 造型與動作是哪一種；艦船本身的 id 在 D.id */
  kind: string;
  D: FoeKind;
  /** 哪個陣營的 */
  army?: string;
  hp: number;
  max: number;
  /** 戰場座標：位置、速度；w 是同一個位置的渲染座標 */
  p: Vec3;
  v: Vec3;
  w: Vec3;
  fw: Vec3;
  /** 正在做什麼，以及做了幾秒 */
  st: string;
  t: number;
  /** 幾秒後才能再出手、閃避 */
  cd: number;
  dc: number;
  ph: number;
  sp: number;
  slot: number;
  side: number;
  n: number;
  /** 受擊閃光、蓄力、冰凍、失衡、被鎖定多久、剛被打痛 */
  hit: number;
  chg: number;
  ice: number;
  stag: number;
  seen: number;
  stung: number;
  /** 姿勢：側傾、舉砲、揮刀、收腿 */
  ld: number;
  arm: number;
  sw: number;
  lg: number;
  flock?: Flock;
  /** 被軟鎖定時，衝鋒要砍的位置（戰場座標） */
  mark?: Vec3;
  /** 旗艦零件：部位編號、在船身上的位置、最近一秒吃到的傷害 */
  j?: number;
  at?: Vec3;
  sat?: number;
  /** 衛星：球心與半徑 */
  c?: P3;
  R?: number;
  /** 螢幕位置，由畫面那邊每幀填入 */
  sx: number;
  sy: number;
  sr: number;
  vis: boolean;
  back?: boolean;
  hide?: boolean;
  tr?: unknown;
  moon?: unknown;
  /** 被重力抓鉤抓著（st 是 tow）：位置由抓鉤決定（戰場座標） */
  tow?: Vec3;
  /** 太空石頭（sim/mark.ts） */
  rock?: Rock;
  /** 外殼被捏扁幾成（0–1） */
  dent?: number;
}
export interface Bolt {
  p: Vec3;
  v: Vec3;
  t: number;
  big: boolean;
  s: number;
  d: number;
  miss?: boolean;
}
/** 每幀的狀況：玩家在哪、鏡頭怎麼動 */
export interface View {
  /** 眼前的星球；沒有就是 null */
  focus: object | null;
  warp: boolean;
  flight: boolean;
  /** 現在能不能派兵 */
  ok: boolean;
  cam: P3;
  look: P4;
  ship: P3;
  /** 艦身的縮放 */
  a: number;
  /** 貼地飛行時的左右轉、上下、平移，以及前衝的程度 */
  yaw: number;
  pit: number;
  strafe: number;
  dive: number;
  /** 軟鎖定中：戰場不再跟著視線轉，改由滑步帶著繞（弧度／秒）；沒鎖定是 null */
  sweep?: number | null;
  /** 被軟鎖定咬住的那一個 */
  held?: Foe | null;
  /** 視角一半的正切與畫面長寬比 */
  tan: number;
  aspect: number;
  tall: boolean;
}
export interface SoundOpt {
  gain?: number;
  rate?: number;
  pan?: number;
  /** 聲音在哪裡（渲染座標）；有它就不用 pan */
  at?: P3;
  offset?: number;
  prio?: boolean;
}
/** 戰鬥需要知道的外界狀況，以及發生事情時通知誰 */
export interface FoePort {
  readonly tune: { damage: number; foe: number };
  readonly pilot: Pilot;
  /** 畫質：0 省電、1 標準、2 精緻，決定同時最多幾架 */
  readonly tier: number;
  readonly playing: boolean;
  readonly integrity: number;
  /** 累計擊落數；0 表示第一次遇敵 */
  readonly downs: number;
  /** 正在用光刃、正在和敵人交鋒 */
  readonly blade: boolean;
  readonly duel: boolean;
  /** 黑洞與反物質的位置（渲染座標） */
  readonly wells: { p: P3 }[];
  sound(name: string, o?: SoundOpt): void;
  emit: Emit;
  sparks(w: P3, n: number, c?: number[]): void;
  pop(w: P3, s: number): void;
  /** 被擊落；v 是渲染座標的速度 */
  died(o: Foe, v: Vec3): void;
  /** 玩家被打中（l 是來源方向）、護盾耗盡、恢復 */
  struck(l: Vec3, s: number): void;
  stunned(): void;
  recovered(): void;
  /** 每架敵機移動之後，用來留下尾焰與煙 */
  moved(o: Foe, dt: number): void;
  moonHit(o: Foe, d: number): void;
  moonBroke(o: Foe): void;
  /** 太空石頭被打碎 */
  rockBroke(o: Foe): void;
}
