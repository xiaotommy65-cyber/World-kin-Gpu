/* ───────────── 雜訊核心庫（由 src/shaders/lib-noise.glsl 經 GLSLDecoder → TSLEncoder 轉譯） ───────────── */
// 嚴格保持與 src/sim/erode.ts 相同數值演算法，絕不變動雜訊常數與迴圈順序
import * as TSL from 'three/tsl';

const { Fn, float, int, vec3, floor, fract, dot, mix, abs, Loop, If, sub, mul, uniform } = TSL as any;

/** 常數矩陣，數字照 GLSL 的寫法一欄一欄填。不要直接用 TSL 的 mat3(九個數字)：它會照一列一列讀，結果整個轉置，畫面偏粉紅、雲和燈光的位置也全變 */
export const glMat3 = (...n: number[]): any =>
  TSL.mat3(vec3(n[0], n[1], n[2]), vec3(n[3], n[4], n[5]), vec3(n[6], n[7], n[8]));

/** 防 ANGLE D3D11 / FXC 在 HLSL 內聯後把雜訊迴圈展開的動態 1（執行期 int(uOne) - 1 恆為 0） */
const uOne: any = uniform(1.0, 'float');

export const h31: any = /*@__PURE__*/ Fn(([pIn]: any) => {
  const p = fract(pIn.mul(0.1031)).toVar();
  p.addAssign(dot(p, p.zyx.add(31.32)));
  return fract(p.x.add(p.y).mul(p.z));
}).setLayout({
  name: 'wk_h31',
  type: 'float',
  inputs: [{ name: 'pIn', type: 'vec3' }],
});

export const h33: any = /*@__PURE__*/ Fn(([pIn]: any) => {
  const p = fract(pIn.mul(vec3(0.1031, 0.1030, 0.0973))).toVar();
  p.addAssign(dot(p, p.yxz.add(33.33)));
  return fract(p.xxy.add(p.yxx).mul(p.zyx));
}).setLayout({
  name: 'wk_h33',
  type: 'vec3',
  inputs: [{ name: 'pIn', type: 'vec3' }],
});

export const vn: any = /*@__PURE__*/ Fn(([x]: any) => {
  const i = floor(x);
  const f = fract(x).toVar();
  f.assign(f.mul(f).mul(sub(3.0, mul(2.0, f))));
  return mix(
    mix(
      mix(h31(i), h31(i.add(vec3(1, 0, 0))), f.x),
      mix(h31(i.add(vec3(0, 1, 0))), h31(i.add(vec3(1, 1, 0))), f.x),
      f.y,
    ),
    mix(
      mix(h31(i.add(vec3(0, 0, 1))), h31(i.add(vec3(1, 0, 1))), f.x),
      mix(h31(i.add(vec3(0, 1, 1))), h31(i.add(vec3(1, 1, 1))), f.x),
      f.y,
    ),
    f.z,
  );
}).setLayout({
  name: 'wk_vn',
  type: 'float',
  inputs: [{ name: 'x', type: 'vec3' }],
});

export const fbm: any = /*@__PURE__*/ Fn(([pIn, o]: any) => {
  const p = pIn.toVar();
  const a = float(0.5).toVar();
  const s = float(0.0).toVar();
  const n = float(0.0).toVar();
  const lim = int(o).add(int(uOne).sub(int(1))).toVar();
  Loop({ start: int(0), end: lim, type: 'int', name: 'i' }, () => {
    s.addAssign(a.mul(vn(p)));
    n.addAssign(a);
    a.mulAssign(0.5);
    p.assign(p.mul(2.03).add(vec3(17.1, 9.2, 3.7)));
  });
  return s.div(n);
}).setLayout({
  name: 'wk_fbm',
  type: 'float',
  inputs: [
    { name: 'pIn', type: 'vec3' },
    { name: 'o', type: 'int' },
  ],
});

export const rdg: any = /*@__PURE__*/ Fn(([pIn, o]: any) => {
  const p = pIn.toVar();
  const a = float(0.5).toVar();
  const s = float(0.0).toVar();
  const n = float(0.0).toVar();
  const lim = int(o).add(int(uOne).sub(int(1))).toVar();
  Loop({ start: int(0), end: lim, type: 'int', name: 'i' }, () => {
    const v = sub(1.0, abs(mul(2.0, vn(p)).sub(1.0)));
    s.addAssign(a.mul(v).mul(v));
    n.addAssign(a);
    a.mulAssign(0.5);
    p.assign(p.mul(2.03).add(vec3(7.1, 19.2, 5.7)));
  });
  return s.div(n);
}).setLayout({
  name: 'wk_rdg',
  type: 'float',
  inputs: [
    { name: 'pIn', type: 'vec3' },
    { name: 'o', type: 'int' },
  ],
});

/** 旋轉八度雜訊（bake.frag 雲與城市用，不影響地形） */
export const fbr: any = /*@__PURE__*/ Fn(([pIn, o]: any) => {
  const R = glMat3(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6);
  const p = pIn.toVar();
  const a = float(0.5).toVar();
  const s = float(0.0).toVar();
  const n = float(0.0).toVar();
  const lim = int(o).add(int(uOne).sub(int(1))).toVar();
  Loop({ start: int(0), end: lim, type: 'int', name: 'i' }, ({ i }: any) => {
    const q = R.mul(p).add(vec3(5.3, 1.7, 8.9));
    const v = vn(p).toVar();
    If(i.lessThan(3), () => {
      v.assign(float(0.5).add(v.add(vn(q)).sub(1.0).mul(0.707)));
    });
    s.addAssign(a.mul(v));
    n.addAssign(a);
    a.mulAssign(0.5);
    p.assign(q.mul(2.03));
  });
  return s.div(n);
}).setLayout({
  name: 'wk_fbr',
  type: 'float',
  inputs: [
    { name: 'pIn', type: 'vec3' },
    { name: 'o', type: 'int' },
  ],
});
