/* ───────────── 逆光碎石與薄霧 ─────────────
   日出時漂在鏡頭與星球之間的一片碎石，和恆星周圍的一層薄霧。有了這一層中景，近、中、遠才分得開。
   碎石先是黑色剪影，恆星升起才鑲上亮邊；霧也要照得到光才看得見。位置固定在星球旁邊，鏡頭一動就有遠近的錯位。
   只在日出那一段出現，共兩道繪圖指令。只是布景：打不到、不擋路。 */
import * as THREE from './three';
import * as Sim from '../sim/index';
import { V3, prng, sstep } from './core';
import { camera, scene, setStage, SUN } from './render';
import { lightU } from './space';
import FRAG from '../shaders/scree.frag';

const N = 150;
/** 一顆有稜有角的石頭 */
function stone() {
  const g = new THREE.IcosahedronGeometry(1, 3),
    p = g.attributes.position as any,
    v = new V3(),
    R = prng(417),
    cut = Array.from({ length: 13 }, () => ({
      n: new V3(R() - 0.5, R() - 0.5, R() - 0.5).normalize(),
      d: 0.34 + 0.42 * R(),
    }));
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    for (const c of cut) v.addScaledVector(c.n, -Math.max(0, v.dot(c.n) - c.d)); // 切掉幾塊平面，才不像一顆球
    const b = 1 + 0.07 * Math.sin(v.x * 9 + v.y * 5) * Math.sin(v.z * 8 - v.x * 4); // 表面再起伏一點
    p.setXYZ(i, v.x * 1.45 * b, v.y * 0.8 * b, v.z * b);
  }
  return g;
}
const _p = new V3(),
  _q = new THREE.Quaternion(),
  _s = new V3(),
  _m = new THREE.Matrix4(),
  X = new V3(),
  Y = new V3();
export const scree = new (class {
  rocks: any = null;
  dust: any = null;
  L: { p: V3; r: number; ax: V3; w: number; a: number }[] = [];
  t = 0;
  u = { uSun: { value: SUN }, uSunC: lightU.uSunC, uK: { value: 0 }, uRise: { value: 0 } };
  make() {
    if (this.rocks) return [this.rocks, this.dust];
    this.rocks = new THREE.InstancedMesh(
      stone(),
      new THREE.ShaderMaterial({
        uniforms: this.u,
        vertexShader: `varying vec3 vP,vO;varying float vS;void main(){vO=position;vS=fract(float(gl_InstanceID)*.618);vec4 w=modelMatrix*instanceMatrix*vec4(position,1.);vP=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
        fragmentShader: FRAG,
      }),
      N,
    );
    this.dust = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: this.u,
        defines: { DUST: 1 },
        vertexShader: `varying vec3 vP;void main(){vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
        fragmentShader: FRAG,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
    );
    setStage(this.rocks, 0, true);
    setStage(this.dust, 30, true);
    return [this.rocks, this.dust];
  }
  /** 照這次的路線撒碎石：從右下角的近處，一路漂向恆星升起的地方。much 是多密（0 不放），seed 讓每顆星球各有一片 */
  stage(D: Sim.Dawn, much: number, seed: number, tall: boolean) {
    this.make();
    this.L.length = 0;
    this.u.uK.value = Math.min(1, 0.55 + much * 0.45) * (much > 0 ? 1 : 0);
    if (!much) return;
    const R = prng(seed),
      S = D.view(1.4),
      path = [0, 1, 2, 3, 4, 4.6, 5.2, 5.8, 6.4].map(t => D.view(t).pos),
      f = S.look.clone().normalize(),
      e = new V3().copy(SUN).addScaledVector(f, -SUN.dot(f)).normalize(),
      r = X.crossVectors(f, e).normalize();
    for (let i = 0; i < N * much; i++) {
      // 排成一條帶子：近的在右下，越遠越靠近恆星；大的只有前面兩顆，其餘都是碎屑，才有主從
      const k = i < 2 ? 0.12 + 0.3 * i : R() ** 0.7,
        g = () => (R() + R() + R() - 1.5) * (0.1 + 0.12 * k),
        d = 0.45 + 1.35 * k,
        a = (tall ? 0.34 - 0.16 * k : 0.3 - 0.1 * k) + g(),
        b = (tall ? -0.16 : 0.42) * (1 - k) - 0.04 + g() * 1.4,
        p = new V3().copy(f).addScaledVector(e, a).addScaledVector(r, b).normalize().multiplyScalar(d),
        size = i < 2 ? 0.017 + 0.007 * R() : (0.0012 + 0.011 * R() ** 7) * (0.5 + d);
      p.add(S.pos as any);
      if (p.length() < 1.12 || path.some(o => p.distanceTo(o as any) < 0.24 + size * 4)) continue; // 不貼地，也不擋在鏡頭的路上
      if (
        size > 0.01 &&
        path.some(
          o =>
            _p
              .copy(p)
              .sub(o as any)
              .angleTo(SUN) <
            0.1 + size / d,
        )
      )
        continue; // 大的不要擋住恆星
      this.L.push({
        p,
        r: size,
        ax: new V3(R() - 0.5, R() - 0.5, R() - 0.5).normalize(),
        w: (R() - 0.5) * 0.5,
        a: R() * 6,
      });
    }
  }
  /** 每幀。D 沒有就收起來 */
  tick(D: Sim.Dawn | null | undefined, rd: number) {
    const m = this.rocks,
      h = this.dust;
    if (!m) return;
    const k = D && this.L.length ? 1 - sstep(0.35, 0.72, D.x) : 0;
    m.visible = k > 0 && m.parent === scene;
    h.visible = m.visible && D!.rise > 0;
    if (!m.visible) return;
    this.t += rd;
    this.u.uRise.value = D!.rise * k;
    this.L.forEach((o, i) =>
      m.setMatrixAt(
        i,
        _m.compose(o.p, _q.setFromAxisAngle(o.ax, o.a + o.w * this.t), _s.setScalar(Math.max(1e-5, o.r * k))),
      ),
    );
    m.count = this.L.length;
    m.instanceMatrix.needsUpdate = true;
    // 霧只畫在恆星周圍那一塊，其他地方本來就看不見
    h.position.copy(camera.position).add(_p.copy(SUN).multiplyScalar(0.6));
    h.quaternion.setFromUnitVectors(Y.set(0, 0, 1), _p.copy(SUN).negate());
    h.scale.setScalar(0.5);
  }
})();
