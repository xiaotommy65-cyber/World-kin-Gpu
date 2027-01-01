/* ───────────── D6：GPU Compute 零延遲熔岩熱擴散控制器（mobile 256 / desktop+ultra 512） ───────────── */
import * as THREE from './three';
import { aaa, aaaCfg, aaaU } from './aaa';
import { gpuCompute } from './compute';
import { MAX_LAVA_HITS, createLavaCompute, type LavaComputeNodes } from '../tsl/cosmos/lava-compute';

interface LavaHit {
  u: number;
  v: number;
  r: number;
  heat: number;
}

function makeLavaTex(w: number, h: number, StorageTex: any) {
  const t = new StorageTex(w, h);
  t.type = THREE.HalfFloatType;
  t.format = THREE.RGBAFormat;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

export const lavaCompute = {
  ready: false,
  failed: false,
  width: 0,
  height: 0,
  idx: 0,
  activeUntil: 0,
  needClear: false,
  queue: [] as LavaHit[],
  tex: [null as any, null as any],
  nodes: null as LavaComputeNodes | null,

  init(): boolean {
    if (this.ready) return true;
    const w = aaaCfg.lavaRes;
    if (this.failed || !aaa.on || !gpuCompute.supported || w <= 0) return false;
    const StorageTex = (THREE as any).StorageTexture;
    if (!StorageTex) {
      this.failed = true;
      return false;
    }
    try {
      const h = w >> 1;
      const tA = makeLavaTex(w, h, StorageTex);
      const tB = makeLavaTex(w, h, StorageTex);
      this.tex = [tA, tB];
      this.width = w;
      this.height = h;
      this.nodes = createLavaCompute(tA, tB, w, h);
      this.needClear = true;
      aaaU.tLava.value = tA;
      aaaU.uLavaGPU.value = 1;
      this.ready = true;
      return true;
    } catch (err) {
      console.warn('Lava compute init skipped:', err);
      this.failed = true;
      aaaU.uLavaGPU.value = 0;
      return false;
    }
  },

  /** 在武器撞擊星球表面 n (局部單位向量) 時注入零延遲熔岩熱源 */
  inject(n: { x: number; y: number; z: number }, r = 0.04, heat = 1.0) {
    if (!aaa.on || !gpuCompute.supported || aaaCfg.lavaRes <= 0 || heat <= 0.01) return;
    if (!this.init()) return;
    const len = Math.hypot(n.x, n.y, n.z) || 1;
    const nx = n.x / len;
    const ny = Math.max(-1, Math.min(1, n.y / len));
    const nz = n.z / len;
    // 對齊 planet.ts ctx.uvAt(p)：u = fract(atan(z, -x)/(2π)), v = 1 - acos(y)/π
    let u = Math.atan2(nz, -nx) / (Math.PI * 2);
    u = u - Math.floor(u);
    const v = 1 - Math.acos(ny) / Math.PI;
    this.queue.push({ u, v, r: Math.max(0.012, Math.min(r * 0.65, 0.24)), heat: Math.min(heat * 1.15, 2.2) });
    if (this.queue.length > MAX_LAVA_HITS) this.queue.shift();
    this.activeUntil = performance.now() + 45000;
  },

  clear() {
    this.queue.length = 0;
    this.activeUntil = 0;
    if (this.ready) this.needClear = true;
  },

  update(dt: number) {
    if (!this.ready || !this.nodes) return;
    if (!this.needClear && !this.queue.length && performance.now() > this.activeUntil) return;

    // 這一幀要清空的話，剛打的先留著下一幀再寫：不留，每顆星球的第一波轟炸就沒有餘熱
    const n = this.needClear ? 0 : Math.min(this.queue.length, MAX_LAVA_HITS);
    this.nodes.uHitCount.value = n;
    for (let i = 0; i < n; i++) {
      const h = this.queue.shift()!;
      this.nodes.uHits[i].set(h.u, h.v, h.r, h.heat);
    }
    this.nodes.uClear.value = this.needClear ? 1.0 : 0.0;
    this.needClear = false;
    this.nodes.uDt.value = Math.max(0.0, Math.min(dt || 0.016, 0.05));

    const pass = this.idx === 0 ? this.nodes.passAtoB : this.nodes.passBtoA;
    gpuCompute.dispatch(pass);
    this.idx = 1 - this.idx;
    aaaU.tLava.value = this.tex[this.idx];
  },
};
