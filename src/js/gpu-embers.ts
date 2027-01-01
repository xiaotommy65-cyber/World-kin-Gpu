/* ───────────── D5：GPU Compute 火雨粒子池控制器（mobile 16K / desktop 98K / ultra 196K） ───────────── */
import * as THREE from './three';
import { aaa, aaaCfg } from './aaa';
import { gpuCompute } from './compute';
import { world } from './planet';
import { MAX_BURSTS, createGPUEmbers, type GPUEmberNodes } from '../tsl/combat/gpu-embers';

/** 一顆最久活幾秒（著色器裡是 1.1 + 3.4，多留一點） */
const LIFE = 4.6;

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
  /** 從第一顆到現在總共生了幾顆；環形池的位置是它除以 max 的餘數 */
  head: 0,
  /** 還活著的幾批：從第幾顆開始、模擬時間到幾秒全部燒完 */
  live: [] as { from: number; until: number }[],
  clock: 0,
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
  },

  /** 每幀派發 GPU 物理更新。只算、只畫還活著的那一段：一次爆發最多幾千顆，整池有十萬顆。全部燒完就休眠 */
  update(dt: number, solid: boolean) {
    if (!this.ready || !this.nodes || !this.mesh) return;
    const N = this.nodes,
      step = Math.max(0.0, Math.min(dt || 0.016, 0.05)),
      n = Math.min(this.queue.length, MAX_BURSTS);
    this.clock += step; // 用模擬的秒數記，不看時鐘：卡頓時粒子走得慢，也不會提早消失
    while (this.live.length && this.live[0].until < this.clock) this.live.shift();
    for (let i = 0; i < n; i++) {
      const b = this.queue.shift()!;
      this.live.push({ from: this.head, until: this.clock + LIFE });
      N.uBurstRange[i].set(this.head, this.head + b.count, b.spread, this.seed++);
      this.head += b.count;
      N.uBurstPos[i].set(b.x, b.y, b.z, b.size);
      N.uBurstCol[i].set(b.r, b.g, b.b, b.speed);
    }
    this.mesh.visible = this.live.length > 0;
    if (!this.live.length) return void (this.head = 0);
    // 起點落在池子裡的哪一格、連著幾顆。滿了就蓋掉最舊的
    const from = Math.max(this.live[0].from, this.head - this.max),
      count = this.head - from;
    for (let i = 0; i < n; i++) {
      N.uBurstRange[i].x -= from;
      N.uBurstRange[i].y -= from;
    }
    N.uBurstCount.value = n;
    N.uFrom.value = from % this.max;
    N.computeNode.count = (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = count;
    N.uDt.value = step;
    this.nodes.uSolid.value = solid ? 1.0 : 0.0;
    gpuCompute.dispatch(this.nodes.computeNode);
  },

  /** 切換星球時快速清除舊火雨顯示 */
  clear() {
    this.queue.length = 0;
    this.live.length = this.head = 0;
    if (this.mesh) this.mesh.visible = false;
  },
};
