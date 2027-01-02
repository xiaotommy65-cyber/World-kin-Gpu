/* ───────────── 星球材質 ───────────── */
import { DENSE, GRID, NL, NW } from './glsl';
import * as THREE from './three';
import { GFX, PI, QUALITY, TOUCH, V3, clamp, sstep } from './core';
import { SUN, blit, mapOpt, renderer, scene } from './render';
import { ScarField } from './scars';
import { BORES, FROST, prng } from '../sim/index';
import { createDetailMat, createPuffMat } from '../tsl/cosmos/detail';
import { createAirBakeMat, createAtmoViewMat, createBlowMat, createHaloMat, createLimbMat } from '../tsl/cosmos/air';
import { createPlanetMat } from '../tsl/cosmos/planet';
import { createCloudMat } from '../tsl/cosmos/clouds';
import { createAuroraMat } from '../tsl/cosmos/aurora';
import { createRingMat } from '../tsl/cosmos/ring';
import { aaa, aaaCfg, aaaU } from './aaa';

// 低空立體雲只給精緻以上的畫質：VOL 是沿視線分幾段。舊引擎標準檔也開（4 段），這裡等真顯示卡的數字再決定
const VOL = GFX === QUALITY.high ? 6 : GFX.real ? 8 : 0;
export const vec4s = (n: number) => Array.from({ length: n }, () => new THREE.Vector4(0, 0, 0, 0)); // w 預設是 1，會被當成啟用中
// 地表三層：顏色與高度、燈火與水面、雲與坡度
const maps = () =>
  [0, 1, 2].map(
    k =>
      new THREE.WebGLRenderTarget(GFX.map, GFX.map / 2, {
        ...mapOpt(),
        type: GFX.real && !k ? THREE.HalfFloatType : THREE.UnsignedByteType, // 極致：高度要夠細，山影才不會出現一格一格的紋路
      } as any),
  ) as RT[];
export const land = {
  on: maps(),
  back: null as RT[] | null,
  /** 沖刷比較晚算好時，先畫在備用的一組，畫完一次換上，不會看到一條一條的 */
  spare() {
    return (this.back ||= maps());
  },
  flip() {
    [this.on, this.back] = [this.back!, this.on];
    [U.tA.value, U.tB.value, U.tC.value] = this.on.map(r => r.texture);
  },
  /** 用不到就還給顯示卡 */
  trim() {
    this.back?.forEach(r => r.dispose());
    this.back = null;
  },
};
// 近看地表用的細節貼圖：開機時烤四張（丘陵、稜線、街區、晶面），依星球型態擇一；分三種尺度重複貼，越飛越低都還有東西看
const tile = () =>
  new THREE.WebGLRenderTarget(512, 512, {
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
  });
