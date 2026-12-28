/* ───────────── TSL 材質建構與動態 Uniform / 貼圖綁定工具 ───────────── */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';

const { reference, texture, cubeTexture, texture3D, uniformArray, uv, vec2, float } = TSL as any;

/** 全螢幕 RenderTarget Pass 的標準化 UV（y=0 在上方、y=1 在下方，對齊 Three.js r188 WebGPU / WebGL2 取樣慣例） */
export const passUV = () => {
  const u = uv();
  return vec2(u.x, float(1.0).sub(u.y));
};

// 1×1 安全佔位貼圖：WebGPU 不允許 null 貼圖綁定（即使在未走到的 if 分支內）
export const DUMMY_2D = (() => {
  const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
  t.needsUpdate = true;
  return t;
})();

export const DUMMY_CUBE = (() => {
  const faces = Array.from({ length: 6 }, () => {
    const f = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
    f.needsUpdate = true;
    return f;
  });
  const t = new THREE.CubeTexture(faces as any);
  t.needsUpdate = true;
  return t;
})();

export const DUMMY_3D = (() => {
  const t = new THREE.Data3DTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, 1);
  t.needsUpdate = true;
  return t;
})();

export const DUMMY_ARRAY = (() => {
  const t = new THREE.DataArrayTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, 1);
  t.needsUpdate = true;
  return t;
})();

/** 將 TextureNode 設為獨立不可合併，並以即時 getter 追蹤 box.value（避免同用 DUMMY 造成綁定合併或延遲一幀） */
function bindDynamicTex(node: any, box: { value: any }, fallback: any) {
  node.mergeable = false;
  Object.defineProperty(node, '_value', {
    get() {
      return box?.value || fallback;
    },
    set() {},
    configurable: true,
  });
  return node;
}

/** 綁定 { value } 標量／向量／矩陣 uniform（每次繪製自動讀最新 value） */
export const refU = (box: { value: any }, type: string): any =>
  (box as any)?.isUniformNode ? box : reference('value', type, box);

/** 綁定 { value: T[] } 陣列 uniform */
export const refArr = (box: { value: any[] }, elemType: string): any =>
  uniformArray(box.value, elemType);

/** 綁定 { value: Texture | null } 2D 貼圖（每次繪製自動同步最新貼圖，null 時自動補 DUMMY_2D） */
export const refTex2D = (box: { value: any }): any =>
  bindDynamicTex(texture(box?.value || DUMMY_2D), box, DUMMY_2D);

/** 綁定 { value: Texture | null } 2D Texture Array（12 層遠方行星等） */
export const refTexArray = (box: { value: any }): any =>
  bindDynamicTex(texture(box?.value || DUMMY_ARRAY), box, DUMMY_ARRAY);

/** 綁定 { value: CubeTexture | null } 立方體貼圖 */
export const refTexCube = (box: { value: any }): any =>
  bindDynamicTex(cubeTexture(box?.value || DUMMY_CUBE), box, DUMMY_CUBE);

/** 綁定 { value: Data3DTexture | null } 3D 雜訊貼圖 */
export const refTex3D = (box: { value: any }): any =>
  bindDynamicTex(texture3D(box?.value || DUMMY_3D), box, DUMMY_3D);

/** 建立全螢幕 TSL Pass 材質（相容既有 uniforms 欄位） */
export function makePassMat(
  fragmentNode: any,
  uniforms: Record<string, any> = {},
  extra: Record<string, any> = {},
) {
  const { defines, ...rest } = extra;
  const mat = new THREE.NodeMaterial() as any;
  mat.depthTest = false;
  mat.depthWrite = false;
  mat.fragmentNode = fragmentNode;
  mat.uniforms = uniforms;
  if (defines) mat.defines = defines;
  Object.assign(mat, rest);
  return mat;
}

/** 建立 3D 物件 TSL 材質（可選自訂 vertexNode / positionNode + fragmentNode） */
export function makeNodeMat(opts: {
  vertexNode?: any;
  positionNode?: any;
  fragmentNode: any;
  depthNode?: any;
  uniforms?: Record<string, any>;
  defines?: Record<string, any>;
  [k: string]: any;
}) {
  const { vertexNode, positionNode, fragmentNode, depthNode, uniforms = {}, defines, ...rest } = opts;
  const mat = new THREE.NodeMaterial() as any;
  if (vertexNode) mat.vertexNode = vertexNode;
  if (positionNode) mat.positionNode = positionNode;
  mat.fragmentNode = fragmentNode;
  if (depthNode) mat.depthNode = depthNode;
  mat.uniforms = uniforms;
  if (defines) mat.defines = defines;
  Object.assign(mat, rest);
  return mat;
}
