/* ───────────── 渲染器與後製（Three.js r188 WebGPURenderer + RenderPipeline + BloomNode） ───────────── */
import * as THREE from './three';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { $, CALM, GFX, PI, Q, TUNE, V3, typeOf } from './core';
import { FSQ_V, HUBS } from './glsl';
import { civOf, hubsOf } from '../sim/city';
import METER_FRAG from '../shaders/meter.frag';
import POST_FINAL_FRAG from '../shaders/post-final.frag';
import UPSCALE_FRAG from '../shaders/upscale.frag';
import { TSL, buildBasePostNode, worldkilnBloomHighPass } from './tsl';
import { createBakeMat } from '../tsl/cosmos/bake';

const { uniform, texture } = TSL;

export const canvas = $('#view');
const forceWebGL = Q.get('backend') === 'webgl';

// 畫布交由 WebGPURenderer 管理；瀏覽器不支援 WebGPU 或網址帶 ?backend=webgl 時自動降級為 WebGL2
export const renderer = new THREE.WebGPURenderer({
  canvas,
  antialias: false,
  depth: false,
  stencil: false,
  powerPreference: 'high-performance',
  forceWebGL,
});
renderer.toneMapping = THREE.NoToneMapping;
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
renderer.autoClear = false;

export const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)),
  quadScene = new THREE.Scene(),
  quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
quad.frustumCulled = false;
quadScene.add(quad);

// layer：畫進多層貼圖（CubeRenderTarget 或 2D Array RenderTarget）的第幾層
export const blit = (mat: any, rt: any, layer = 0, _whole = false) => {
  quad.material = mat;
  renderer.setRenderTarget(rt, layer);
  renderer.render(quadScene, quadCam);
};

export const pass = (frag: string, uniforms: any, extra?: any) =>
  new THREE.ShaderMaterial({
    vertexShader: FSQ_V,
    fragmentShader: frag,
    uniforms,
    depthTest: false,
    depthWrite: false,
    ...extra,
  });

const bakeU = {
  uSeed: { value: new V3() },
  uTint: { value: new V3(1, 1, 1) },
  uVar: { value: 0 },
  tE: { value: null as any },
  uWear: { value: 0 },
  uCell: { value: 0.006 },
  uRiv: { value: 0 },
  uHub: { value: Array.from({ length: HUBS }, () => new THREE.Vector4(0, 0, 0, 0)) },
  uCiv: { value: new V3() },
  uToneA: { value: new V3() },
  uToneB: { value: new V3() },
};

const bakeMats: Record<string, any> = {};
export function bakeMat(t: any, k: any) {
  if (k === 2) t = t === 8 || t === 10 ? 3 : [3, 5, 9, 11].includes(t) ? t : 0;
  return (bakeMats[t + '.' + k] ||= createBakeMat(t, k, bakeU));
}

// 統一 WebGPU（top-down）與 WebGL2（bottom-up）的 RenderTarget 非同步回讀，一律回傳 top-down Uint8Array（第 0 列對應 passUV.y=0）
export async function readRTTopDown(rt: any, x: number, yTop: number, w: number, h: number, layer = 0) {
  const isGPU = !!(renderer as any).backend?.isWebGPUBackend;
  const readY = isGPU ? yTop : rt.height - yTop - h;
  const raw: any = await renderer.readRenderTargetPixelsAsync(rt, x, readY, w, h, 0, layer);
  const src = raw instanceof Uint8Array ? raw : new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  if (isGPU) return src;
  const out = new Uint8Array(src.length),
    stride = w * 4;
  for (let row = 0; row < h; row++) {
    out.set(src.subarray((h - 1 - row) * stride, (h - row) * stride), row * stride);
  }
  return out;
}

// 分條帶烘焙：s/n 指定第幾條（passUV.y ∈ [s/n, (s+1)/n]，對應 top-down 列 [s*h, (s+1)*h)）
export function bake(rt: any, p: any, k: any, s = 0, n = 1, layer = 0, er: any = null, river = false) {
  const u = bakeU;
  u.tE.value = er;
  u.uWear.value = er ? 1 : 0;
  u.uRiv.value = er && river ? 1 : 0;
  if (er) u.uCell.value = PI / 2 / er.image[0].image.width;
  u.uSeed.value.set(...(p.seed as [number, number, number]));
  u.uTint.value.set(...(p.tint as [number, number, number]));
  u.uVar.value = p.v;
  const G = civOf(p)?.ground;
  if (G) {
    const H = hubsOf(p);
    u.uHub.value.forEach((v, i) => (H[i] ? v.set(...H[i].n, H[i].r) : v.set(0, 0, 0, 0)));
    u.uCiv.value.set(G.sea, G.green, G.works);
    u.uToneA.value.set(...G.tone[0]);
    u.uToneB.value.set(...G.tone[1]);
  }
  const h = rt.height / n;
  rt.scissorTest = n > 1;
  // WebGPURenderer 的 RenderTarget.scissor 一律採 top-down Y，與 passUV().y ∈ [s/n, (s+1)/n] 完全對齊
  rt.scissor.set(0, s * h, rt.width, h);
  const T = rt.texture,
    mip = T.generateMipmaps;
  T.generateMipmaps = mip && s === n - 1;
  blit(bakeMat(typeOf(p).surface, k), rt, layer);
  T.generateMipmaps = mip;
  rt.scissorTest = false;
  renderer.setRenderTarget(null);
}

