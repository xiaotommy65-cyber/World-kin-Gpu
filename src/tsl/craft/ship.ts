/* ───────────── 星艦與機甲本體／自陰影／尾焰／主砲光束（M3 TSL 轉譯） ───────────── */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { GFX } from '../../js/core';
import { aaaU } from '../../js/aaa';
import { makeNodeMat, modelWorldMatrix, positionLocal, refArr, refTex2D, refU } from '../helpers';
import { vn } from '../lib/noise';
import { ggxDirAlbedo, worldEnv, worldGain } from '../lib/worldlight';
import { edgeD, edgeL, edgeN, edgeW, eyeLight, ggx, glint, makeMetalLib, specA } from '../lib/metal';
import { plasma } from '../lib/plasma';

const {
  Fn,
  If,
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
  inverseSqrt,
  pow,
  exp,
  sin,
  cos,
  dot,
  cross,
  length,
  normalize,
  reflect,
  min,
  max,
  clamp,
  mix,
  step,
  smoothstep,
  select,
  attribute,
  uv,
  cameraPosition,
  cameraViewMatrix,
  cameraProjectionMatrix,
  modelViewMatrix,
  frontFacing,
  dFdx,
  dFdy,
  fwidth,
  varying,
} = TSL as any;

export interface ShipMatOpts {
  near?: boolean;
  pike?: boolean;
  own?: boolean;
  propVert?: boolean;
  cockpitBody?: boolean;
  transparent?: boolean;
}

