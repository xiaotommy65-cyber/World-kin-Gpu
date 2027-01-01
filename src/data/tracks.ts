/* 錄好的配樂。檔案放在專案根目錄的 music/，邊播邊下載，不會整首放進記憶體。
   那個場面沒有曲子、檔案抓不到或沒網路時，就照舊由程式即時作曲。 */
export type Mood = 'calm' | 'deep' | 'travel' | 'press' | 'battle' | 'boss' | 'dead';
export interface Track {
  id: string;
  /** music/ 底下的檔名，不含副檔名；.ogg、.m4a、.mp3 有哪種就用瀏覽器讀得了的那種 */
  file: string;
  /** 在哪些場面播。同一個場面有好幾首時，每個恆星系固定挑一首 */
  moods: Mood[];
  /** 音量倍率，預設 1 */
  gain?: number;
  /** 只在這幾個恆星系播 */
  stars?: string[];
  /** 場面要先安靜幾秒才開始播，免得每轟一下就斷斷續續。預設馬上播 */
  settle?: number;
  /** 播完一遍後休息幾秒，這段時間交還給即時作曲。沒寫就一直重複 */
  rest?: number;
}
export const TRACKS: Track[] = [
  // 鋼琴獨奏，3 分鐘，中段會揚起來。Google Lyria 生成，不是 CC0，出處見 sfx/CREDITS.md
  { id: 'drifting', file: 'drifting', moods: ['calm', 'deep', 'dead'], gain: 0.5, settle: 4, rest: 150 },
];
