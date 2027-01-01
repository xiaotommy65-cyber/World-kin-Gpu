/* ───────────── 渲染器與後製（Three.js r188 WebGPURenderer + RenderPipeline） ───────────── */
import * as THREE from './three';
import * as TSL from 'three/tsl';
import { $, CALM, GFX, PI, Q, TOUCH, TUNE, V3, typeOf } from './core';
import { aaa, aaaCfg, aaaU } from './aaa';
import { late } from './late';
import { RenderGraph, RenderPassContext } from './render-graph';
import { HUBS } from './glsl';
import { civOf, hubsOf } from '../sim/city';
import { createBakeMat } from '../tsl/cosmos/bake';
import {
  buildPostFinalNode,
  createBloomDownMat,
  createBloomUpMat,
  createMeterMat,
  createUpscaleMat,
} from '../tsl/post/pipeline';
import { makePassMat } from '../tsl/helpers';

const HALTON_8: [number, number][] = [
  [0.0, -0.1667],
  [-0.25, 0.1667],
  [0.25, -0.3889],
  [-0.375, -0.0556],
  [0.125, 0.2778],
  [-0.125, -0.2778],
  [0.375, 0.0556],
  [-0.4375, 0.3889],
];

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

/* 這一趟會把整張蓋掉：開頭直接清空。否則引擎會先把舊內容讀回來，或另外多開一趟只為了清空。
   手機的顯示晶片最怕搬整張圖（讀回、寫出），畫面完全相同 */
export const whole = <T>(on: boolean, draw: () => T, color = true): T => {
  renderer.autoClear = on;
  renderer.autoClearColor = color; // false＝只清深度，顏色留著疊上去
  try {
    return draw();
  } finally {
    renderer.autoClear = false;
    renderer.autoClearColor = true;
  }
};

