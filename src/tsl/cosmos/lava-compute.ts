/* ───────────── D6：WebGPU Compute 零延遲熔岩熱擴散與彈坑餘輝覆蓋層（StorageTexture Ping-Pong） ─────────────
   獨立於 CPU 確定性 Sim.CraterField 傷害／存檔邏輯，純視覺疊加層：
   - 武器命中瞬間寫入白熱彈坑核心與放射狀熔岩裂縫
   - 每幀 4 鄰球面環繞拉普拉斯熱擴散＋放射冷卻形成龜裂熔岩脈
   - 無新打擊後自動冷卻休眠（0.00 ms 待機耗時） */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';

const {
  Fn,
  If,
  textureLoad,
  storageTexture,
  textureStore,
  instanceIndex,
  uniform,
  uniformArray,
  float,
  int,
  uint,
  uvec2,
  ivec2,
  vec2,
  vec4,
  sin,
  cos,
  sqrt,
  exp,
  max,
  min,
  clamp,
  smoothstep,
  dot,
  atan,
} = TSL as any;

export const MAX_LAVA_HITS = 6;

export interface LavaComputeNodes {
  uDt: any;
  uClear: any;
  uHitCount: any;
  uHits: any;
  passAtoB: any;
  passBtoA: any;
}

export function createLavaCompute(texA: any, texB: any, width: number, height: number): LavaComputeNodes {
  const total = width * height;
  const uDt = uniform(0.016);
  const uClear = uniform(0.0);
  const uHitCount = uniform(0);

  const hitsArr = Array.from({ length: MAX_LAVA_HITS }, () => new THREE.Vector4());
  const uHits = uniformArray(hitsArr, 'vec4'); // (u, v, rad, heat)

  const makePass = (srcTex: any, dstTex: any) => {
    const stDst = storageTexture(dstTex).toWriteOnly();
    const wI = int(width);
    const hI = int(height);
    const wU = uint(width);
    const invW = float(1.0 / width);
    const invH = float(1.0 / height);

    return Fn(() => {
      const idx = instanceIndex.toUint();
      const ux = idx.mod(wU);
      const uy = idx.div(wU);
      const ix = int(ux);
      const iy = int(uy);

      const u = float(ux).add(0.5).mul(invW);
      const v = float(uy).add(0.5).mul(invH);

      const out = vec4(0.0).toVar();

      If(uClear.lessThan(0.5), () => {
        const xm = ix.add(wI.sub(1)).mod(wI);
        const xp = ix.add(1).mod(wI);
        const ym = max(iy.sub(1), int(0));
        const yp = min(iy.add(1), hI.sub(1));

        const c = textureLoad(srcTex, ivec2(ix, iy));
        const l = textureLoad(srcTex, ivec2(xm, iy));
        const r = textureLoad(srcTex, ivec2(xp, iy));
        const d = textureLoad(srcTex, ivec2(ix, ym));
        const up = textureLoad(srcTex, ivec2(ix, yp));

        const avg = l.add(r).add(d).add(up).mul(0.25);
        // 微弱熱擴散（R=主熔溫, G=裂隙脈紋, B=噴濺餘輝）
        const diffK = clamp(uDt.mul(2.1), float(0.0), float(0.22));
        const T = max(c.r.add(avg.r.sub(c.r).mul(diffK)).sub(uDt.mul(c.r.mul(c.r).mul(0.045).add(0.018))), float(0.0)).toVar();
        const vein = max(c.g.add(avg.g.sub(c.g).mul(diffK.mul(0.65))).sub(uDt.mul(0.022)), float(0.0)).toVar();
        const rim = max(c.b.sub(uDt.mul(0.032)), float(0.0)).toVar();

        // 注入本幀武器打擊瞬態熱源
        for (let i = 0; i < MAX_LAVA_HITS; i++) {
          If(int(i).lessThan(uHitCount), () => {
            const h = uHits.element(int(i));
            const dx0 = u.sub(h.x);
            const dx = dx0.sub(float(0.5).lessThan(dx0).select(float(1.0), dx0.lessThan(-0.5).select(float(-1.0), float(0.0))));
            const dy = v.sub(h.y);
            // 緯度長寬比補償，避免高緯度拉長
            const latScale = max(sin(v.mul(3.14159265)), float(0.18));
            const pd = vec2(dx.mul(2.0).mul(latScale), dy);
            const dist = sqrt(max(dot(pd, pd), float(1e-7)));
            const rad = max(h.z, float(0.008));
            const nDist = dist.div(rad);

            If(nDist.lessThan(2.6), () => {
              const ang = atan(pd.y, pd.x);
              // 裂縫只能用平滑的波：這張圖一格有0.012 弧度，用逐格亂數會在低空放大成一塊塊發亮的方塊
              const sway = sin(ang.mul(3.0).add(h.x.mul(91.3))).mul(1.7).add(sin(ang.mul(5.0).sub(h.y.mul(57.1))).mul(0.9));
              const rays = smoothstep(float(0.35), float(0.92), cos(ang.mul(7.0).add(sway)).mul(0.5).add(0.5));

              const core = exp(nDist.mul(nDist).negate().mul(2.4)).mul(h.w);
              const ringRim = exp(nDist.sub(0.92).mul(5.2).mul(nDist.sub(0.92).mul(5.2)).negate()).mul(h.w.mul(0.9));
              const fracture = exp(nDist.negate().mul(1.25)).mul(rays).mul(h.w.mul(0.85));

              T.assign(min(T.add(core.mul(1.15)).add(fracture.mul(0.4)), float(2.4)));
              vein.assign(min(vein.add(fracture.mul(1.25)).add(core.mul(0.55)), float(2.0)));
              rim.assign(min(rim.add(ringRim), float(2.0)));
            });
          });
        }

        out.assign(vec4(T, vein, rim, clamp(T.add(vein).add(rim), float(0.0), float(1.0))));
      });

      textureStore(stDst, uvec2(ux, uy), out);
    })().compute(total);
  };

  return {
    uDt,
    uClear,
    uHitCount,
    uHits: hitsArr,
    passAtoB: makePass(texA, texB),
    passBtoA: makePass(texB, texA),
  };
}