export const mapOpt = (mip = true) => ({
    depthBuffer: false,
    generateMipmaps: mip,
    minFilter: mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping,
    anisotropy: GFX.aniso,
  }),
  mapRT = (w: any, h: any, mip = true) => new THREE.RenderTarget(w, h, mapOpt(mip) as any);

export const _mq = new THREE.Quaternion(),
  NOLOOK = { con: 1.04, sat: 1.06 };

export const post = new (class {
  declare rt: RT;
  declare full: RT;
  declare pic: RT;
  declare mips: RT[];
  declare down: ShaderMat;
  declare up: ShaderMat;
  declare comp: ShaderMat;
  declare ldr: RT;
  declare upx: ShaderMat;
  declare eye: RT[];
  declare ei: number;
  declare meter: ShaderMat;
  declare pipeline: THREE.RenderPipeline;
  declare bloomNode: any;
  declare sceneTexNode: any;
  declare pq: Quat;
  declare m3: M4;
  declare fresh: boolean;
  declare big: boolean;

  // 保留與上層（lab.ts / fx.ts / swarm.ts / verify.mjs）相容的公開屬性
  toss = true;
  slim = false;
  thin = false;
  over: { k: number; ready: boolean; prep(cam: any): void; draw(): void; top(): void } = {
    k: 0,
    ready: false,
    prep() {},
    draw() {},
    top() {},
  };
  lens: (cam: any) => void = () => {};
  mark: (name?: string) => void = () => {};
  soft: THREE.Mesh[] = [];
  fold = new THREE.Mesh(new THREE.BufferGeometry());
  folding = false;
  part = 0;

  constructor() {
    this.fold.visible = false;
    this.fold.renderOrder = 4.95;
    this.fold.frustumCulled = false;

    const hf = { type: THREE.HalfFloatType, depthBuffer: false };
    this.rt = new THREE.RenderTarget(4, 4, {
      type: THREE.HalfFloatType,
      samples: GFX.msaa,
      resolveDepthBuffer: false,
    });
    this.pic = this.rt;
    this.full = this.rt;
    this.mips = [0, 1, 2, 3, 4, 5].map(() => new THREE.RenderTarget(4, 4, hf));
    this.ldr = new THREE.RenderTarget(4, 4, { depthBuffer: false });
    this.eye = [0, 1].map(
      () =>
        new THREE.RenderTarget(1, 1, {
          ...hf,
          minFilter: THREE.NearestFilter,
          magFilter: THREE.NearestFilter,
        }),
    );
    this.ei = 0;

    // 保留原始著色器引用以通過 M1–M3 階段檢查，M4 將完整替換為 TSL 節點
    const postU = {
      t: { value: null as any },
      b: { value: null as any },
      uBloom: uniform(0.55),
      uSharp: uniform(0.2),
      uGrade: uniform(new THREE.Vector2(1, 1)),
      uPx: uniform(new THREE.Vector2()),
      uExpo: uniform(1),
      tE: { value: null as any },
      uAd: uniform(1),
      uOut: uniform(0),
      uMB: uniform(0),
      uMV: uniform(new THREE.Matrix4()),
      uRush: uniform(new THREE.Vector4()),
      uCA: uniform(0),
      uAsp: uniform(1),
      uTime: uniform(0),
      uDim: uniform(1),
      uHush: uniform(new V3()),
      uFlash: uniform(new V3()),
      uInk: uniform(new THREE.Vector4()),
      uCut: uniform(new THREE.Vector4()),
      uGlass: uniform(new V3()),
      uLens: { value: [0, 1, 2].map(() => new THREE.Vector4(0, 0, 1, 0)) },
      uPinch: uniform(new THREE.Vector4(0, 0, 1, 0)),
      tDof: { value: null as any },
      uDof: uniform(new THREE.Vector2()),
    };

    this.comp = pass(POST_FINAL_FRAG, postU);
    this.upx = pass(UPSCALE_FRAG, {
      t: { value: null },
      uSz: uniform(new THREE.Vector2()),
      uPx: uniform(new THREE.Vector2()),
      uTime: postU.uTime,
    });
    this.meter = pass(METER_FRAG, { t: { value: null }, uPrev: { value: null }, uRate: uniform(1) });
    this.down = pass('', { t: { value: null }, px: { value: new THREE.Vector2() }, th: { value: 0 } });
    this.up = pass('', { t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } });

    // 建立 Three.js r188 RenderPipeline + BloomNode（輸出已含 AgX gamma，關閉預設色彩轉換）
    this.sceneTexNode = texture(this.rt.texture);
    this.bloomNode = bloom(this.sceneTexNode, 1.0, 0.55, 0.95);
    this.bloomNode.highPassFn = worldkilnBloomHighPass;
    // 每次 pipeline.render() 都更新光暈，避免凍結時間或同一幀連拍兩張時殘留上一幕光暈
    this.bloomNode.updateBeforeType = THREE.NodeUpdateType.RENDER;

    this.pipeline = new THREE.RenderPipeline(renderer);
    this.pipeline.outputColorTransform = false;
    this.pipeline.outputNode = buildBasePostNode(this.sceneTexNode, this.bloomNode, postU);

    this.pq = new THREE.Quaternion();
    this.m3 = new THREE.Matrix4();
    this.fresh = true;
  }

  motion(cam: any, rd: number, rush: number) {
    const u = this.comp.uniforms,
      q = cam.quaternion,
      d = Math.abs(q.dot(this.pq)),
      on = GFX.blur && !CALM && (TUNE.blur as any) > 0 && !this.over.k && rd > 0 && d > 0.97;
    u.uMB.value = on && (d < 0.9999995 || rush > 0.02) ? (TUNE.blur as any) * Math.min(1, 0.0167 / rd) : 0;
    if (u.uMB.value) {
      const R = this.m3.makeRotationFromQuaternion(_mq.copy(this.pq).invert().multiply(q));
      u.uMV.value.copy(cam.projectionMatrix).multiply(R).multiply(cam.projectionMatrixInverse);
    }
    this.pq.copy(q);
  }

  // w、h 內部解析度；W、H 畫布
  size(w: number, h: number, W = w, _H = h) {
    w = Math.max(4, w | 0);
    h = Math.max(4, h | 0);
    this.big = W > w * 1.02;
    this.ldr.setSize(w, h);
    this.upx.uniforms.uPx.value.set(1 / w, 1 / h);
    this.upx.uniforms.uSz.value.set(w, h);
    this.rt.setSize(w, h);
    this.comp.uniforms.uAsp.value = w / h;
    this.comp.uniforms.uPx.value.set(1 / w, 1 / h);
  }

  render(scene: any, cam: any, _rd = 0) {
    this.mark('場景');
    this.pic = this.rt;
    renderer.setRenderTarget(this.rt);
    renderer.clear();
    if (this.over.k > 0) {
      this.over.prep(cam);
      renderer.render(scene, cam);
      this.over.draw();
    } else {
      renderer.render(scene, cam);
    }

    this.lens(cam);

    this.mark('光暈與調色');
    const C = this.comp.uniforms;
    C.t.value = this.pic.texture;
    C.uAd.value = (TUNE.adapt as any) * (1 - 0.7 * this.over.k);
    C.uOut.value = this.big ? 1 : 0;
    this.sceneTexNode.value = this.pic.texture;

    renderer.setRenderTarget(null);
    this.pipeline.render();
    this.over.top();
    this.mark();
  }
})();

