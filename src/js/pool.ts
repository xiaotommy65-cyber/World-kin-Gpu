/* ───────────── 重複使用的模型 ───────────── */
export class Pool<T extends { visible: boolean } = any> {
  /** 正在畫面上的，全部加起來；重播要先把它們收起來 */
  static out = new Set<{ visible: boolean }>();
  declare make: () => T;
  declare idle: T[];
  constructor(make: () => T) {
    this.make = make;
    this.idle = [];
  }
  get() {
    const o = this.idle.pop() || this.make();
    o.visible = true;
    Pool.out.add(o);
    return o;
  }
  put(o: T) {
    o.visible = false;
    Pool.out.delete(o);
    this.idle.push(o);
  }
}
