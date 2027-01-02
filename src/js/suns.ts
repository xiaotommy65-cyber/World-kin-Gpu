/* ───────────── 恆星近看 ─────────────
   普通恆星、雙星與氣流、磁星的磁力線，以及逐像素追蹤光線的黑洞、脈衝星、白矮星。 */
import * as THREE from './three';
import * as Sim from '../sim/index';
import { AU, info } from '../sim/index';
import { CALM, GFX, QUALITY, TAU, V3, clamp, lerp, prng, sstep } from './core';
import { SUN, camera, scene, setStage } from './render';
import { starU, sunF, sunLight, sunT } from './space';
import { createCoilsMat, createFlowMat, createSunBallMat, createSunGlowMat } from '../tsl/cosmos/sun';
import { createExoMat } from '../tsl/cosmos/exo';
import { rig } from './rig';
import { skyU } from './heaven';

/* 天體：恆星本體、眩光、遠方行星 */
const mkSunU = () => ({
    uC: { value: new V3(1, 1, 1) },
    uTime: sunT,
    uSz: { value: 0.2 },
    uI: { value: 1 },
    uCo: { value: 0.1 },
    uNr: { value: 0 },
    uK: { value: 0 },
    uFl: sunF,
  }),
  sunU2 = mkSunU();
export const sunU = mkSunU();
const KIND_K: Record<string, number> = { giant: 1, dwarf: 2, magnetar: 3 }; // sun.frag 用的編號
export const sunBall = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), createSunBallMat(sunU));
export const sunGlow = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), createSunGlowMat(sunU));
// 雙星的第二顆：同一套著色器，自己的顏色與大小
export const sunBall2 = new THREE.Mesh(sunBall.geometry, createSunBallMat(sunU2)),
  sunGlow2 = new THREE.Mesh(sunGlow.geometry, createSunGlowMat(sunU2));
sunBall2.visible = sunGlow2.visible = false;
/* 特殊恆星：一片面向鏡頭的四邊形，逐像素追蹤光線。單位＝恆星半徑（黑洞為事件視界） */
const exoU = {
  ...skyU,
  uO: { value: new V3() },
  uSz: { value: 1 },
  uTime: sunT,
  uAx: { value: new V3(0.34, 0.9, 0.27).normalize() },
  uX: { value: new THREE.Vector4(1, 0, 0, 0) },
  uPath: { value: null as any },
  uTurn: { value: null as any },
};
/** 黑洞的光線路徑表：第一次到黑洞附近才算（幾毫秒），之後一直留著 */
function bendMaps() {
  if (exoU.uPath.value) return;
  const { path, turn } = Sim.bendTable(),
    P = new THREE.DataTexture(
      Uint16Array.from(path, THREE.DataUtils.toHalfFloat),
      Sim.COLS,
      Sim.ROWS,
      THREE.RGFormat,
      THREE.HalfFloatType,
    ),
    T = new THREE.DataTexture(turn, Sim.ROWS, 1, THREE.RedFormat, THREE.FloatType);
  P.minFilter = P.magFilter = THREE.LinearFilter;
  P.needsUpdate = T.needsUpdate = true;
  exoU.uPath.value = P;
  exoU.uTurn.value = T;
}
export const EXO: Record<string, { r: number; m: ShaderMat }> = {
  // 黑洞：查光線路徑表（sim/bend.ts），穿過盤面時畫吸積盤，背景星空跟著彎曲
  hole: { r: 15, m: createExoMat('hole', exoU) },
  // 脈衝星：兩道傾斜於自轉軸的輻射束，視線與光束中心線的最近距離決定亮度
  pulsar: { r: 64, m: createExoMat('pulsar', exoU) },
  // 白矮星：殘骸環與拋出去的外殼（外殼的大小寫在 info 的 sh）；磁星：星震的火球與往外推的薄殼
  dwarf: { r: 64, m: createExoMat('dwarf', exoU) },
  magnetar: { r: 46, m: createExoMat('magnetar', exoU) },
};
export const exo = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), EXO.hole.m);
setStage(exo, -1, true);
for (const m of [sunBall, sunGlow, sunBall2, sunGlow2]) {
  m.frustumCulled = false;
  scene.add(m);
}
sunGlow.renderOrder = sunGlow2.renderOrder = -1;
/* 雙星之間的氣流：大的那顆被扯出一道火，繞著小的那顆轉進去 */
export const flow = new THREE.Mesh(
  new THREE.PlaneGeometry(1, 1, 120, 14),
  createFlowMat({
    ...starU,
    uP: { value: new V3() },
    uQ: { value: new V3() },
    uN: { value: new V3(0, 1, 0) },
    uRp: { value: 1 },
    uRq: { value: 1 },
    uCp: { value: new V3() },
    uCq: { value: new V3() },
  }),
);
/* 磁星的磁力線：偶極場被越擰越緊，撐不住就斷開、放出耀斑，再從鬆的狀態重新開始 */
export const coils = new THREE.Mesh(
  (() => {
    const N = GFX === QUALITY.low ? 24 : 42,
      g = new THREE.InstancedBufferGeometry(),
      b = new THREE.PlaneGeometry(1, 1, 72, 1),
      a = new Float32Array(N * 4);
    g.setIndex(b.index);
    g.setAttribute('position', b.attributes.position);
    g.setAttribute('uv', b.attributes.uv);
    g.instanceCount = N;
    for (let i = 0; i < N; i++) {
      const k = i % 3,
        r = prng(i * 77 + 5);
      a.set(
        [[2.7, 5.2, 9.4][k] * (0.86 + r() * 0.28), ((Math.floor(i / 3) + r() * 0.55) / (N / 3)) * TAU, r(), k],
        i * 4,
      );
    }
    g.setAttribute('aL', new THREE.InstancedBufferAttribute(a, 4));
    return g;
  })(),
  createCoilsMat({ ...starU, uR: { value: 8 }, uB1: { value: new THREE.Matrix3() }, uPxv: { value: 0.001 } }),
);
for (const m of [flow, coils]) {
  setStage(m, -1, true);
}
const _lt = new V3(),
  _mt = new THREE.Matrix4();
