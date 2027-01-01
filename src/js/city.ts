/* ───────────── 立體的城市 ─────────────
   樓房、地標、飛車全部是同一種方塊，一道繪圖指令畫完。蓋什麼、蓋在哪由 sim/city.ts 照配方算好；
   這裡只把看得到的那幾塊搬進顯示卡。倒塌、停電、復原都在 city.vert 直接讀傷痕圖，不必另外記錄。
   換星球時分很多幀蓋，一塊地進出畫面時才重新搬一次，平常不花時間。 */
import * as Sim from '../sim/index';
import * as THREE from './three';
import { GFX, V3, sstep } from './core';
import { game } from './state';
import { U, body, globe, scars } from './planet';
import { viewU } from './space';
import { ahead } from './crowd';
import { late } from './late';
import { createCityMat } from '../tsl/cosmos/objects';

const S = Sim.STRIDE,
  PLAIN: NonNullable<Sim.Civ['ground']>['tone'] = [
    [0.07, 0.072, 0.075],
    [0.34, 0.34, 0.335],
  ]; // 別種星球上的外牆 prettier-ignore
// 一個底面在原點、高 1 的方塊。底面永遠看不到，不畫
function brick() {
  const P: number[] = [],
    N: number[] = [],
    I: number[] = [],
    side = (n: number[], c: number[][]) => {
      const k = P.length / 3;
      for (const v of c) {
        P.push(...v);
        N.push(...n);
      }
      I.push(k, k + 2, k + 1, k, k + 3, k + 2); // 東、上、北是左手系，所以繞的方向是反的
    },
    h = 0.5;
  side([1, 0, 0], [[h, 0, h], [h, 0, -h], [h, 1, -h], [h, 1, h]]); // prettier-ignore
  side([-1, 0, 0], [[-h, 0, -h], [-h, 0, h], [-h, 1, h], [-h, 1, -h]]); // prettier-ignore
  side([0, 0, 1], [[-h, 0, h], [h, 0, h], [h, 1, h], [-h, 1, h]]); // prettier-ignore
  side([0, 0, -1], [[h, 0, -h], [-h, 0, -h], [-h, 1, -h], [h, 1, -h]]); // prettier-ignore
  side([0, 1, 0], [[-h, 1, h], [h, 1, h], [h, 1, -h], [-h, 1, -h]]); // prettier-ignore
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('aN', new THREE.Float32BufferAttribute(N, 3));
  g.setIndex(I);
  return g;
}
// 每一塊的中心方向，判斷有沒有在地平線下
const MID = (() => {
  const L = Array.from({ length: Sim.TILES }, () => new V3());
  for (let i = 0; i < 12000; i++) {
    const y = 1 - (2 * (i + 0.5)) / 12000,
      s = Math.sqrt(1 - y * y),
      a = i * 2.39996;
    const v = new V3(Math.cos(a) * s, y, Math.sin(a) * s);
    L[Sim.tileOf(v.x, v.y, v.z)].add(v);
  }
  return L.map(v => v.normalize());
})();
const TILE = 0.14; // 一塊從中心到角落幾弧度

const uni = {
  ...U,
  uRise: { value: 0 },
  uGrow: { value: 1 },
  uStorey: { value: 1e-3 },
  uPx: { value: 1e-3 },
  uToneA: { value: new V3() },
  uToneB: { value: new V3() },
};
const cpuMat = createCityMat(uni);
const mesh = new THREE.Mesh(brick(), cpuMat);
let gpuBound: any = null;
let gpuMat: any = null;
mesh.frustumCulled = false;
mesh.visible = false;
mesh.renderOrder = -2; // 比地面先畫：被樓擋住的地面就不必算，地面的著色器比樓貴得多
body.add(mesh);

const eye = new V3(),
  inv = new THREE.Matrix4(),
  view = new THREE.Frustum(),
  ball = new THREE.Sphere(new V3(), TILE + 0.05);
