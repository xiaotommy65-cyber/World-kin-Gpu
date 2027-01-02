/* ───────────── 分兩段畫：把合併好的底圖與深度抄到不抗鋸齒的那張 ───────────── */
import * as THREE from 'three/webgpu';
import { Fn, float, positionGeometry, screenUV, texture, vec4 } from 'three/tsl';

/** color 是合併後的場景，depth 是還沒合併的深度（讀每個點的第一個樣本） */
export function createFoldMat(color: THREE.Texture, depth: THREE.DepthTexture) {
  const first = float(0.0);
  const m = new THREE.NodeMaterial();
  m.vertexNode = vec4(positionGeometry.xy, 0.0, 1.0);
  m.fragmentNode = Fn(() => vec4(texture(color).sample(screenUV).level(first).rgb, 1.0))();
  m.depthNode = texture(depth).sample(screenUV).level(first).r;
  m.transparent = true; // 排在不透明的後面、特效的前面
  m.blending = THREE.NoBlending;
  m.depthWrite = true;
  m.depthFunc = THREE.AlwaysDepth;
  return m;
}
