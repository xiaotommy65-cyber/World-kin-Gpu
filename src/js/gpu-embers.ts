/* ───────────── D5：GPU Compute 火雨粒子池控制器（mobile 16K / desktop 98K / ultra 196K） ───────────── */
import * as THREE from './three';
import { aaa, aaaCfg } from './aaa';
import { gpuCompute } from './compute';
import { world } from './planet';
import { MAX_BURSTS, createGPUEmbers, type GPUEmberNodes } from '../tsl/combat/gpu-embers';

interface QueuedBurst {
  x: number;
  y: number;
  z: number;
  count: number;
  r: number;
  g: number;
  b: number;
  speed: number;
  size: number;
  spread: number;
}

export const gpuEmbers = {
  ready: false,
  failed: false,
  max: 0,
  cursor: 0,
  activeUntil: 0,
  seed: 1,
  queue: [] as QueuedBurst[],
  mesh: null as THREE.Mesh | null,
  nodes: null as GPUEmberNodes | null,

  init(): boolean {
    if (this.ready) return true;
    const max = aaaCfg.emberMax;
    if (this.failed || !aaa.on || !gpuCompute.supported || max <= 0) return false;
    try {
      const posSpec = gpuCompute.createFloatBuffer(max, 4);
      const velSpec = gpuCompute.createFloatBuffer(max, 4);
      const colSpec = gpuCompute.createFloatBuffer(max, 4);

      this.nodes = createGPUEmbers(posSpec.attr, velSpec.attr, colSpec.attr, max);

      const geo = new THREE.InstancedBufferGeometry();
      geo.setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3),
      );
      geo.setIndex([0, 1, 2, 0, 2, 3]);
      geo.instanceCount = max;

      const mesh = new THREE.Mesh(geo, this.nodes.material);
      mesh.frustumCulled = false;
      mesh.renderOrder = 6.2;
      mesh.visible = false;
      world.add(mesh);

      this.mesh = mesh;
      this.max = max;
      this.ready = true;
      return true;
    } catch (err) {
      console.warn('GPU embers init skipped:', err);
      this.failed = true;
      return false;
    }
  },

  /** 排入一次 GPU 火雨爆發（座標為行星局部座標 world local） */
  emit(
    pos: { x: number; y: number; z: number },
    count: number,
    col: [number, number, number] = [1.4, 0.52, 0.14],
    speed = 0.28,
    size = 0.0085,
    spread = 0.015,
  ) {
    if (!aaa.on || !gpuCompute.supported || aaaCfg.emberMax <= 0) return;
    if (!this.init()) return;
    const cap = Math.max(128, Math.min(count | 0, Math.floor(this.max * 0.45)));
    this.queue.push({
      x: pos.x,
      y: pos.y,
      z: pos.z,
      count: cap,
      r: col[0],
      g: col[1],
      b: col[2],
      speed,
      size,
      spread,
    });
    if (this.queue.length > MAX_BURSTS) this.queue.shift();
    this.activeUntil = performance.now() + 5600;
  },

  /** 每幀派發 GPU 物理更新（靜默 5.6 秒後自動休眠，0.00 ms 待機耗時） */
  update(dt: number, solid: boolean) {
    if (!this.ready || !this.nodes || !this.mesh) return;
    const alive = this.queue.length > 0 || performance.now() < this.activeUntil;
    this.mesh.visible = alive;
    if (!alive) return;

    const n = Math.min(this.queue.length, MAX_BURSTS);
    this.nodes.uBurstCount.value = n;
    for (let i = 0; i < n; i++) {
      const b = this.queue.shift()!;
      const start = this.cursor;
      let end = start + b.count;
      if (end > this.max) {
        this.cursor = 0;
        end = Math.min(b.count, this.max);
        this.nodes.uBurstRange[i].set(0, end, b.spread, this.seed++);
        this.cursor = end % this.max;
      } else {
        this.nodes.uBurstRange[i].set(start, end, b.spread, this.seed++);
        this.cursor = end % this.max;
      }
      this.nodes.uBurstPos[i].set(b.x, b.y, b.z, b.size);
      this.nodes.uBurstCol[i].set(b.r, b.g, b.b, b.speed);
    }

    this.nodes.uDt.value = Math.max(0.0, Math.min(dt || 0.016, 0.05));
    this.nodes.uSolid.value = solid ? 1.0 : 0.0;
    gpuCompute.dispatch(this.nodes.computeNode);
  },

  /** 切換星球時快速清除舊火雨顯示 */
  clear() {
    this.queue.length = 0;
    this.activeUntil = 0;
    if (this.mesh) this.mesh.visible = false;
  },
};