let puffMat: any;
const puff = VOL ? tile() : null; // 立體雲的雲團
export const detail = {
  rt: [0, 1, 2, 3].map(tile),
  m: createDetailMat({ uKind: { value: 0 } }),
  bake() {
    this.rt.forEach((r, i) => {
      this.m.uniforms.uKind.value = i;
      blit(this.m, r);
    });
    if (puff) blit((puffMat ||= createPuffMat()), puff);
    renderer.setRenderTarget(null);
  },
  pick(tex: number) {
    U.tG.value = this.rt[tex].texture;
  },
};
// 地表雜訊的格點（lib-grain.glsl）：固定的亂數，每台裝置都一樣
const grain = (() => {
  const N = 32,
    d = new Uint8Array(N * N * N * 4),
    r = prng(1234567);
  for (let i = 0; i < d.length; i++) d[i] = r() * 256;
  const t = new THREE.Data3DTexture(d, N, N, N);
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
})();
export const scars = new ScarField();
export const U = {
  tA: { value: land.on[0].texture },
  tB: { value: land.on[1].texture },
  tC: { value: land.on[2].texture },
  tG: { value: detail.rt[0].texture },
  tAir: { value: null as any },
  tSky: { value: null as any },
  tHalo: { value: null as any },
  tBlow: { value: null as any },
  uHot: { value: 0 },
  tN: { value: grain },
  uSkyN: { value: new V3() },
  uSkyS: { value: new V3() },
  tD: { value: scars.scar.t },
  tH: { value: scars.heat.t },
  uSun: { value: SUN.clone() },
  uCam: { value: new V3() },
  uAtm: { value: new V3() },
  uCity: { value: new V3() },
  uTime: { value: 0 },
  uCloudRot: { value: 0 },
  uFrac: { value: 0 },
  uCrit: { value: 0 },
  uHeal: { value: 2 },
  uLava: { value: 0 },
  uCloud: { value: 1 },
  uIce: { value: 0 },
  uThru: { value: 0 },
  uFilm: { value: 0 },
  uWA: { value: vec4s(NW) },
  uWB: { value: vec4s(NW) },
  uLA: { value: vec4s(NL) },
  uLB: { value: Array.from({ length: NL }, () => new V3()) },
  uBH: { value: vec4s(3) },
  uBore: { value: vec4s(8) },
  uBoreD: { value: Array.from({ length: 8 }, () => new THREE.Vector2()) },
  uFz: { value: vec4s(6) },
  uSunC: { value: new V3(1, 1, 1) },
  uAir: { value: 1 },
  uDet: { value: 0.5 },
  uPit: { value: 0 },
  uWear: { value: 0 },
  uRing: { value: 0 },
  uHurt: { value: 0 },
  uLook: { value: new THREE.Vector4(1, 1, 1, 0) },
  uAny: { value: new THREE.Vector4() },
  uVol: { value: 0 },
  tPuff: { value: puff?.texture },
};
// 大氣查表：星球的空氣顏色或破損程度改變時才重烤，平常不花時間
export const air = {
  rt: new THREE.WebGLRenderTarget(64, 32, { type: THREE.HalfFloatType, depthBuffer: false }),
  m: createAirBakeMat(U),
  // 從鏡頭看出去的大氣：每幀重烤（一萬六千點），地表、雲與天邊各查一次
  view: new THREE.WebGLRenderTarget(256, 64, { type: THREE.HalfFloatType, depthBuffer: false }),
  v: createAtmoViewMat(U),
  k: '',
  // 岩漿的餘光：還有地方燙的時候才烤，冷了就整段跳過
  halo: new THREE.WebGLRenderTarget(256, 128, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
    wrapS: THREE.RepeatWrapping,
  }),
  h: createHaloMat(U),
  // 每道震波把雲推成什麼樣：一列一道，沒有震波時不算
  blow: new THREE.WebGLRenderTarget(256, NW, { type: THREE.HalfFloatType, depthBuffer: false }),
  b: createBlowMat(U),
  update() {
    const k =
      [U.uAtm.value.x, U.uAtm.value.y, U.uAtm.value.z, U.uAir.value].map(v => v.toFixed(3)).join() +
      ((U.uFrac.value * 24) | 0);
    if (k !== this.k) {
      this.k = k;
      U.tAir.value = null;
      blit(this.m, this.rt);
      renderer.setRenderTarget(null);
    }
    U.tAir.value = this.rt.texture;
    U.uHot.value = scars.used && scars.hotRow.includes(1) ? 1 : 0;
    if (U.uHot.value) {
      U.uHurt.value = 1;
      U.tHalo.value = null;
      blit(this.h, this.halo);
      U.tHalo.value = this.halo.texture;
    }
    if (U.uWB.value.some(v => v.w > 0)) {
      U.tBlow.value = null;
      blit(this.b, this.blow);
      U.tBlow.value = this.blow.texture;
    }
    const n = U.uSkyN.value.copy(U.uCam.value).negate().normalize(),
      s = U.uSkyS.value.copy(U.uSun.value);
    s.addScaledVector(n, -s.dot(n));
    if (s.lengthSq() < 1e-6) s.set(0.31, 0.2, 0.93).cross(n); // 太陽正好在星球正後方或背後：往哪邊都一樣
    s.normalize();
    U.tSky.value = null;
    blit(this.v, this.view);
    renderer.setRenderTarget(null);
    U.tSky.value = this.view.texture;
    const d = U.uCam.value.length();
    globe.geometry = ball[d < DENSE ? 0 : 1];
    globe.material = skins.pick(d);
  },
}; // fy：破壞場貼圖的第 0 列是北極，取樣時上下對調
// 預先綁定 RenderTarget 貼圖，讓 TSL 編譯階段就能看見真實貼圖格式（HalfFloatType）而非佔位貼圖
U.tAir.value = air.rt.texture;
U.tSky.value = air.view.texture;
U.tHalo.value = air.halo.texture;
U.tBlow.value = air.blow.texture;
// 每顆星球的貫穿孔與冰霜（存在 planet.st，離開再回來仍在）
export const surf = {
  bores: [] as any[],
  frost: [] as any[],
  load(s: any) {
    this.bores = s.bores ||= [];
    this.frost = s.frost ||= [];
    this.sync(0);
  },
  bore(n: any, r: number) {
    let b = this.bores.find(b => Math.abs(b.n.dot(n)) > 0.9994);
    if (!b) {
      b = { n: n.clone(), r, d: 0, h: 1 };
      this.bores.push(b);
      if (this.bores.length > BORES) this.bores.shift();
    }
    b.h = 1;
    return b;
  },
  freeze(n: any, r: number) {
    let f = this.frost.find(f => f.n.angleTo(n) < 0.18);
    if (f) f.max = Math.min(0.95, f.r + r * 0.45);
    else {
      f = { n: n.clone(), r: 0.02, max: r };
      this.frost.push(f);
      if (this.frost.length > FROST) this.frost.shift();
    }
    return f;
  },
  iced(n: any) {
    return this.frost.some(f => f.n.angleTo(n) < f.r * 0.92);
  },
  sync(dt: number) {
    const k = Math.exp(-dt * 0.22);
    for (let i = 0; i < 8; i++) {
      const b = this.bores[i],
        v = U.uBore.value[i];
      if (!b) {
        v.w = 0;
        continue;
      }
      b.h *= k;
      v.set(b.n.x, b.n.y, b.n.z, b.r);
      U.uBoreD.value[i].set(b.d, b.h);
    }
    for (let i = 0; i < 6; i++) {
      const f = this.frost[i],
        v = U.uFz.value[i];
      if (f) v.set(f.n.x, f.n.y, f.n.z, f.r);
      else v.w = 0;
    }
  },
};
const skin = (defines: Record<string, number>) => createPlanetMat(U, defines);
const planetMat = skin({});
/* 地表著色器什麼都會畫：坑洞、震波、結冰、近看的細節……就算現在用不到，手機的顯示卡也得替每個點把位子留著，因此變慢。
   所以另外備三支拿掉用不到的部分，結果逐點相同。備好（gpu.ts 的 stock）才換上，沒備好就用原本那支，不會為了換而停住。
   QUIET 沒有受傷、沒有任何爆炸；AFAR 離得遠，近看的細節還沒出現 */
