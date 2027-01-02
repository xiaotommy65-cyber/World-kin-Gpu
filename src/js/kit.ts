/* ───────────── 艙壁材質：用 Canvas 2D 畫出火控艙的金屬件（不用圖片） ─────────────
   做法：每個面依法線算出受光後的顏色（左上主燈＋舷窗透進來的星球光），再疊上漆面顆粒、掉漆與刮痕。
   材質與燈光 kit/metal、板件 kit/plate、小零件 kit/bits，拼成整面牆 kit/wall 與選單的金屬件 kit/keys。
   kit.wall 回傳 {gaugeR,gaugeW,outerR}：遊戲在這圈溝槽裡畫完整度。所有尺寸都是 CSS px。 */
import { blade, button, fader, lamp, rail, slot } from './kit/keys';
import { wall } from './kit/wall';

export const kit = { wall, button, slot, fader, rail, lamp, blade };
