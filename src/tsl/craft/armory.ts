/* ───────────── 武器庫 3D 實物／能量材質與超取樣縮圖降採樣（M3 TSL 轉譯：armory.ts） ───────────── */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { makeNodeMat, makePassMat, passUV, refArr, refTex2D, refTex3D, refU } from '../helpers';
import { h31, vn } from '../lib/noise';

const {
  Fn,
  If,
  Loop,
  Break,
  Continue,
  float,
  int,
  vec2,
  vec3,
  vec4,
  mat3,
  floor,
  fract,
  abs,
  sign,
  sqrt,
  pow,
  exp,
  exp2,
  log2,
  sin,
  cos,
  atan,
  dot,
  cross,
  length,
  normalize,
  reflect,
  refract,
  min,
  max,
  clamp,
  mix,
  step,
  smoothstep,
  select,
  attribute,
  positionLocal,
  normalLocal,
  transformNormalToView,
  modelViewMatrix,
  cameraProjectionMatrix,
  dFdx,
  dFdy,
  fwidth,
  varying,
  uniform,
} = TSL as any;

const KD = vec3(-0.545, 0.66, 0.517);
const RD = vec3(0.905, 0.19, -0.38);
const uOne: any = uniform(1.0, 'float');

/** 輔助：transpose(mat3(M)) * v */
const mulTransposeMat3 = (m: any, v: any) =>
  vec3(dot(m.element(0), v), dot(m.element(1), v), dot(m.element(2), v));

const armBx: any = /*@__PURE__*/ Fn(([d, z, xIn, s, r]: any) => {
  const w = dot(d, z);
  const x = normalize(xIn.sub(z.mul(dot(xIn, z))));
  const p = abs(vec2(dot(d, x), dot(d, cross(z, x)))).div(max(w, 0.06));
  const e = vec2(float(0.035).add(r.mul(1.25)));
  const a = vec2(1.0).sub(smoothstep(s.sub(e), s.add(e), p));
  return a.x.mul(a.y).mul(smoothstep(0.0, 0.25, w));
}).setLayout({
  name: 'wk_armBx',
  type: 'float',
  inputs: [
    { name: 'd', type: 'vec3' },
    { name: 'z', type: 'vec3' },
    { name: 'xIn', type: 'vec3' },
    { name: 's', type: 'vec2' },
    { name: 'r', type: 'float' },
  ],
});

const armEnv: any = /*@__PURE__*/ Fn(([d, r, sh]: any) => {
  const y = d.y;
  const c = mix(vec3(0.05, 0.034, 0.024), vec3(0.04, 0.056, 0.066), smoothstep(-0.55, 0.25, y))
    .add(vec3(0.05, 0.062, 0.07).mul(smoothstep(0.1, 1.0, y)))
    .toVar();
  c.addAssign(vec3(1.0, 0.955, 0.88).mul(3.1).mul(sh).mul(armBx(d, KD, vec3(1.0, 0.25, 0.0), vec2(0.62, 0.4), r)));
  c.addAssign(vec3(0.9, 0.97, 1.0).mul(armBx(d, normalize(vec3(0.12, 0.96, -0.24)), vec3(1.0, 0.0, 0.0), vec2(1.5, 0.16), r)));
  c.addAssign(vec3(0.42, 0.74, 1.0).mul(2.7).mul(armBx(d, normalize(RD), vec3(0.0, 1.0, 0.0), vec2(1.15, 0.2), r)));
  c.addAssign(vec3(0.55, 0.8, 1.0).mul(0.9).mul(armBx(d, normalize(vec3(-0.88, 0.05, -0.47)), vec3(0.0, 1.0, 0.0), vec2(0.9, 0.12), r)));
  c.addAssign(vec3(1.0, 0.47, 0.17).mul(0.6).mul(armBx(d, normalize(vec3(0.25, -0.9, 0.36)), vec3(1.0, 0.0, 0.0), vec2(1.1, 0.35), r)));
  c.addAssign(vec3(0.8, 0.9, 1.0).mul(0.36).mul(armBx(d, normalize(vec3(0.42, 0.1, 0.9)), vec3(1.0, 0.0, 0.0), vec2(0.3, 0.55), r)));
  return c;
}).setLayout({
  name: 'wk_armEnv',
  type: 'vec3',
  inputs: [
    { name: 'd', type: 'vec3' },
    { name: 'r', type: 'float' },
    { name: 'sh', type: 'float' },
  ],
});

const armLob: any = /*@__PURE__*/ Fn(([x, a]: any) => {
  const a2 = a.mul(a);
  const d = x.mul(x).mul(a2.sub(1.0)).add(1.0);
  return a2.div(max(d.mul(d).mul(3.1416), 1e-5));
}).setLayout({
  name: 'wk_armLob',
  type: 'float',
  inputs: [
    { name: 'x', type: 'float' },
    { name: 'a', type: 'float' },
  ],
});

const armPit: any = /*@__PURE__*/ Fn(([p]: any) => {
  const i = floor(p.sub(0.5));
  const f = p.sub(i);
  const m = float(1.0).toVar();
  const lim = int(2).add(int(uOne).sub(int(1))).toVar();
  Loop({ start: int(0), end: lim, type: 'int', name: 'x' }, ({ x }: any) => {
    Loop({ start: int(0), end: lim, type: 'int', name: 'y' }, ({ y }: any) => {
      Loop({ start: int(0), end: lim, type: 'int', name: 'z' }, ({ z }: any) => {
        const o = vec3(float(x), float(y), float(z));
        const q = i.add(o);
        const s = h31(q.add(7.0));
        If(s.lessThan(0.45), () => {
          Continue();
        });
        const c = o.add(0.5).add(vec3(h31(q), h31(q.add(3.0)), h31(q.add(5.0))).mul(2.0).sub(1.0).mul(0.36));
        const d = length(f.sub(c)).div(float(0.2).add(s.sub(0.45).div(0.55).mul(0.26)));
        If(d.lessThan(1.35), () => {
          m.assign(min(m, select(d.lessThan(1.0), float(0.25).add(d.mul(d).mul(0.95)), float(1.2).sub(d.sub(1.0).mul(0.57)))));
        });
      });
    });
  });
  return m;
}).setLayout({
  name: 'wk_armPit',
  type: 'float',
  inputs: [{ name: 'p', type: 'vec3' }],
});

