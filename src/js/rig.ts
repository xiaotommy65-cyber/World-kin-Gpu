/* ───────────── 飛行狀態 ─────────────
   飛船現在在哪、往哪飛、正在做什麼（繞行、飛行、躍遷）。規則在 universe.ts 與 flight.ts，這裡只放狀態，加上銀河與遊戲座標的換算。這支不依賴其他遊戲模組，載入時就能用。 */
import * as THREE from './three';
import * as Sim from '../sim/index';
import { V3 } from './core';

export const LIGHT = 47.06,
  FOV = 38;
const GN = new V3(0.35, 0.86, -0.36).normalize(),
  GA = new V3().crossVectors(GN, new V3(0, 0, 1)).normalize(),
  GB = new V3().crossVectors(GA, GN);
export const G2W = new THREE.Matrix3().set(GA.x, GN.x, GB.x, GA.y, GN.y, GB.y, GA.z, GN.z, GB.z),
  W2G = G2W.clone().transpose();

interface RigShape {
  mode: string;
  pos: V3;
  vel: V3;
  thr: number;
  hold: number;
  yaw: number;
  pit: number;
  roll: number;
  w: any;
  t: number;
  wf: number;
  speed: number;
  q0: Quat;
  q1: Quat;
  m: M4;
  dash?: any;
  cy?: any;
  nf?: any;
  ns?: any;
  os?: any;
  wx?: any;
  wy?: any;
  wr?: any;
  in?: InstanceType<typeof Sim.Docking> & { nice: boolean }; // 正在入軌
  /** 第一次抵達時的日出；held：開始那一刻就按著的鍵不算跳過 */
  dawn?: Sim.Dawn | null;
  held?: boolean;
}
export const rig: RigShape = {
  mode: 'orbit',
  pos: new V3(),
  vel: new V3(),
  thr: 0,
  hold: 0,
  yaw: 0,
  pit: 0,
  roll: 0,
  w: null,
  t: 0,
  wf: 0,
  speed: 0,
  q0: new THREE.Quaternion(),
  q1: new THREE.Quaternion(),
  m: new THREE.Matrix4(),
};
