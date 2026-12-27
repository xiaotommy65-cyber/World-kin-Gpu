/* 全專案共用的型別簡稱，不必 import；組裝時不會輸出任何東西。 */
import type * as T from 'three';

declare global {
  /** 除錯與自動驗證用的入口，內容在 main.ts */
  var WORLDKILN: any;
  /** 載入畫面，寫在 index.html：進度 0～1 與正在做什麼 */
  var BOOT: { to(v: number, s: string): void; done(): void };
  type V2 = T.Vector2;
  type V3 = T.Vector3;
  type V4 = T.Vector4;
  type Quat = T.Quaternion;
  type M4 = T.Matrix4;
  type Obj3 = T.Object3D;
  type Group3 = T.Group;
  type Mesh3 = T.Mesh<any, any>;
  type Geo = T.BufferGeometry;
  type ShaderMat = T.ShaderMaterial;
  type RT = T.WebGLRenderTarget;
}
