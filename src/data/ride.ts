/* 星艦的駕駛感。只管星艦形態，機甲完全不受影響。要加一種就加一筆，欄位是倍率，1 就是原本的樣子。
   現在用哪一種由 src/js/ride.ts 決定。 */
export interface Ride {
  name: string;
  /** 畫面上放大幾倍：橫向（含電腦）、直向 */
  size: number;
  tall: number;
  /** 速度把視野撐開時，鏡頭往前追幾成：0 是越快機體縮得越小，1 是大小完全不變、只有背景往後衝 */
  hold: number;
  /** 轉彎時機身傾多少、機身往外甩多少、整個畫面跟著歪多少 */
  lean: number;
  swing: number;
  tilt: number;
  /** 轉向慣性：大的機頭起步慢、停得也慢 */
  heavy: number;
  /** 加速往前竄、煞車往後靠、衝刺時視野撐開的力道 */
  kick: number;
  /** 引擎聲多大（0 沒有）、音高 */
  roar: number;
  pitch: number;
}
export const RIDES: Ride[] = [
  { name: '現在', size: 1, tall: 1, hold: 0, lean: 1, swing: 1, tilt: 1, heavy: 1, kick: 1, roar: 0, pitch: 1 },
  {
    name: '大一點',
    size: 1.3,
    tall: 1.2,
    hold: 0.7,
    lean: 1.15,
    swing: 1.3,
    tilt: 1.3,
    heavy: 1,
    kick: 1.5,
    roar: 0.7,
    pitch: 1.2,
  },
  {
    name: '重型艦',
    size: 1.65,
    tall: 1.4,
    hold: 0.9,
    lean: 1.3,
    swing: 1.6,
    tilt: 1.7,
    heavy: 1.3,
    kick: 2.2,
    roar: 1,
    pitch: 1,
  },
  {
    name: '巨艦',
    size: 2.1,
    tall: 1.65,
    hold: 1,
    lean: 1.1,
    swing: 2,
    tilt: 1.5,
    heavy: 2.4,
    kick: 2.6,
    roar: 1.25,
    pitch: 0.72,
  },
];