const armRk: any = /*@__PURE__*/ Fn(([p]: any) => {
  const q = p.add(vec3(vn(p.mul(9.0)), vn(p.mul(9.0).add(5.0)), vn(p.mul(9.0).add(11.0))).sub(0.5).mul(0.03));
  return armPit(q.mul(6.5))
    .mul(0.52)
    .add(armPit(q.mul(15.0).add(4.0)).mul(0.24))
    .add(vn(p.mul(30.0)).mul(0.17))
    .add(vn(p.mul(75.0)).mul(0.1));
}).setLayout({
  name: 'wk_armRk',
  type: 'float',
  inputs: [{ name: 'p', type: 'vec3' }],
});

const armBlue: any = /*@__PURE__*/ Fn(([tIn]: any) => {
  const t = clamp(tIn, 0.0, 1.0);
  const a = vec3(1.0, 0.86, 0.66);
  const b = vec3(1.0, 0.66, 0.26);
  const c = vec3(0.7, 0.32, 0.52);
  const d = vec3(0.26, 0.4, 0.95);
  const e = vec3(0.55, 0.78, 0.92);
  return select(
    t.lessThan(0.25),
    mix(a, b, t.mul(4.0)),
    select(
      t.lessThan(0.5),
      mix(b, c, t.mul(4.0).sub(1.0)),
      select(t.lessThan(0.75), mix(c, d, t.mul(4.0).sub(2.0)), mix(d, e, t.mul(4.0).sub(3.0))),
    ),
  );
}).setLayout({
  name: 'wk_armBlue',
  type: 'vec3',
  inputs: [{ name: 'tIn', type: 'float' }],
});

const armWear: any = /*@__PURE__*/ Fn(([E, fe, q, n1, n2]: any) => {
  const g = smoothstep(0.5, 0.78, vn(q.mul(4.3).add(11.0))).mul(0.75).add(smoothstep(0.62, 0.8, n1).mul(0.35));
  return mix(
    smoothstep(0.0, 0.18, E.mul(0.9).sub(1.02).add(g.mul(0.72)).add(n2.sub(0.5).mul(0.55))),
    g.mul(0.3).mul(step(0.3, E)),
    smoothstep(0.35, 1.0, fe),
  ).mul(step(0.05, E));
}).setLayout({
  name: 'wk_armWear',
  type: 'float',
  inputs: [
    { name: 'E', type: 'float' },
    { name: 'fe', type: 'float' },
    { name: 'q', type: 'vec3' },
    { name: 'n1', type: 'float' },
    { name: 'n2', type: 'float' },
  ],
});

const armHole: any = /*@__PURE__*/ Fn(([roIn, rd, uT, uGl]: any) => {
  const rs = 0.1;
  const ro = roIn.div(rs);
  const RP = 6.6;
  const b = dot(ro, rd);
  const c = dot(ro, ro).sub(RP * RP);
  const h = b.mul(b).sub(c);
  const out = vec4(0.0).toVar();
  If(h.greaterThan(0.0), () => {
    const p = ro.add(rd.mul(max(b.negate().sub(sqrt(h)), 0.0))).toVar();
    const v = rd.toVar();
    const A = normalize(vec3(-0.3, 1.0, 0.42));
    const X = normalize(cross(A, vec3(0.0, 0.0, 1.0)));
    const Y = cross(A, X);
    const L = cross(p, v);
    const h2 = dot(L, L);
    const a = float(0.0).toVar();
    const mn = float(9.0).toVar();
    const col = vec3(0.0).toVar();
    const lim = int(64).add(int(uOne).sub(int(1))).toVar();
    Loop({ start: int(0), end: lim, type: 'int', name: 'i' }, () => {
      const r = length(p);
      mn.assign(min(mn, r));
      If(r.lessThan(1.0), () => {
        a.assign(1.0);
        Break();
      });
      If(r.greaterThan(RP + 0.1), () => {
        Break();
      });
      const dt = clamp(r.sub(0.75).mul(0.16), 0.05, 0.42);
      const r2 = r.mul(r);
      v.subAssign(p.mul(h2.mul(1.5)).div(r2.mul(r2).mul(r)).mul(dt));
      const o = p.toVar();
      p.addAssign(v.mul(dt));
      const s0 = dot(o, A);
      const s1 = dot(p, A);
      If(s0.mul(s1).lessThan(0.0), () => {
        const x = mix(o, p, s0.div(s0.sub(s1)));
        const d = length(x);
        const k = smoothstep(2.1, 2.7, d).mul(float(1.0).sub(smoothstep(3.6, 5.7, d)));
        If(k.greaterThan(0.0), () => {
          const ph = atan(dot(x, Y), dot(x, X));
          const w = uT.mul(5.0).div(pow(max(d, 1.0), 1.5));
          const sw = vec2(cos(ph.sub(w)), sin(ph.sub(w)));
          const n = vn(vec3(sw.mul(2.6), d.mul(4.5))).mul(0.65).add(vn(vec3(sw.mul(7.0), d.mul(13.0))).mul(0.5));
          const tg = normalize(cross(A, x));
          const dp0 = float(1.0).sub(dot(tg, normalize(v)).mul(0.42));
          const dp = dp0.mul(dp0).mul(dp0);
          const hot = float(1.0).sub(smoothstep(2.1, 4.4, d));
          const e = mix(vec3(1.0, 0.26, 0.035), vec3(1.0, 0.78, 0.48), hot)
            .mul(float(0.3).add(hot.mul(hot).mul(1.35)))
            .mul(float(0.35).add(n))
            .mul(dp);
          const t = k.mul(clamp(float(0.35).add(n.mul(0.55)), 0.0, 1.0));
          col.addAssign(min(e, vec3(2.3)).mul(k).mul(float(1.0).sub(a)));
          a.addAssign(t.mul(0.8).mul(float(1.0).sub(a)));
        });
      });
    });
    const ring = exp(abs(mn.sub(1.55)).mul(-16.0)).mul(step(1.0, mn));
    col.addAssign(vec3(1.0, 0.72, 0.42).mul(ring).mul(1.1).mul(float(1.0).sub(a)));
    a.assign(max(a, float(1.0).sub(a).mul(ring).mul(0.5).add(a)));
    out.assign(vec4(col.mul(uGl), clamp(a, 0.0, 1.0)));
  });
  return out;
}).setLayout({
  name: 'wk_armHole',
  type: 'vec4',
  inputs: [
    { name: 'roIn', type: 'vec3' },
    { name: 'rd', type: 'vec3' },
    { name: 'uT', type: 'float' },
    { name: 'uGl', type: 'float' },
  ],
});

