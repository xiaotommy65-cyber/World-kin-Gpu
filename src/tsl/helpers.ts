/* ───────────── TSL 材質建構與動態 Uniform / 貼圖綁定工具 ───────────── */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';

const { reference, referenceAttribute, texture, cubeTexture, texture3D, uniform, uniformArray, uv, vec2, float, uint, If, Loop, Fn } = TSL as any;

/* 頂點的三個起點，一律從這裡拿，不要用 three/tsl 的同名節點。
   InstancedMesh 在引擎裡會先把 positionLocal、normalLocal 乘上 instanceMatrix，拿它當「物件自己的座標」
   花紋、關節與法線就全錯；這裡給的是網格原本的座標，instanceMatrix 併在 modelWorldMatrix 裡，和原版的寫法一樣 */
export const positionLocal = (TSL as any).positionGeometry;
export const normalLocal = (TSL as any).normalGeometry;
export const modelWorldMatrix = Fn(([_]: any, builder: any) =>
  builder.object?.isInstancedMesh
    ? (TSL as any).modelWorldMatrix.mul(referenceAttribute('instanceMatrix', 'mat4'))
    : (TSL as any).modelWorldMatrix,
)(float(0));

/** 平方。不要寫 pow(x, 2.0)：底數是負的時候 WGSL 沒有規定結果，高通手機會算成 0，
    於是 exp(-pow(…)) 變成 1，該只有一條線的光整顆星球都亮（2027-01-01 使用者手機上整顆星變成薄荷綠） */
export const square = (x: any): any => x.mul(x);

/** 「有幾個跑幾個」的迴圈攤開成一段一段：最多 max 段，只跑前 count 段。結果和迴圈一樣，但編號是寫死的。
    用變數當編號去讀 uniform 陣列，在 Intel 顯示卡上很慢（舊引擎在 UHD 770 量過，地表加雲省 2.7 毫秒）。
    body 裡可以用 Continue() 跳過這一段。迴圈外先算好、幾段都會用到的值要加 .toVar()，否則只有第一段算過 */
export const each = (max: number, count: any, body: (i: any) => void) => {
  for (let k = 0; k < max; k++)
    If(count.greaterThan(k + 0.5), () => {
      Loop(1, () => body(uint(k)));
    });
};

/** 全螢幕 RenderTarget Pass 的標準化 UV（y=0 在上方、y=1 在下方，對齊 Three.js r188 WebGPU / WebGL2 取樣慣例） */
export const passUV = () => {
  const u = uv();
  return vec2(u.x, float(1.0).sub(u.y));
};

// 1×1 安全佔位貼圖：WebGPU 不允許 null 貼圖綁定（即使在未走到的 if 分支內）。
// 取樣方式在編著色器當下就照佔位圖定死了，之後換上真的貼圖也不會改。所以佔位圖一定要設成平滑、可重複：
// 預設的「最近點」會讓晚一步才到的貼圖（熔岩餘熱、岩石、金屬、海浪、立體雲）變成一格一格，左右接縫外也讀不到
const soft = <T extends THREE.Texture>(t: T): T => {
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if ('wrapR' in t) (t as any).wrapR = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
};
export const DUMMY_2D = (() => {
  const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
  return soft(t);
})();

export const DUMMY_CUBE = (() => {
  const faces = Array.from({ length: 6 }, () => {
    const f = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
    f.needsUpdate = true;
    return f;
  });
  const t = new THREE.CubeTexture(faces as any);
  return soft(t);
})();

export const DUMMY_3D = (() => {
  const t = new THREE.Data3DTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, 1);
  return soft(t);
})();

export const DUMMY_ARRAY = (() => {
  const t = new THREE.DataArrayTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, 1);
  return soft(t);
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
export const refU = (box: { value: any; fixed?: number }, type: string): any => {
  if (!box) throw new Error(`refU(${type}) received undefined box`);
  if (box.fixed !== undefined) return float(box.fixed); // 這次開遊戲都不會變（見 aaa.ts 的 PLAIN），寫成常數，用不到的段落整段消失
  return (box as any)?.isUniformNode ? box : reference('value', type, box);
};

/** 綁定 { value: T[] } 陣列 uniform（支援原地改寫與重新指派 box.value） */
export const refArr = (box: { value: any[] }, elemType: string): any => {
  const node = uniformArray(box.value, elemType);
  node.onUpdate(() => {
    node.array = box.value;
  }, THREE.NodeUpdateType.RENDER);
  return node;
};

/** 綁定扁平 Float32Array 為 vec4[] uniformArray（供 worldLight.sh / dir / col / base 使用） */
export const refFlatVec4Arr = (box: { value: Float32Array | number[] }, count: number): any => {
  const vecs = Array.from({ length: count }, () => new THREE.Vector4());
  const sync = () => {
    const a = box.value;
    if (!a) return;
    for (let i = 0; i < count; i++) {
      vecs[i].set(a[i * 4] || 0, a[i * 4 + 1] || 0, a[i * 4 + 2] || 0, a[i * 4 + 3] || 0);
    }
  };
  sync();
  const node = uniformArray(vecs, 'vec4');
  node.onUpdate(sync, THREE.NodeUpdateType.RENDER);
  return node;
};

/** 綁定扁平 Float32Array(3) 或 Vector3 為 vec3 uniform（供 worldLight.room 使用） */
export const refFlatVec3 = (box: { value: Float32Array | THREE.Vector3 | number[] }): any => {
  const v = new THREE.Vector3();
  const sync = () => {
    const a: any = box.value;
    if (!a) return;
    if (a.isVector3) v.copy(a);
    else v.set(a[0] || 0, a[1] || 0, a[2] || 0);
  };
  sync();
  const node = uniform(v, 'vec3');
  node.onRenderUpdate(sync);
  return node;
};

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
  mat.forceSinglePass = true; // 和 ShaderMaterial 一樣：半透明的雙面只畫一次，不設會前後各畫一次，又慢又疊兩層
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
  mat.forceSinglePass = true; // 同上
  mat.uniforms = uniforms;
  if (defines) mat.defines = defines;
  Object.assign(mat, rest);
  return mat;
}