/** 1. 星艦／機甲本體、座艙手臂、蓄力長槍與外部造型材質（ship.frag + 46 骨／prop.vert／cockpit.body） */
export function createShipMat(U: Record<string, any>, opts: ShipMatOpts = {}) {
  const { near = false, pike = false, own = false, propVert = false, cockpitBody = false, transparent = false } = opts;

  const aM = attribute('aM', 'float');
  const aN = attribute('aN', 'vec3');
  const aG = attribute('aG', 'vec3');
  const aE = attribute('aE', 'vec4');

  const vM = varying(float(0.0), 'vM');
  const vB = varying(float(0.0), 'vB');
  const vA = varying(float(1.0), 'vA');
  const vO = varying(vec3(0.0), 'vO');
  const vW = varying(vec3(0.0), 'vW');
  const vS = varying(vec3(0.0), 'vS');
  const vN = varying(vec3(0.0), 'vN');
  const vG = varying(vec3(0.0), 'vG');
  const vE = varying(vec4(0.0), 'vE');
  const vC = own ? varying(vec4(0.0), 'vC') : null;
  const vUv = own ? varying(vec2(0.0), 'vUv') : null;

  const uB = !propVert ? refArr(U.uB, 'mat4') : null;
  const uEdge = !propVert ? refU(U.uEdge, 'float') : null;
  const uShM = !propVert ? refU(U.uShM, 'mat4') : null;
  const uKeep = cockpitBody ? refArr(U.uKeep, 'float') : null;
  const uProj = cockpitBody ? refU(U.uProj, 'mat4') : null;

  const vert = Fn(() => {
    vM.assign(aM);
    vO.assign(positionLocal);
    vE.assign(aE);
    if (own) {
      vC.assign(attribute('aC', 'vec4'));
      vUv.assign(uv());
    }

    if (propVert) {
      vB.assign(float(31.0));
      vA.assign(float(1.0));
      vS.assign(vec3(0.0));
      const r = mat3(modelWorldMatrix);
      vN.assign(r.mul(aN));
      vG.assign(r.mul(aG));
      const w = modelWorldMatrix.mul(vec4(positionLocal, 1.0));
      vW.assign(w.xyz.sub(cameraPosition));
      return cameraProjectionMatrix.mul(cameraViewMatrix.mul(w));
    }

    const aB = attribute('aB', 'float');
    const aO = attribute('aO', 'float');
    const bi = int(aB.add(0.5));
    const clipOut = vec4(2.0, 2.0, 2.0, 1.0).toVar();

    const computeBone = () => {
      vB.assign(aB);
      vA.assign(aO);
      const bm = uB.element(bi);
      const r = mat3(modelWorldMatrix).mul(mat3(bm));
      vN.assign(r.mul(aN));
      vG.assign(r.mul(aG));
      const py = select(aM.greaterThan(7.5).and(aM.lessThan(8.5)), float(-0.019).add(positionLocal.y.add(0.019).mul(uEdge)), positionLocal.y);
      const p = vec3(positionLocal.x, py, positionLocal.z);
      const l = bm.mul(vec4(p, 1.0));
      vS.assign(uShM.mul(l).xyz);
      const w = modelWorldMatrix.mul(l);
      if (cockpitBody) {
        vW.assign(w.xyz);
        clipOut.assign(uProj.mul(w));
      } else {
        vW.assign(w.xyz.sub(cameraPosition));
        clipOut.assign(cameraProjectionMatrix.mul(cameraViewMatrix.mul(w)));
      }
    };

    if (cockpitBody) {
      If(uKeep.element(bi).greaterThanEqual(0.5), computeBone);
    } else {
      computeBone();
    }
    return clipOut;
  });

  const { envLight, selfSh, envRough, iblIrradiance, worldDiffuse, uE, uSunW, uSunC, uAAA } = makeMetalLib(U);
  const uLook = refU(aaaU.uLook, 'float');
  const uCh = refU(U.uCh, 'float');
  const uTh = refU(U.uTh, 'float');
  const uTime = refU(U.uTime, 'float');
  const uTip = refU(U.uTip, 'vec4');
  const uTipC = refU(U.uTipC, 'vec3');
  const uFk = refU(U.uFk, 'vec2');
  const uLiv = U.uLiv ? refU(U.uLiv, 'float') : null;
  const uCoat = U.uLiv ? refArr(U.uCoat, 'vec4') : null;
  const uCoatB = U.uLiv ? refArr(U.uCoatB, 'vec4') : null;
  const uCoatE = U.uLiv ? refU(U.uCoatE, 'vec3') : null;
  const uPl = pike ? refU(U.uPl, 'vec2') : null;
  const tMap = own ? refTex2D(U.tMap) : null;
  const tMetalNrm = refTex2D(aaaU.tMetalNrm);
  const uMetalPBR = refU(aaaU.uMetalPBR, 'float');

  const KEY = GFX.real ? 2.8 : 2.15;
  const GLINT = GFX.real ? 1.7 : 1.0;
  const GROOVE = near ? 0.35 : 1.0;
  const FILL = 2.7;
  const EYE = 0.75;

  const frag = Fn(() => {
    const V = normalize(vW).negate();
    const id = floor(vM.add(0.5));
    const tn = vM.sub(id).mul(2.86);
    const px = length(fwidth(vO)).mul(0.7);
    const e = edgeD(vE);
    const mech = vB.greaterThan(7.5).and(vB.lessThan(19.5)).or(vB.greaterThan(24.5));
    const pe = near ? clamp(length(vec2(dFdx(e), dFdy(e))), px, px.mul(3.0)) : px;

    // 預先於 uniform control flow 計算微分與選用貼圖
    const dxW = dFdx(vW);
    const dyW = dFdy(vW);
    const dOxLen = max(length(dFdx(vO)), 1e-9);
    const dEx = dFdx(e);
    const dEy = dFdy(e);
    const ownMapCol = own ? tMap.sample(vUv).rgb : null;

    const n = edgeN(vN, vG, e, pe).toVar();
    If(frontFacing.not(), () => {
      n.assign(n.negate());
    });
    const metal = id.equal(5.0).or(id.equal(9.0));

    const lo = vn(vO.mul(15.0).add(vB.mul(3.7)));
    const gr = vn(vO.mul(46.0).add(vB.mul(5.0)));
    const fi = float(0.5).toVar();
    If(px.lessThan(0.002), () => {
      fi.assign(vn(vO.mul(210.0).add(vB)));
    });
    const stScale = select(
      metal,
      select(mech, vec3(190.0, 26.0, 190.0), vec3(190.0, 190.0, 22.0)),
      select(mech, vec3(120.0, 12.0, 120.0), vec3(120.0, 120.0, 12.0)),
    );
    const st = vn(vO.mul(stScale).add(vB));
    const wr = edgeW(e, px, gr, fi).mul(float(0.45).add(smoothstep(0.34, 0.66, lo).mul(1.1))).toVar();
    const z = smoothstep(0.00055, 0.00016, px);

    const ro = float(0.44).toVar();
    const F0 = float(0.045).toVar();
    const met = float(0.0).toVar();
    const ln = float(0.0).toVar();
    const cc = float(0.0).toVar();
    const al = vec3(0.355, 0.368, 0.375).toVar();

    const soBase = select(
      vB.greaterThan(19.5).and(vB.lessThan(22.5)),
      smoothstep(0.176, 0.212, vO.z),
      select(
        vB.greaterThan(16.5).and(vB.lessThan(18.5)),
        smoothstep(0.03, 0.004, length(vO.sub(vec3(0.0, -0.0655, 0.026)))),
        float(0.0),
      ),
    );
    const so = soBase.mul(float(0.7).add(gr.mul(0.5)));

    If(metal, () => {
      met.assign(1.0);
      If(id.equal(5.0), () => {
        al.assign(vec3(0.082, 0.088, 0.098).mul(float(0.74).add(st.mul(0.5))).mul(float(1.0).add(tn.mul(0.26))));
        ro.assign(float(0.42).sub(wr.mul(0.12)).add(lo.sub(0.5).mul(0.16)));
        F0.assign(0.42);
        al.mulAssign(float(1.0).add(wr.mul(1.3)));
      }).Else(() => {
        al.assign(vec3(0.335, 0.342, 0.35).mul(float(0.88).add(st.mul(0.22))));
        ro.assign(float(0.17).add(gr.mul(lo).mul(0.16)).sub(wr.mul(0.03)));
        F0.assign(0.62);
      });
      ln.assign(edgeL(e, px, 0.003).mul(0.5));
    }).Else(() => {
      al.assign(vec3(0.355, 0.368, 0.375));
      ro.assign(0.44);
      F0.assign(0.045);
      cc.assign(1.0);
      If(id.equal(1.0), () => {
        al.assign(vec3(0.02, 0.108, 0.094));
        ro.assign(0.38);
      });
      If(id.equal(6.0), () => {
        al.assign(vec3(0.52, 0.105, 0.014));
        ro.assign(0.4);
      });
      If(id.equal(10.0), () => {
        al.assign(vec3(0.052, 0.057, 0.064));
        ro.assign(0.46);
        F0.assign(0.06);
        cc.assign(0.35);
      });
      if (own) {
        If(vC.a.greaterThan(0.25), () => {
          al.assign(vC.rgb.mul(vC.rgb).mul(select(vC.a.greaterThan(0.75), ownMapCol, vec3(1.0))));
        });
      }
      const dt = smoothstep(0.42, 0.8, st.mul(0.55).add(lo.mul(0.55))).mul(
        select(mech, float(1.25).sub(vA.mul(0.75)), float(0.7)),
      );
      al.mulAssign(float(1.0).add(tn.mul(0.13)).mul(float(0.9).add(gr.mul(0.16))));
      ln.assign(edgeL(e, px, 0.0044).mul(smoothstep(-0.12, 0.0, tn)));
      al.mulAssign(mix(vec3(1.0), vec3(0.6, 0.57, 0.53), dt.mul(0.62)));
      ro.addAssign(gr.sub(0.5).mul(0.16).add(dt.mul(0.2)));
      cc.mulAssign(float(1.0).sub(dt.mul(0.75)));
      If(z.greaterThan(0.0), () => {
        const sc = smoothstep(0.8, 0.9, vn(vO.mul(vec3(1100.0, 60.0, 1100.0)).add(7.0))).mul(smoothstep(0.45, 0.7, gr));
        const rv = smoothstep(0.17, 0.11, length(fract(vO.mul(185.0)).sub(0.5))).mul(
          float(1.0).sub(smoothstep(0.0008, 0.0014, abs(e.sub(0.0068)))),
        );
        al.mulAssign(float(1.0).sub(z.mul(0.4).mul(rv)));
        wr.assign(max(wr, z.mul(sc).mul(0.6)));
        ro.addAssign(z.mul(fi.sub(0.5)).mul(0.16));
      });
      wr.assign(min(wr, 1.0));
      al.assign(mix(al, vec3(0.17, 0.175, 0.18), wr));
      F0.assign(mix(F0, 0.46, wr));
      ro.assign(mix(ro, 0.33, wr));
      met.assign(wr.mul(0.85));
      cc.mulAssign(float(1.0).sub(wr));
    });

    // 塗裝：照材質編號換漆，磨損與接縫沿用上面算好的
    if (uLiv && uCoat && uCoatB) {
      If(uLiv.greaterThan(0.5).and(id.lessThan(1.5).or(id.equal(6.0)).or(id.equal(10.0))), () => {
        const s = int(select(id.equal(1.0), 1.0, select(id.equal(6.0), 2.0, select(id.equal(10.0), 3.0, 0.0))));
        const C = uCoat.element(s);
        const Q = uCoatB.element(s);
        const a = C.rgb.toVar();
        const r = C.w.add(gr.sub(0.5).mul(0.08)).toVar();
        const nv0 = abs(dot(n, V));
        If(Q.z.greaterThan(0.5).and(Q.z.lessThan(1.5)), () => {
          a.addAssign(vec3(0.05, 0.09, 0.16).mul(smoothstep(0.72, 0.95, vn(vO.mul(2600.0)))).mul(nv0).mul(nv0).mul(1.3).mul(smoothstep(0.0006, 0.0002, px)));
        });
        If(Q.z.greaterThan(1.5).and(Q.z.lessThan(2.5)), () => {
          a.mulAssign(float(0.8).add(st.mul(0.4)));
          r.addAssign(st.sub(0.5).mul(0.14));
          const t = smoothstep(0.0075, 0.0, e).mul(float(0.2).add(lo.mul(0.8)));
          a.assign(mix(a, a.mul(vec3(1.35, 0.92, 0.5)), smoothstep(0.15, 0.5, t)));
          a.assign(mix(a, a.mul(vec3(0.42, 0.72, 1.45)), smoothstep(0.5, 0.95, t)));
        });
        If(Q.z.greaterThan(2.5), () => {
          const d = vn(vO.mul(vec3(13.0, 9.0, 7.0)).add(3.0)).mul(0.6).add(vn(vO.mul(vec3(38.0, 16.0, 20.0)).add(9.0)).mul(0.4));
          const th = d.add(0.1).sub(smoothstep(0.0052, 0.0, e).mul(0.42)).add(float(1.0).sub(nv0).mul(0.14));
          a.assign(mix(vec3(0.16, 0.045, 0.012), vec3(0.012, 0.15, 0.16), smoothstep(0.18, 0.42, th)));
          a.assign(mix(a, vec3(0.006, 0.035, 0.11), smoothstep(0.45, 0.68, th)));
          a.assign(mix(a, vec3(0.1, 0.34, 0.42), smoothstep(0.74, 0.9, th.add(vn(vO.mul(420.0)).mul(0.16))).mul(0.8)));
        });
        a.mulAssign(float(1.0).add(tn.mul(0.16)).mul(float(0.94).add(gr.mul(0.1))));
        const w = wr.mul(0.45);
        al.assign(mix(a, vec3(0.3, 0.305, 0.31), w));
        ro.assign(mix(r, 0.33, w));
        met.assign(max(Q.x, w));
        F0.assign(mix(mix(0.045, 0.62, Q.x), 0.46, w));
        cc.assign(Q.y.mul(float(1.0).sub(w)));
      });
    }

    const nearH = float(0.0).toVar();
    if (near) {
      const fz = smoothstep(0.0003, 0.00009, px);
      const n1 = vn(vO.mul(520.0).add(vB));
      const n2 = mix(0.5, vn(vO.mul(2600.0).add(vB)), fz);
      const scNear = float(0.0).toVar();
      If(ln.greaterThan(0.0).and(metal.not()), () => {
        ln.assign(float(1.0).sub(smoothstep(pe.mul(0.6), pe.mul(1.7), abs(e.sub(0.0044)).sub(0.0001))).mul(smoothstep(-0.12, 0.0, tn)));
      });
      const isPaint = id.equal(0.0).or(id.equal(1.0)).or(id.equal(6.0)).or(id.equal(10.0));
      If(isPaint, () => {
        const q = n1.mul(0.5).add(n2.mul(0.42)).add(lo.mul(0.3)).sub(0.56).sub(e.mul(620.0));
        const b = smoothstep(0.02, 0.12, q);
        const gm = exp(abs(e.sub(0.0044)).mul(-420.0)).mul(0.5).add(exp(e.mul(-260.0)).mul(0.6));
        scNear.assign(
          max(
            smoothstep(0.78, 0.94, vn(vO.mul(vec3(210.0, 3000.0, 900.0)).add(n1.mul(2.2)))),
            smoothstep(0.82, 0.95, vn(vO.yzx.mul(vec3(260.0, 2600.0, 1900.0)).add(n1))),
          )
            .mul(smoothstep(0.4, 0.62, gr))
            .mul(fz),
        );
        al.mulAssign(float(1.0).sub(min(gm, 0.8).mul(float(0.18).add(n1.mul(0.62))).mul(float(1.0).sub(b))));
        al.assign(
          mix(
            al.mul(float(0.97).add(n1.mul(0.06))).mul(float(1.0).add(n2.sub(0.5).mul(0.13))),
            vec3(0.06, 0.056, 0.05),
            smoothstep(-0.08, 0.02, q).mul(0.7).mul(float(1.0).sub(met)),
          ),
        );
        al.assign(mix(al, vec3(0.21, 0.215, 0.22), max(b.mul(0.9), scNear.mul(0.35))));
        F0.assign(mix(F0, 0.46, b));
        met.assign(max(met, b.mul(0.8)));
        ro.assign(
          clamp(
            mix(
              ro.add(n1.sub(0.5).mul(0.1)).add(n2.sub(0.5).mul(0.1)).sub(smoothstep(0.45, 0.75, lo).mul(0.18)),
              0.32,
              b,
            ),
            0.2,
            0.8,
          ),
        );
        cc.mulAssign(float(1.0).sub(b).mul(float(0.55).add(smoothstep(0.3, 0.7, n1.mul(0.2).add(lo.mul(0.8))).mul(0.45))));
      }).ElseIf(metal, () => {
        al.mulAssign(float(0.82).add(n2.mul(0.36)));
        ro.assign(clamp(ro.add(n1.sub(0.5).mul(0.16)).add(n2.sub(0.5).mul(0.08)), 0.14, 0.8));
      });
      nearH.assign(n2.sub(0.5).mul(0.000008).sub(scNear.mul(0.00001)));
    }

    // 刻痕與拉絲法線擾動（uniform control flow）
    const sg = clamp(e.sub(select(metal, 0.003, 0.0044)).div(0.00016), -1.0, 1.0)
      .mul(ln)
      .mul(0.5 * GROOVE)
      .mul(smoothstep(0.0004, 0.00014, px));
    const H = gr
      .sub(0.5)
      .mul(0.00016)
      .add(select(metal, st.sub(0.5).mul(0.00011), float(0.0)))
      .add(fi.sub(0.5).mul(0.00003))
      .add(nearH);
    const dHx = dFdx(H);
    const dHy = dFdy(H);
    const k = length(dxW).div(dOxLen);
    const ca = cross(dyW, n);
    const cb = cross(n, dxW);
    const det = dot(dxW, ca);
    const hFade = smoothstep(0.0011, 0.0003, px);
    n.assign(
      normalize(
        n
          .mul(abs(det))
          .sub(
            sign(det).mul(
              ca.mul(dHx.mul(hFade).add(dEx.mul(sg))).add(cb.mul(dHy.mul(hFade).add(dEy.mul(sg)))).mul(k),
            ),
          )
          .add(n.mul(1e-12)),
      ),
    );

    // 噴口回火與燻黑
    const burn = mix(
      vec3(1.0),
      mix(
        vec3(1.15, 0.9, 0.62),
        mix(vec3(0.78, 0.62, 0.7), vec3(0.5, 0.6, 0.76), smoothstep(0.42, 0.68, so)),
        smoothstep(0.2, 0.45, so),
      ),
      smoothstep(0.04, 0.22, so).mul(met),
    );
    const sk = smoothstep(0.62, 1.05, so).add(so.mul(float(1.0).sub(met)).mul(0.8));
    const skC = min(sk, 1.0);
    al.mulAssign(float(1.0).sub(skC.mul(0.75)));
    F0.mulAssign(float(1.0).sub(skC.mul(0.55)));
    ro.assign(mix(ro, 0.6, skC));
    cc.mulAssign(float(1.0).sub(min(so, 1.0)));

    const ao = select(mech, mix(0.16, 1.0, vA.mul(vA).mul(0.35).add(vA.mul(0.65))), mix(0.62, 1.0, smoothstep(0.01, 0.052, length(vO.xy)))).toVar();
    ao.mulAssign(float(1.0).sub(ln.mul(0.66)));
    al.mulAssign(float(1.0).sub(ln.mul(0.45)));
    If(mech, () => {
      al.mulAssign(mix(0.5, 1.0, vA));
    });
    // AAA 硬派科幻金屬接觸深邃度 + D4 CC0 實拍 metal_plate 拉絲刮痕微法線與粗糙度
    const mSample = vec3(0.5, 0.5, 0.5).toVar();
    If(uAAA.greaterThan(0.5).and(uMetalPBR.greaterThan(0.5)), () => {
      const mUV = vO.xz.add(vec2(vO.y.mul(0.73), vO.y.mul(0.37))).mul(26.0);
      mSample.assign(tMetalNrm.sample(mUV).level(0.0).rgb);
      const mBump = vec3(mSample.x.sub(0.5), mSample.y.sub(0.5), float(0.0)).mul(mix(float(0.08), float(0.18), met));
      n.assign(normalize(n.add(mBump)));
    });
    const aoEff = pow(max(ao, 0.01), mix(mix(1.0, 1.35, uAAA), 1.85, uLook));
    const alEff = mix(al, pow(max(al, vec3(0.0)), vec3(1.14)).mul(0.84), uLook);
    const mRoughDelta = mSample.b.sub(0.5).mul(0.2).mul(uMetalPBR).mul(uAAA);
    const roEff = mix(ro, clamp(ro.mul(0.78).add(mRoughDelta), 0.1, 0.85), uAAA.mul(met.add(0.45)));

    const nl = max(dot(n, uSunW), 0.0);
    const nv = max(dot(n, V), 0.02);
    const sh = selfSh(vS, nl);
    const h = normalize(uSunW.add(V));
    const R = reflect(V.negate(), n);
    const tint = mix(vec3(1.0), alEff.mul(2.2).add(0.24).mul(burn), met);
    const f0 = tint.mul(F0);
    const E = envLight(R, roEff);
    const nh = max(dot(n, h), 0.0);
    const f1 = float(1.0).sub(nv);
    const f5 = f1.mul(f1).mul(f1).mul(f1).mul(f1);
    const fc = float(0.04).add(f5.mul(0.9)).mul(cc);

    const e2 = ggxDirAlbedo(nv, roEff);
    const spA = specA(n, roEff);
    const spACc = specA(n, mix(0.2, 0.085, uAAA));
    const keyEff = float(KEY).mul(mix(1.0, 1.24, uLook));
    const glintEff = float(GLINT).mul(mix(1.0, 1.85, uAAA));
    const fillEff = float(FILL).mul(mix(1.0, 0.28, uLook));
    const eyeEff = float(EYE).mul(mix(1.0, 0.06, uLook));
    const gs = glint(f0, worldGain(f0, e2.x), nh, nl, nv, max(dot(V, h), 0.0), spA).mul(0.76).mul(keyEff).mul(sh);
    const fe = worldEnv(f0, e2);

    // 結合克制的動態太空 HDRI 漫反射（星球反光色＋深黑太空陰影）取代灰白平面補光
    const diffEnv = worldDiffuse(uE.mul(n))
      .mul(fillEff)
      .add(iblIrradiance(n).mul(0.42))
      .add(vec3(0.15, 0.155, 0.16).mul(eyeEff).mul(nv));
    const specEnv = envRough(R, E, roEff)
      .mul(mix(1.0, 1.15, uAAA))
      .add(eyeLight(R, V).mul(met).mul(mix(1.6, 0.35, uLook)));

    const c = alEff
      .mul(float(1.0).sub(met))
      .mul(uSunC.mul(nl).mul(sh).mul(keyEff).add(diffEnv.mul(aoEff)))
      .add(uSunC.mul(min(gs, vec3(float(0.1).add(smoothstep(0.0, 0.35, nv).mul(mix(3.1, 5.2, uAAA)))))).mul(glintEff))
      .add(specEnv.mul(fe).mul(mix(0.35, 1.0, aoEff)))
      .toVar();

    // 透明保護漆（D4 雙層清漆：深邃烤漆底＋銳利 0.085 清漆高光與掠角 IBL 金屬輪廓光）
    const EClear = envLight(R, mix(ro, 0.08, uAAA));
    c.assign(
      c
        .mul(float(1.0).sub(fc.mul(0.6)))
        .add(
          uSunC
            .mul(min(ggx(nh, spACc).mul(nl).mul(sh).mul(mix(0.42, 0.88, uAAA)), 12.0))
            .mul(glintEff)
            .add(mix(E, EClear.mul(1.12), uAAA).add(eyeLight(R, V).mul(mix(1.0, 0.15, uLook))).mul(aoEff))
            .mul(fc),
        ),
    );

    // 蓄力槍尖點光
    const L = uTip.xyz.sub(vW);
    const dTip = dot(L, L);
    c.addAssign(
      al
        .mul(2.0)
        .add(f0)
        .mul(uTipC)
        .mul(max(dot(n, L).mul(inverseSqrt(dTip.add(1e-9))), 0.0))
        .mul(ao)
        .mul(uTip.w.div(uTip.w.add(dTip))),
    );

    const core = smoothstep(0.0, max(0.0022, px), e);
    If(id.equal(2.0), () => {
      const hk = select(abs(vB.sub(2.0)).lessThan(0.5), uFk.x, select(abs(vB.sub(3.0)).lessThan(0.5), uFk.y, float(1.0)));
      c.assign(
        mix(vec3(0.75, 0.12, 0.012), vec3(1.75, 0.6, 0.13), core).mul(
          float(0.42)
            .add(sin(uTime.mul(3.0).add(vO.z.mul(60.0))).mul(0.16))
            .add(gr.sub(0.5).mul(0.22))
            .mul(float(0.35).add(hk.mul(0.65)))
            .add(uCh.mul(3.2).mul(hk)),
        ),
      );
    });
    if (uLiv && uCoatE) {
      If(id.equal(2.0).and(uLiv.greaterThan(0.5)), () => {
        c.assign(uCoatE.mul(mix(0.3, 1.0, core)).mul(float(0.34).add(uCh.mul(1.6)).add(sin(uTime.mul(3.0).add(vO.z.mul(60.0))).mul(0.05))));
      });
    }
    If(id.equal(3.0), () => {
      c.assign(c.mul(0.25).add(vec3(0.7, 1.5, 1.7).mul(float(0.025).add(uTh.mul(float(0.6).add(uTh.mul(2.2))))).mul(nv)));
    });
    If(id.equal(4.0), () => {
      c.assign(mix(vec3(0.02, 0.03, 0.035).add(E.mul(fe)), vec3(1.7, 1.15, 0.6), step(0.35, fract(vO.x.mul(260.0))).mul(0.5)));
    });
    If(id.equal(7.0), () => {
      c.assign(mix(vec3(1.1, 0.2, 0.02), vec3(2.7, 0.98, 0.22), core).mul(float(0.85).add(uCh)).add(E.mul(fe)));
    });
    If(id.equal(8.0), () => {
      c.assign(mix(vec3(0.55, 2.6, 2.2), vec3(3.2, 4.2, 4.0), pow(max(dot(n, V), 0.0), 1.5)));
    });

    if (pike) {
      const x = clamp(vO.z.negate().div(0.25).add(0.12), 0.0, 1.0);
      const b = vn(vec3(vO.xy.mul(22.0), vO.z.mul(16.0).add(uTime.mul(2.4))));
      const d = vn(vec3(vO.xy.mul(46.0).add(b.mul(2.0)), vO.z.mul(30.0).add(uTime.mul(3.6))));
      const f = float(1.0).sub(nv);
      const g = uPl.x;
      const ht = clamp(g.sub(1.0), 0.0, 2.0);
      const cov = smoothstep(float(1.15).sub(g.mul(0.62)), float(1.5).sub(g.mul(0.62)), x.add(b.sub(0.5).mul(0.3))).mul(min(g, 1.0));
      const ed = clamp(float(0.0014).sub(e).div(max(px, 1e-5)).add(0.5), 0.0, 1.0).mul(min(1.0, float(0.35).add(float(0.0012).div(px))));
      const fl = smoothstep(0.45, 0.85, b.mul(0.6).add(d.mul(0.4)));
      If(id.equal(2.0), () => {
        c.assign(plasma(min(float(0.6).add(ht.mul(0.35)), 1.3)).mul(float(0.35).add(d.mul(0.45))).mul(uPl.y).mul(float(1.0).add(min(g, 1.0).mul(0.3))));
      });
      const w = plasma(float(0.12).add(ht.mul(0.3)))
        .mul(float(0.1).add(f.mul(f).mul(0.75)))
        .add(plasma(float(0.75).add(ht.mul(0.2))).mul(f.mul(f).mul(f).mul(0.7).add(fl.mul(float(0.13).add(ht.mul(0.05))))))
        .add(plasma(2.0).mul(ed).mul(0.22));
      c.assign(mix(c, min(c, vec3(0.7)).mul(0.6).add(w.mul(uPl.y)), cov.mul(0.94)));
    }

    return vec4(c, 1.0);
  });

  const mat = makeNodeMat({
    vertexNode: vert(),
    fragmentNode: frag(),
    uniforms: U,
    side: THREE.DoubleSide,
    transparent,
  });
  // 供 models.ts / pike.ts 判斷變體並建立對應 TSL 變體材質
  mat._wkShipOpts = opts;
  return mat;
}