/** 武器庫共用頂點變換 */
function makeArmoryVert(U: Record<string, any>) {
  const aK = attribute('aK', 'vec4');
  const aT = attribute('aT', 'vec4');
  const aL = attribute('aL', 'vec3');
  const uV2R = refU(U.uV2R, 'mat4');
  const uPal = refArr(U.uPal, 'vec4');
  const uPar = refArr(U.uPar, 'vec4');

  const vN = varying(vec3(0.0), 'vN');
  const vT = varying(vec3(0.0), 'vT');
  const vP = varying(vec3(0.0), 'vP');
  const vG = varying(vec3(0.0), 'vG');
  const vL = varying(vec3(0.0), 'vL');
  const vE = varying(vec3(0.0), 'vE');
  const vC = varying(vec4(0.0), 'vC');
  const vR = varying(vec4(0.0), 'vR');

  const vert = Fn(() => {
    const i = int(aK.x.add(0.5));
    vC.assign(uPal.element(i));
    vR.assign(uPar.element(i));
    vE.assign(vec3(aK.y.div(127.5).sub(1.0), aK.z.div(255.0), aK.w));
    const p = modelViewMatrix.mul(vec4(positionLocal, 1.0));
    vP.assign(p.xyz);
    vG.assign(uV2R.mul(p).xyz);
    vN.assign(transformNormalToView(normalLocal));
    vT.assign(mat3(modelViewMatrix).mul(aT.xyz));
    vL.assign(aL);
    return cameraProjectionMatrix.mul(p);
  });

  return { vert, uV2R, vN, vT, vP, vG, vL, vE, vC, vR };
}

