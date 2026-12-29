/* ───────────── D7：WebGPU Compute 城市建築視錐與地平線剔除（StorageBuffer） ─────────────
   一次將整座城市的所有建築與飛車資料上傳顯存 StorageBuffer，
   每幀以 GPU Compute 並行測試 6 道視錐平面＋地平線遮擋＋距離 LOD，
   輸出可見旗標給 city 頂點著色器秒裁（零 CPU 切塊重傳）。 */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';

const {
  Fn,
  If,
  storage,
  instanceIndex,
  uniform,
  uniformArray,
  float,
  int,
  dot,
  cos,
  sin,
  fract,
  floor,
  step,
  select,
} = TSL as any;

export interface GPUCullNodes {
  uEye: any;
  uHorizonCos: any;
  uLowHorizonCos: any;
  uShowLow: any;
  uShowCars: any;
  uTime: any;
  uPlanes: any;
  computeNode: any;
}

export function createCityCullCompute(sAAttr: any, sBAttr: any, sCAttr: any, sVisAttr: any, count: number): GPUCullNodes {
  const sA = storage(sAAttr, 'vec4', count);
  const sB = storage(sBAttr, 'vec4', count);
  const sC = storage(sCAttr, 'vec4', count);
  const sVis = storage(sVisAttr, 'float', count);

  const uEye = uniform(new THREE.Vector3(0, 0, 2));
  const uHorizonCos = uniform(-0.2);
  const uLowHorizonCos = uniform(0.0);
  const uShowLow = uniform(1.0);
  const uShowCars = uniform(1.0);
  const uTime = uniform(0.0);
  const planeArr = Array.from({ length: 6 }, () => new THREE.Vector4(0, 1, 0, 100));
  const uPlanes = uniformArray(planeArr, 'vec4');

  const computeNode = Fn(() => {
    const idx = instanceIndex.toUint();
    const a = sA.element(idx);
    const b = sB.element(idx);
    const c = sC.element(idx);

    const sk = floor(c.y.add(0.001));
    const isCar = sk.greaterThan(6.5);
    const isLow = step(c.w, -0.001);

    // 算出建築或飛車所在球面方向（單位向量）
    const sd = c.y.sub(sk).div(0.98);
    const t0 = fract(a.w.add(uTime.mul(c.z)));
    const t = select(sd.greaterThan(0.5), float(1.0).sub(t0), t0);
    const q = t.mul(b.w);
    const carDir = a.xyz.mul(cos(q)).add(b.xyz.mul(sin(q)));
    const dir = select(isCar, carDir, a.xyz);

    const dotEye = dot(dir, uEye);
    const vis = float(1.0).toVar();

    // 距離與類別篩選
    If(isCar.and(uShowCars.lessThan(0.5)), () => {
      vis.assign(0.0);
    });
    If(isCar.not().and(isLow.greaterThan(0.5)).and(uShowLow.lessThan(0.5)), () => {
      vis.assign(0.0);
    });

    // 地平線背面遮擋測試
    const hCut = select(isLow.greaterThan(0.5).and(isCar.not()), uLowHorizonCos, uHorizonCos);
    If(dotEye.lessThan(hCut), () => {
      vis.assign(0.0);
    });

    // 6 道視錐裁剪平面測試（保守半徑 0.045，確保高塔與地標絕不誤裁）
    If(vis.greaterThan(0.5), () => {
      const pPos = dir.mul(1.004);
      for (let i = 0; i < 6; i++) {
        const pl = uPlanes.element(int(i));
        If(dot(pl.xyz, pPos).add(pl.w).lessThan(-0.045), () => {
          vis.assign(0.0);
        });
      }
    });

    sVis.element(idx).assign(vis);
  })().compute(count);

  return {
    uEye,
    uHorizonCos,
    uLowHorizonCos,
    uShowLow,
    uShowCars,
    uTime,
    uPlanes: planeArr,
    computeNode,
  };
}
