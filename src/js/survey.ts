/* ───────────── 準備星球 ─────────────
   還沒到之前，分很多幀把地表、沖刷、人口、傷痕準備好，每幀只做一步，躍遷途中才不會卡。由 universe.ts 併進 univ。 */
import * as Sim from '../sim/index';
import { GFX, Q, TOUCH, typeOf } from './core';
import { bake } from './render';
import { U, land, scars } from './planet';
import { wear } from './wear';
import { store, unpackScar } from './store';
import { city } from './city';
import { moon } from './moon';
import { hud } from './hud';
import { gpu } from './gpu';
import { rig } from './rig';
import { far } from './far';
import { type UnivShape } from './universe';

/** 這顆星球的城市要不要沿著河長。網址 ?river=0、1 強制，拍照與比較用 */
const riverside = (p: any): boolean =>
  !!typeOf(p).banks &&
  (Q.has('river') ? Q.get('river') === '1' : Sim.cityEra(store.s.been, p.star.id, store.pl.keys()) === 2);
export let baked = null;
// 眼前這張地表是照誰的沖刷結果畫的；沒有就是 null
export let washed: any = null;
const RELIEF = 0.7; // 坡度在光影裡放大多少
type Steps = Pick<
  UnivShape,
  | 'load'
  | 'paint'
  | 'thin'
  | 'gap'
  | 'roomy'
  | 'wash'
  | 'relief'
  | 'census'
  | 'small'
  | 'hang'
  | 'hp'
  | 'wait'
  | 'rush'
  | 'step'
  | 'finish'