/** 2. 自陰影深度烘焙材質（ship.shade() 與 pike.cast()）：統一把 [-1,1] 深度映射到 [0,1] 以相容 WebGPU 裁剪 */
export function createShipShadowMat(U: Record<string, any>) {
  const aM = attribute('aM', 'float');
  const aB = attribute('aB', 'float');
  const uB = refArr(U.uB, 'mat4');
  const uShM = refU(U.uShM, 'mat4');
  const vDepth = varying(float(0.0), 'vDepth');

  const vert = Fn(() => {
    const p = select(aM.greaterThan(7.5).and(aM.lessThan(8.5)), vec3(9.0), positionLocal);
    const clip = uShM.mul(uB.element(int(aB.add(0.5))).mul(vec4(p, 1.0)));
    // 原始 WebGL2: 1.0 - gl_FragCoord.z = 0.5 - 0.5 * clip.z
    vDepth.assign(float(0.5).sub(clip.z.mul(0.5)));
    // 輸出 z ∈ [0, 1]（在 WebGPU 與 WebGL2 都不會被近裁面切掉，且維持正確深度先後順序）
    return vec4(clip.x, clip.y, clip.z.mul(0.5).add(0.5), clip.w);
  });

  const frag = Fn(() => vec4(vDepth, vDepth, vDepth, vDepth));

  const mat = makeNodeMat({
    vertexNode: vert(),
    fragmentNode: frag(),
    uniforms: U,
    side: THREE.DoubleSide,
  });
  mat._wkShadow = true;
  return mat;
}

