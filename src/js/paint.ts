/* ───────────── 現在穿哪一套塗裝 ─────────────
   機體、座艙裡的手臂、長槍與換上的外部模型共用這一份輸入（src/tsl/craft/ship.ts 直接讀），所以換一次，全部一起換。
   原廠時 uPaint 是 0，著色器走原本那條路，畫面和沒有塗裝功能時一模一樣。 */
import * as THREE from './three';
import { PAINTS, type Paint } from '../data/paints';

const four = () => [0, 1, 2, 3].map(() => new THREE.Vector4());
export const paintU = {
  uPaint: { value: 0 },
  uCoatC: { value: four() },
  uCoatP: { value: four() },
  uCoatE: { value: new THREE.Vector3() },
};
/** 把一套塗裝寫進一組輸入。改裝所有新舊兩組，也用這個 */
export function fill(p: Paint, C: THREE.Vector4[], P: THREE.Vector4[], E?: THREE.Vector3) {
  p.coats.forEach((k, i) => {
    C[i].set(...k.c, 1);
    P[i].set(k.rough, k.metal, k.clear, k.fx || 0);
  });
  E?.set(...p.em);
}
export const paint = {
  id: 'std',
  u: paintU,
  /** 不認得的代號（例如更新版本才有的）一律當原廠 */
  of: (id?: string) => PAINTS.find(p => p.id === id) || PAINTS[0],
  wear(id?: string) {
    const p = this.of(id);
    this.id = p.id;
    paintU.uPaint.value = p.id === 'std' ? 0 : 1;
    fill(p, paintU.uCoatC.value, paintU.uCoatP.value, paintU.uCoatE.value);
  },
};
