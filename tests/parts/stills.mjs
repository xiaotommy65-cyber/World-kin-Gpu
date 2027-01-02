// 固定鏡位的畫面比對，做法與更新樣張在 stills.mjs
import { ok } from '../kit.mjs';
import { stills } from '../stills.mjs';

export default async function stills() {
  await stills(ok, 'stills');
}
