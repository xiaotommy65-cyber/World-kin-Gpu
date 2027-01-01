/* ───────────── D5：WebGPU Compute 20 萬級物理轟炸火雨與軌道碎屑（StorageBuffer） ─────────────
   全部粒子狀態（位置、速度、顏色、壽命）永久駐留顯存 StorageBuffer：
   - Spawn：支援每幀最多 8 筆爆發批次寫入環形區間（0 CPU 陣列遍歷）
   - Physics：行星重力、大氣阻力、地表彈跳與散射全在 GPU Compute 並行求解
   - Render：死亡粒子於頂點直接裁切（0 像素填充），存活粒子沿螢幕速度向量拉伸成熾熱火雨軌跡 */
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
  uint,
  vec2,
  vec3,
  vec4,
  sin,
  cos,
  dot,
  sqrt,
  exp,
  max,
  clamp,
  mix,
  fract,
  normalize,
  smoothstep,
  select,
  attribute,
  cameraProjectionMatrix,
  modelViewMatrix,
  varying,
} = TSL as any;

export const MAX_BURSTS = 8;

const hash3 = (seed: any) => {
  const p = vec3(
    dot(seed, vec3(127.1, 311.7, 74.7)),
    dot(seed, vec3(269.5, 183.3, 246.1)),
    dot(seed, vec3(113.5, 271.9, 124.6)),
  );
  return fract(sin(p).mul(43758.5453123));
};

export interface GPUEmberNodes {
  uDt: any;
  /** 這一段從池子的第幾格開始（超過尾端就繞回頭） */
  uFrom: any;
  uSolid: any;
  uBurstCount: any;
  uBurstPos: any;
  uBurstCol: any;
  uBurstRange: any;
  computeNode: any;
  material: any;
}