/** 1. 武器庫不透明實物材質（12 種程序材質 + 3D 佔據格陰影/AO/遮蔽 + 結霜 + 2 盞點光） */
export function createArmorySolidMat(U: Record<string, any>) {
  const { vert, uV2R, vN, vT, vP, vG, vL, vE, vC, vR } = makeArmoryVert(U);
  const uT = refU(U.uT, 'float');
  const uGl = refU(U.uGl, 'float');
  const uLp = refArr(U.uLp, 'vec3');
  const uLc = refArr(U.uLc, 'vec3');
  const uGrid = refTex3D(U.uGrid);
  const uG0 = refU(U.uG0, 'vec3');
  const uG1 = refU(U.uG1, 'vec3');
  const uH = refU(U.uH, 'float');
  const uFr = refU(U.uFr, 'vec4');

  const gd = (p: any) => uGrid.sample(p.sub(uG0).mul(uG1)).level(0.0).rg;

  const frag = Fn(() => {
    // 預先於 uniform control flow 計算 fwidth / dFdx / dFdy
    const fw = fwidth(vL.xy);
    const fe = fwidth(vE.x);
    const dNx = dFdx(vN);
    const dNy = dFdy(vN);

    const N = normalize(vN).toVar();
    const V = normalize(vP.negate());
    const T0 = vT.sub(N.mul(dot(vT, N)));
    const T = T0.div(max(length(T0), 1e-4)).toVar();
    const B = cross(N, T).toVar();

    const al = vC.rgb.toVar();
    const em = vec3(0.0).toVar();
    const q = vL.add(vE.y.mul(23.0));
    const me = vC.a.toVar();
    const ro = vR.x.toVar();
    const E = vE.x;
    const w = vE.z;
    const an = float(0.0).toVar();
    const cav = float(1.0).sub(max(E.negate(), 0.0).mul(0.55)).toVar();
    const sp = float(1.0).toVar();
    const pt = int(vR.y.add(0.5));
    const bp = vec2(0.0).toVar();

    const mV2R = mat3(uV2R);
    const Ng = normalize(mV2R.mul(N)).toVar();
    const Lg = normalize(mV2R.mul(KD));
    const n1 = vn(q.mul(9.0));
    const n2 = vn(q.mul(42.0));
    const n3 = vn(vec3(q.x.mul(7.0), q.y.mul(130.0), q.z.mul(9.0)));

    const a1 = gd(vG.add(Ng.mul(uH.mul(2.2)))).g.mul(0.5);
    const a2 = gd(vG.add(Ng.mul(uH.mul(5.0)))).g.mul(0.5);
    const ao = exp(max(a1.sub(0.1), 0.0).mul(-4.2).sub(max(a2.sub(0.03), 0.0).mul(4.2))).toVar();

    const tr = float(0.0).toVar();
    const s0 = vG.add(Ng.mul(uH.mul(1.9))).toVar();
    const lim10 = int(10).add(int(uOne).sub(int(1))).toVar();
    Loop({ start: int(0), end: lim10, type: 'int', name: 'i' }, ({ i }: any) => {
      tr.addAssign(gd(s0.add(Lg.mul(uH.mul(float(0.8).add(float(i).mul(1.45)))))).r);
    });
    const sh = exp(max(tr.sub(0.12), 0.0).mul(-2.6));

    If(pt.equal(int(1)), () => {
      al.mulAssign(float(0.92).add(n1.mul(0.16)));
      const ln = float(0.0).toVar();
      If(w.greaterThan(0.5), () => {
        const g = vL.xy.mul(vec2(0.8, 1.0)).mul(w).add(vE.y.mul(5.0));
        const id = floor(g);
        const f = fract(g);
        const a = fw.mul(w);
        const lw = vec2(0.016).add(a.mul(0.9));
        const z = vE.y.mul(31.0);
        const on = step(
          0.46,
          vec4(
            h31(vec3(id, z)),
            h31(vec3(id.add(vec2(1.0, 0.0)), z)),
            h31(vec3(id, z.add(9.0))),
            h31(vec3(id.add(vec2(0.0, 1.0)), z.add(9.0))),
          ),
        );
        const d = vec4(smoothstep(vec2(0.0), lw, f), smoothstep(vec2(0.0), lw, vec2(1.0).sub(f)));
        ln.assign(
          max(
            max(float(1.0).sub(d.x).mul(on.x), float(1.0).sub(d.z).mul(on.y)),
            max(float(1.0).sub(d.y).mul(on.z), float(1.0).sub(d.w).mul(on.w)),
          ),
        );
        const hh = h31(vec3(id, z.add(4.0)));
        const k = abs(f.sub(0.5));
        If(hh.greaterThan(0.8), () => {
          const m = max(k.x.mul(1.25), k.y);
          ln.assign(max(ln, float(1.0).sub(smoothstep(0.0, lw.x.mul(1.1), abs(m.sub(0.27))))));
          al.mulAssign(float(1.0).sub(step(m, 0.27).mul(0.1)));
        });
        ln.mulAssign(clamp(float(0.06).div(max(max(a.x, a.y), 0.001)), 0.0, 1.0));
        al.mulAssign(float(1.0).add(hh.sub(0.5).mul(0.1)));
      });
      const ch = armWear(E, fe, q, n1, n2);
      const gr = clamp(float(1.0).sub(ao).mul(1.15).sub(0.15).add(n1.sub(0.5).mul(0.5)), 0.0, 1.0)
        .mul(0.55)
        .add(max(E.negate(), 0.0).mul(0.35));
      al.assign(mix(al, al.mul(vec3(0.36, 0.31, 0.26)), gr));
      al.mulAssign(float(1.0).sub(ln.mul(0.62)));
      al.assign(mix(al, vec3(0.4, 0.395, 0.385), ch));
      me.assign(ch.mul(0.45));
      ro.assign(clamp(ro.add(n1.sub(0.5).mul(0.16)).add(n3.sub(0.5).mul(0.1)).add(gr.mul(0.25)), 0.12, 0.95));
      ro.assign(mix(ro, 0.33, ch));
      cav.mulAssign(float(1.0).sub(ln.mul(0.5)));
    })
      .ElseIf(pt.equal(int(2)).or(pt.equal(int(3))).or(pt.equal(int(11))), () => {
        const k = 170.0;
        const x = q.x.mul(k);
        const fa = float(1.0).sub(smoothstep(0.25, 0.8, fw.x.mul(k)));
        const l = h31(vec3(floor(x), 7.0, 1.0)).sub(0.5).mul(fa);
        ro.assign(clamp(ro.add(l.mul(0.14)).add(n1.sub(0.5).mul(0.18)).add(n2.sub(0.5).mul(0.07)), 0.08, 0.9));
        bp.x.addAssign(l.mul(0.05));
        al.mulAssign(float(1.0).add(l.mul(0.1)).add(n1.sub(0.5).mul(0.14)));
        an.assign(0.55);
        If(pt.equal(int(3)), () => {
          const g = vec2(vL.x.add(vL.y), vL.x.sub(vL.y)).mul(62.0);
          const f = float(1.0).sub(smoothstep(0.2, 0.6, max(fw.x, fw.y).mul(62.0)));
          const fg = fract(g).sub(0.5);
          const t = abs(fg).mul(2.0);
          bp.addAssign(vec2(sign(fg.x).add(sign(fg.y)), sign(fg.x).sub(sign(fg.y))).mul(0.3).mul(f));
          const tm = max(t.x, t.y);
          cav.mulAssign(mix(0.75, float(1.0).sub(tm.mul(tm).mul(0.55)), f));
          an.assign(0.0);
        });
        If(pt.equal(int(11)), () => {
          const t = select(w.greaterThan(0.5), vL.x.mul(w).mul(0.1), vL.z);
          al.mulAssign(
            armBlue(
              select(
                w.greaterThan(0.5),
                float(1.05).sub(t),
                clamp(float(0.5).sub(vG.x.mul(2.1)), 0.0, 1.0).mul(0.85).add(t.mul(0.18)).add(n1.sub(0.5).mul(0.22)),
              ),
            ).mul(1.35),
          );
        });
        al.assign(mix(al, vec3(0.72, 0.71, 0.69).mul(max(al.g, 0.35)).mul(1.35), smoothstep(0.55, 1.0, E.add(n2.sub(0.5).mul(0.5))).mul(0.55)));
        ro.assign(mix(ro, 0.22, smoothstep(0.5, 1.0, E).mul(0.5)));
        const gr = clamp(float(1.0).sub(ao).mul(1.1).sub(0.1).add(n1.sub(0.5).mul(0.4)), 0.0, 1.0).mul(0.6).add(max(E.negate(), 0.0).mul(0.3));
        al.mulAssign(float(1.0).sub(gr.mul(0.62)));
        ro.assign(min(ro.add(gr.mul(0.25)), 0.95));
      })
      .ElseIf(pt.equal(int(4)), () => {
        const g = vec2(vL.x.mul(85.0).add(vL.y.mul(85.0)), vL.x.mul(85.0).sub(vL.y.mul(85.0)));
        const f = float(1.0).sub(smoothstep(0.2, 0.7, max(fw.x, fw.y).mul(85.0)));
        const cx = cos(g.x.mul(3.1416));
        const cy = cos(g.y.mul(3.1416));
        bp.addAssign(vec2(cx.add(cy), cx.sub(cy)).mul(0.22).mul(f));
        al.mulAssign(float(1.0).add(f.mul(1.6).mul(step(0.5, fract(g.x.add(g.y).mul(0.25))))));
      })
      .ElseIf(pt.equal(int(5)), () => {
        const eps = 0.007;
        const h0 = armRk(vG);
        const g0 = vec3(armRk(vG.add(vec3(eps, 0.0, 0.0))), armRk(vG.add(vec3(0.0, eps, 0.0))), armRk(vG.add(vec3(0.0, 0.0, eps)))).sub(h0).div(eps);
        const g = g0.sub(Ng.mul(dot(g0, Ng)));
        const Nr = normalize(Ng.sub(g.mul(0.05)));
        N.assign(normalize(mulTransposeMat3(mV2R, Nr)));
        Ng.assign(Nr);
        const a = vn(vG.mul(3.4));
        const b = vn(vG.mul(11.0).add(3.0));
        const c = vn(vG.mul(90.0));
        al.assign(mix(vec3(0.12, 0.106, 0.097), vec3(0.255, 0.225, 0.195), smoothstep(0.25, 0.8, a.mul(0.6).add(b.mul(0.4)))));
        al.assign(mix(al, vec3(0.3, 0.155, 0.075), smoothstep(0.6, 0.82, vn(vG.mul(4.0).add(9.0))).mul(0.45)));
        al.mulAssign(float(0.62).add(h0.mul(0.55)).mul(float(0.86).add(c.mul(0.28))));
        al.assign(mix(al, vec3(0.36, 0.335, 0.3), smoothstep(0.72, 0.98, h0).mul(0.35)));
        ro.assign(0.9);
        cav.mulAssign(clamp(float(0.3).add(h0.mul(1.05)), 0.0, 1.1));
        const cq = vG.add(vec3(vn(vG.mul(7.0)), vn(vG.mul(7.0).add(4.0)), vn(vG.mul(7.0).add(8.0))).mul(0.1));
        const r = abs(vn(cq.mul(2.5).add(31.0)).sub(0.5)).add(abs(b.sub(0.5)).mul(0.05));
        const k = float(1.0).sub(smoothstep(0.002, 0.02, r)).mul(smoothstep(0.4, 0.58, vn(vG.mul(2.6).add(21.0))));
        em.assign(mix(vec3(1.0, 0.11, 0.01), vec3(1.0, 0.42, 0.08), k).mul(k).mul(k).mul(2.4).mul(float(0.75).add(sin(uT.mul(1.3).add(a.mul(9.0))).mul(0.25))));
        al.mulAssign(float(1.0).sub(float(1.0).sub(smoothstep(0.01, 0.055, r)).mul(0.75)));
      })
      .ElseIf(pt.equal(int(7)), () => {
        const f = fract(vL.x.add(vL.y).mul(w).add(0.25));
        const a = max(fw.x.add(fw.y), 0.0001).mul(w);
        const s = smoothstep(float(0.5).sub(a), float(0.5).add(a), f)
          .sub(smoothstep(float(1.0).sub(a), float(1.0).add(a), f))
          .add(float(1.0).sub(smoothstep(a.negate(), a, f)));
        al.assign(mix(al, vec3(0.022, 0.024, 0.026), clamp(s, 0.0, 1.0)));
        al.mulAssign(float(0.9).add(n1.mul(0.2)));
        const ch = max(armWear(E, fe, q, n1, n2), smoothstep(0.7, 0.78, n1.mul(0.7).add(n2.mul(0.3))));
        al.assign(mix(al, vec3(0.38), ch));
        me.assign(ch.mul(0.45));
        ro.assign(mix(ro.add(n1.sub(0.5).mul(0.2)), 0.35, ch));
      })
      .ElseIf(pt.equal(int(8)), () => {
        const f = max(dot(N, V), 0.0);
        em.assign(
          mix(al, al.mul(0.7).add(0.3), f.mul(f).mul(f).mul(0.42))
            .mul(vR.z)
            .mul(uGl)
            .mul(float(0.8).add(vn(vec3(vL.xy.mul(14.0), uT.mul(1.7))).mul(0.28)))
            .mul(float(0.55).add(f.mul(0.45))),
        );
        al.assign(vec3(0.02));
      })
      .ElseIf(pt.equal(int(9)), () => {
        const k = select(w.greaterThan(0.5), w, float(62.0));
        const bigZ = vE.z.greaterThan(99.0);
        const x = select(bigZ, vL.y.mul(k).mul(0.5), vL.x.mul(k));
        const fa = float(1.0).sub(smoothstep(0.22, 0.7, select(bigZ, fw.y.mul(k).mul(0.5), fw.x.mul(k))));
        const f = fract(x).mul(2.0).sub(1.0);
        If(bigZ, () => {
          bp.y.addAssign(f.mul(0.75).mul(fa));
        }).Else(() => {
          bp.x.addAssign(f.mul(0.75).mul(fa));
        });
        const f2 = f.mul(f);
        cav.mulAssign(mix(0.72, float(1.0).sub(f2.mul(f2).mul(0.75)), fa));
        al.mulAssign(float(0.86).add(mix(0.5, h31(vec3(floor(x), 2.0, 3.0)), fa).mul(0.28)));
        ro.addAssign(n1.sub(0.5).mul(0.08));
        an.assign(0.35);
      })
      .ElseIf(pt.equal(int(10)), () => {
        const r = vL.z;
        const nv0 = clamp(dot(N, V), 0.0, 1.0);
        em.assign(
          al
            .mul(vR.z)
            .mul(uGl)
            .mul(
              float(0.1)
                .add(pow(max(float(1.0).sub(r), 0.0), 1.6).mul(1.5))
                .add(smoothstep(0.035, 0.0, abs(r.sub(0.62))).mul(0.55))
                .add(smoothstep(0.02, 0.0, abs(r.sub(0.82))).mul(0.3)),
            )
            .mul(float(0.35).add(nv0.mul(0.65))),
        );
        const m1 = float(1.0).sub(nv0);
        sp.assign(float(1.6).add(m1.mul(m1).mul(m1).mul(2.0)));
        al.assign(mix(vec3(0.018, 0.01, 0.022), vec3(0.05, 0.02, 0.06), nv0));
      })
      .ElseIf(pt.equal(int(12)), () => {
        const nv0 = clamp(dot(N, V), 0.0, 1.0);
        const R2 = refract(V.negate(), N, 0.74);
        const to = float(0.35).add(h31(floor(Ng.mul(6.0).add(3.5))).mul(1.15));
        const k = vn(vG.mul(vec3(7.0, 15.0, 15.0)).add(R2.mul(1.6)));
        const c = pow(max(float(1.0).sub(abs(vn(vG.mul(vec3(6.0, 13.0, 13.0)).add(R2.mul(2.4)).add(5.0)).sub(0.5)).mul(2.0)), 0.0), 14.0);
        const b = armEnv(normalize(R2.add(vec3(0.0, 0.25, 0.0))), 0.06, 1.0);
        const m1 = float(1.0).sub(nv0);
        em.assign(
          mix(vec3(0.01, 0.085, 0.24), vec3(0.07, 0.44, 0.8), k.mul(k).mul(1.4))
            .mul(to)
            .mul(0.85)
            .mul(uGl)
            .add(vec3(0.25, 0.72, 1.0).mul(b).mul(0.42).mul(to))
            .add(vec3(0.5, 0.9, 1.0).mul(c.mul(to).mul(0.38).add(m1.mul(m1).mul(m1).mul(0.4)).add(max(E, 0.0).mul(1.05)))),
        );
        al.assign(vec3(0.02, 0.05, 0.07));
        sp.assign(2.2);
      })
      .Else(() => {
        al.mulAssign(float(0.9).add(n1.mul(0.2)));
        ro.assign(clamp(ro.add(n1.sub(0.5).mul(0.2)), 0.1, 0.95));
      });

    // 結霜
    If(uFr.w.greaterThan(0.0).and(pt.notEqual(int(8))).and(pt.notEqual(int(12))).and(pt.notEqual(int(10))), () => {
      const f0 = float(1.0).sub(length(vG.sub(uFr.xyz).mul(vec3(1.0, 0.8, 0.8))).div(uFr.w));
      const f = smoothstep(
        0.16,
        0.7,
        f0
          .add(vn(vG.mul(11.0)).sub(0.5).mul(0.55))
          .add(vn(vG.mul(37.0)).sub(0.5).mul(0.42))
          .add(Ng.y.mul(0.16))
          .add(max(E, 0.0).mul(0.12)),
      );
      al.assign(mix(al, vec3(0.4, 0.52, 0.6).mul(float(0.8).add(n2.mul(0.35))), f.mul(0.8)));
      me.mulAssign(float(1.0).sub(f.mul(0.85)));
      ro.assign(mix(ro, 0.55, f));
      bp.mulAssign(float(1.0).sub(f.mul(0.5)));
      em.addAssign(vec3(0.6, 0.9, 1.0).mul(f).mul(step(0.985, h31(floor(vG.mul(150.0))))).mul(0.35));
    });

    If(pt.notEqual(int(5)), () => {
      N.assign(normalize(N.sub(T.mul(bp.y)).sub(B.mul(bp.x)).add(vec3(n1, n2, vn(q.mul(8.0).add(5.0))).sub(0.5).mul(0.022))));
    });

    const kSpec = min(dot(dNx, dNx).add(dot(dNy, dNy)).mul(0.55).div(max(dot(vN, vN), 1e-6)), 0.2);
    const ro2 = ro.mul(ro);
    ro.assign(sqrt(sqrt(clamp(ro2.mul(ro2).add(kSpec), 0.0, 1.0))));

    const nv = clamp(dot(N, V), 1e-3, 1.0);
    const bn = N.toVar();
    If(an.greaterThan(0.0), () => {
      const ax = cross(cross(T, V), T);
      bn.assign(normalize(mix(N, ax.div(max(length(ax), 1e-4)), an.mul(0.55))));
    });
    const R = reflect(V.negate(), bn);
    const Rg = normalize(mV2R.mul(R));

    const ot = float(0.0).toVar();
    const lim5 = int(5).add(int(uOne).sub(int(1))).toVar();
    Loop({ start: int(0), end: lim5, type: 'int', name: 'i' }, ({ i }: any) => {
      ot.addAssign(gd(s0.add(Rg.mul(uH.mul(float(1.6).add(float(i).mul(2.4)))))).g.mul(0.5));
    });
    const so = exp(max(ot.sub(0.1), 0.0).mul(-2.6)).mul(mix(1.0, ao, 0.45));

    const F0 = mix(vec3(0.045).mul(sp), al, me);
    const r2 = ro.mul(ro);
    const c0 = vec4(-1.0, -0.0275, -0.572, 0.022).mul(ro).add(vec4(1.0, 0.0425, 1.04, -0.04));
    const a4 = min(c0.x.mul(c0.x), exp2(nv.mul(-9.28))).mul(c0.x).add(c0.y);
    const AB = vec2(-1.04, 1.04).mul(a4).add(c0.zw);
    const S = armEnv(R, r2, mix(sh, 1.0, 0.12)).mul(so).mul(F0.mul(AB.x).add(AB.y.mul(sp)));
    const D = vec3(1.0, 0.955, 0.88)
      .mul(1.12)
      .mul(max(dot(N, KD), 0.0))
      .mul(sh)
      .add(
        vec3(0.4, 0.66, 0.9)
          .mul(0.42)
          .mul(max(dot(N, normalize(RD)).mul(0.85).add(0.15), 0.0))
          .add(mix(vec3(0.11, 0.066, 0.04), vec3(0.085, 0.11, 0.13), N.y.mul(0.5).add(0.5)))
          .add(vec3(0.07, 0.08, 0.085).mul(max(N.z, 0.0)))
          .mul(ao),
      );

    const c = al.mul(float(1.0).sub(me)).mul(D).add(S).toVar();
    const Vg = normalize(mV2R.mul(V));
    for (let li = 0; li < 2; li++) {
      const lVec = uLp.element(li).sub(vG);
      const d2 = dot(lVec, lVec);
      const l = lVec.div(max(sqrt(d2), 1e-4));
      const nl = dot(Ng, l);
      const h = normalize(l.add(Vg));
      c.addAssign(
        uLc
          .element(li)
          .mul(uGl)
          .div(d2.mul(6.0).add(0.12))
          .mul(
            al
              .mul(float(1.0).sub(me))
              .mul(max(nl.mul(0.8).add(0.2), 0.0))
              .add(F0.mul(armLob(max(dot(Ng, h), 0.0), max(r2, 0.09))).mul(max(nl, 0.0)).mul(0.55)),
          )
          .mul(ao),
      );
    }
    c.assign(c.mul(cav).add(em));
    const sum = c.r.add(c.g).add(c.b);
    const safe = select(sum.lessThan(1e4), c, vec3(0.0));
    return vec4(clamp(safe, vec3(0.0), vec3(40.0)), 1.0);
  });

  return makeNodeMat({
    vertexNode: vert(),
    fragmentNode: frag(),
    uniforms: U,
  });
}

