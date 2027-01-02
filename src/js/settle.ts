/* ───────────── 座艙要疊上去之前，把只屬於世界的三樣（接觸陰影、霧、光柱）併進畫面 ─────────────
   它們才不會蓋到座艙與手臂。併過的就把開關歸零，不再於調色時合成一次。 */
import type * as THREE from 'three/webgpu';
import { late } from './late';
import { V3 } from './core';
import { blit, post } from './render';

let mat: ReturnType<typeof import('../tsl/post/merge').createMergeMat> | undefined;

export function settle(rt: THREE.RenderTarget) {
  const u = post.comp.uniforms,
    M = late.postAAA.now;
  if (!M || !(u.uAOOn.value || u.uVolOn.value || u.uRaysOn.value)) return;
  mat ||= M.createMergeMat({
    tAO: { value: post.aoBlur.texture },
    tVol: { value: post.volBlurRT.texture },
    tRays: { value: post.raysRT.texture },
    tE: { value: null },
    uOn: { value: new V3() },
    uExpo: u.uExpo,
    uDim: u.uDim,
    uAd: u.uAd,
    uPx: u.uPx,
  });
  mat.uniforms.tE.value = post.eye[post.ei].texture;
  mat.uniforms.uOn.value.set(u.uAOOn.value, u.uVolOn.value, u.uRaysOn.value);
  blit(mat, rt);
  u.uAOOn.value = u.uVolOn.value = u.uRaysOn.value = 0;
}