export function createGPUEmbers(posAttr: any, velAttr: any, colAttr: any, maxCount: number): GPUEmberNodes {
  const sPos = storage(posAttr, 'vec4', maxCount);
  const sVel = storage(velAttr, 'vec4', maxCount);
  const sCol = storage(colAttr, 'vec4', maxCount);

  const uDt = uniform(0.016);
  const uFrom = uniform(0, 'uint');
  const slot = () => instanceIndex.toUint().add(uFrom).mod(uint(maxCount));
  const uSolid = uniform(1.0);
  const uBurstCount = uniform(0);

  const burstPosArr = Array.from({ length: MAX_BURSTS }, () => new THREE.Vector4());
  const burstColArr = Array.from({ length: MAX_BURSTS }, () => new THREE.Vector4());
  const burstRangeArr = Array.from({ length: MAX_BURSTS }, () => new THREE.Vector4());
  const uBurstPos = uniformArray(burstPosArr, 'vec4');
  const uBurstCol = uniformArray(burstColArr, 'vec4');
  const uBurstRange = uniformArray(burstRangeArr, 'vec4');

  const computeNode = Fn(() => {
    const idx = slot().toVar();
    const fIdx = float(idx);
    const fOrd = float(instanceIndex); // 在這一段裡排第幾，和爆發的範圍比

    const p = sPos.element(idx).toVar();
    const v = sVel.element(idx).toVar();
    const c = sCol.element(idx).toVar();

    // 1. 檢查是否落入本幀待生成爆發區間（支援最多 8 筆環形批次）
    for (let i = 0; i < MAX_BURSTS; i++) {
      If(int(i).lessThan(uBurstCount), () => {
        const rg = uBurstRange.element(int(i)); // (start, end, spread, seed)
        If(fOrd.greaterThanEqual(rg.x).and(fOrd.lessThan(rg.y)), () => {
          const bp = uBurstPos.element(int(i)); // (x, y, z, size)
          const bc = uBurstCol.element(int(i)); // (r, g, b, speed)
          const h1 = hash3(vec3(fIdx.mul(0.131), rg.w, float(i * 19.7)));
          const h2 = hash3(vec3(rg.w.add(3.7), fIdx.mul(0.079), float(i * 7.3)));

          const theta = h1.x.mul(6.2831853);
          const phi = h1.y.mul(2.0).sub(1.0);
          const sinP = sqrt(max(float(1.0).sub(phi.mul(phi)), float(0.0)));
          const rndDir = vec3(cos(theta).mul(sinP), phi, sin(theta).mul(sinP));

          const baseN = normalize(bp.xyz.add(vec3(0.0, 1e-5, 0.0)));
          // 偏向地表法線半球飛濺（同時兼顧太空無重力全向爆破）
          const dir = normalize(mix(rndDir, rndDir.add(baseN.mul(0.85)), uSolid));
          const spd = bc.w.mul(float(0.32).add(h2.x.mul(0.95)));
          const jitterPos = rndDir.mul(rg.z.mul(h1.z));

          p.assign(vec4(bp.xyz.add(jitterPos), float(0.001)));
          v.assign(vec4(dir.mul(spd), bp.w.mul(float(0.6).add(h2.y.mul(0.9)))));
          const life = float(1.1).add(h2.z.mul(3.4));
          c.assign(vec4(bc.rgb.mul(float(0.75).add(h2.x.mul(0.55))), float(1.0).div(life)));
        });
      });
    }

    // 2. GPU 物理更新：行星萬有引力 + 大氣阻力 + 地表彈性彈跳
    const age = p.w;
    If(age.greaterThan(float(0.0)).and(age.lessThan(float(1.0))), () => {
      const pos = p.xyz.toVar();
      const vel = v.xyz.toVar();
      const r2 = max(dot(pos, pos), float(0.05));
      const r = sqrt(r2);

      // 重力指向星核 (0,0,0)
      const invR3 = uSolid.div(max(r2.mul(r), float(0.1)));
      vel.subAssign(pos.mul(invR3.mul(0.42).mul(uDt)));

      // 低空大氣阻力
      const dragK = mix(float(0.18), float(0.58), smoothstep(float(1.22), float(1.0), r));
      vel.mulAssign(exp(dragK.negate().mul(uDt)));

      pos.addAssign(vel.mul(uDt));

      // 地表接觸彈跳與切向火星四濺
      const rNew = sqrt(max(dot(pos, pos), float(1e-4)));
      If(uSolid.greaterThan(0.5).and(rNew.lessThan(float(1.003))), () => {
        const nrm = pos.div(rNew).toVar();
        pos.assign(nrm.mul(float(1.0035)));
        const vnDot = dot(vel, nrm);
        If(vnDot.lessThan(0.0), () => {
          vel.assign(vel.sub(nrm.mul(vnDot.mul(1.38))).mul(0.72));
        });
      });

      const nextAge = age.add(uDt.mul(c.w));
      p.assign(vec4(pos, select(nextAge.greaterThanEqual(1.0), float(0.0), nextAge)));
      v.assign(vec4(vel, v.w));
    });

    sPos.element(idx).assign(p);
    sVel.element(idx).assign(v);
    sCol.element(idx).assign(c);
  })().compute(maxCount);

  // ── 渲染材質：速度拉伸火雨火星四元片 ──
  const vUv = varying(vec2(0.0), 'vEmbUv');
  const vCol = varying(vec4(0.0), 'vEmbCol');
  const corner = attribute('position', 'vec3');

  const vert = Fn(() => {
    const idx = slot().toVar();
    const p = sPos.element(idx);
    const age = p.w;
    vUv.assign(corner.xy);

    const outClip = vec4(2.0, 2.0, 2.0, 1.0).toVar();
    vCol.assign(vec4(0.0));

    If(age.greaterThan(float(0.0)).and(age.lessThan(float(1.0))), () => {
      const v = sVel.element(idx);
      const c = sCol.element(idx);
      const size = max(v.w, float(0.002));

      const mvCenter = modelViewMatrix.mul(vec4(p.xyz, 1.0));
      const mvVel = modelViewMatrix.mul(vec4(v.xyz, 0.0)).xyz;
      const spd2 = sqrt(max(dot(mvVel.xy, mvVel.xy), float(1e-7)));
      const dir = select(spd2.greaterThan(float(1e-4)), mvVel.xy.div(spd2), vec2(0.0, 1.0));
      const perp = vec2(dir.y.negate(), dir.x);

      // 沿運動方向拉長為纖細電影級流星火星軌跡（嚴控尺寸防止大量疊加過繪爆白）
      const stretch = clamp(spd2.mul(0.032), size, size.mul(3.4));
      const offset2 = dir.mul(corner.x.mul(stretch)).add(perp.mul(corner.y.mul(size.mul(0.32))));
      const mvPos = vec4(mvCenter.xy.add(offset2), mvCenter.z, 1.0);

      const fade = smoothstep(float(0.0), float(0.06), age).mul(float(1.0).sub(smoothstep(float(0.32), float(1.0), age)));
      // 黑體冷卻色帶：白熱 → 熔橘 → 餘燼深紅
      const coolTint = mix(vec3(1.15, 0.9, 0.65), vec3(1.0, 0.28, 0.05), smoothstep(float(0.06), float(0.68), age));
      vCol.assign(vec4(c.rgb.mul(coolTint), fade));
      outClip.assign(cameraProjectionMatrix.mul(mvPos));
    });

    return outClip;
  })();

  const frag = Fn(() => {
    const d = dot(vUv, vUv);
    const core = exp(d.mul(-9.5));
    const halo = exp(d.mul(-3.2)).mul(0.24);
    const a = clamp(core.add(halo), float(0.0), float(1.0)).mul(vCol.a);
    return vec4(vCol.rgb.mul(a.mul(0.62)), a);
  })();

  const material = new THREE.NodeMaterial() as any;
  material.vertexNode = vert;
  material.fragmentNode = frag;
  material.transparent = true;
  material.depthWrite = false;
  material.blending = THREE.AdditiveBlending;

  return {
    uDt,
    uFrom,
    uSolid,
    uBurstCount,
    uBurstPos: burstPosArr,
    uBurstCol: burstColArr,
    uBurstRange: burstRangeArr,
    computeNode,
    material,
  };
}
