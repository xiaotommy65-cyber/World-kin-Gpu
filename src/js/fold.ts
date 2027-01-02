/* ───────────── 手機：場景分兩段畫 ─────────────
   舊版在真手機上量出來的兩招，換成 WebGPU 時漏掉了，這裡補回來：
   一、實體（星球、星空、機體）的顏色每點用 4 位元組，平常是 8。抗鋸齒的大圖是四倍大，省下的搬運很可觀。
   二、爆炸、碎屑、光帶這類半透明又疊很多層的特效，等抗鋸齒合併完再疊上去。它們沒有硬邊，不需要抗鋸齒，
      每疊一層卻要寫四倍的資料。特效疊很多層時 4 位元組會累積誤差，所以疊在完整精度的 full 上。
   座艙還要再疊一趟抗鋸齒的內裝，不能分段，特效照舊一起畫。 */
import * as THREE from './three';
import { createFoldMat } from '../tsl/post/fold';
import { Q, TOUCH } from './core';
import { aaa } from './aaa';

/** 畫圖順序到這裡換段；前面是實體與雲，後面是特效 */
const LINE = 4.95;
type RT = THREE.RenderTarget;
type Draw = (
  o: THREE.Object3D,
  scene: unknown,
  cam: unknown,
  geo: unknown,
  mat: THREE.Material,
  ...rest: unknown[]
) => void;
type Builder = { getOutputType(i?: number): string };
type Engine = {
  backend: { device?: GPUDevice; createNodeBuilder(...a: unknown[]): Builder };
  renderObject: Draw;
  setRenderObjectFunction(f: Draw | null): void;
};
const late = (o: THREE.Object3D, m: THREE.Material) => m.transparent && o.renderOrder >= LINE;

export const fold = {
  /** 這台要不要這樣畫。?fold=0 關掉，比較用 */
  on: false,
  /** 完整精度、不抗鋸齒的一張，特效疊在這裡 */
  full: new THREE.RenderTarget(4, 4, { type: THREE.HalfFloatType }),
  mesh: new THREE.Mesh(new THREE.BufferGeometry()),
  /** 有哪些特效在場才分段 */
  soft: [] as THREE.Object3D[],
  /** 1 有特效才分；0 不分（一鍵測試比較用） */
  part: 1,
  calm: 0,

  /** 引擎備妥之後、畫第一張之前叫一次 */
  arm(rt: RT, engine: unknown, scene: THREE.Scene, mips: RT[]) {
    const d = (engine as Engine).backend.device;
    if (!aaa.isWebGPU || !TOUCH || aaa.on || !rt.samples || Q.get('fold') === '0') return;
    if (d?.features.has('rg11b10ufloat-renderable')) {
      for (const { texture: t } of [rt, ...mips]) {
        t.format = THREE.RGBFormat;
        t.type = THREE.UnsignedInt101111Type;
      }
      // 這種格式不存透明度，引擎就只輸出三個數；可是半透明要拿第四個數來混色，一定要輸出
      const B = (engine as Engine).backend,
        make = B.createNodeBuilder;
      B.createNodeBuilder = function (...a) {
        const b = make.apply(this, a),
          was = b.getOutputType;
        b.getOutputType = i => (was.call(b, i) === 'vec3' ? 'vec4' : was.call(b, i));
        return b;
      };
    }
    rt.depthTexture = new THREE.DepthTexture(4, 4);
    this.mesh.geometry.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3),
    );
    this.mesh.material = createFoldMat(rt.texture, rt.depthTexture);
    this.mesh.renderOrder = LINE;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
    this.on = true;
  },
  /** 這一張要不要分段。特效剛結束先別急著收：換回不分段要重建大圖，一開一關反而更慢 */
  want(cockpit: boolean) {
    if (!this.on || !this.part || cockpit) return false;
    this.calm = this.soft.some(m => m.visible) ? 0 : this.calm + 1;
    return this.calm < 300;
  },
  /** 畫完整個場景，回傳成品在哪一張。呼叫前畫布已經是抗鋸齒的那張 */
  draw(engine: unknown, clear: (on: boolean, f: () => void) => void, go: () => void): RT {
    const R = engine as Engine & { setRenderTarget(t: RT): void };
    const only = (second: boolean) =>
      R.setRenderObjectFunction((o, s, c, g, m, ...rest) => {
        if (late(o, m) === second) R.renderObject(o, s, c, g, m, ...rest);
      });
    try {
      only(false);
      clear(true, go);
      R.setRenderTarget(this.full);
      this.mesh.visible = true;
      only(true);
      clear(true, go);
    } finally {
      this.mesh.visible = false;
      R.setRenderObjectFunction(null);
    }
    return this.full;
  },
  /** 第二段才畫的有哪些：著色器要照 full 的格式另外編一份 */
  seconds(root: THREE.Object3D) {
    const L: THREE.Object3D[] = [];
    if (this.on)
      root.traverse(
        o => (o as THREE.Mesh).isMesh && late(o, (o as THREE.Mesh).material as THREE.Material) && L.push(o),
      );
    return L;
  },
};