// layer：畫進多層貼圖（CubeRenderTarget 或 2D Array RenderTarget）的第幾層
export const blit = (mat: any, rt: any, layer = 0) => {
  if (rehearse) return void rehearse.push(cook(mat, rt)); // 排練：只編不畫，見 post.rehearse
  quad.material = mat;
  renderer.setRenderTarget(rt, layer);
  must = true;
  // 疊加的、只畫其中一條的（scissor），底下的內容還要用，不能清
  whole(!mat.transparent && !rt?.scissorTest, () => renderer.render(quadScene, quadCam));
  must = false;
};
// 背景還在編的著色器，這個引擎會直接跳過不畫。烤貼圖只畫一次，跳過就永遠缺一塊，所以當場等它編完
let must = false;
let rehearse: Promise<void>[] | null = null;
renderer.init().then(() => {
  const P = (renderer as any)._pipelines,
    B = (renderer as any).backend,
    ready = P.isReady.bind(P);
  P.isReady = (o: any) => {
    if (ready(o) || !(must || (window as any).WORLDKILN?.hold) || !o.pipeline) return ready(o); // 測試自己走時間時也等，不然畫面少了什麼要看當時編到哪
    if (B.isWebGPUBackend) B.createRenderPipeline(o, null);
    else if (B.get(o.pipeline).programGPU) B._completeCompile(o, o.pipeline);
    return ready(o);
  };
  if (B.isWebGPUBackend) {
    /* 陣列型的參數（骨頭、點光、坑洞……）引擎每張畫面都整份重送，不管有沒有變；一張畫面三十幾份，手機每送一份都要過一次瀏覽器。
       和上次送的一模一樣就不送。記在顯示卡那一塊上面：它重建的話自然會重送 */
    const sent = new WeakMap<object, Uint32Array>(),
      send = B.updateBinding.bind(B);
    B.updateBinding = (b: any) => {
      if (b.updateRanges.length || b.isUniformsGroup) return send(b);
      const at = B.get(b).buffer,
        a = b.buffer,
        now = new Uint32Array(a.buffer || a, a.byteOffset || 0, a.byteLength >> 2),
        was = sent.get(at);
      if (was?.length === now.length && was.every((v, i) => v === now[i])) return;
      was?.length === now.length ? was.set(now) : sent.set(at, now.slice());
      send(b);
    };
  }
});
// 送去背景編，用的就是之後要畫的那張四方形與畫布格式，編好的才接得上
export const cook = (mat: any, rt: any): Promise<void> => {
  const was = renderer.getRenderTarget();
  quad.material = mat;
  renderer.setRenderTarget(rt);
  const p = renderer.compileAsync(quadScene, quadCam);
  renderer.setRenderTarget(was);
  return p as Promise<any>;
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
  const T = rt.texture as any,
    mip = T.generateMipmaps;
  // WebGPU 不可在 s===0 時把 generateMipmaps 設為 false，否則 GPUTexture 會永久鎖死 mipLevelCount=1（殺死 4K 各向異性過濾、Cavity AO、山影與 3D 地形 LOD）！
  // 必須永久維持 generateMipmaps=true，改用 Three.js r188 原生 mipmapsAutoUpdate 延後到最後一條才一次生成完整 Mipmap 金字塔
  T.mipmapsAutoUpdate = mip && s === n - 1;
  // 遠方行星十二顆擠在同一疊貼圖裡：只縮這一顆的，不然每烤一張都把整疊重縮一次（一百趟），進新恆星系會頓
  if (layer >= 0 && rt.depth > 1 && (renderer as any).backend.isWebGPUBackend)
    (renderer as any).backend.get(T).mipmapLayers = new Set([layer]);
  blit(bakeMat(typeOf(p).surface, k), rt, layer);
  T.mipmapsAutoUpdate = mip;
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
  timed = { taa: true, taauScale: 1 }; // 換成多重取樣前的設定
  declare graph: RenderGraph;
  declare aoRaw: RT;
  declare aoBlur: RT;
  declare raysRT: RT;
  declare volRT: RT;
  declare volBlurRT: RT;
  declare ssrRT: RT;
  declare ssgiRaw: RT;
  declare ssgiBlur: RT;
  declare taaRT: RT[];
  declare taaIdx: number;
  declare jitterIdx: number;
  declare fullW: number;
  declare fullH: number;
  declare intW: number;
  declare intH: number;
  declare ana1RT: RT;
  declare ana2RT: RT;
  declare cmpRT: RT;
  declare gtaoMat: any;
  declare gtaoBlurMat: any;
  declare godraysMat: any;
  declare volMat: any;
  declare volBlurMat: any;
  declare ssrMat: any;
  declare ssgiMat: any;
  declare ssgiBlurMat: any;
  declare taaMat: any;
  declare ana1Mat: any;
  declare ana2Mat: any;
  declare prevVP: M4;
  declare currVP: M4;
  declare invCurrVP: M4;
  declare reprojM: M4;
  declare passCtx: RenderPassContext;
  declare full: RT;
  declare pic: RT;
  declare mips: RT[];
  declare down: ShaderMat[];
  declare up: ShaderMat[];
  declare comp: ShaderMat;
  declare ldr: RT;
  declare upx: ShaderMat;
  declare eye: RT[];
  declare ei: number;
  declare meter: ShaderMat;
  declare pipeline: THREE.RenderPipeline;
  /** 調色的精簡版：平常、轉鏡頭時各一支，編好才換上 */
  declare calm: { mats: any[]; ok: boolean };
  declare sceneTexNode: any;
  declare pq: Quat;
  declare m3: M4;
  declare fresh: boolean;
  declare big: boolean;
  gpuTimer: any = null;
  gpuTimerBusy = false;
  gpuTimerFailed = false;

  // 保留與上層（lab.ts / fx.ts / swarm.ts / verify.mjs）相容的公開屬性
  toss = true;
  over: { k: number; ready: boolean; prep(cam: any): boolean | void; draw(): void; top(): void } = {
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
    this.volRT = new THREE.RenderTarget(4, 4, hf);
    this.volBlurRT = new THREE.RenderTarget(4, 4, hf);
    this.ssrRT = new THREE.RenderTarget(4, 4, hf);
    this.ssgiRaw = new THREE.RenderTarget(4, 4, hf);
    this.ssgiBlur = new THREE.RenderTarget(4, 4, hf);
    this.taaRT = [new THREE.RenderTarget(4, 4, hf), new THREE.RenderTarget(4, 4, hf)];
    this.taaIdx = 0;
    this.jitterIdx = 0;
    this.fullW = 4;
    this.fullH = 4;
    this.intW = 4;
    this.intH = 4;
    this.ana1RT = new THREE.RenderTarget(4, 4, hf);
    this.ana2RT = new THREE.RenderTarget(4, 4, hf);
    this.cmpRT = new THREE.RenderTarget(4, 4, { depthBuffer: false });
    this.gtaoMat = null;
    this.gtaoBlurMat = null;
    this.godraysMat = null;
    this.volMat = null;
    this.volBlurMat = null;
    this.ssrMat = null;
    this.ssgiMat = null;
    this.ssgiBlurMat = null;
    this.taaMat = null;
    this.ana1Mat = null;
    this.ana2Mat = null;
    this.prevVP = new THREE.Matrix4();
    this.currVP = new THREE.Matrix4();
    this.invCurrVP = new THREE.Matrix4();
    this.reprojM = new THREE.Matrix4();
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
      tVol: { value: null as any },
      uVolOn: { value: 0 },
      tAna: { value: null as any },
      uAnaOn: { value: 0 },
      tSSR: { value: null as any },
      uSSROn: { value: 0 },
      tSSGI: { value: null as any },
      uSSGIOn: { value: 0 },
      tCmp: { value: null as any },
    };

    this.comp = { uniforms: postU } as any;
    this.upx = createUpscaleMat({
      t: { value: null },
      uSz: { value: new THREE.Vector2() },
      uPx: { value: new THREE.Vector2() },
      uTime: postU.uTime,
    });
    this.meter = createMeterMat({ t: { value: null }, uPrev: { value: null }, uRate: { value: 1 } });

    // 光暈照原版的做法：六層、越大層越淡。換成 Three.js 的 BloomNode 會把光攤得太開，整個畫面蒙一層霧
    // 一層一份材質：共用的話每畫一層都要改寫參數，一張畫面多送十一次
    this.down = this.mips.map((_, i) =>
      createBloomDownMat({
        t: { value: null },
        px: { value: new THREE.Vector2() },
        th: { value: i ? 0 : 0.95 },
      }),
    );
    this.up = this.mips
      .slice(1)
      .map(() => createBloomUpMat({ t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 0.82 } }));

    // 輸出已含 AgX gamma，關閉預設色彩轉換
    this.sceneTexNode = texture(this.rt.texture);
    this.pipeline = new THREE.RenderPipeline(renderer);
    this.pipeline.outputColorTransform = false;
    this.pipeline.outputNode = buildPostFinalNode(this.sceneTexNode, texture(this.mips[0].texture), postU);
    this.calm = { mats: [], ok: false };

    this.pq = new THREE.Quaternion();
    this.m3 = new THREE.Matrix4();
    this.fresh = true;

    this.passCtx = {
      scene: null,
      cam: null,
      activeCam: null,
      rd: 0,
      width: 4,
      height: 4,
      fullWidth: 4,
      fullHeight: 4,
      rtD: this.rtD,
      depthTexture: this.rtD.depthTexture,
      colorRT: this.rtD,
      compUniforms: postU,
      overK: 0,
      near: 0,
      fresh: true,
      currVP: this.currVP,
      invCurrVP: this.invCurrVP,
      prevVP: this.prevVP,
      reprojM: this.reprojM,
    };

    // Phase 2A/2B RenderGraph：分離主世界深度階段（pre_overlay，座艙 clearDepth 前）與覆蓋後階段（post_overlay）
    this.graph = new RenderGraph()
      .add({
        name: 'volumetric',
        stage: 'pre_overlay',
        enabled: () => aaaCfg.volumetric && aaaCfg.volSteps > 0,
        resize: (w, h) => {
          const qw = Math.max(4, w >> 2),
            qh = Math.max(4, h >> 2);
          this.volRT.setSize(qw, qh);
          this.volBlurRT.setSize(qw, qh);
        },
        off: ctx => {
          ctx.compUniforms.uVolOn.value = 0;
        },
        run: ctx => {
          const M = late.postAAA.now;
          if (!M) {
            ctx.compUniforms.uVolOn.value = 0;
            return;
          }
          if (!this.volMat) {
            this.volMat = M.createVolumetricMat(this.rtD.depthTexture, {
              uInvVP: { value: this.invCurrVP },
              uCamPos: { value: new V3() },
              uSun: { value: SUN },
              uSunC: aaaU.uSunCol,
              uAtmC: aaaU.uAtmCol,
              uCityC: aaaU.uCityCol,
              uPlanetP: aaaU.uPlanetP,
              uParam: { value: new THREE.Vector4(0, 12, 1, 0) },
            });
            this.volBlurMat = M.createVolumetricBlurMat({
              tVol: { value: this.volRT.texture },
              uPx: { value: new THREE.Vector2() },
            });
          }
          this.volMat.uniforms.uCamPos.value.copy(ctx.cam.position);
          this.volMat.uniforms.uParam.value.set(aaaU.uTime.value, aaaCfg.volSteps, aaaU.uHasPlanet.value, ctx.overK);
          this.volBlurMat.uniforms.uPx.value.set(1 / this.volRT.width, 1 / this.volRT.height);
          blit(this.volMat, this.volRT);
          blit(this.volBlurMat, this.volBlurRT);
          ctx.compUniforms.tVol.value = this.volBlurRT.texture;
          ctx.compUniforms.uVolOn.value = 1;
        },
      })
      .add({
        name: 'godrays',
        stage: 'pre_overlay',
        enabled: () => aaaCfg.godrays,
        resize: (w, h) => this.raysRT.setSize(Math.max(4, w >> 1), Math.max(4, h >> 1)),
        off: ctx => {
          ctx.compUniforms.uRaysOn.value = 0;
        },
        run: ctx => {
          const M = late.postAAA.now;
          if (!M) {
            ctx.compUniforms.uRaysOn.value = 0;
            return;
          }
          if (!this.godraysMat) {
            this.godraysMat = M.createGodRaysMat(this.rtD.depthTexture, {
              tScene: { value: this.rtD.texture },
              uSunScr: { value: new THREE.Vector4(0.5, 0.5, 0, 0.52) },
              uSunC: aaaU.uSunCol,
              uAsp: ctx.compUniforms.uAsp,
            });
          }
          const cam = ctx.cam;
          const sunFar = _rayV.copy(SUN).multiplyScalar(120).add(cam.position);
          const camFwd = _rayF.set(0, 0, -1).applyQuaternion(cam.quaternion);
          const fwdDot = camFwd.dot(SUN);
          sunFar.project(cam);
          const sunU = sunFar.x * 0.5 + 0.5;
          const sunV = 0.5 - sunFar.y * 0.5;
          const rayVis = Math.max(0, Math.min(1, (fwdDot + 0.35) / 0.65)) * (1 - 0.55 * ctx.overK);
          if (rayVis > 0.01) {
            const sx = fwdDot > 0.05 ? Math.max(-0.5, Math.min(1.5, sunU)) : sunU < 0.5 ? 1.35 : -0.35;
            const sy = fwdDot > 0.05 ? Math.max(-0.5, Math.min(1.5, sunV)) : 0.35;
            this.godraysMat.uniforms.tScene.value = this.rtD.texture;
            this.godraysMat.uniforms.uSunScr.value.set(sx, sy, rayVis, 0.48);
            blit(this.godraysMat, this.raysRT);
            ctx.compUniforms.tRays.value = this.raysRT.texture;
            ctx.compUniforms.uRaysOn.value = 1;
          } else {
            ctx.compUniforms.uRaysOn.value = 0;
          }
        },
      })
      .add({
        name: 'gtao',
        stage: 'post_overlay',
        enabled: ctx => aaaCfg.gtao && ctx.near > 0,
        resize: (w, h) => {
          const hw = Math.max(4, w >> 1),
            hh = Math.max(4, h >> 1);
          this.aoRaw.setSize(hw, hh);
          this.aoBlur.setSize(hw, hh);
        },
        off: ctx => {
          ctx.compUniforms.uAOOn.value = 0;
        },
        run: ctx => {
          const M = late.postAAA.now;
          if (!M) {
            ctx.compUniforms.uAOOn.value = 0;
            return;
          }
          if (!this.gtaoMat) {
            this.gtaoMat = M.createGTAOMat(this.rtD.depthTexture, {
              uPx: { value: new THREE.Vector2() },
              uProj: { value: new THREE.Vector4() },
              uStrength: { value: 1.55 },
            });
            this.gtaoBlurMat = M.createGTAOBlurMat({
              tAO: { value: this.aoRaw.texture },
              uPx: { value: new THREE.Vector2() },
            });
          }
          const activeCam = ctx.activeCam;
          const tanY = Math.tan(((activeCam.fov || 38) * PI) / 360);
          const tanX = tanY * (activeCam.aspect || ctx.compUniforms.uAsp.value || 1);
          this.gtaoMat.uniforms.uPx.value.set(1 / ctx.width, 1 / ctx.height);
          this.gtaoMat.uniforms.uProj.value.set(tanX, tanY, activeCam.near || 0.05, activeCam.far || 300);
          this.gtaoBlurMat.uniforms.uPx.value.set(1 / this.aoRaw.width, 1 / this.aoRaw.height);
          this.gtaoMat.uniforms.uStrength.value = 1.55 * ctx.near;
          blit(this.gtaoMat, this.aoRaw);
          blit(this.gtaoBlurMat, this.aoBlur);
          ctx.compUniforms.tAO.value = this.aoBlur.texture;
          ctx.compUniforms.uAOOn.value = 1;
        },
      })
      .add({
        name: 'ssr',
        stage: 'post_overlay',
        enabled: ctx => aaaCfg.ssr && aaaCfg.ssrSteps > 0 && ctx.near > 0,
        resize: (w, h) => this.ssrRT.setSize(Math.max(4, w >> 1), Math.max(4, h >> 1)),
        off: ctx => {
          ctx.compUniforms.uSSROn.value = 0;
        },
        run: ctx => {
          const M = late.postAAA.now;
          if (!M) {
            ctx.compUniforms.uSSROn.value = 0;
            return;
          }
          if (!this.ssrMat) {
            this.ssrMat = M.createSSRMat(this.rtD.depthTexture, {
              tColor: { value: this.rtD.texture },
              uPx: { value: new THREE.Vector2() },
              uProj: { value: new THREE.Vector4() },
              uSteps: { value: 16 },
              uStrength: { value: 0.72 },
            });
          }
          const activeCam = ctx.activeCam;
          const tanY = Math.tan(((activeCam.fov || 38) * PI) / 360);
          const tanX = tanY * (activeCam.aspect || ctx.compUniforms.uAsp.value || 1);
          this.ssrMat.uniforms.tColor.value = this.rtD.texture;
          this.ssrMat.uniforms.uPx.value.set(1 / ctx.width, 1 / ctx.height);
          this.ssrMat.uniforms.uProj.value.set(tanX, tanY, activeCam.near || 0.05, activeCam.far || 300);
          this.ssrMat.uniforms.uSteps.value = aaaCfg.ssrSteps;
          this.ssrMat.uniforms.uStrength.value = 0.72 * ctx.near;
          blit(this.ssrMat, this.ssrRT);
          ctx.compUniforms.tSSR.value = this.ssrRT.texture;
          ctx.compUniforms.uSSROn.value = 1;
        },
      })
      .add({
        name: 'ssgi',
        stage: 'post_overlay',
        enabled: ctx => aaaCfg.ssgi && aaaCfg.ssgiDirs > 0 && ctx.near > 0,
        resize: (w, h) => {
          const hw = Math.max(4, w >> 1),
            hh = Math.max(4, h >> 1);
          this.ssgiRaw.setSize(hw, hh);
          this.ssgiBlur.setSize(hw, hh);
        },
        off: ctx => {
          ctx.compUniforms.uSSGIOn.value = 0;
        },
        run: ctx => {
          const M = late.postAAA.now;
          if (!M) {
            ctx.compUniforms.uSSGIOn.value = 0;
            return;
          }
          if (!this.ssgiMat) {
            this.ssgiMat = M.createSSGIMat(this.rtD.depthTexture, {
              tColor: { value: this.rtD.texture },
              uPx: { value: new THREE.Vector2() },
              uProj: { value: new THREE.Vector4() },
              uParam: { value: new THREE.Vector4(3, 3, 0, 1.45) },
            });
            this.ssgiBlurMat = M.createSSGIBlurMat({
              tSSGI: { value: this.ssgiRaw.texture },
              uPx: { value: new THREE.Vector2() },
            });
          }
          const activeCam = ctx.activeCam;
          const tanY = Math.tan(((activeCam.fov || 38) * PI) / 360);
          const tanX = tanY * (activeCam.aspect || ctx.compUniforms.uAsp.value || 1);
          this.ssgiMat.uniforms.tColor.value = this.rtD.texture;
          this.ssgiMat.uniforms.uPx.value.set(1 / ctx.width, 1 / ctx.height);
          this.ssgiMat.uniforms.uProj.value.set(tanX, tanY, activeCam.near || 0.05, activeCam.far || 300);
          this.ssgiMat.uniforms.uParam.value.set(
            aaaCfg.ssgiDirs,
            aaaCfg.ssgiSteps,
            (this.jitterIdx & 7) * 0.618034,
            1.45 * ctx.near,
          );
          this.ssgiBlurMat.uniforms.uPx.value.set(1 / this.ssgiRaw.width, 1 / this.ssgiRaw.height);
          blit(this.ssgiMat, this.ssgiRaw);
          blit(this.ssgiBlurMat, this.ssgiBlur);
          ctx.compUniforms.tSSGI.value = this.ssgiBlur.texture;
          ctx.compUniforms.uSSGIOn.value = 1;
        },
      })
      .add({
        name: 'taa',
        stage: 'post_overlay',
        enabled: () => aaaCfg.taa || aaaCfg.taauScale < 0.99,
        resize: (w, h, fullW = w, fullH = h) => {
          this.taaRT[0].setSize(fullW, fullH);
          this.taaRT[1].setSize(fullW, fullH);
        },
        run: ctx => {
          const M = late.postAAA.now;
          if (!M) return;
          M.initCinematicLuts();
          if (!this.taaMat) {
            this.taaMat = M.createTAAMat(this.rtD.depthTexture, {
              tCurr: { value: this.rtD.texture },
              tPrev: { value: this.taaRT[0].texture },
              uPx: { value: new THREE.Vector2() },
              uSrcPx: { value: new THREE.Vector2() },
              uJitter: { value: new THREE.Vector2() },
              uUpscale: { value: 0 },
              uReproj: { value: this.reprojM },
              uBlend: { value: 0 },
            });
          }
          const nextTaa = 1 - this.taaIdx;
          const upOn = ctx.width < ctx.fullWidth ? 1 : 0;
          this.taaMat.uniforms.tCurr.value = this.rtD.texture;
          this.taaMat.uniforms.tPrev.value = this.taaRT[this.taaIdx].texture;
          this.taaMat.uniforms.uPx.value.set(1 / ctx.fullWidth, 1 / ctx.fullHeight);
          this.taaMat.uniforms.uSrcPx.value.set(1 / ctx.width, 1 / ctx.height);
          this.taaMat.uniforms.uUpscale.value = upOn;
          // TAAU 模式下提高穩態時間累積權重（0.56），讓亞像素抖動樣本快速收斂至 100% 銳利原生解析度
          const steadyBlend = upOn ? 0.56 : 0.34;
          this.taaMat.uniforms.uBlend.value = ctx.fresh || ctx.overK > 0.05 ? 0 : steadyBlend;
          blit(this.taaMat, this.taaRT[nextTaa]);
          this.taaIdx = nextTaa;
          ctx.colorRT = this.taaRT[this.taaIdx];
        },
      })
      .add({
        name: 'anamorphic',
        stage: 'post_overlay',
        enabled: () => aaaCfg.anamorphic,
        resize: (w, h) => {
          const qw = Math.max(4, w >> 2),
            qh = Math.max(4, h >> 2);
          this.ana1RT.setSize(qw, qh);
          this.ana2RT.setSize(qw, qh);
        },
        off: ctx => {
          ctx.compUniforms.uAnaOn.value = 0;
        },
        run: ctx => {
          const M = late.postAAA.now;
          if (!M) {
            ctx.compUniforms.uAnaOn.value = 0;
            return;
          }
          if (!this.ana1Mat) {
            this.ana1Mat = M.createAnamorphicPass1Mat({
              t: { value: ctx.colorRT.texture },
              uPx: { value: new THREE.Vector2() },
              uThresh: { value: 2.65 },
            });
            this.ana2Mat = M.createAnamorphicPass2Mat({
              t: { value: this.ana1RT.texture },
              uPx: { value: new THREE.Vector2() },
            });
          }
          this.ana1Mat.uniforms.t.value = ctx.colorRT.texture;
          this.ana1Mat.uniforms.uPx.value.set(1 / this.ana1RT.width, 1 / this.ana1RT.height);
          this.ana2Mat.uniforms.uPx.value.set(1 / this.ana2RT.width, 1 / this.ana2RT.height);
          blit(this.ana1Mat, this.ana1RT);
          blit(this.ana2Mat, this.ana2RT);
          ctx.compUniforms.tAna.value = this.ana2RT.texture;
          ctx.compUniforms.uAnaOn.value = 1;
        },
      });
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
    const sc = aaa.on && aaaCfg.taauScale < 0.99 ? aaaCfg.taauScale : 1.0;
    const iw = Math.max(4, Math.round(w * sc));
    const ih = Math.max(4, Math.round(h * sc));
    this.fullW = w;
    this.fullH = h;
    this.intW = iw;
    this.intH = ih;
    this.big = W > w * 1.02;
    this.ldr.setSize(w, h);
    this.upx.uniforms.uPx.value.set(1 / w, 1 / h);
    this.upx.uniforms.uSz.value.set(w, h);
    this.rt.setSize(w, h);
    this.rtD.setSize(iw, ih);
    this.cmpRT.setSize(w, h);
    this.mips.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
    this.graph.resize(iw, ih, w, h);
    this.fresh = true;
    this.comp.uniforms.uAsp.value = w / h;
    this.comp.uniforms.uPx.value.set(1 / w, 1 / h);
  }

  render(scene: any, cam: any, rd = 0) {
    this.graph.mark = this.mark;
    this.mark('場景');
    const cpuStart = this.graph.wantProf ? performance.now() : 0;
    let timingThis = false;
    if (this.graph.wantProf && !this.gpuTimerBusy && !this.gpuTimerFailed && aaa.isWebGPU) {
      try {
        const GPUTimerCtor = (THREE as any).GPUTimer;
        if (GPUTimerCtor && !this.gpuTimer && (renderer as any)._initialized !== false) {
          this.gpuTimer = new GPUTimerCtor(renderer);
        }
        if (this.gpuTimer) {
          this.gpuTimer.begin();
          timingThis = true;
        }
      } catch {
        this.gpuTimerFailed = true;
      }
    }
    const C = this.comp.uniforms;
    const useDepth = aaa.on;
    const splitPos = aaaU.uSplit.value;
    const doSplit = useDepth && splitPos > 0.005 && splitPos < 0.995;

    // 若啟用即時前後對比分割拉桿（?compare=1 或 \ 鍵），先以 1:1 原版管線拍一張進 cmpRT 供左半對照
    if (doSplit) {
      aaaU.uAAA.value = 0;
      aaaU.uSplit.value = 0;
      this.graph.disableAll(this.passCtx);
      renderer.setRenderTarget(this.rt);
      renderer.clear();
      if (this.over.k > 0) {
        this.over.prep(cam);
        renderer.render(scene, cam);
        this.over.draw();
      } else {
        renderer.render(scene, cam);
      }
      this.sceneTexNode.value = this.rt.texture;
      this.glow(this.rt);
      C.t.value = this.rt.texture;
      C.tCmp.value = null; // 寫入 cmpRT 前先解綁避免 WebGPU 同 Pass 讀寫衝突
      C.uOut.value = 0;
      renderer.setRenderTarget(this.cmpRT);
      this.pipeline.render();
      C.tCmp.value = this.cmpRT.texture;
      aaaU.uAAA.value = 1;
      aaaU.uSplit.value = splitPos;
    }

    const target = useDepth ? this.rtD : this.rt;
    this.pic = target;

    // 若 AAA 啟用 TAAU 且尺寸尚未同步（如執行期切換 aaa.set），自動重算 rtD 尺寸
    const wantScale = useDepth && aaaCfg.taauScale < 0.99 ? aaaCfg.taauScale : 1.0;
    const wantW = Math.max(4, Math.round(this.fullW * wantScale));
    const wantH = Math.max(4, Math.round(this.fullH * wantScale));
    if (wantW !== this.intW || wantH !== this.intH) {
      this.size(this.fullW, this.fullH, this.big ? Math.round(this.fullW * 1.1) : this.fullW, this.fullH);
    }

    // A4 / Phase 2E #1：8 點 Halton 亞像素投影抖動（僅於啟用 TAA/TAAU 之連續影格套用）
    const p8 = cam.projectionMatrix.elements[8],
      p9 = cam.projectionMatrix.elements[9];
    const doJitter = useDepth && (aaaCfg.taa || aaaCfg.taauScale < 0.99) && !this.fresh && this.over.k < 0.5;
    let jx = 0,
      jy = 0;
    if (doJitter) {
      [jx, jy] = HALTON_8[this.jitterIdx & 7];
      this.jitterIdx++;
      cam.projectionMatrix.elements[8] = p8 + (jx * 2) / Math.max(4, target.width);
      cam.projectionMatrix.elements[9] = p9 + (jy * 2) / Math.max(4, target.height);
    }
    if (this.taaMat) this.taaMat.uniforms.uJitter.value.set(jx, jy);

    // 1. 繪製主世界（若在座艙中先由 prep() 壓入座艙遮罩深度 0.0，確保主世界與空間場皆準確被座艙框遮蔽）
    renderer.setRenderTarget(target);
    const twice = this.over.k > 0; // 座艙要再疊一趟；只畫一趟時，多出來的樣本合併完就丟，不必寫回記憶體
    if (target.samples && useDepth && target.storeMultisampledColorBuffer !== twice) {
      target.storeMultisampledColorBuffer = twice;
      target.dispose(); // 丟不丟在建立時就定了，要重建
      renderer.setRenderTarget(target);
    }
    const masked = this.over.k > 0 && whole(true, () => this.over.prep(cam)); // 座艙先畫的話，由它那一趟清
    whole(!masked, () => renderer.render(scene, cam));

    if (doJitter) {
      cam.projectionMatrix.elements[8] = p8;
      cam.projectionMatrix.elements[9] = p9;
    }

    // 準備 RenderGraph 共用幀上下文
    this.currVP.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this.invCurrVP.copy(this.currVP).invert();
    this.reprojM.multiplyMatrices(this.prevVP, this.invCurrVP);
    const ctx = this.passCtx;
    ctx.scene = scene;
    ctx.cam = cam;
    ctx.activeCam = this.over.k > 0.9 && (this.over as any).cam ? (this.over as any).cam : cam;
    ctx.rd = rd;
    ctx.width = target.width;
    ctx.height = target.height;
    ctx.fullWidth = this.fullW;
    ctx.fullHeight = this.fullH;
    ctx.colorRT = target;
    ctx.overK = this.over.k;
    ctx.fresh = this.fresh;
    // 接觸陰影、反射、反彈光只在貼近地表時看得出來：從離地 0.9 半徑淡入，更遠整道跳過
    const alt = aaaU.uHasPlanet.value > 0.5 ? cam.position.length() - 1 : 9;
    ctx.near = Math.max(0, Math.min(1, (0.9 - alt) / 0.45));

    // 2. 主世界深度階段（pre_overlay）：於座艙 clearDepth() 前執行體積空間場與丁達爾光柱，避免深度被覆蓋
    if (useDepth) {
      this.graph.runStage('pre_overlay', ctx, true);
    }

    // 3. 疊繪第一人稱座艙與 46 骨機甲手臂（座艙內裝清深度蓋在主世界上，保持絕對銳利不被空間霧氣汙染）
    if (this.over.k > 0) {
      this.mark('座艙');
      renderer.setRenderTarget(target);
      this.over.draw();
    }

    this.lens(cam);

    // 4. 覆蓋後階段（post_overlay）：GTAO、TAA、寬銀幕變形耀斑
    if (useDepth) {
      this.graph.runStage('post_overlay', ctx, true);
      this.prevVP.copy(this.currVP);
      this.pic = ctx.colorRT;
    } else {
      this.graph.disableAll(ctx);
    }
    if (this.graph.wantProf) {
      const cpuMs = performance.now() - cpuStart;
      this.graph.cpuMs = this.graph.cpuMs > 0 ? this.graph.cpuMs * 0.9 + cpuMs * 0.1 : cpuMs;
    }
    this.graph.tickHUD(aaa.tier, aaa.isWebGPU, late.gpuFx.now?.gpuFx.statusLine() || '');

    this.mark('光暈');
    C.t.value = this.pic.texture;
    const M = this.meter.uniforms;
    M.t.value = this.pic.texture;
    M.uPrev.value = this.eye[this.ei].texture;
    M.uRate.value = this.fresh ? 1 : 1 - Math.exp(-rd * 1.5);
    this.fresh = false;
    this.ei = 1 - this.ei;
    blit(this.meter, this.eye[this.ei]);
    C.tE.value = this.eye[this.ei].texture;
    C.uAd.value = (TUNE.adapt as any) * (1 - 0.7 * this.over.k);
    C.uOut.value = this.big ? 1 : 0;
    this.sceneTexNode.value = this.pic.texture;
    this.glow(this.pic);
    this.mark('調色');

    if (!this.big) {
      this.tone(null);
      this.endGpuTimer(timingThis);
      this.over.top();
      return this.mark();
    }
    this.tone(this.ldr);
    this.upx.uniforms.t.value = this.ldr.texture;
    blit(this.upx, null);
    this.endGpuTimer(timingThis);
    this.over.top();
    this.mark();
  }

  /** 把 src 的亮部收成一張光暈，結果在 mips[0] */
  glow(src: RT) {
    this.mips.forEach((m, i) => {
      const D = this.down[i].uniforms;
      D.t.value = src.texture;
      D.px.value.set(1 / src.width, 1 / src.height);
      blit(this.down[i], m);
      src = m;
    });
    for (let i = this.mips.length - 1; i > 0; i--) {
      const s = this.mips[i],
        U = this.up[i - 1].uniforms;
      U.t.value = s.texture;
      U.px.value.set(1 / s.width, 1 / s.height);
      blit(this.up[i - 1], this.mips[i - 1]);
    }
  }

  /** 手機的抗鋸齒換成一個像素取 n 個樣（0 是原本的時間抗鋸齒）：邊緣當格就平滑，地表也用完整解析度畫，代價是主場景多畫近八成像素。
      深度圖跟著變成多重取樣，讀它的著色器是照舊格式編的，要重來。手機以外的檔位有接觸陰影要讀深度，不支援 */
  edge(n: number) {
    if (n === this.rtD.samples || aaa.tier !== 'mobile') return;
    const back = { taa: aaaCfg.taa, taauScale: aaaCfg.taauScale };
    this.rtD.dispose();
    this.rtD.samples = n;
    if (n) {
      this.timed = back;
      aaaCfg.taa = false;
      aaaCfg.taauScale = 1;
    } else Object.assign(aaaCfg, this.timed);
    this.volMat?.dispose();
    this.volMat = this.taaMat = null;
    this.fresh = true;
  }
  /** 主場景真正畫進哪一張。編著色器時要對著它：格式或抗鋸齒倍數不同，編好的接不上，等於白編一次 */
  get stage(): RT {
    return aaa.on ? this.rtD : this.rt;
  }
  /** 先把後製每一道的著色器編好。有幾道要貼近地表才會第一次用到，不先編，俯衝那一刻會頓一下 */
  rehearse() {
    const jobs: Promise<void>[] = (rehearse = []);
    try {
      const near = { ...this.passCtx, near: 1 };
      for (const p of this.graph.all) if (p.enabled(near)) p.run(near);
    } finally {
      rehearse = null;
    }
    return Promise.allSettled(jobs);
  }

  /** 編好調色的精簡版 */
  async simmer() {
    const U = this.comp.uniforms;
    this.calm.mats = [false, true].map(blur =>
      makePassMat(
        buildPostFinalNode(this.sceneTexNode, texture(this.mips[0].texture), U, { shock: false, blur, near: !TOUCH }),
        U,
      ),
    );
    await Promise.all(this.calm.mats.flatMap(m => [cook(m, this.ldr), cook(m, null)]));
    this.calm.ok = true;
  }
  /** 這一幀沒有任何特殊效果時，用精簡版調色（算出來的顏色相同）；有的話回傳 null，用什麼都會畫的那支 */
  mood(): any {
    if (!this.calm.ok) return null;
    const U = this.comp.uniforms,
      v = (k: string) => U[k].value,
      shock =
        v('uCut').w > 0 ||
        v('uGlass').y > 0 ||
        v('uPinch').w !== 0 ||
        v('uCA') > 0 ||
        v('uDof').x > 0 ||
        v('uHush').z > 0 ||
        v('uInk').z > 0.5 ||
        v('uFlash').lengthSq() > 0 ||
        aaaU.uSplit.value > 0.005 ||
        v('uLens').some((l: any) => l.w > 0),
      near = aaaU.uLook.value > 0.5 || v('uAOOn') || v('uRaysOn') || v('uSSROn') || v('uSSGIOn');
    return shock || (near && TOUCH) ? null : this.calm.mats[v('uMB') > 0 ? 1 : 0];
  }
  /** 調色：把這一幀收成螢幕上的顏色 */
  tone(rt: RT | null) {
    const m = this.mood();
    if (m) return blit(m, rt);
    renderer.setRenderTarget(rt);
    whole(true, () => this.pipeline.render());
  }

  endGpuTimer(timingThis: boolean) {
    if (!timingThis || !this.gpuTimer) return;
    this.gpuTimerBusy = true;
    try {
      Promise.resolve(this.gpuTimer.end())
        .then((res: any) => {
          this.gpuTimerBusy = false;
          if (res && typeof res.delta === 'number' && Number.isFinite(res.delta)) {
            this.graph.gpuMs = this.graph.gpuMs >= 0 ? this.graph.gpuMs * 0.9 + res.delta * 0.1 : res.delta;
          }
        })
        .catch(() => {
          this.gpuTimerBusy = false;
          this.gpuTimerFailed = true;
        });
    } catch {
      this.gpuTimerBusy = false;
      this.gpuTimerFailed = true;
    }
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
