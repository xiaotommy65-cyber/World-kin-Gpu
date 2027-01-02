/* ───────────── 光暈：不經過引擎，自己錄 ─────────────
   往下縮六層、往上疊五層，每張畫面都是同樣的十一道，參數也不變。走引擎的話每一道都要重新比對材質、更新參數，
   佔掉程式端近三分之一的時間。這裡直接把十一道錄進同一份指令，公式和 tsl/post/pipeline.ts 的
   createBloomDownMat、createBloomUpMat 一樣（WebGL2 備援還在用那兩支，改了要兩邊一起改）。 */
import type * as THREE from './three';
import { aaa } from './aaa';

const HEAD = `
struct P { px: vec2f, th: f32, soft: f32 }
@group(0) @binding(0) var s: sampler;
@group(0) @binding(1) var t: texture_2d<f32>;
@group(0) @binding(2) var<uniform> p: P;
struct V { @builtin(position) at: vec4f, @location(0) uv: vec2f }
@vertex fn vs(@builtin(vertex_index) i: u32) -> V {
  let c = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return V(vec4f(c.x * 2.0 - 1.0, 1.0 - c.y * 2.0, 0.0, 1.0), c);
}
fn g(u: vec2f, x: f32, y: f32) -> vec3f { return textureSampleLevel(t, s, u + p.px * vec2f(x, y), 0.0).rgb; }
`;
const DOWN = `${HEAD}
@fragment fn fs(v: V) -> @location(0) vec4f {
  let u = v.uv;
  var c = (g(u, 0.0, 0.0) * 4.0 + g(u, 1.0, 1.0) + g(u, -1.0, -1.0) + g(u, 1.0, -1.0) + g(u, -1.0, 1.0)) / 8.0;
  if (p.th > 0.0) {
    let l = max(c.r, max(c.g, c.b));
    c = min(max(c, vec3f(0.0)) * smoothstep(p.th * 0.55, p.th * 1.6, l), vec3f(14.0));
    c = mix(c, c / (1.0 + c * 0.22), p.soft);
  }
  return vec4f(c, 1.0);
}`;
const UP = `${HEAD}
@fragment fn fs(v: V) -> @location(0) vec4f {
  let u = v.uv;
  let a = g(u, -1.0, -1.0) + g(u, 1.0, -1.0) + g(u, -1.0, 1.0) + g(u, 1.0, 1.0);
  let b = g(u, -1.0, 0.0) + g(u, 1.0, 0.0) + g(u, 0.0, -1.0) + g(u, 0.0, 1.0);
  return vec4f((a + b * 2.0 + g(u, 0.0, 0.0) * 4.0) / 16.0 * 0.82, 1.0);
}`;

type RT = THREE.RenderTarget;
type Backend = {
  device?: GPUDevice;
  isWebGPUBackend?: boolean;
  get(o: unknown): { texture?: GPUTexture };
  initTimestampQuery(ctx: object, d: GPURenderPassDescriptor): void;
};
/** 一道：從哪張讀、畫到哪張 */
type Step = {
  from?: GPUTexture;
  to?: GPUTexture;
  buf: GPUBuffer;
  nums: Float32Array;
  bind?: GPUBindGroup;
  pass?: GPURenderPassDescriptor;
  ctx: object;
};

export class Glow {
  private down!: GPURenderPipeline;
  private up!: GPURenderPipeline;
  private tap!: GPUSampler;
  private steps: Step[] = [];
  private B: Backend;
  private d: GPUDevice;
  private constructor(
    private R: { backend: unknown; initRenderTarget(t: RT): void },
    private mips: RT[],
  ) {
    this.B = R.backend as Backend;
    this.d = this.B.device!;
  }
  /** 備好了才回傳；備援模式回傳 null，照舊走引擎 */
  static async make(R: Glow['R'], mips: RT[]) {
    const B = R.backend as Backend;
    if (!B.isWebGPUBackend || !B.device) return null;
    const G = new Glow(R, mips),
      d = B.device;
    R.initRenderTarget(mips[0]);
    const format = B.get(mips[0].texture).texture!.format,
      add: GPUBlendComponent = { srcFactor: 'one', dstFactor: 'one' };
    const pipe = (code: string, blend?: GPUBlendState) => {
      const module = d.createShaderModule({ code });
      return d.createRenderPipelineAsync({
        layout: 'auto',
        vertex: { module },
        fragment: { module, targets: [{ format, blend }] },
      });
    };
    [G.down, G.up] = await Promise.all([pipe(DOWN), pipe(UP, { color: add, alpha: add })]);
    G.tap = d.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    G.steps = Array.from({ length: mips.length * 2 - 1 }, () => ({
      buf: d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
      nums: new Float32Array(4).fill(-1),
      ctx: {},
    }));
    return G;
  }
  private step(e: GPUCommandEncoder, i: number, src: RT, dst: RT, up: boolean, th = 0) {
    const S = this.steps[i],
      B = this.B;
    if (!B.get(dst.texture).texture) this.R.initRenderTarget(dst);
    const from = B.get(src.texture).texture!,
      to = B.get(dst.texture).texture!,
      n = [1 / src.width, 1 / src.height, th, aaa.on ? 1 : 0];
    if (n.some((v, k) => Math.fround(v) !== S.nums[k])) {
      S.nums.set(n);
      this.d.queue.writeBuffer(S.buf, 0, S.nums);
    }
    if (S.from !== from) {
      S.from = from;
      S.bind = this.d.createBindGroup({
        layout: (up ? this.up : this.down).getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: this.tap },
          { binding: 1, resource: from.createView({ baseMipLevel: 0, mipLevelCount: 1 }) },
          { binding: 2, resource: { buffer: S.buf } },
        ],
      });
    }
    if (S.to !== to) {
      S.to = to;
      S.pass = {
        colorAttachments: [
          { view: to.createView(), loadOp: up ? 'load' : 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] },
        ],
      };
    }
    B.initTimestampQuery(S.ctx, S.pass!); // 效能測試要量得到這幾道
    const p = e.beginRenderPass(S.pass!);
    p.setPipeline(up ? this.up : this.down);
    p.setBindGroup(0, S.bind!);
    p.draw(3);
    p.end();
  }
  /** mid 在縮完、還沒疊回去時跑：它走引擎，所以前後要分成兩份指令 */
  draw(src: RT, mid?: () => void) {
    const M = this.mips;
    let e = this.d.createCommandEncoder();
    M.forEach((m, i) => this.step(e, i, i ? M[i - 1] : src, m, false, i ? 0 : 0.95));
    this.d.queue.submit([e.finish()]);
    mid?.();
    e = this.d.createCommandEncoder();
    for (let i = M.length - 1; i > 0; i--) this.step(e, M.length + i - 1, M[i], M[i - 1], true);
    this.d.queue.submit([e.finish()]);
  }
}