export const city = {
  mesh,
  /** 這顆星球的城；沒有人蓋城就是 null */
  town: null as Sim.Town | null,
  p: null as Sim.Planet | null,
  max: 0,
  count: 0,
  buf: null as any,
  key: '',
  /** 什麼時候蓋好的：樓從地面長出來，不會突然冒出一座城 */
  born: 0,
  /** 讀回烘焙的地圖：哪裡住人、街道朝哪 */
  land: {
    pop: (x: number, y: number, z: number) => {
      const s = Math.sqrt(Math.max(1 - y * y, 1e-3));
      return scars.folk({ x, y, z }) / (255 * s);
    },
    yaw: (x: number, y: number, z: number) => scars.street({ x, y, z }),
  } as Sim.Land,
  /** 這顆星球的城蓋好了沒。蓋的時候 p 是空的，換了星球或顯示卡中斷會重來 */
  due(p: Sim.Planet) {
    return this.p !== p;
  },
  /** 蓋城。星球載完之後分很多幀做，人口分布那時已經讀回來了 */
  *build(p: Sim.Planet) {
    this.town = this.p = null;
    this.key = '';
    const T = GFX.town ? yield* Sim.raise(p, this.land, GFX.town, GFX.cars / 12) : null;
    this.p = p;
    if (!T) return;
    this.born = U.uTime.value;
    this.town = T;
    const g = T.civ.ground;
    uni.uStorey.value = Sim.storey(p.R);
    const [a, b] = g?.tone || PLAIN;
    uni.uToneA.value.set(...a);
    uni.uToneB.value.set(...b);
  },
  room(n: number) {
    if (n <= this.max) return;
    this.max = Math.ceil(n * 1.3);
    // WebGPURenderer 對標準 InstancedBufferAttribute 的實例步進支援最穩固，避免 InstancedInterleavedBuffer 錯讀
    this.buf = [
      new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4).setUsage(THREE.DynamicDrawUsage),
      new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4).setUsage(THREE.DynamicDrawUsage),
      new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4).setUsage(THREE.DynamicDrawUsage),
    ];
    // 換大小就換一份網格：頂點資料的綁定記在網格上
    const old = mesh.geometry;
    mesh.geometry = brick();
    old.dispose();
    ['iA', 'iB', 'iC'].forEach((k, i) => mesh.geometry.setAttribute(k, this.buf[i]));
  },
  /** 改用顯示卡篩選的那份材質。緩衝不夠大、換了一批才要重建；只換一座城的話同一支著色器繼續用 */
  bind(h: any) {
    if (gpuBound === h) return;
    gpuMat?.dispose();
    gpuMat = createCityMat(uni, h);
    h.draw.array[0] = mesh.geometry.index!.count;
    mesh.geometry.setIndirect(h.draw);
    mesh.material = gpuMat;
    gpuBound = h;
  },
  /** 還沒有城就先備好，著色器才能跟著其他的一起在背景編 */
  arm(cull: any) {
    if (cull.active && GFX.town && !gpuBound) this.bind(cull.reserve(1));
  },
  /** 每次畫圖前：看得到哪幾塊、要不要畫一般樓房。鏡頭用這次真的要畫的那一台，無人機拍照也對 */
  gather(cam: any) {
    const T = this.town;
    mesh.visible = !!T && globe.visible && game.planet === this.p;
    if (!mesh.visible) return;
    eye.setFromMatrixPosition(cam.matrixWorld).applyMatrix4(inv.copy(body.matrixWorld).invert());
    const own = !!T!.civ.ground,
      d = Math.max(eye.length(), 1.001);
    eye.divideScalar(d);
    // 別種星球的城很小，離遠了只剩幾個像素，就不畫
    const far = own ? 5 : 2.6,
      near = own ? 1.75 : 2; // 軌道上看城市靠地面畫的燈火與道路；樓房要靠近才長出來，不然遠看是一片雜點
    if (d > far) return void (mesh.visible = false);
    uni.uRise.value = sstep(near, near - 0.35, d);
    const up = U.uTime.value - this.born;
    uni.uGrow.value = up < 0 ? 1 : sstep(0, 1.2, up);
    uni.uPx.value = 2 / (cam.projectionMatrix.elements[5] * viewU.uRes.value.y);
    const rim = Math.acos(1 / d),
      A = Math.cos(Math.min(3.1, rim + 0.3 + TILE)),
      B = Math.cos(Math.min(3.1, rim + 0.14 + TILE)),
      low = uni.uRise.value > 0,
      cars = d < 3.4;
    // D7 WebGPU Compute 城市視錐與地平線剔除（desktop/ultra 全程 GPU 驅動，零 CPU 切塊重傳）
    const cull = late.gpuFx.now?.gpuFx.gpuCull;
    if (cull?.active && T) {
      const h = cull.build(T);
      if (h) {
        this.bind(h);
        cull.dispatch(cam, body.matrixWorld, eye, A, B, low, cars, U.uTime.value);
        this.count = mesh.geometry.instanceCount = h.count; // 真正畫幾棟由顯示卡填在 h.draw
        mesh.visible = h.count > 0;
        return;
      }
    }
    if (gpuBound) {
      mesh.material = cpuMat;
      mesh.geometry.setIndirect(null);
      gpuBound = null;
      this.key = '';
    }
    let key = low ? 'l' : 't';
    const a: number[] = [],
      b: number[] = [];
    view.setFromProjectionMatrix(
      inv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).multiply(body.matrixWorld),
    );
    MID.forEach((m, i) => {
      const c = m.dot(eye);
      ball.center.copy(m);
      if (c < A || !view.intersectsSphere(ball)) return;
      a.push(i);
      if (low && c > B) b.push(i);
    });
    key += cars + a.join() + '|' + b.join();
    if (key === this.key) return void (mesh.visible = this.count > 0);
    this.key = key;
    const size = (h: Sim.Heap, L: number[]) => L.reduce((n, i) => n + h.from[i + 1] - h.from[i], 0),
      n = size(T!.tall, a) + size(T!.low, b) + (cars ? T!.cars.length / S : 0);
    if (!n) {
      this.count = mesh.geometry.instanceCount = 0;
      mesh.visible = false;
      return;
    }
    this.room(n);
    const [aA, aB, aC] = this.buf.map((b: any) => b.array as Float32Array);
    let o = 0;
    const put = (x: Float32Array) => {
      for (let i = 0; i < x.length; i += S) {
        aA[o] = x[i];
        aA[o + 1] = x[i + 1];
        aA[o + 2] = x[i + 2];
        aA[o + 3] = x[i + 3];
        aB[o] = x[i + 4];
        aB[o + 1] = x[i + 5];
        aB[o + 2] = x[i + 6];
        aB[o + 3] = x[i + 7];
        aC[o] = x[i + 8];
        aC[o + 1] = x[i + 9];
        aC[o + 2] = x[i + 10];
        aC[o + 3] = x[i + 11];
        o += 4;
      }
    };
    for (const [h, L] of [
      [T!.tall, a],
      [T!.low, b],
    ] as [Sim.Heap, number[]][])
      for (const i of L) if (h.from[i + 1] > h.from[i]) put(h.data.subarray(h.from[i] * S, h.from[i + 1] * S));
    if (cars) put(T!.cars);
    for (const b of this.buf) {
      b.clearUpdateRanges();
      b.addUpdateRange(0, o);
      b.needsUpdate = true;
    }
    this.count = mesh.geometry.instanceCount = n;
    mesh.visible = n > 0;
  },
};
ahead(city);
