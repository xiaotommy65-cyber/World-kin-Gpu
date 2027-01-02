/* ───────────── 聯邦旗艦：分裂龍骨的要塞艦 ─────────────
   寬而扁的上層甲板與窄而深的刀形龍骨上下分開，中間夾著一門貫穿全艦的主砲，用肋骨狀的框架吊住。
   左右不對稱：左舷（-X）是砲塔乙的懸臂平台，右舷（+X）是陀螺儀形狀的護盾產生器。
   成品和攔截機一樣艦首朝 -Z、引擎朝 +Z，全長約 2.3；FLAG 全部是成品座標。作用域裡只需要 THREE 與 PI。
   造型的數字用「艦首朝 +Z」的設計座標寫，比較好讀；put 與 T 放進網格時整艘繞 Y 軸轉 180°（x、z 同時變號，三角形繞向不變）。
   材質：0 塗裝甲板 1 裸金屬／機械 2 引擎火 3 燈與砲口 4 識別帶（全艦只有幾條）
   部位：0 前半艦體 1 後半艦體 2 砲塔甲 3 砲塔乙 4 護盾產生器 5 引擎組 6 主砲核心 */
import { yard } from './flagship/yard';
import { front, rear } from './flagship/hull';
import { engines, guns, shield } from './flagship/gear';
import { core } from './flagship/core';

export const flagship = (add: any, L: any, on: (part: number) => void) => {
  const Y = yard(add, L);
  // 順序不能換：斷口與排氣管共用一串固定的亂數
  for (const part of [front, rear, guns, shield, engines, core]) part(Y, on);
};