export const skins = {
  all: [planetMat, skin({ QUIET: 1 }), skin({ AFAR: 1 }), skin({ QUIET: 1, AFAR: 1 })],
  ok: [true, false, false, false],
  /** 關掉只為了比較（lab.ts） */
  on: true,
  /** 遠看要不要換成沒有近看細節的那支：電腦的新管線遠看也有微浮雕，不能換；手機照原版 */
  lean: () => !aaa.on || (TOUCH && !GFX.real),
  pick(d: number) {
    const v = (l: any, f: (x: any) => boolean) => l.value.some(f),
      w = (x: any) => x.w > 0,
      quiet =
        !scars.used &&
        !U.uHot.value &&
        !U.uFrac.value &&
        !U.uCrit.value &&
        !v(U.uBore, w) &&
        !v(U.uFz, w) &&
        !v(U.uWB, w) &&
        !v(U.uLB, x => x.x + x.z > 0) &&
        !aaaU.uXLCount.value,
      far = skins.lean() && d >= 2.7;
    const L = [(quiet ? 1 : 0) + (far ? 2 : 0), far ? 2 : 0];
    return this.all[this.on ? (L.find(i => this.ok[i]) ?? 0) : 0];
  },
};
const cloudMat = createCloudMat(U, VOL);
const atmoMat = createLimbMat(U);
const auroraMat = createAuroraMat(U);

export const world = new THREE.Group(),
  body = new THREE.Group();