/** 3. 引擎與姿態噴口尾焰（ship.flame） */
export function createFlameMat(U: Record<string, any>) {
  const aD = attribute('aD', 'vec3');
  const aT = attribute('aT', 'float');
  const aB = attribute('aB', 'float');
  const aJ = attribute('aJ', 'float');

  const uTh = refU(U.uTh, 'float');
  const uFt = refU(U.uFt, 'float');
  const uVn = refU(U.uVn, 'vec3');
  const uB = refArr(U.uB, 'mat4');
  const uTime = refU(U.uTime, 'float');
  const tF = refTex2D(U.tF);

  const vO = varying(vec3(0.0), 'vO');
  const vT = varying(float(0.0), 'vT');
  const vH = varying(float(0.0), 'vH');

  const vert = Fn(() => {
    vO.assign(positionLocal);
    vT.assign(aT);
    const bm = uB.element(int(aB.add(0.5)));
    const h = mix(uTh, uFt, min(aJ, 1.0)).toVar();
    const vh = uTh.toVar();
    If(aJ.greaterThan(1.5), () => {
      h.assign(max(0.0, dot(normalize(mat3(bm).mul(aD).add(1e-6)), uVn).sub(0.12)));
      vh.assign(min(h.mul(1.6), 1.4));
    });
    vH.assign(vh);
    const len = float(0.012).add(h.mul(mix(0.17, 0.12, min(aJ, 1.0))));
    const pos = cameraProjectionMatrix.mul(modelViewMatrix.mul(bm.mul(vec4(positionLocal.add(aD.mul(aT).mul(len)), 1.0))));
    return select(h.lessThan(0.02).and(aJ.greaterThan(0.5)), vec4(2.0, 2.0, 2.0, 1.0), pos);
  });

  const frag = Fn(() => {
    const t = clamp(vT, 0.0, 1.0);
    const y = vO.x.add(vO.y.mul(1.7)).add(vO.z.mul(0.6)).mul(9.0);
    const g = tF.sample(vec2(t.mul(0.16).sub(uTime.mul(0.9)), y)).rgb;
    const f = tF.sample(vec2(t.mul(0.3).sub(uTime.mul(1.7)), y.mul(2.0).add(g.g.sub(0.5).mul(0.2)))).rgb;
    const v = f.r.mul(float(0.5).add(g.g));
    const cCos = float(0.5).add(cos(t.mul(30.0).add(0.6)).mul(0.5));
    const cCos2 = cCos.mul(cCos);
    const d = cCos2.mul(cCos2).mul(exp(t.mul(-4.5))).mul(min(vH, 1.0));
    const base = mix(vec3(1.1, 1.6, 1.8), vec3(0.1, 0.34, 0.85), smoothstep(0.0, 0.7, t.add(float(0.5).sub(g.g).mul(0.3))))
      .mul(float(0.1).add(v.mul(v).mul(2.3)))
      .add(vec3(1.2, 1.5, 1.6).mul(d).mul(0.5));
    const fade = float(1.0).sub(t);
    const col = base.mul(fade).mul(fade).mul(float(0.05).add(vH.mul(float(0.6).add(vH.mul(0.2)))));
    return vec4(col, 1.0);
  });

  return makeNodeMat({
    vertexNode: vert(),
    fragmentNode: frag(),
    uniforms: U,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

/** 4. 1 號主砲光束（beam / beamOut / beamIce） */
export function createBeamMat(U: Record<string, any>) {
  const A = refU(U.A, 'vec3');
  const M = refU(U.M, 'vec3');
  const B = refU(U.B, 'vec3');
  const uW = refU(U.uW, 'float');
  const uP = refU(U.uP, 'float');
  const uTime = refU(U.uTime, 'float');
  const cA = refU(U.cA, 'vec3');
  const cB = refU(U.cB, 'vec3');
  const tF = refTex2D(U.tF);

  const q = varying(vec2(0.0), 'q');
  const vL = varying(float(0.0), 'vL');

  const vert = Fn(() => {
    const t = positionLocal.y;
    const a = float(1.0).sub(t);
    const p = A.mul(a.mul(a)).add(M.mul(a.mul(t).mul(2.0))).add(B.mul(t.mul(t)));
    const T = M.sub(A).mul(a).add(B.sub(M).mul(t));
    const v = cameraPosition.sub(p);
    vL.assign(length(B.sub(A)));
    const s = normalize(cross(T, v));
    q.assign(vec2(positionLocal.x.mul(2.0), t));
    const w = positionLocal.x.mul(uW).mul(1.9).mul(length(v)).mul(mix(1.25, 1.0, smoothstep(0.0, 0.5, t)));
    return cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(p.add(s.mul(w)), 1.0)));
  });

  const frag = Fn(() => {
    const x = abs(q.x);
    const u = vec2(q.y.mul(vL).mul(0.55).sub(uTime.mul(2.6)), q.x.mul(0.3));
    const G = tF.sample(u.mul(0.45)).rgb;
    const F = tF.sample(u.add(vec2(0.0, G.g.sub(0.5).mul(0.12)))).rgb;
    const z = x.mul(float(1.0).add(G.g.sub(0.5).mul(0.7)));
    const n = F.r.mul(float(0.45).add(G.g.mul(1.1)));
    const c = smoothstep(0.1, 0.03, z.add(F.r.sub(0.5).mul(0.05))).mul(float(0.5).add(F.r.mul(0.8)));
    const g = pow(max(n, 0.0), 2.4).mul(exp(z.mul(z).mul(-5.0))).mul(5.0).add(exp(z.mul(z).mul(-60.0)).mul(0.5));
    const h = exp(x.mul(x).mul(-4.0)).mul(0.07).mul(float(0.3).add(G.g.mul(1.4)));
    const col = cA
      .mul(c)
      .mul(2.6)
      .add(cB.mul(g).mul(0.9))
      .add(cB.mul(vec3(1.0, 0.6, 0.7)).mul(h))
      .mul(uP)
      .mul(smoothstep(1.0, 0.8, x));
    return vec4(col, 1.0);
  });

  return makeNodeMat({
    vertexNode: vert(),
    fragmentNode: frag(),
    uniforms: U,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}
