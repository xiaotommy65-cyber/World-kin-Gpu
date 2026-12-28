// Three.js r188 WebGPU + TSL 統一入口（自動保留 WebGL2 降級）
export * from 'three/webgpu';
export { CubeRenderTarget as WebGLCubeRenderTarget } from 'three/webgpu';
export { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import {
  AdditiveBlending,
  MeshBasicNodeMaterial,
  type MeshBasicNodeMaterialParameters,
} from 'three/webgpu';
import { vec4 } from 'three/tsl';

/**
 * M1–M3 階段過渡用相容材質（僅供尚未輪到該里程碑轉譯的著色器安全通過 WebGPURenderer 編譯，M4 全面清除）。
 * 保留 uniforms / defines / vertexShader / fragmentShader 欄位讓上層邏輯不報錯，
 * 底層為標準 TSL NodeMaterial，可在 WebGPU 與 WebGL2 雙後端 0 錯誤繪製。
 */
export class CompatShaderMaterial extends MeshBasicNodeMaterial {
  uniforms: Record<string, { value: any }>;
  override defines: Record<string, any>;
  vertexShader: string;
  fragmentShader: string;

  constructor(params: Record<string, any> = {}) {
    const {
      uniforms = {},
      defines = {},
      vertexShader = '',
      fragmentShader = '',
      ...rest
    } = params;
    super(rest as MeshBasicNodeMaterialParameters);
    this.uniforms = uniforms;
    this.defines = defines;
    this.vertexShader = vertexShader;
    this.fragmentShader = fragmentShader;
    if (rest.colorWrite === false) {
      this.fragmentNode = vec4(0, 0, 0, 0);
    } else if (rest.blending === AdditiveBlending) {
      this.fragmentNode = vec4(0.0, 0.0, 0.0, 0.0);
    } else if (rest.transparent) {
      this.fragmentNode = vec4(0.12, 0.22, 0.36, 0.15);
    } else {
      this.fragmentNode = vec4(0.14, 0.22, 0.34, 1.0);
    }
  }
}

export { CompatShaderMaterial as ShaderMaterial };
