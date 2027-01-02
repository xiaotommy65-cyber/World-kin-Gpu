/* ───────────── 恆星系 ─────────────
   某顆恆星有哪些行星、現在在哪裡。同一個編號永遠拿到同一個物件。 */
import * as Sim from '../sim/index';
import { V3 } from './core';
import { store } from './store';

// 恆星清單每次重算都會產生新物件；凡是要記住或互相比對的恆星都先過這裡，同一編號永遠是同一個物件
// 這裡只記得、不佔住：沒有人在用的恆星會被瀏覽器收走，飛再遠記憶體也不會一直長
export const known = {
  m: new Map<string, WeakRef<any>>(),
  max: 512, // 超過就清一次已經被收走的
  sweep() {
    for (const [k, r] of this.m) if (!r.deref()) this.m.delete(k);
    this.max = Math.max(512, this.m.size * 2);
  },
};
export const oneStar = (s: any) => {
  const k = known.m.get(s.id)?.deref();
  if (k) return k;
  known.m.set(s.id, new WeakRef(s));
  if (known.m.size > known.max) known.sweep();
  return s;
};
/* 行星系：最近用過的 64 個一定留著；更舊的，有動過手腳的（打傷、打掉衛星）也留著，其餘放掉，之後照種子重算會一模一樣 */
const touched = (t: any) =>
  t.integrity < 100 || t.dead || t.moon || t.snap || t.run || t.bores?.length || t.frost?.length;
export const systems = {
  y: new WeakMap<any, any>(),
  recent: new Set<any>(), // 由舊到新
  kept: new Set<any>(),
  last: null as any,
  get(s: any) {
    const y = this.y.get(s);
    if (y && s !== this.last) this.use(s);
    return y;
  },
  /** 只看一眼，不算用過；沒生成過就是空的 */
  peek(s: any): any {
    return this.y.get(known.m.get(s.id)?.deref() || s);
  },
  set(s: any, y: any) {
    this.y.set(s, y);
    this.use(s);
  },
  use(s: any) {
    this.last = s;
    this.recent.delete(s);
    this.recent.add(s);
    if (this.recent.size <= 64) return;
    const [o] = this.recent;
    this.recent.delete(o);
    if (this.y.get(o).some((p: any) => touched(p.st))) this.kept.add(o);
    else this.kept.delete(o);
  },
};
export function systemOf(s: any) {
  s = oneStar(s);
  let y = systems.get(s);
  if (y) return y;
  const was = (i: number) => store.rec(s.id + '/' + i);
  y = Sim.planetsOf(s, was);
  y.push(...Sim.wardsOf(s, y, was));
  y.forEach((p: any, i: string) => {
    p.pos = new V3();
    p.prev = new V3();
    store.apply(p, s.id + '/' + i);
  });
  systems.set(s, y);
  return y;
}
export const kepler = (p: any, t: number): V3 => {
  if (p.host) kepler(p.host, t); // 伴星要用到巨行星的位置（還沒進到那個恆星系時也是）
  return p.pos.copy(Sim.placeAt(p, t));
};
export const comp = (d: number) => (d < 100 ? d : 200 - 1e4 / d); // 距離壓縮：單調遞增、上限 200，遮擋順序不變
