/* ───────────── 天空背景 ─────────────
   銀河與星雲：底圖跟著飛船的位置重烤，細節圖開場烤一次，最近的殘骸自己一張。 */
import * as THREE from './three';
import * as Sim from '../sim/index';
import { GFX, TUNE, V3, sstep } from './core';
import { blit, renderer, scene } from './render';
import { U, vec4s } from './planet';
import { viewU } from './space';
import { createSkyBakeMat, createSkyDetailMat, createSkyHuskMat, createSkyMat } from '../tsl/cosmos/sky';
import { G2W, W2G } from './rig';

/* 天空：從飛船所在位置對銀河密度做體積光線步進，分條帶逐幀更新並交叉淡入 */
const SKYW = GFX.sky,
  skies = [0, 1].map(
    () =>
      new THREE.WebGLRenderTarget(SKYW, SKYW / 2, {
        type: THREE.HalfFloatType,
        depthBuffer: false,
        wrapS: THREE.RepeatWrapping,
      }),
  );
export const skyBake = createSkyBakeMat({
  uPos: { value: new V3() },
  uW: { value: W2G },
  uNn: { value: 0 },
  uNt: { value: [0, 0, 0] },
  uNo: { value: vec4s(3) },
  uNs: { value: vec4s(3) },
  uNq: { value: vec4s(3) },
  ...Object.fromEntries(['uNa', 'uNb', 'uNc'].map(k => [k, { value: [0, 1, 2].map(() => new V3()) }])),
});
/* 天空的細節圖：六面、方向固定，開場烤一次。底圖跟著飛船的位置重烤，只能做得很粗；細的部分全部放在這裡 */
export const heaven = {
  rt: new THREE.WebGLCubeRenderTarget(GFX.star, {
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
  }),
  m: createSkyDetailMat({ uFace: { value: 0 }, uW: { value: W2G }, uGL: { value: 0 } }),
  bake() {
    const T = this.rt.texture as any;
    this.m.uniforms.uGL.value = (renderer as any).backend?.isWebGPUBackend ? 0 : 1;
    for (let i = 0; i < 6; i++) {
      // 同 render.ts：必須保持 generateMipmaps=true 讓 WebGPU 第 0 面即配置完整 mipLevelCount，改以 mipmapsAutoUpdate 延後到第 6 面才一次生成
      T.mipmapsAutoUpdate = i === 5;
      this.m.uniforms.uFace.value = i;
      blit(this.m, this.rt, i);
    }
    T.mipmapsAutoUpdate = true;
    renderer.setRenderTarget(null);
  },
};
/* 最近的超新星殘骸：自己一張圖，直接貼在天空上。離得夠近（佔滿天空）時交還給底圖畫 */
export const husk = {
  rt: new THREE.WebGLRenderTarget(768, 768, {
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
  }),
  m: createSkyHuskMat({
    uX: { value: new V3() },
    uY: { value: new V3() },
    uD: { value: new V3() },
    uS: { value: new V3() },
    uCa: { value: new V3() },
    uCb: { value: new V3() },
    uF: { value: 2.6 },
  }),
  u: {
    uHd: { value: new V3(0, 0, -1) },
    uHx: { value: new V3() },
    uHy: { value: new V3() },
    uHa: { value: 0 },
  },
  n: null as null | Sim.Nebula,
  from: new V3(),
  z: new V3(),
  /** 離中心幾個半徑時由底圖接手：0 全由底圖畫、1 全由這張畫 */
  far: (n: Sim.Nebula, d: number) => sstep(1.7, 2.6, d / n.R),
  /** 換一座，或看過去的角度偏了三度就重烤 */
  pick(L: ReturnType<typeof Sim.nebulaeNear>) {
    this.n = L.find(o => o.n.kind.shell)?.n || null;
  },
  tick(g: any) {
    const n = this.n,
      u = this.u;
    if (!n) return void (u.uHa.value = 0);
    const d = this.z.set(n.x - g.x, n.y - g.y, n.z - g.z).length(),
      k = this.far(n, d) * sstep(Sim.FAR, Sim.FAR * 0.6, d);
    u.uHa.value = k * 0.6;
    if (k <= 0) return;
    const z = this.z.divideScalar(d),
      { uX, uY, uD, uS, uCa, uCb, uF } = this.m.uniforms,
      t = Math.sqrt(1 - (n.R / d) ** 2) / (n.R / d);
    uX.value.set(0, 1, 0).cross(z).normalize();
    uY.value.copy(z).cross(uX.value);
    u.uHd.value.copy(z).applyMatrix3(G2W);
    u.uHx.value.copy(uX.value).applyMatrix3(G2W).multiplyScalar(t);
    u.uHy.value.copy(uY.value).applyMatrix3(G2W).multiplyScalar(t);
    if (this.done === n && z.dot(this.from) > 0.9986) return;
    this.done = n;
    this.from.copy(z);
    uD.value.copy(z);
    uS.value.copy(n.seed);
    uCa.value.set(...n.kind.col[0]);
    uCb.value.set(...n.kind.col[1]);
    uF.value = n.kind.freq * 0.62;
    blit(this.m, this.rt);
    renderer.setRenderTarget(null);
  },
  done: null as null | Sim.Nebula,
};
export const skyU = {
  ...viewU,
  ...husk.u,
  tHk: { value: husk.rt.texture },
  tK: { value: heaven.rt.texture },
  uDeep: { value: 1 },
  t0: { value: skies[0].texture },
  t1: { value: skies[1].texture },
  uMix: { value: 0 },
  tN: U.tN,
};
export const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), createSkyMat(skyU));
sky.frustumCulled = false;
sky.renderOrder = 50;
/* 實體都畫完才畫天空（深度在最遠處），被擋住的像素就不用算 */ scene.add(sky);
export const skyJob = {
  cur: 0,
  at: new V3(1e9, 0, 0),
  row: -1,
  to: new V3(),
  /** 分幾條烤：天上有星雲時多分幾條，每一幀的負擔才不會變重 */
  N: 8,
  /** 離上次烤的地方多遠（光年）就要重烤。靠近星雲時要更勤快，才看得出它越來越近 */
  far: 150,
  begin(g: any) {
    this.to.copy(g);
    this.row = 0;
    const L = Sim.nebulaeNear(g).slice(0, 3),
      u = skyBake.uniforms;
    this.N = (L.length ? 16 : 8) * Math.max(1, (SKYW / 1024) ** 2); // 每條的像素數固定，貼圖大就多分幾幀
    this.far = Math.min(
      150 + Math.abs(g.y) * 0.03,
      ...L.map(({ n, d }) => Math.max(n.R * 0.05, Math.abs(d - n.R) * 0.07)),
    );
    u.uNn.value = L.length;
    // 遠的先畫，近的疊在前面
    husk.pick(L);
    L.sort((a, b) => b.d - a.d).forEach(({ n, d, k: k0 }, i) => {
      const k = n === husk.n ? k0 * (1 - husk.far(n, d)) : k0;
      const { kind: K, R, seed: s } = n;
      u.uNo.value[i].set((g.x - n.x) / R, (g.y - n.y) / R, (g.z - n.z) / R, k);
      u.uNs.value[i].set(s.x, s.y, s.z, K.freq);
      u.uNt.value[i] = K.thick;
      u.uNq.value[i].set(K.fil, K.hole, K.shell, K.dust);
      [u.uNa, u.uNb, u.uNc].forEach((c, j) => c.value[i].set(...K.col[j]));
    });
  },
  strip() {
    const rt = skies[1 - this.cur],
      h = rt.height / this.N;
    rt.scissorTest = true;
    rt.scissor.set(0, this.row * h, rt.width, h);
    skyBake.uniforms.uPos.value.copy(this.to).multiplyScalar(1e-3);
    blit(skyBake, rt);
    renderer.setRenderTarget(null);
    if (++this.row >= this.N) {
      this.row = -1;
      this.at.copy(this.to);
      this.cur = 1 - this.cur;
      this.fade = 0;
    }
  },
  update(g: any, rd: number, all?: any) {
    skyU.uDeep.value = TUNE.deep;
    husk.tick(g);
    if (this.fade < 1) {
      this.fade = Math.min(1, this.fade + rd * 5);
      skyU.uMix.value = this.cur ? this.fade : 1 - this.fade;
      if (!all) return;
    }
    if (this.row < 0 && g.distanceTo(this.at) > this.far) this.begin(g);
    if (this.row >= 0)
      do this.strip();
      while (all && this.row >= 0);
    if (all) {
      this.fade = 1;
      skyU.uMix.value = this.cur;
    }
  },
  fade: 1,
};
