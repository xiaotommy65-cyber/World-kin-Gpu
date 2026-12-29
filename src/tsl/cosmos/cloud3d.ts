/* ───────────── D3：WebGPU Compute Shader 3D 可平鋪 Worley-Perlin 體積雲密場 ─────────────
   一次離線 Compute Pass 寫入 64³/96³/128³ RGBA16Float Storage3DTexture（硬體三線性過濾）：
   R = 低空積雲主形態 (Perlin-Worley FBM)
   G = 花椰菜侵蝕細節 (3D Worley FBM)
   B = 高空捲雲纖維 (Sheared Perlin FBM)
   A = 綜合光學密度輔助權重 */
import * as TSL from 'three/tsl';

const {
  Fn,
  Loop,
  storageTexture3D,
  textureStore,
  instanceIndex,
  float,
  int,
  uint,
  vec3,
  vec4,
  uvec3,
  floor,
  fract,
  dot,
  sin,
  sqrt,
  min,
  clamp,
  mix,
  smoothstep,
} = TSL as any;

/** 週期性 3D 整數雜湊（確保在週期 P 內無縫平鋪） */
const wrapHash3 = (p: any, period: any) => {
  const pw = p.sub(floor(p.div(period)).mul(period));
  const q = vec3(
    dot(pw, vec3(127.1, 311.7, 74.7)),
    dot(pw, vec3(269.5, 183.3, 246.1)),
    dot(pw, vec3(113.5, 271.9, 124.6)),
  );
  return fract(sin(q).mul(43758.5453123));
};

const wrapHash1 = (p: any, period: any) => {
  const pw = p.sub(floor(p.div(period)).mul(period));
  return fract(sin(dot(pw, vec3(127.1, 311.7, 74.7))).mul(43758.5453123));
};

/** 週期性 3D Smooth Value Noise */
const tileValue3 = (u: any, period: number) => {
  const pf = float(period);
  const p = u.mul(pf);
  const i = floor(p);
  const f = fract(p);
  const s = f.mul(f).mul(vec3(3.0).sub(f.mul(2.0)));

  const c000 = wrapHash1(i.add(vec3(0.0, 0.0, 0.0)), pf);
  const c100 = wrapHash1(i.add(vec3(1.0, 0.0, 0.0)), pf);
  const c010 = wrapHash1(i.add(vec3(0.0, 1.0, 0.0)), pf);
  const c110 = wrapHash1(i.add(vec3(1.0, 1.0, 0.0)), pf);
  const c001 = wrapHash1(i.add(vec3(0.0, 0.0, 1.0)), pf);
  const c101 = wrapHash1(i.add(vec3(1.0, 0.0, 1.0)), pf);
  const c011 = wrapHash1(i.add(vec3(0.0, 1.0, 1.0)), pf);
  const c111 = wrapHash1(i.add(vec3(1.0, 1.0, 1.0)), pf);

  const x00 = mix(c000, c100, s.x);
  const x10 = mix(c010, c110, s.x);
  const x01 = mix(c001, c101, s.x);
  const x11 = mix(c011, c111, s.x);
  return mix(mix(x00, x10, s.y), mix(x01, x11, s.y), s.z);
};

/** 週期性 3D Worley（Inverted F1，1 = 雲團中心飽滿花椰菜狀，0 = 邊緣凹槽） */
const tileWorley3 = (u: any, period: number) => {
  const pf = float(period);
  const p = u.mul(pf);
  const i = floor(p);
  const f = fract(p);
  const minD = float(1.0).toVar();
  Loop({ start: int(-1), end: int(2), type: 'int', name: 'oz' }, ({ oz }: any) => {
    Loop({ start: int(-1), end: int(2), type: 'int', name: 'oy' }, ({ oy }: any) => {
      Loop({ start: int(-1), end: int(2), type: 'int', name: 'ox' }, ({ ox }: any) => {
        const o = vec3(float(ox), float(oy), float(oz));
        const h = wrapHash3(i.add(o), pf);
        const r = o.add(h).sub(f);
        minD.assign(min(minD, dot(r, r)));
      });
    });
  });
  return clamp(float(1.0).sub(sqrt(minD)), float(0.0), float(1.0));
};

export function createCloud3DBakeCompute(tex3D: any, size: number) {
  const total = size * size * size;
  const st3 = storageTexture3D(tex3D).toWriteOnly();
  const invN = float(1.0 / size);
  const nU = uint(size);

  const kernel = Fn(() => {
    const idx = instanceIndex.toUint();
    const x = idx.mod(nU);
    const yz = idx.div(nU);
    const y = yz.mod(nU);
    const z = yz.div(nU);
    const u = vec3(float(x).add(0.5), float(y).add(0.5), float(z).add(0.5)).mul(invN);

    // 4 層週期性 Perlin-like Value FBM
    const p1 = tileValue3(u, 4);
    const p2 = tileValue3(u, 8);
    const p3 = tileValue3(u, 16);
    const p4 = tileValue3(u, 32);
    const pFbm = p1.mul(0.5).add(p2.mul(0.25)).add(p3.mul(0.15)).add(p4.mul(0.1));

    // 3 層週期性 Worley FBM（打造蓬鬆花椰菜雲團結構）
    const w1 = tileWorley3(u, 4);
    const w2 = tileWorley3(u, 8);
    const w3 = tileWorley3(u, 16);
    const wLow = w1.mul(0.625).add(w2.mul(0.25)).add(w3.mul(0.125));
    const wHigh = tileWorley3(u.add(vec3(0.37, 0.19, 0.61)), 12).mul(0.65).add(w3.mul(0.35));

    // Perlin-Worley 主雲形：把 FBM 以 Worley 蓬鬆度重映射
    const baseShape = clamp(pFbm.sub(float(1.0).sub(wLow).mul(0.55)).div(0.72), float(0.0), float(1.0));
    const cumulus = smoothstep(float(0.18), float(0.92), baseShape.mul(0.72).add(wLow.mul(0.36)));

    // 高空捲雲纖維（拉伸 X/Z 軸）
    const uCirrus = vec3(u.x, u.y.mul(0.5), u.z);
    const cirrus = smoothstep(
      float(0.42),
      float(0.88),
      tileValue3(uCirrus.add(vec3(0.11, 0.43, 0.29)), 8).mul(0.6).add(tileValue3(uCirrus, 16).mul(0.4)),
    );

    const opt = clamp(cumulus.mul(0.6).add(wHigh.mul(0.4)), float(0.0), float(1.0));
    textureStore(st3, uvec3(x, y, z), vec4(cumulus, wHigh, cirrus, opt));
  });

  // 使用線性 dispatchSize total（在 3D volume 内用 x/y/z 解碼，避開跨平台 workgroupSize 3D 分派差異）
  return kernel().compute(total);
}
