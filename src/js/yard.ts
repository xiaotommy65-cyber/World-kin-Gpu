/* ───────────── 軌道浮塢 ─────────────
   日出時從鏡頭旁邊滑過的一座船塢：一根長桁架，底下的船台罩著一艘蓋到一半的大船，旁邊幾艘貨船排隊。
   星球旁邊有一排排小窗，才看得出星球有多大。只是布景：打不到、不擋路，日出演完就收起來。
   有人住的星球燈是亮的；沒有人的只剩一盞紅色航標。整座一次畫完。 */
import * as THREE from './three';
import * as Sim from '../sim/index';
import { V3, prng, sstep } from './core';
import { scene, setStage, SUN } from './render';
import { lightU } from './space';
import YARD_FRAG from '../shaders/yard.frag';

/** 所有方塊併成一個網格。q 是方塊自己的方向；k 是窗戶多密（0 沒有窗） */
function build() {
  const P: number[] = [],
    N: number[] = [],
    W: number[] = [],
    R = prng(20261227),
    v = new V3(),
    n = new V3(),
    put = (x: number, y: number, z: number, a: number, b: number, c: number, k = 0, q?: Quat) => {
      const g = new THREE.BoxGeometry(a, b, c).toNonIndexed(),
        s = R();
      for (let i = 0; i < 36; i++) {
        v.fromBufferAttribute(g.attributes.position as any, i);
        n.fromBufferAttribute(g.attributes.normal as any, i);
        // 窗戶的座標：沿著這一面的兩個方向，單位和模型一樣
        const u = Math.abs(n.x) > 0.5 ? [v.z, v.y] : Math.abs(n.y) > 0.5 ? [v.x, v.z] : [v.x, v.y];
        W.push(u[0], u[1], k, s);
        if (q) {
          v.applyQuaternion(q);
          n.applyQuaternion(q);
        }
        P.push(v.x + x, v.y + y, v.z + z);
        N.push(n.x, n.y, n.z);
      }
    };
  // 主桁架：四根細管加橫撐，中間掛一節一節的艙房
  for (const [y, z] of [
    [0.045, 0.045],
    [0.045, -0.045],
    [-0.045, 0.045],
    [-0.045, -0.045],
  ])
    put(0, y, z, 3.4, 0.012, 0.012);
  for (let x = -1.65; x <= 1.66; x += 0.15) {
    put(x, 0, 0, 0.012, 0.1, 0.1);
    if (R() < 0.62) put(x + 0.07, 0, 0, 0.1 + 0.04 * R(), 0.062, 0.062, 1);
  }
  // 船台：九道門形肋架罩著一艘蓋到一半的大船，肋架之間拉著細管
  const Q = new THREE.Quaternion(),
    Z = new V3(0, 0, 1),
    X = new V3(1, 0, 0);
  for (let i = 0; i < 9; i++) {
    const x = -0.95 + i * 0.27,
      h = 0.62 - Math.abs(i - 4) * 0.028;
    for (const z of [-0.27, 0.27]) {
      put(x, -h / 2, z, 0.026, h, 0.034);
      put(x + 0.02, -h / 2, z, 0.006, h, 0.075);
      if (R() < 0.7) put(x, -h * (0.25 + 0.5 * R()), z * 1.14, 0.075, 0.1 + 0.07 * R(), 0.045, 1);
    }
    put(x, -0.03, 0, 0.026, 0.03, 0.56);
    for (const s of [-1, 1]) {
      Q.setFromAxisAngle(X, s * 0.72);
      put(x, -0.12, s * 0.17, 0.012, 0.012, 0.28, 0, Q);
    }
    if (i < 8)
      for (const y of [-0.16, -0.34, -h + 0.03])
        for (const z of [-0.27, 0.27]) {
          put(x + 0.135, y, z, 0.27, 0.007, 0.007);
          Q.setFromAxisAngle(Z, (R() < 0.5 ? -1 : 1) * 0.58);
          put(x + 0.135, y + 0.09, z, 0.31, 0.005, 0.005, 0, Q);
        }
  }
  // 船台裡的船：船尾已經有外殼，船頭只剩肋骨
  for (let i = 0; i < 15; i++) {
    const x = -0.92 + i * 0.13,
      w = 0.26 * Math.sin(0.5 + (i / 15) * 2.1);
    if (i < 9) {
      put(x, -0.34, 0, 0.122, 0.15 + 0.03 * R(), w, i % 3 === 1 ? 1 : 0);
      put(x, -0.25, 0, 0.09, 0.05, w * 0.5, R() < 0.5 ? 1 : 0);
    } else for (const y of [-0.27, -0.41]) put(x, y, 0, 0.01, 0.01, w);
    if (i >= 9) for (const z of [-0.5, 0.5]) put(x, -0.34, z * w, 0.01, 0.15, 0.01);
  }
  put(0.42, -0.34, 0, 1.5, 0.018, 0.018);
  // 塔吊、控制塔、天線、散熱板
  for (const [x, d] of [
    [-0.55, 0.5],
    [0.3, -0.7],
    [0.98, 0.35],
  ]) {
    put(x, 0.17, 0, 0.018, 0.3, 0.018);
    Q.setFromAxisAngle(Z, d * 0.35);
    put(x + d * 0.22, 0.33, 0, 0.5, 0.012, 0.012, 0, Q);
    put(x + d * 0.42, 0.28, 0, 0.003, 0.16, 0.003);
  }
  put(-1.38, 0.2, 0, 0.11, 0.34, 0.09, 1);
  put(-1.38, 0.4, 0, 0.17, 0.04, 0.13, 1);
  put(-1.36, 0.6, 0, 0.007, 0.36, 0.007);
  put(-1.33, 0.52, 0.03, 0.005, 0.2, 0.005);
  put(-1.52, -0.16, 0, 0.08, 0.24, 0.08, 1);
  put(1.62, 0, 0, 0.14, 0.13, 0.13, 1);
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) put(1.27 + i * 0.1, 0.02, s * 0.4, 0.085, 0.005, 0.56);
  // 排隊的貨船：一節一節的貨櫃
  for (const [x, y, z, l] of [
    [-0.55, -0.52, 0.5, 5],
    [0.35, -0.68, 0.72, 7],
    [1.5, -0.42, 0.55, 4],
    [-1.75, -0.36, -0.4, 6],
  ]) {
    for (let i = 0; i < l; i++) put(x + i * 0.062, y, z, 0.054, 0.05 + 0.012 * R(), 0.055);
    put(x + l * 0.062 + 0.01, y + 0.008, z, 0.05, 0.036, 0.04, 1);
    put(x - 0.05, y, z, 0.03, 0.045, 0.045);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('aW', new THREE.Float32BufferAttribute(W, 4));
  return g;
}
const _x = new V3(),
  _y = new V3(),
  _z = new V3(),
  _m = new THREE.Matrix4();