>;
export const survey: Steps & ThisType<UnivShape> = {
  // 分時載入：地表烘焙 12 步、CPU 查表 16 步、清傷痕 8 步，每幀一步，避免躍遷途中卡頓
  *load(p) {
    wear.ask(p);
    while (this.focus && this.focus !== p) yield;
    moon.ahead(p);
    baked = null;
    // 沖刷還沒算好就等，但要留時間給後面的步驟；來不及就先畫原本的地形，算好了再由 wash 換上
    for (let i = 0; i < 300 && !wear.of(p) && wear.due(p) && !scars.rush; i++) {
      const w = rig.mode === 'warp' && rig.w;
      if (w && w.t > w.T - (GFX.map > 2048 ? 3.4 : 2.5)) break;
      yield;
    }
    yield* this.paint(p, land.on);
    yield* this.census(p);
    if (p.host) yield* far.close(p.host);
    yield* scars.wipe(8);
    if (p.st.snap) {
      const im = p.st.snap.z ? unpackScar(p.st.snap.z) : p.st.snap;
      for (let s = 0; s < 8; s++) {
        yield;
        scars.restore(im, s, 8);
      }
    }
    baked = p;
  },
  // 分幾條畫，每條的像素數固定，貼圖大就多畫幾幀
  *paint(p, L) {
    const er = wear.of(p),
      n = GFX.real ? 32 : GFX.map / 512;
    washed = er ? p : null;
    if (er) yield* wear.send(er);
    // 坡度要把高度算三次；大張的切細一點，每一幀的工作量才和小張的差不多
    const cut = er ? (GFX.map === 4096 ? [4, 2, 4] : [2, 1, 4]) : GFX.map === 4096 ? [2, 2, 1] : [1, 1, 1];
    let left = n * cut.reduce((a, b) => a + b, 0), // 照原本的切法還剩幾條
      x = this.roomy(left * 2) ? this.thin : 1;
    for (let k = 0; k < 3; k++) {
      const c = n * cut[k];
      for (let s = 0; s < c * x; s++) {
        bake(L[k], p, k, s, c * x, 0, er, riverside(p));
        left -= 1 / x;
        yield;
        if (x < 2 && this.gap >= 0.05 && TOUCH && !scars.rush && this.roomy(left * 2)) {
          this.thin = x = 2;
          s = s * 2 + 1;
        }
      }
    }
  },
  /* 手機的顯示卡畫一條就可能停兩百多毫秒。畫的時候幀數掉下來，就把後面的條切成一半，之後也記得。
     趕路時剩下的時間要夠畫完才切（人口與傷痕另外留 45 幀），不然會全部擠在抵達那一幀 */
  thin: 1,
  gap: 0,
  roomy: steps => rig.mode !== 'warp' || (rig.w.T - rig.w.t) / 0.04 > steps + 45,
  // 人已經到了，沖刷才算好：畫在備用的一組，畫完一次換上
  *wash(p) {
    yield* this.paint(p, land.spare());
    if (baked === p) {
      land.flip();
      this.relief();
    }
    land.trim();
    // 燈火換到河邊了，住人的地方與樓房也要跟著換
    if (baked === p && riverside(p)) {
      yield* this.census(p);
      city.p = null;
    }
  },
  relief() {
    U.uWear.value = washed ? RELIEF : 0;
  },
  // 人口分布：從顯示卡讀回來，再換算成每一格住多少人
  *census(p) {
    let left = 190; // 十六條一共最多等幾幀，再久就會拖到抵達
    const er = washed === p && riverside(p) ? wear.of(p) : null; // 和地表的燈火照同一份河
    for (let s = 0; s < 16; s++) {
      const r = scars.ask(p, s, 16, er);
      for (let i = 0; i < 40 && left > 0 && !r.ok && !scars.rush; i++, left--) yield; // 通常一兩幀就好；真的沒回音才當場讀，那會停下來等顯示卡做完手上所有的事
      scars.take(r);
      yield;
    }
  },
  *small(p) {
    far.bake(p);
    hud.thumb(p);
    yield;
  },
  // 烘焙用的著色器還在背景編譯時先等著，畫面才不會停住；同一顆等超過 4 秒就直接做。now：馬上要，不等。
  // 用遊戲的幀時間算，不用時鐘：測試會連續呼叫 advance()，時鐘幾乎不動
  hang: 0,
  hp: null,
  wait(p, ks, now) {
    if (this.hp !== p) {
      this.hp = p;
      this.hang = 0;
    }
    if (!now && !gpu.baked(p, ks) && this.hang < 4) return true;
    this.hp = null;
    return false;
  },
  rush: false,
  step(now) {
    scars.rush = !!now; // 馬上要：不等顯示卡慢慢送回來
    if (this.tidy) return this.settle(!!now);
    // 城市在星球載完之後才蓋，不拖慢抵達；蓋到一半又要去別顆，就先放下
    if (this.job?.town && this.want && baked !== this.want) this.job = null;
    // 替腳下這顆重畫沖刷地形，畫到一半人要走了：不畫了，先準備目的地。當作還沒畫過，留下來的話會重畫
    if (this.job?.wash && this.want && baked !== this.want) {
      this.job = null;
      washed = null;
      land.trim();
    }
    if (!this.job) {
      if (this.want && baked !== this.want && !(this.focus && this.focus !== this.want)) {
        if (this.wait(this.want, [0, 1, 2, 3], now)) return;
        this.job = this.load(this.want);
        this.job.big = true;
      } else if (baked && !scars.owed && city.due(baked)) {
        this.job = city.build(baked);
        this.job.town = true;
      } else if (this.low.length) {
        const i = Math.max(0, this.low.indexOf(this.want));
        if (this.wait(this.low[i], [0, 1], now)) return;
        const p = this.low.splice(i, 1)[0];
        if (p.star === this.star) this.job = this.small(p);
      } else if (this.focus && baked === this.focus && washed !== baked && wear.of(baked)) {
        this.job = this.wash(baked);
        this.job.wash = true;
      } else wear.ask(this.want !== baked ? this.want : this.target);
    }
    if (this.job && this.job.next().done) this.job = null;
  },
  finish(p) {
    this.want = p;
    let n = 0;
    while (baked !== p && n++ < 400) this.step(true);
  },
};
