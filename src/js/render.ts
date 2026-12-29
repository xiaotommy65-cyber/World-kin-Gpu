/* ───────────── 渲染器與後製（Three.js r188 WebGPURenderer + RenderPipeline + BloomNode） ───────────── */
import * as THREE from './three';
import * as TSL from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { $, CALM, GFX, PI, Q, TUNE, V3, typeOf } from './core';
import { aaa } from './aaa';
import { HUBS } from './glsl';
import { civOf, hubsOf } from '../sim/city';
import { createBakeMat } from '../tsl/cosmos/bake';
import { createGTAOBlurMat, createGTAOMat } from '../tsl/post/gtao';
import { createGodRaysMat } from '../tsl/post/godrays';
import {
  buildPostFinalNode,
  createMeterMat,
  createUpscaleMat,
  worldkilnBloomHighPass,
} from '../tsl/post/pipeline';

const { texture } = TSL as any;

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
  _rayV = new V3(),
  _rayF = new V3(),
  NOLOOK = { con: 1.04, sat: 1.06 };

export const post = new (class {
  declare rt: RT;
  declare rtD: RT;
  declare aoRaw: RT;
  declare aoBlur: RT;
  declare raysRT: RT;
  declare gtaoMat: any;
  declare gtaoBlurMat: any;
  declare godraysMat: any;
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
    // WebGPU AAA 專用主場景緩衝（帶 DepthTexture，供半解析 GTAO 與 A3 體積光柱零重繪取樣深度）
    const dTex = new THREE.DepthTexture(4, 4);
    this.rtD = new THREE.RenderTarget(4, 4, {
      type: THREE.HalfFloatType,
      samples: 0,
      depthTexture: dTex,
    });
    this.aoRaw = new THREE.RenderTarget(4, 4, hf);
    this.aoBlur = new THREE.RenderTarget(4, 4, hf);
    this.raysRT = new THREE.RenderTarget(4, 4, hf);
    this.gtaoMat = null;
    this.gtaoBlurMat = null;
    this.godraysMat = null;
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

    const postU = {
      t: { value: null as any },
      b: { value: null as any },
      uBloom: { value: 0.55 },
      uSharp: { value: 0.2 },
      uGrade: { value: new THREE.Vector2(1, 1) },
      uPx: { value: new THREE.Vector2() },
      uExpo: { value: 1 },
      tE: { value: null as any },
      uAd: { value: 1 },
      uOut: { value: 0 },
      uMB: { value: 0 },
      uMV: { value: new THREE.Matrix4() },
      uRush: { value: new THREE.Vector4() },
      uCA: { value: 0 },
      uAsp: { value: 1 },
      uTime: { value: 0 },
      uDim: { value: 1 },
      uHush: { value: new V3() },
      uFlash: { value: new V3() },
      uInk: { value: new THREE.Vector4() },
      uCut: { value: new THREE.Vector4() },
      uGlass: { value: new V3() },
      uLens: { value: [0, 1, 2].map(() => new THREE.Vector4(0, 0, 1, 0)) },
      uPinch: { value: new THREE.Vector4(0, 0, 1, 0) },
      tDof: { value: null as any },
      uDof: { value: new THREE.Vector2() },
      tAO: { value: null as any },
      uAOOn: { value: 0 },
      tRays: { value: null as any },
      uRaysOn: { value: 0 },
    };

    this.comp = { uniforms: postU } as any;
    this.upx = createUpscaleMat({
      t: { value: null },
      uSz: { value: new THREE.Vector2() },
      uPx: { value: new THREE.Vector2() },
      uTime: postU.uTime,
    });
    this.meter = createMeterMat({ t: { value: null }, uPrev: { value: null }, uRate: { value: 1 } });

    // 建立 Three.js r188 RenderPipeline + BloomNode（輸出已含 AgX gamma，關閉預設色彩轉換）
    this.sceneTexNode = texture(this.rt.texture);
    this.bloomNode = bloom(this.sceneTexNode, 1.0, 0.55, 0.95);
    this.bloomNode.highPassFn = worldkilnBloomHighPass;
    // 每次 pipeline.render() 都更新光暈，避免凍結時間或同一幀連拍兩張時殘留上一幕光暈
    this.bloomNode.updateBeforeType = THREE.NodeUpdateType.RENDER;

    this.pipeline = new THREE.RenderPipeline(renderer);
    this.pipeline.outputColorTransform = false;
    this.pipeline.outputNode = buildPostFinalNode(this.sceneTexNode, this.bloomNode, postU);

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
    this.rtD.setSize(w, h);
    const hw = Math.max(4, w >> 1),
      hh = Math.max(4, h >> 1);
    this.aoRaw.setSize(hw, hh);
    this.aoBlur.setSize(hw, hh);
    this.raysRT.setSize(hw, hh);
    this.comp.uniforms.uAsp.value = w / h;
    this.comp.uniforms.uPx.value.set(1 / w, 1 / h);
  }

  render(scene: any, cam: any, rd = 0) {
    this.mark('場景');
    const useDepth = aaa.on;
    const target = useDepth ? this.rtD : this.rt;
    this.pic = target;
    renderer.setRenderTarget(target);
    renderer.clear();
    if (this.over.k > 0) {
      this.over.prep(cam);
      renderer.render(scene, cam);
      this.over.draw();
    } else {
      renderer.render(scene, cam);
    }

    this.lens(cam);

    const C = this.comp.uniforms;
    // A2 半解析 GTAO 環境光遮蔽（WebGPU AAA 模式）
    if (useDepth) {
      if (!this.gtaoMat) {
        this.gtaoMat = createGTAOMat(this.rtD.depthTexture, {
          uPx: { value: new THREE.Vector2() },
          uProj: { value: new THREE.Vector4() },
          uStrength: { value: 1.55 },
        });
        this.gtaoBlurMat = createGTAOBlurMat({
          tAO: { value: this.aoRaw.texture },
          uPx: { value: new THREE.Vector2() },
        });
      }
      const activeCam = this.over.k > 0.9 && (this.over as any).cam ? (this.over as any).cam : cam;
      const tanY = Math.tan(((activeCam.fov || 38) * PI) / 360);
      const tanX = tanY * (activeCam.aspect || C.uAsp.value || 1);
      this.gtaoMat.uniforms.uPx.value.set(1 / target.width, 1 / target.height);
      this.gtaoMat.uniforms.uProj.value.set(tanX, tanY, activeCam.near || 0.05, activeCam.far || 300);
      this.gtaoBlurMat.uniforms.uPx.value.set(1 / this.aoRaw.width, 1 / this.aoRaw.height);
      blit(this.gtaoMat, this.aoRaw);
      blit(this.gtaoBlurMat, this.aoBlur);
      C.tAO.value = this.aoBlur.texture;
      C.uAOOn.value = 1;

      // A3 半解析深度遮蔽體積丁達爾光柱（穿過行星環、行星暗邊與機甲輪廓）
      if (!this.godraysMat) {
        this.godraysMat = createGodRaysMat(this.rtD.depthTexture, {
          tScene: { value: this.rtD.texture },
          uSunScr: { value: new THREE.Vector4(0.5, 0.5, 0, 0.52) },
          uSunC: { value: new V3(1, 0.96, 0.9) },
          uAsp: C.uAsp,
        });
      }
      // 將世界方向 SUN 投影到鏡頭螢幕座標（RT 頂起 UV）
      const sunFar = _rayV.copy(SUN).multiplyScalar(120).add(cam.position);
      const camFwd = _rayF.set(0, 0, -1).applyQuaternion(cam.quaternion);
      const fwdDot = camFwd.dot(SUN);
      sunFar.project(cam);
      const sunU = sunFar.x * 0.5 + 0.5;
      const sunV = 0.5 - sunFar.y * 0.5; // 頂起 RT UV
      // 當太陽位於前方半球或側面掠射角（fwdDot > -0.35）時柔順淡入光柱；正對背後時歸零
      const rayVis = Math.max(0, Math.min(1, (fwdDot + 0.35) / 0.65)) * (1 - 0.55 * this.over.k);
      if (rayVis > 0.01) {
        // 當太陽在鏡頭側後方接近邊緣時，把投影點柔順拉向同側螢幕外緣
        const sx = fwdDot > 0.05 ? Math.max(-0.5, Math.min(1.5, sunU)) : sunU < 0.5 ? 1.35 : -0.35;
        const sy = fwdDot > 0.05 ? Math.max(-0.5, Math.min(1.5, sunV)) : 0.35;
        this.godraysMat.uniforms.tScene.value = this.rtD.texture;
        this.godraysMat.uniforms.uSunScr.value.set(sx, sy, rayVis, 0.48);
        blit(this.godraysMat, this.raysRT);
        C.tRays.value = this.raysRT.texture;
        C.uRaysOn.value = 1;
      } else {
        C.uRaysOn.value = 0;
      }
    } else {
      C.uAOOn.value = 0;
      C.uRaysOn.value = 0;
    }

    this.mark('光暈與調色');
    C.t.value = this.pic.texture;
    const M = this.meter.uniforms;
    M.t.value = this.pic.texture;
    M.uPrev.value = this.eye[this.ei].texture;
    M.uRate.value = this.fresh ? 1 : 1 - Math.exp(-rd * 1.5);
    this.fresh = false;
    this.ei = 1 - this.ei;
    blit(this.meter, this.eye[this.ei], 0, true);
    C.tE.value = this.eye[this.ei].texture;
    C.uAd.value = (TUNE.adapt as any) * (1 - 0.7 * this.over.k);
    C.uOut.value = this.big ? 1 : 0;
    this.sceneTexNode.value = this.pic.texture;

    if (!this.big) {
      renderer.setRenderTarget(null);
      this.pipeline.render();
      this.over.top();
      return this.mark();
    }
    renderer.setRenderTarget(this.ldr);
    this.pipeline.render();
    this.upx.uniforms.t.value = this.ldr.texture;
    blit(this.upx, null);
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