export const yard = new (class {
  mesh: any = null;
  u = {
    uSun: { value: SUN },
    uSunC: lightU.uSunC,
    uAirC: { value: new V3() },
    uLit: { value: 0 },
    uK: { value: 1 },
    uTime: { value: 0 },
  };
  /** 蓋好（第一次飛往某顆星球時才做，不拖慢開場） */
  make() {
    if (this.mesh) return this.mesh;
    this.mesh = new THREE.Mesh(
      build(),
      new THREE.ShaderMaterial({
        uniforms: this.u,
        vertexShader: `attribute vec4 aW;varying vec4 vW;varying vec3 vN,vP,vO;void main(){vW=aW;vO=position;vN=normalize(mat3(modelMatrix)*normal);vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
        fragmentShader: YARD_FRAG,
      }),
    );
    setStage(this.mesh, 0, true);
    return this.mesh;
  }
  /** 擺在日出那一刻的畫面裡：壓在星球發亮的邊緣上，和恆星、機體各佔一角。D 是這次的路線，lit 有沒有人住 */
  stage(D: Sim.Dawn, air: number[], lit: boolean, tall: boolean) {
    const m = this.make(),
      S = D.view(1), // 恆星剛露頭時的鏡頭
      c = _z.copy(S.pos).normalize().negate(),
      e = _y.copy(SUN).addScaledVector(c, -SUN.dot(c)).normalize(), // 恆星在星球的哪一側
      r = _x.crossVectors(c, e), // 沿著邊緣往旁邊
      g = Math.asin(1 / S.pos.length()),
      a = tall ? -0.2 : -0.52, // 沿著邊緣離恆星多遠
      d = new V3().copy(e).multiplyScalar(Math.cos(a)).addScaledVector(r, Math.sin(a)), // 從星球中心看出去的方位
      f = new V3()
        .copy(c)
        .multiplyScalar(Math.cos(g + 0.015))
        .addScaledVector(d, Math.sin(g + 0.015));
    m.position.copy(S.pos).addScaledVector(f, 1.05);
    m.scale.setScalar(tall ? 0.06 : 0.095);
    // 桁架順著邊緣、斜斜地伸向遠方，才有近大遠小；天線朝外
    const X = new V3().crossVectors(d, f).multiplyScalar(-1).addScaledVector(f, 0.75).normalize(),
      Y = d.addScaledVector(X, -d.dot(X)).normalize();
    m.quaternion.setFromRotationMatrix(_m.makeBasis(X, Y, new V3().crossVectors(X, Y)));
    this.u.uAirC.value.set(air[0], air[1], air[2]);
    this.u.uLit.value = lit ? 1 : 0;
  }
  /** 每幀。D 沒有就收起來 */
  tick(D: Sim.Dawn | null | undefined, rd: number) {
    const m = this.mesh;
    if (!m) return;
    m.visible = !!D && D.x < 0.75 && m.parent === scene;
    this.u.uTime.value += rd;
    if (D) this.u.uK.value = 1 - sstep(0.45, 0.75, D.x);
  }
})();
