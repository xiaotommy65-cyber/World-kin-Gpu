/* ───────────── 星球網格與效果共用常數（原 GLSL 程式碼已全數遷移至 src/tsl/） ───────────── */
export { HUBS } from '../sim/city';
// 星球材質的震波與光源各留幾格
export const NW = 8,
  NL = 6;
// 地表網格密度（近／遠）、切換半徑與地形最大起伏
export const GRID = [144, 96],
  DENSE = 1.35,
  RELIEF = 0.05;
