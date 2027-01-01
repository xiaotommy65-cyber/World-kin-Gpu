/* ───────────── 動態太空 HDRI / IBL 探針控制器（A1） ─────────────
   光有變時（最多三幀一次；爆炸閃光當幀就跟上，沒變也半秒重畫一次，接住還在烤的地表圖）將 360° 太空環境＋實時 4K 行星地表/雲層/夜燈/熔岩＋行星環＋恆星日冕＋爆炸火光
   烘焙至 256×128 HalfFloat 等距圓柱 RenderTarget（自動產生 Mipmap），
   提供星艦、46 骨機甲、座艙玻璃與敵艦真實物理 IBL 反射與環境漫反射。 */
import * as THREE from './three';
import { V3 } from './core';
import { SUN, blit, post, renderer } from './render';
import { U, ring, ringU, world } from './planet';
import { city } from './city';
import { lightU } from './space';
import { aaa, aaaCfg, aaaU } from './aaa';
import { createSpaceIBLBakeMat } from '../tsl/craft/ibl';

const invW = new THREE.Matrix3();
const qInv = new THREE.Quaternion();
const m4 = new THREE.Matrix4();

const iblU = {
  tS0: lightU.tS0,
  tS1: lightU.tS1,
  uSkyM: lightU.uSkyM,
  tA: U.tA,
  tB: U.tB,
  tC: U.tC,
  tH: U.tH,
  uInvW: { value: invW },
  uC0: lightU.uC0,
  uSunW: { value: SUN },
  uSunC: lightU.uSunC,
  uAirC: lightU.uAirC,
  uCity: U.uCity,
  uGnd: lightU.uGnd,
  uGlow: lightU.uGlow,
  uEmb: lightU.uEmb,
  uFlash: { value: new V3() },
  uCloud: U.uCloud,
  uCloudRot: U.uCloudRot,
  uRing: { value: 0 },
  uLava: U.uLava,
  uHot: U.uHot,
};

let rt: THREE.RenderTarget | null = null;
let mat: any = null;

/* 上次烤的時候各個數值是多少。有變才重烤：環繞時幾乎整段都沒變，每幀重烤是白花 */
const was: number[] = [];
let age = 1e9;
function changed() {
  let far = 0,
    i = 0;
  const see = (v: number) => {
    far = Math.max(far, Math.abs(v - (was[i] ?? 1e9)));
    now[i++] = v;
  };
  for (const u of Object.values(iblU) as { value: any }[]) {
    const v = u.value;
    if (typeof v === 'number') see(v);
    else if (v?.isTexture) see(v.id);
    else if (Array.isArray(v))
      for (const x of v) (typeof x === 'number' ? see(x) : x?.toArray?.(tmp).forEach(see), (tmp.length = 0));
    else if (v?.toArray) (v.toArray(tmp).forEach(see), (tmp.length = 0));
  }
  if (!(age >= 30 || far > 0.25 || (age >= 3 && far > 0.004))) return false;
  for (let k = 0; k < i; k++) was[k] = now[k];
  return true;
}
const now: number[] = [],
  tmp: number[] = [];

export const spaceIBL = {
  update() {
    // 同步共用宇宙／行星狀態給 RenderGraph 各空間場 Pass（零循環依賴）
    qInv.copy(world.quaternion).invert();
    m4.makeRotationFromQuaternion(qInv);
    invW.setFromMatrix4(m4);
    aaaU.uWorldInv.value.copy(invW);
    aaaU.uAtmCol.value.copy(U.uAtm.value);
    aaaU.uSunCol.value.copy(U.uSunC.value);
    aaaU.uCityCol.value.copy(U.uCity.value);
    aaaU.uPlanetP.value.set(U.uAir.value, U.uCrit.value, U.uHot.value, city.mesh.visible ? 1 : 0);
    aaaU.uHasPlanet.value = lightU.uC0.value.w;
    aaaU.uTime.value = U.uTime.value;

    if (!aaa.on || !aaaCfg.ibl) {
      aaaU.uIBL.value = 0;
      return;
    }
    if (!rt) {
      rt = new THREE.RenderTarget(256, 128, {
        type: THREE.HalfFloatType,
        depthBuffer: false,
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
        magFilter: THREE.LinearFilter,
        wrapS: THREE.RepeatWrapping,
        wrapT: THREE.ClampToEdgeWrapping,
      });
      mat = createSpaceIBLBakeMat(iblU);
      aaaU.tIBL.value = rt.texture;
    }

    // 同步行星環與即時爆炸閃光
    iblU.uRing.value = ring.visible ? ringU.uFade.value : 0;
    const fl = post.comp?.uniforms?.uFlash?.value;
    if (fl) iblU.uFlash.value.copy(fl);

    age++;
    if (!changed()) return;
    age = 0;
    const prevRT = renderer.getRenderTarget();
    blit(mat, rt);
    renderer.setRenderTarget(prevRT);
    aaaU.uIBL.value = 1;
  },
};