scene.add(world);
world.add(body);
world.rotation.order = 'ZYX';
// 朝著鏡頭的圓盤網格（planet.vert 把它彎成球面）：把方格一圈一圈對到圓上，每一格大小差不多，不會像球的兩極擠成一堆細三角形
const disc = (n: number) => {
  const p = new Float32Array((n + 1) ** 2 * 3),
    ix: number[] = [];
  for (let j = 0, k = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const x = (i / n) * 2 - 1,
        y = (j / n) * 2 - 1,
        r = Math.max(Math.abs(x), Math.abs(y)),
        a = !r
          ? 0
          : Math.abs(x) >= Math.abs(y)
            ? (PI / 4) * (y / x) + (x < 0 ? PI : 0)
            : PI / 2 - (PI / 4) * (x / y) + (y < 0 ? PI : 0);
      p.set([Math.cos(a), Math.sin(a), r], 3 * k++);
      if (i < n && j < n) {
        const q = j * (n + 1) + i;
        ix.push(q, q + 1, q + n + 2, q, q + n + 2, q + n + 1);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setIndex(ix);
  return g;
};
const ball = GRID.map(disc);
export const globe = new THREE.Mesh(ball[0], planetMat);
globe.frustumCulled = false;
// 貫穿孔、冰霜、震波、光源各用到第幾格：平常全是 0，著色器就整段跳過
globe.onBeforeRender = () => {
  const top = (a: any, f: any) => {
      let i = a.length;
      while (i && !f(a[i - 1])) i--;
      return i;
    },
    w = (v: any) => v.w > 0;
  U.uHurt.value = scars.used ? 1 : 0;
  clouds.geometry.drawRange.count = U.uCloud.value > 0 || scars.used ? Infinity : 0; // 沒有雲也沒有落塵：整層透明，不必畫
  aurora.visible = aaa.on && aaaCfg.aurora && U.uAir.value > 0.12 && U.uLook.value.w !== 4 && U.uCrit.value < 0.95;
  U.uPit.value = scars.used && U.uLook.value.w !== 4 ? GFX.pit : 0; // 沒被炸過的星球與沒有地面的氣態星整段跳過
  U.uAny.value.set(
    top(U.uBore.value, w),
    top(U.uFz.value, w),
    top(U.uWB.value, w),
    top(U.uLB.value, (v: any) => v.x + v.z > 0),
  );
};

export const clouds = new THREE.Mesh(new THREE.SphereGeometry(1.0175, 128, 64), cloudMat);
clouds.renderOrder = 2;
clouds.geometry.boundingSphere = new THREE.Sphere(new V3(), 1.04);
// 離地一個半徑以內漸漸長出厚度；拍照的無人機會貼到雲裡，那時收回成一層，鏡頭才不會卡在殼裡。
// 顯示卡跑不動時先犧牲它：清晰度降到底還不夠快，就慢慢收成一層，等清晰度完全回來才再長出來
export const deck = {
  on: true,
  k: 1,
  /** sharp：現在的清晰度是最好的幾成，已經降到這一檔的下限時是 0 */
  tick(rd: number, sharp: number) {
    if (!sharp) this.on = false;
    else if (sharp >= 1) this.on = true;
    this.k = clamp(this.k + (this.on ? rd : -rd) * 0.5, 0, 1);
  },
};
if (VOL)
  clouds.onBeforeRender = () => {
    // 氣態星整顆就是雲，地平線上再長一排白雲牆反而假
    const d = U.uCam.value.length();
    U.uVol.value =
      U.uCloud.value > 0.01 && Math.abs(U.uLook.value.w - 4) > 0.5
        ? deck.k * sstep(1.7, 1.3, d) * sstep(1.035, 1.08, d)
        : 0;
  };
// 位置在 limb.vert 裡算；網格切得密，環的內外緣才夠圓。排在雲之前：雲自己已經套過大氣
export const atmo = new THREE.Mesh(new THREE.PlaneGeometry(1, PI * 2, 6, 192).translate(0.5, PI, 0), atmoMat);
atmo.frustumCulled = false;
atmo.renderOrder = 1.5;
// B2 行星兩極體積極光帷幕（浮在雲層上方的高空電離層，僅於 WebGPU AAA 且行星具大氣時啟用）
export const aurora = new THREE.Mesh(new THREE.SphereGeometry(1.074, 64, 40), auroraMat);
aurora.frustumCulled = false;
aurora.renderOrder = 2.2;
aurora.visible = false;
body.add(globe, clouds, atmo, aurora);
interface RingUShape {
  uFade: any;
  tA: any;
  tB: any;
  tC: any;
  tG: any;
  tAir: any;
  tSky: any;
  tN: any;
  uSkyN: any;
  uSkyS: any;
  tD: any;
  tH: any;
  uSun: any;
  uCam: any;
  uAtm: any;
  uCity: any;
  uTime: any;
  uCloudRot: any;
  uFrac: any;
  uCrit: any;
  uHeal: any;
  uLava: any;
  uCloud: any;
  uIce: any;
  uThru: any;
  uFilm: any;
  uWA: any;
  uWB: any;
  uLA: any;
  uLB: any;
  uBH: any;
  uBore: any;
  uBoreD: any;
  uFz: any;
  uSunC: any;
  uAir: any;
  uDet: any;
  uPit: any;
  uWear: any;
  uRing: any;
  uHurt: any;
  uLook: any;
  uAny: any;
  uVol: any;
  tPuff: any;
  uSunW?: any;
}
export const ringU: RingUShape = { ...U, uFade: { value: 1 }, uSunW: { value: SUN } };
export const ringMat = (uniforms: any, defines = {}) => createRingMat(uniforms, defines);
export const ring = new THREE.Mesh(new THREE.RingGeometry(1.34, 2.25, 220, 1), ringMat(ringU));
ring.rotation.x = -PI / 2;
ring.renderOrder = 1;
ring.visible = false;
world.add(ring);
