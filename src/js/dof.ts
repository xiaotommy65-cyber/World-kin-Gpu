/* ───────────── 景深：把觀眾的眼睛帶到該看的地方 ─────────────
   只有武器鏡頭（shot.ts）演出的那一兩秒會開，平常完全不花時間。
   不用整張深度圖（手機顯示卡把它抄出來很貴）：另外畫一張半解析度的機體輪廓，畫面就分成「機體」與「其他」兩層，再糊其中一層。
   省電畫質不做。 */
import * as THREE from './three';
import { GFX, clamp } from './core';
import { pike } from './pike';
import { blit, cook, post, renderer } from './render';
import { ship } from './ship';
import { createDofBlurMat, createDofMaskMat } from '../tsl/post/dof';

const MOST = 0.013; // 最糊時的半徑，畫面高的幾分之幾
export const dof = new (class {
  /** 多糊 0–1；對焦在機體（0）還是遠方（1） */
  k = 0;
  focus = 1;
  private rt: RT[] | null = null;
  private sc = new THREE.Scene();
  private L: Mesh3[] = [];
  private mat = createDofBlurMat({ t: { value: null }, m: { value: null }, uD: { value: new THREE.Vector3() } });
  set(k: number, focus: number) {
    this.k = GFX.blur ? k : 0;
    this.focus = clamp(focus, 0, 1);
  }
  private mask(like: Mesh3) {
    const a = like.material.uniforms,
      m = new THREE.Mesh(like.geometry, createDofMaskMat({ uB: a.uB })) as Mesh3;
    m.frustumCulled = m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false;
    m.userData.like = like;
    this.sc.add(m);
    this.L.push(m);
  }
  /** 先編好著色器，第一次演出才不會卡一下 */
  warm(cam: THREE.Camera) {
    if (!GFX.blur) return Promise.resolve();
    if (!this.L.length) this.mask(ship.hull);
    if (this.L.length < 2 && pike.hand) this.mask(pike.hand);
    // 編好的著色器只認得同一種畫布：要照真的畫時的那兩塊來編
    const [m, b] = this.pair(),
      was = renderer.getRenderTarget();
    renderer.setRenderTarget(m);
    const job = renderer.compileAsync(this.sc, cam);
    renderer.setRenderTarget(was);
    return Promise.all([job, cook(this.mat, b)]);
  }
  pair() {
    return (this.rt ||= [THREE.UnsignedByteType, THREE.HalfFloatType].map(
      type => new THREE.WebGLRenderTarget(4, 4, { type: type as any, depthBuffer: false }),
    ));
  }
  /** 場景畫好、調色之前 */
  draw(cam: THREE.Camera) {
    const u = post.comp.uniforms,
      far = this.focus < 0.5,
      // 焦點換到另一層時先收到完全清楚，再糊另一邊，中間不會跳
      k = this.k * Math.abs(this.focus - 0.5) * 2;
    u.uDof.value.set(k < 0.03 ? 0 : clamp(k * 5, 0, 1), far ? 1 : 0);
    if (k < 0.03) return;
    const { width: w, height: h } = post.rt,
      W = w >> 1,
      H = h >> 1;
    const rt = this.pair();
    for (const r of rt) r.setSize(W, H);
    if (!this.L.length) this.mask(ship.hull);
    if (this.L.length < 2 && pike.hand) this.mask(pike.hand);
    for (const m of this.L) {
      const o = m.userData.like as Mesh3;
      m.visible = o.visible && ship.g.visible;
      m.geometry = o.geometry;
      m.matrixWorld.copy(o.matrixWorld);
    }
    renderer.setRenderTarget(rt[0]);
    renderer.clear();
    renderer.render(this.sc, cam);
    const U = this.mat.uniforms;
    U.t.value = post.pic.texture;
    U.m.value = rt[0].texture;
    U.uD.value.set(k * MOST, far ? 1 : 0, w / h);
    blit(this.mat, rt[1]);
    u.tDof.value = rt[1].texture;
  }
})();
