/* ───────────── WebGPU AAA 後製著色器延遲載入塊（WebGL2 與省電檔零下載） ───────────── */
export { createGTAOBlurMat, createGTAOMat } from '../tsl/post/gtao';
export { createMergeMat } from '../tsl/post/merge';
export { createGodRaysMat } from '../tsl/post/godrays';
export { createVolumetricBlurMat, createVolumetricMat } from '../tsl/post/volumetric';
export { createAnamorphicPass1Mat, createAnamorphicPass2Mat } from '../tsl/post/anamorphic';
export { initCinematicLuts } from './cinematic-luts';
