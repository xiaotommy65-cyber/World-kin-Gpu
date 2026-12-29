/* ───────────── 動態太空 HDRI / IBL 探針控制器（A1） ─────────────
   每幀（或狀態變化時）將 360° 太空環境＋實時 4K 行星地表/雲層/夜燈/熔岩＋行星環＋恆星日冕＋爆炸火光
   烘焙至 256×128 HalfFloat 等距圓柱 RenderTarget（自動產生 Mipmap），
   提供星艦、46 骨機甲、座艙玻璃與敵艦真實物理 IBL 反射與環境漫反射。 */
import * as THREE from './three';
import { V3 } from './core';
import { SUN, blit, post, renderer } from './render';
import { U, ring, ringU, world } from './planet';
import { lightU } from './space';
import { aaa, aaaU } from './aaa';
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

export const spaceIBL = {
  update() {
    if (!aaa.on) {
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

    // 同步行星自轉反矩陣與即時爆炸閃光
    qInv.copy(world.quaternion).invert();
    m4.makeRotationFromQuaternion(qInv);
    invW.setFromMatrix4(m4);
    iblU.uRing.value = ring.visible ? ringU.uFade.value : 0;
    const fl = post.comp?.uniforms?.uFlash?.value;
    if (fl) iblU.uFlash.value.copy(fl);

    const prevRT = renderer.getRenderTarget();
    blit(mat, rt);
    renderer.setRenderTarget(prevRT);
    aaaU.uIBL.value = 1;
  },
};