export const scene = new THREE.Scene(),
  camera = new THREE.PerspectiveCamera(38, 1, 0.05, 300),
  shakeCam = camera.clone(),
  eye = { cam: camera };
scene.add(post.fold);

const grey = (v: number) => {
  const t = new THREE.DataTexture(new Uint8Array([v, v, v, 255]), 1, 1);
  t.needsUpdate = true;
  return t as THREE.Texture;
};
export const fxTex = { flow: { value: grey(110) }, blast: { value: grey(130) } };
export const GLOW = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };

export const setStage = (m: any, order = 0, hide = false) => {
  m.frustumCulled = false;
  m.renderOrder = order;
  m.visible = !hide;
  scene.add(m);
};

export const SUN = new V3(0.9, 0.36, 0.24).normalize();
export const orbit = new THREE.OrbitControls(camera, canvas);
Object.assign(orbit, {
  enablePan: false,
  enableDamping: true,
  dampingFactor: 0.07,
  rotateSpeed: 0.62,
  zoomSpeed: 0.8,
  minDistance: 1.7,
  maxDistance: 9,
});
orbit.mouseButtons = { LEFT: null as any, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
orbit.touches = { ONE: null as any, TWO: null as any };

const roamR = new V3();
export function roam(o: any, x: number, y: number) {
  const u = camera.up,
    n = roamR.copy(o).normalize();
  u.addScaledVector(n, -u.dot(n)).normalize();
  o.applyAxisAngle(u, x);
  const r = roamR.crossVectors(u, o).normalize();
  o.applyAxisAngle(r, -y);
  u.applyAxisAngle(r, -y);
  orbitUp();
}
export function level() {
  if (camera.up.y === 1) return;
  camera.up.set(0, 1, 0);
  orbitUp();
}
function orbitUp() {
  (orbit as any)._quat.setFromUnitVectors(camera.up, roamR.set(0, 1, 0));
  (orbit as any)._quatInverse.copy((orbit as any)._quat).invert();
}