// 這個恆星系有哪些恆星：位置 p、半徑 R、顏色 c、照明強度 w。雙星每幀沿軌道移動
export function sunsOf(s: any, t: number, o?: any) {
  const S = info(s),
    D = S.two;
  if (!D) return o && o.id === s.id ? o : Object.assign([{ p: new V3(), R: S.R, c: S.col, w: 1 }], { id: s.id });
  if (!o || o.id !== s.id)
    o = Object.assign(
      [0, 1].map(i => ({ p: new V3(), R: i ? D.rb : D.ra, c: i ? D.col : S.col, w: 0 })),
      { id: s.id },
    );
  const lum = (R: number, T: number) => R * R * Math.pow(T / 5800, 2.4);
  o[0].w = lum(D.ra, S.T);
  o[1].w = lum(D.rb, D.T);
  const a = D.w + (TAU * t) / D.P,
    e = _lt.set(1, 0, 0).cross(D.n).normalize(),
    x = o[0].p.copy(e).applyAxisAngle(D.n, a);
  o[1].p.copy(x).multiplyScalar(D.sep * D.ma);
  x.multiplyScalar(-D.sep * (1 - D.ma));
  return o;
}
/** 每幀：把這個恆星系的恆星擺好（ref 是照明的中心、un 是現在的長度單位、px 是一個像素的張角）。put 負責距離壓縮，傳回真正的距離 */
export function showSuns(
  S: ReturnType<typeof info>,
  G2: { p: V3; R: number; c: number[]; w: number }[],
  t: number,
  ref: V3,
  un: number,
  px: number,
  put: (m: Obj3, pos: V3, R: number, min: number) => number,
) {
  const K = S.kind,
    k0 = KIND_K[K!] || 0,
    nk = K === 'pulsar' || K === 'hole',
    cam = camera.position,
    o = new V3();
  sunT.value = t;
  let d = 0,
    D = 0;
  // 主光：每顆恆星依亮度與距離加權；母星系只有一顆，結果和以前完全一樣
  SUN.set(0, 0, 0);
  const L = _lt.set(0, 0, 0);
  let W = 0;
  for (const g of G2) {
    const v = o.copy(g.p).sub(ref),
      l = v.length() || 1,
      w = g.w / (l * l);
    SUN.addScaledVector(v, w / l);
    L.x += lerp(g.c[0], 1, 0.45) * w;
    L.y += lerp(g.c[1], 1, 0.45) * w;
    L.z += lerp(g.c[2], 1, 0.45) * w;
    W += w;
  }
  SUN.normalize();
  sunLight.value.copy(L).divideScalar(W);
  // 磁星：11 秒一輪，磁力線越擰越緊，最後斷開閃一次
  const cy = 11,
    ag = t % cy,
    mg = K === 'magnetar';
  sunF.value = mg ? Math.exp(-ag * 1.5) * sstep(0, 0.05, ag) * (CALM ? 0.35 : 1) : 0;
  starU.uTw.value = mg
    ? ag < 0.6
      ? lerp(2.9, 0.35, sstep(0, 0.6, ag))
      : lerp(0.35, 2.9, Math.pow((ag - 0.6) / (cy - 0.6), 1.4))
    : 0;
  if (mg) sunLight.value.multiplyScalar(1 + sunF.value * 0.9);
  exoU.uX.value.set(S.sh || 0, ag, sunF.value, 0);
  G2.forEach((g, i) => {
    const ball = i ? sunBall2 : sunBall,
      glow = i ? sunGlow2 : sunGlow,
      u = i ? sunU2 : sunU,
      di = put(ball, g.p, g.R, 0.5),
      Di = ball.position.distanceTo(cam);
    if (!i) {
      d = di;
      D = Di;
    }
    glow.position.copy(ball.position);
    const an = Math.asin(Math.min(0.99, g.R / di)),
      sz = Math.max(
        an * (k0 === 1 ? 3.2 : 4.6),
        (0.2 * (K === 'binary' ? 0.72 : 1)) / (1 + Math.pow(di / (900 * AU), 0.7)),
        px * 7,
      );
    u.uC.value.set(...(g.c as [number, number, number]));
    u.uK.value = k0;
    u.uSz.value = Di * Math.tan(Math.min(sz, 1.35));
    u.uCo.value = an > 0.012 ? Math.min(0.98, Math.tan(an) / Math.tan(Math.min(sz, 1.35))) : Math.max(an / sz, 0.045);
    u.uI.value =
      clamp(0.35 + 1 / (1 + di / (3000 * AU)), 0.3, 1) *
      (an > 0.3 && k0 !== 1 ? 0.45 : 1) *
      (K === 'pulsar'
        ? lerp(1, 0.16, sstep(0.012, 0.09, an))
        : k0 > 1
          ? lerp(1, k0 > 2 ? 0.22 : 0.13, sstep(0.012, 0.09, an))
          : 1);
    ball.visible = an > 0.0012 && K !== 'hole';
    glow.visible = true;
    u.uNr.value = nk ? 0 : sstep(0.012, 0.03, an);
  });
  sunBall2.visible = sunBall2.visible && G2.length > 1;
  sunGlow2.visible = G2.length > 1;
  starU.uEye.value.copy(rig.pos);
  starU.uUn.value = un;
  {
    const two = S.two;
    flow.visible = !!two && d < S.R * 160;
    if (flow.visible) {
      const [a, b] = two!.rb > two!.ra ? [G2[1], G2[0]] : G2,
        u = flow.material.uniforms;
      u.uP.value.copy(a.p);
      u.uQ.value.copy(b.p);
      u.uRp.value = a.R;
      u.uRq.value = b.R;
      u.uCp.value.set(...a.c);
      u.uCq.value.set(...b.c);
      u.uN.value.copy(two!.n);
      starU.uA.value = sstep(S.R * 160, S.R * 70, d);
    }
  }
  coils.visible = mg && d < S.R * 700;
  if (coils.visible) {
    const u = coils.material.uniforms;
    u.uR.value = S.R;
    u.uPxv.value = px;
    starU.uA.value = sstep(S.R * 700, S.R * 260, d);
    u.uB1.value.setFromMatrix4(rig.m.makeRotationY(t * 0.33).multiply(_mt.makeRotationZ(0.42)));
  }
  if (mg) sunBall.quaternion.setFromRotationMatrix(rig.m.makeRotationY(t * 0.33).multiply(_mt.makeRotationZ(0.42)));
  else sunBall.quaternion.identity();
  const X = EXO[K!],
    ea = X ? Math.asin(Math.min(0.97, (S.R * Math.max(X.r, (S.sh || 0) * 1.02)) / d)) : 0;
  exo.visible = !!X && ea > 0.004;
  if (K === 'hole' && ea > 0.02) sunGlow.visible = false;
  if (exo.visible) {
    if (K === 'hole') bendMaps();
    exo.material = X.m;
    exo.position.copy(sunBall.position);
    exo.quaternion.identity();
    exoU.uO.value.copy(rig.pos).divideScalar(S.R);
    exoU.uSz.value = D * Math.tan(Math.min(1.36, ea * 1.03)) * 1.25;
  }
}
