/* 不碰螢幕的選項：預設值在 src/data/assist.ts，存檔只記改過的。on('dwell')、val('wait') 讀，put() 改 */
import { FEATURES, type Lang } from '../data/assist';
import { store } from './store';
const DEF = new Map(FEATURES.map(f => [f.id, f.on]));
export const val = (id: string): number => store.s.aid[id] ?? DEF.get(id) ?? 0,
  on = (id: string) => val(id) > 0,
  put = (id: string, v: number) => {
    if (v === (DEF.get(id) ?? 0)) delete store.s.aid[id];
    else store.s.aid[id] = v;
    store.mark = '';
  },
  /** 聽哪種話、回哪種話 */
  lang = (id: 'say' | 'hear'): Lang => (on(id) ? 'en' : 'zh');