/** 2. 武器庫能量／玻璃／微型黑洞材質（預乘 alpha） */
export function createArmoryGlowMat(U: Record<string, any>) {
  const { vert, uV2R, vN, vP, vG, vL, vE, vC } = makeArmoryVert(U);
  const uT = refU(U.uT, 'float');
  const uGl = refU(U.uGl, 'float');

  const frag = Fn(() => {
    const N = normalize(vN);
    const V = normalize(vP.negate());
    const f = clamp(abs(dot(N, V)), 0.0, 1.0);
    const m = int(vE.z.add(0.5));
    const C = vC.rgb;
    const c = vec3(0.0).toVar();
    const a = float(0.0).toVar();

    If(m.equal(int(0)), () => {
      const R = reflect(V.negate(), N);
      const m1 = float(1.0).sub(f);
      const m2 = m1.mul(m1);
      const F = float(0.05).add(m2.mul(m2).mul(0.95));
      c.assign(armEnv(R, 0.02, 1.0).mul(F).mul(1.25).add(C.mul(0.05).mul(m2)));
      a.assign(clamp(F.mul(0.55).add(0.03), 0.0, 1.0));
    })
      .ElseIf(m.equal(int(1)), () => {
        const g = pow(max(f, 0.0), 2.2);
        c.assign(C.mul(g).mul(g).mul(float(0.8).add(vn(vG.mul(14.0).add(uT.mul(1.5))).mul(0.35))).mul(uGl));
      })
      .ElseIf(m.equal(int(2)), () => {
        const h = armHole(uV2R.mul(vec4(0.0, 0.0, 0.0, 1.0)).xyz, normalize(mat3(uV2R).mul(vP)), uT, uGl);
        c.assign(h.rgb);
        a.assign(h.a);
      })
      .ElseIf(m.equal(int(3)), () => {
        const t0 = vL.z;
        const n = vn(vec3(vL.y.mul(16.0).sub(uT.mul(9.0)), t0.mul(9.0), uT.mul(2.0)));
        const n2 = vn(vec3(vL.y.mul(50.0).sub(uT.mul(22.0)), t0.mul(4.0), 3.0));
        const t = clamp(float(1.0).sub(t0).div(0.153), 0.0, 1.0);
        const ed = float(1.0).sub(smoothstep(0.0, 0.09, abs(t.sub(0.08))));
        const q = max(float(1.0).sub(t), 0.0);
        c.assign(
          mix(vec3(1.0, 0.55, 0.22), C, 0.35)
            .mul(ed)
            .mul(2.4)
            .add(C.mul(q).mul(q).mul(q).mul(float(0.25).add(n.mul(n2).mul(2.2))).mul(1.3))
            .mul(uGl),
        );
      })
      .ElseIf(m.equal(int(4)), () => {
        const t = vL.z;
        const n = vn(vec3(vL.y.mul(18.0), vL.x.mul(14.0).sub(uT.mul(16.0)), 2.0));
        const q = max(float(1.0).sub(t), 0.0);
        c.assign(mix(vec3(0.85, 0.97, 1.0), C, smoothstep(0.0, 0.45, t)).mul(q).mul(q).mul(float(0.4).add(n)).mul(pow(max(f, 0.0), 1.3)).mul(2.6));
      })
      .ElseIf(m.equal(int(5)), () => {
        const n = vn(vec3(vL.x.mul(11.0).sub(uT.mul(5.0)), vE.y.mul(30.0), uT.mul(3.0)));
        c.assign(mix(C, vec3(1.0), n.mul(0.45)).mul(smoothstep(0.3, 0.75, n)).mul(3.2).mul(uGl).mul(sin(clamp(vL.z, 0.0, 1.0).mul(3.1416))));
      })
      .ElseIf(m.equal(int(6)), () => {
        const t = vL.z;
        const f2 = max(f, 0.0);
        c.assign(C.mul(f2).mul(f2).mul(float(0.35).add(t.mul(0.65))).mul(1.3).mul(uGl).mul(float(0.8).add(vn(vec3(vL.x.mul(20.0).sub(uT.mul(9.0)), 1.0, 1.0)).mul(0.3))));
      })
      .Else(() => {
        const n = vn(vG.mul(7.0).sub(vec3(uT.mul(0.35), 0.0, 0.0))).mul(0.6).add(vn(vG.mul(17.0).sub(vec3(uT.mul(0.6), 0.0, 0.0))).mul(0.4));
        c.assign(C.mul(pow(max(f, 0.0), 2.5)).mul(smoothstep(0.35, 0.8, n)).mul(0.3));
      });

    const sum = c.r.add(c.g).add(c.b);
    const safe = select(sum.lessThan(1e4), c, vec3(0.0));
    return vec4(clamp(safe, vec3(0.0), vec3(40.0)), a);
  });

  return makeNodeMat({
    vertexNode: vert(),
    fragmentNode: frag(),
    uniforms: U,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
}

/** 3. 武器縮圖超取樣降採樣＋雙尺度泛光＋ACES 色調映射（使用 passUV 對齊雙後端方向） */
export function createArmoryThumbMat(U: Record<string, any>) {
  const t = refTex2D(U.t);
  const uN = refU(U.uN, 'float');
  const uP = refU(U.uP, 'float');

  const ac = (x: any) => clamp(x.mul(x.mul(2.51).add(0.03)).div(x.mul(x.mul(2.43).add(0.59)).add(0.14)), vec3(0.0), vec3(1.0));

  const frag = Fn(() => {
    const uv = passUV();
    const b = vec3(0.0).toVar();
    const L = log2(max(uN, 1.0));
    const wideLod = max(log2(max(uP.mul(uN), 1.0)).sub(5.0), 0.0);

    const lim16 = int(16).add(int(uOne).sub(int(1))).toVar();
    Loop({ start: int(0), end: lim16, type: 'int', name: 'i' }, ({ i }: any) => {
      const a = float(i).mul(2.4);
      const q = sqrt(float(i).add(0.5).div(16.0));
      const e = vec2(cos(a), sin(a)).mul(q);
      const s = max(t.sample(clamp(uv.add(e.mul(0.04)), vec2(0.0), vec2(1.0))).level(L.add(1.0)).rgb.sub(0.8), vec3(0.0));
      const w = max(t.sample(clamp(uv.add(e.mul(0.15)), vec2(0.0), vec2(1.0))).level(wideLod).rgb.sub(0.75), vec3(0.0));
      b.addAssign(min(s, vec3(5.0)).mul(0.05).add(min(w, vec3(4.0)).mul(0.075)));
    });

    // 以標準化子像素座標取樣超取樣畫布（避開 texelFetch 跨後端 Y 方向差異）
    const c = vec4(0.0).toVar();
    const nInt = int(uN.add(0.5)).toVar();
    const invW = float(1.0).div(max(uP.mul(uN), 1.0));
    const baseUv = floor(uv.mul(uP)).mul(uN);
    Loop({ start: int(0), end: nInt, type: 'int', name: 'y' }, ({ y }: any) => {
      Loop({ start: int(0), end: nInt, type: 'int', name: 'x' }, ({ x }: any) => {
        const su = baseUv.add(vec2(float(x).add(0.5), float(y).add(0.5))).mul(invW);
        const s = t.sample(su).level(0.0);
        c.addAssign(vec4(min(s.rgb, vec3(5.0)), clamp(s.a, 0.0, 1.0)));
      });
    });

    c.divAssign(max(uN.mul(uN), 1.0));
    const mapped = ac(c.rgb.add(b.mul(mix(1.0, 0.22, c.a))).mul(1.18));
    const alpha = clamp(max(c.a, max(mapped.r, max(mapped.g, mapped.b))), 0.0, 1.0);
    const outRgb = pow(max(mapped.div(max(alpha, 1e-3)), vec3(0.0)), vec3(1.0 / 2.2));
    return vec4(clamp(outRgb, vec3(0.0), vec3(1.0)), alpha);
  });

  return makePassMat(frag(), U);
}
