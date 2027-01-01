/* ───────────── 敵艦、旗艦、敵彈、護盾與斬擊刀光（M4 TSL 轉譯：foe.frag / foes.ts / fort.ts） ───────────── */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { makeNodeMat, refArr, refTex2D, refU } from '../helpers';
import { glMat3, vn } from '../lib/noise';
import { ggxDirAlbedo, worldEnv, worldGain } from '../lib/worldlight';
import { edgeD, edgeL, edgeN, edgeW, eyeLight, glint, makeMetalLib, specA } from '../lib/metal';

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
  abs,
  pow,
  exp,
  sin,
  cos,
  acos,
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
  positionLocal,
  normalLocal,
  cameraPosition,
  cameraViewMatrix,
  cameraProjectionMatrix,
  modelViewMatrix,
  modelWorldMatrix,
  frontFacing,
  dFdx,
  dFdy,
  fwidth,
  varying,
} = TSL as any;

const rxVec = (pIn: any, c: any, a: any) => {
  const p = pIn.sub(c);
  const s = sin(a);
  const k = cos(a);
  return vec3(p.x, p.y.mul(k).sub(p.z.mul(s)), p.y.mul(s).add(p.z.mul(k))).add(c);
};

const ryMat = (a: any) => {
  const s = sin(a);
  const c = cos(a);
  return mat3(c, 0.0, s.negate(), 0.0, 1.0, 0.0, s, 0.0, c);
};

const rxMat = (a: any) => {
  const s = sin(a);
  const c = cos(a);
  return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, s.negate(), c);
};

export interface FoeMatOpts {
  dent?: boolean;
  own?: boolean;
  propVert?: boolean;
  flagship?: boolean;
  turrets?: number[][];
  split?: number;
}

/** 1. 敵機／敵甲／旗艦／敵方外部模型材質（foe.frag + 對應頂點著色器） */
export function createFoeMat(U: Record<string, any>, opts: FoeMatOpts = {}) {
  const { dent = false, own = false, propVert = false, flagship = false, turrets = [[0, 0, 0], [0, 0, 0]], split = 0 } = opts;

  const aM = attribute('aM', 'float');
  const aN = attribute('aN', 'vec3');
  const aG = attribute('aG', 'vec3');
  const aE = attribute('aE', 'vec4');

  const vM = varying(float(0.0), 'vM');
  const vH = varying(float(0.0), 'vH');
  const vO = varying(vec3(0.0), 'vO');
  const vW = varying(vec3(0.0), 'vW');
  const vQ = varying(vec3(0.0), 'vQ');
  const vN = varying(vec3(0.0), 'vN');
  const vG = varying(vec3(0.0), 'vG');
  const vE = varying(vec4(0.0), 'vE');
  const vK = dent ? varying(float(0.0), 'vK') : null;
  const vC = own ? varying(vec4(0.0), 'vC') : null;
  const vUv = own ? varying(vec2(0.0), 'vUv') : null;

  const uDent = dent ? refU(U.uDent, 'vec4') : null;
  const uPd = flagship ? refArr(U.uPd, 'float') : null;
  const uPh = flagship ? refArr(U.uPh, 'float') : null;
  const uChg = flagship ? refU(U.uChg, 'float') : null;
  const uBk = flagship ? refU(U.uBk, 'float') : null;
  const uTy = flagship ? refU(U.uTy, 'vec2') : null;
  const uTc = flagship ? refU(U.uTc, 'vec2') : null;

  const vert = Fn(() => {
    vM.assign(aM);
    vO.assign(positionLocal);
    vE.assign(aE);
    if (own) {
      vC.assign(attribute('aC', 'vec4'));
      vUv.assign(uv());
    }

    if (propVert) {
      vH.assign(0.0);
      vQ.assign(vec3(0.0));
      const r = mat3(modelWorldMatrix);
      vN.assign(r.mul(aN));
      vG.assign(r.mul(aG));
      const w = modelWorldMatrix.mul(vec4(positionLocal, 1.0));
      vW.assign(w.xyz.sub(cameraPosition));
      return cameraProjectionMatrix.mul(cameraViewMatrix.mul(w));
    }

    if (flagship) {
      const aJ = attribute('aJ', 'float');
      const j = int(aJ.add(0.5));
      vH.assign(uPh.element(j));
      const qx = select(j.equal(int(6)), uChg, select(j.equal(int(2)), uTc.x, select(j.equal(int(3)), uTc.y, float(0.0))));
      vQ.assign(vec3(qx, 0.0, uPd.element(j)));
      const p = positionLocal.toVar();
      const r = glMat3(1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0).toVar();
      const t0 = vec3(turrets[0][0], turrets[0][1], turrets[0][2]);
      const t1 = vec3(turrets[1][0], turrets[1][1], turrets[1][2]);
      If(j.equal(int(2)).or(j.equal(int(3))), () => {
        const c = select(j.equal(int(2)), t0, t1);
        const rr = ryMat(select(j.equal(int(2)), uTy.x, uTy.y));
        r.assign(rr);
        p.assign(rr.mul(p.sub(c)).add(c));
      });
      If(uBk.greaterThan(0.0), () => {
        const frontHalf = j.equal(int(0)).or(j.equal(int(2))).or(j.equal(int(6)).and(p.z.lessThan(split)));
        const f = select(frontHalf, float(-1.0), float(1.0));
        const b = rxMat(f.mul(uBk).mul(-0.55)).mul(ryMat(f.mul(uBk).mul(0.2))).toVar();
        const c = vec3(0.0, -0.18, split);
        p.assign(b.mul(p.sub(c)).add(c).add(vec3(0.0, uBk.mul(uBk).mul(-0.22), f.mul(uBk).mul(0.34))));
        r.assign(b.mul(r));
        If(j.equal(int(6)).and(p.z.lessThan(-0.2)), () => {
          p.assign(c);
        });
      });
      const rW = mat3(modelWorldMatrix).mul(r);
      vN.assign(rW.mul(aN));
      vG.assign(rW.mul(aG));
      const w = modelWorldMatrix.mul(vec4(p, 1.0));
      vW.assign(w.xyz.sub(cameraPosition));
      return cameraProjectionMatrix.mul(cameraViewMatrix.mul(w));
    }

    // InstancedMesh 敵機／敵甲（modelWorldMatrix 已包含 instanceMatrix）
    const aJ = attribute('aJ', 'float');
    const aP = attribute('aP', 'vec4');
    const aQ = attribute('aQ', 'vec3');
    vH.assign(aP.w);
    vQ.assign(aQ);

    const c = select(
      aJ.greaterThan(0.5).and(aJ.lessThan(1.5)),
      vec3(-0.066, 0.05, 0.0),
      select(
        aJ.greaterThan(1.5).and(aJ.lessThan(2.5)),
        vec3(0.066, 0.05, 0.0),
        select(aJ.greaterThan(2.5), vec3(select(aJ.lessThan(3.5), float(-0.024), float(0.024)), -0.012, 0.0), vec3(0.0)),
      ),
    );
    const ang = select(
      aJ.greaterThan(0.5).and(aJ.lessThan(1.5)),
      aP.x,
      select(
        aJ.greaterThan(1.5).and(aJ.lessThan(2.5)),
        aP.y,
        select(aJ.greaterThan(2.5), aP.z.mul(select(aJ.lessThan(3.5), float(1.0), float(0.72))), float(0.0)),
      ),
    );
    const p = rxVec(positionLocal, c, ang).toVar();
    const r = mat3(modelWorldMatrix);
    if (dent) {
      const originW = modelWorldMatrix.mul(vec4(0.0, 0.0, 0.0, 1.0)).xyz;
      const vk = uDent.w.mul(step(length(originW.sub(uDent.xyz)), length(r.element(0)).mul(0.02)));
      vK.assign(vk);
      If(vk.greaterThan(0.0), () => {
        const k = vk;
        p.assign(vec3(p.x.mul(float(1.0).sub(k.mul(0.62).mul(exp(p.y.mul(p.y).mul(-90.0))))), p.y.mul(float(1.0).sub(k.mul(0.34))), p.z.mul(float(1.0).sub(k.mul(0.2)))));
        p.assign(mix(p, p.mul(float(0.075).div(max(length(p), 0.075))), k.mul(0.6)));
        p.addAssign(
          vec3(
            sin(positionLocal.y.mul(97.0).add(positionLocal.z.mul(61.0))),
            sin(positionLocal.z.mul(83.0).add(positionLocal.x.mul(47.0))),
            sin(positionLocal.x.mul(71.0).add(positionLocal.y.mul(59.0))),
          ).mul(k.mul(0.011)),
        );
      });
    }
    vN.assign(r.mul(rxVec(aN, vec3(0.0), ang)));
    vG.assign(r.mul(rxVec(aG, vec3(0.0), ang)));
    const w = modelWorldMatrix.mul(vec4(p, 1.0));
    vW.assign(w.xyz.sub(cameraPosition));
    return cameraProjectionMatrix.mul(cameraViewMatrix.mul(w));
  });

  const { envLight, envRough, worldDiffuse, uE, uSunW, uSunC } = makeMetalLib(U);
  const uTime = refU(U.uTime, 'float');
  const uLiv = refU(U.uLiv, 'float');
  const tMap = own ? refTex2D(U.tMap) : null;

  const frag = Fn(() => {
    // 預先於 uniform control flow 計算 dFdx / dFdy / fwidth / tMap
    const px = length(fwidth(vO)).mul(0.7);
    const dWx = dFdx(vW);
    const dWy = dFdy(vW);
    const ownMapCol = own ? tMap.sample(vUv).rgb : null;

    const V = normalize(vW).negate();
    const id = floor(vM.add(0.5));
    const tn = vM.sub(id).mul(2.86);
    const e = edgeD(vE);
    const w = vn(vO.mul(70.0));
    const fi = float(0.5).toVar();
    If(px.lessThan(0.002), () => {
      fi.assign(vn(vO.mul(230.0)));
    });
    const wr = edgeW(e.mul(0.55), px, w, fi).toVar();
    const n = edgeN(vN, vG, e, px).toVar();
    If(frontFacing.not(), () => {
      n.assign(n.negate());
    });

    if (dent) {
      If(vK.greaterThan(0.0), () => {
        const fRaw = normalize(cross(dWx, dWy));
        const f = select(dot(fRaw, V).lessThan(0.0), fRaw.negate(), fRaw);
        n.assign(normalize(mix(n, f, min(1.0, vK.mul(1.6)))));
        wr.assign(max(wr, vK.mul(smoothstep(0.52, 0.72, vn(vO.mul(95.0))))));
      });
    }

    const ln = edgeL(e, px, 0.004).toVar();
    const ro = float(0.5).toVar();
    const F0 = float(0.05).toVar();
    const met = float(0.0).toVar();
    const al = select(uLiv.lessThan(0.5), vec3(0.265, 0.046, 0.026), vec3(0.046, 0.072, 0.112))
      .mul(float(1.0).add(tn.mul(0.26)))
      .mul(float(0.74).add(w.mul(0.46)))
      .toVar();

    If(uLiv.greaterThan(1.5).and(id.equal(1.0)), () => {
      al.assign(vec3(0.3, 0.27, 0.205).mul(float(1.0).add(tn.mul(0.3))).mul(float(0.74).add(w.mul(0.42))));
      ro.assign(0.52);
    })
      .ElseIf(id.equal(1.0), () => {
        const st = vn(vO.mul(vec3(180.0, 180.0, 24.0)));
        al.assign(vec3(0.105, 0.105, 0.112).mul(float(0.7).add(st.mul(0.5))).mul(float(1.0).add(wr.mul(0.9))));
        ro.assign(float(0.44).sub(wr.mul(0.1)));
        F0.assign(0.44);
        met.assign(1.0);
        ln.mulAssign(0.5);
      })
      .Else(() => {
        If(id.equal(4.0).and(uLiv.greaterThan(1.5)), () => {
          al.assign(vec3(0.62, 0.34, 0.026).mul(float(0.8).add(w.mul(0.3))));
          ro.assign(0.42);
        }).ElseIf(id.equal(4.0), () => {
          al.assign(vec3(0.265, 0.225, 0.15).mul(float(1.0).add(tn.mul(0.2))).mul(float(0.78).add(w.mul(0.36))));
          ro.assign(0.56);
        });
        if (own) {
          If(vC.a.greaterThan(0.25), () => {
            al.assign(vC.rgb.mul(vC.rgb).mul(select(vC.a.greaterThan(0.75), ownMapCol, vec3(1.0))));
          });
        }
        al.assign(mix(al, vec3(0.115, 0.1, 0.095), wr.mul(0.9)));
        F0.assign(mix(F0, 0.42, wr));
        ro.assign(mix(ro, 0.4, wr));
        met.assign(wr.mul(0.6));
      });

    If(uLiv.greaterThan(1.5), () => {
      al.mulAssign(float(1.0).sub(smoothstep(0.9, 1.0, vQ.z).mul(0.7)));
    });
    al.assign(mix(al, vec3(0.62, 0.8, 0.92).mul(float(0.8).add(w.mul(0.4))), vQ.y.mul(0.85)));
    ro.assign(mix(ro, 0.12, vQ.y));
    met.mulAssign(float(1.0).sub(vQ.y));
    al.mulAssign(float(1.0).sub(vQ.z.mul(0.55).mul(smoothstep(0.35, 0.65, w))).mul(float(1.0).sub(ln.mul(0.5))));

    const nl = max(dot(n, uSunW), 0.0);
    const nv = max(dot(n, V), 0.02);
    const a = specA(n, ro);
    const h = normalize(uSunW.add(V));
    const R = reflect(V.negate(), n);
    const f0 = mix(vec3(1.0), al.mul(2.4).add(0.25), met).mul(F0);
    const e2 = ggxDirAlbedo(nv, ro);
    const gs = glint(f0, worldGain(f0, e2.x), max(dot(n, h), 0.0), nl, nv, max(dot(V, h), 0.0), a).mul(1.68);
    const fe = worldEnv(f0, e2);

    const c = al
      .mul(float(1.0).sub(met))
      .mul(uSunC.mul(nl).mul(2.2).add(worldDiffuse(uE.mul(n)).mul(2.7)).add(vec3(0.13, 0.125, 0.12).mul(nv).mul(0.75)))
      .add(uSunC.mul(min(gs, vec3(float(0.1).add(smoothstep(0.0, 0.35, nv).mul(0.8))))))
      .add(envRough(R, envLight(R, ro), ro).add(eyeLight(R, V).mul(met).mul(1.5)).mul(fe))
      .toVar();

    const m1 = float(1.0).sub(nv);
    c.addAssign(
      mix(select(uLiv.lessThan(0.5), vec3(0.55, 0.26, 0.16), vec3(0.4, 0.38, 0.33)), vec3(0.35, 0.8, 1.1), vQ.y)
        .mul(m1.mul(m1).mul(m1))
        .mul(0.42),
    );
    If(id.equal(2.0), () => {
      c.assign(vec3(2.6, 1.05, 0.3).mul(float(1.0).sub(vQ.y.mul(0.85))));
    });
    If(id.equal(3.0), () => {
      c.assign(
        mix(vec3(1.7, 1.25, 0.45), vec3(4.2, 1.3, 0.35).mul(float(1.2).add(sin(uTime.mul(40.0)).mul(0.5))), vQ.x).mul(
          float(1.0).sub(vQ.y.mul(0.8)),
        ),
      );
    });
    if (dent) {
      If(id.equal(2.0).or(id.equal(3.0)).and(vK.greaterThan(0.3)), () => {
        c.mulAssign(float(0.12).add(step(0.55, vn(vec3(uTime.mul(31.0), id, 0.0))).mul(0.88).mul(float(1.0).sub(vK))));
      });
      c.addAssign(vec3(1.7, 0.42, 0.07).mul(vK).mul(vK).mul(smoothstep(0.7, 0.86, vn(vO.mul(62.0).add(3.0)))).mul(0.8));
    }
    const em = select(
      uLiv.greaterThan(1.5),
      smoothstep(0.7, 0.92, vn(vO.mul(17.0)).mul(0.75).add(w.mul(0.35))).mul(0.8),
      smoothstep(0.6, 0.8, w),
    );
    c.addAssign(vec3(1.6, 0.4, 0.06).mul(vQ.z).mul(em).mul(float(0.6).add(sin(uTime.mul(9.0).add(vO.z.mul(50.0))).mul(0.4))));
    c.assign(mix(c, vec3(2.6, 2.3, 2.0), vH.mul(0.75)));
    return vec4(c, 1.0);
  });

  const mat = makeNodeMat({
    vertexNode: vert(),
    fragmentNode: frag(),
    uniforms: U,
    side: THREE.DoubleSide,
    transparent: true,
  });
  mat._wkFoeOpts = opts;
  return mat;
}

/** 2. 敵彈（foes.bm InstancedMesh） */
export function createFoeBoltMat() {
  const vN = varying(vec3(0.0), 'vN');
  const vV = varying(vec3(0.0), 'vV');

  const vert = Fn(() => {
    const w = modelWorldMatrix.mul(vec4(positionLocal, 1.0));
    vN.assign(normalize(mat3(modelWorldMatrix).mul(normalLocal)));
    vV.assign(normalize(cameraPosition.sub(w.xyz)));
    return cameraProjectionMatrix.mul(cameraViewMatrix.mul(w));
  });

  const frag = Fn(() => {
    const f = abs(dot(normalize(vN), vV));
    return vec4(mix(vec3(1.6, 0.34, 0.06), vec3(4.2, 2.6, 1.2), f.mul(f)), 1.0);
  });

  return makeNodeMat({
    vertexNode: vert(),
    fragmentNode: frag(),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/** 3. 護盾受擊波紋（foes.shell） */
export function createFoeShieldMat(U: Record<string, any>) {
  const uA = refU(U.uA, 'float');
  const uH = refU(U.uH, 'vec3');
  const uC = refU(U.uC, 'vec3');
  const uTime = refU(U.uTime, 'float');

  const vO = varying(vec3(0.0), 'vO');
  const vN = varying(vec3(0.0), 'vN');
  const vV = varying(vec3(0.0), 'vV');

  const vert = Fn(() => {
    vO.assign(positionLocal);
    const w = modelWorldMatrix.mul(vec4(positionLocal, 1.0));
    vN.assign(normalize(mat3(modelWorldMatrix).mul(normalLocal)));
    vV.assign(normalize(cameraPosition.sub(w.xyz)));
    return cameraProjectionMatrix.mul(cameraViewMatrix.mul(w));
  });

  const frag = Fn(() => {
    const f = float(1.0).sub(abs(dot(normalize(vN), vV)));
    const d = acos(clamp(dot(normalize(vO), uH), -1.0, 1.0));
    const r = float(1.0).sub(uA).mul(2.6);
    const dr = d.sub(r).mul(4.0);
    const w = exp(dr.mul(dr).negate());
    const n = vn(vO.mul(9.0).add(uTime));
    return vec4(uC.mul(pow(max(f, 0.0), 3.2).mul(0.26).add(w.mul(float(0.16).add(n.mul(0.5))))).mul(uA), 1.0);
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

/** 4. 光刃斬擊敵艦刀光（foes.cut） */
export function createFoeCutMat(U: Record<string, any>) {
  const uH = refU(U.uH, 'float');
  const q = varying(vec2(0.0), 'q');

  const vert = Fn(() => {
    q.assign(positionLocal.xy);
    return cameraProjectionMatrix.mul(modelViewMatrix.mul(vec4(positionLocal, 1.0)));
  });

  const frag = Fn(() => {
    const x = q.x.mul(0.5).add(0.5);
    const qx2 = float(1.0).sub(q.x.mul(q.x));
    const y = q.y.add(qx2.mul(0.42)).sub(0.25);
    const w = qx2.mul(0.16);
    const a = step(x, uH).mul(exp(x.sub(uH).mul(2.6))).mul(smoothstep(1.7, 1.0, uH));
    const yw = y.div(w.mul(0.22).add(0.004));
    const e = exp(yw.mul(yw).negate());
    const g = smoothstep(w, 0.0, abs(y.sub(0.05))).mul(0.35);
    return vec4(vec3(2.0, 3.2, 3.0).mul(e).add(vec3(0.2, 1.5, 1.3).mul(g)).mul(a).mul(smoothstep(1.0, 0.8, abs(q.x))), 1.0);
  });

  return makeNodeMat({
    vertexNode: vert(),
    fragmentNode: frag(),
    uniforms: U,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

/** 5. 旗艦主砲光柱（fort.ray） */
export function createFortRayMat(U: Record<string, any>) {
  const uA = refU(U.uA, 'float');
  const uF = refU(U.uF, 'float');
  const uTime = refU(U.uTime, 'float');

  const vN = varying(vec3(0.0), 'vN');
  const vV = varying(vec3(0.0), 'vV');
  const vZ = varying(float(0.0), 'vZ');

  const vert = Fn(() => {
    vZ.assign(positionLocal.z);
    const w = modelWorldMatrix.mul(vec4(positionLocal, 1.0));
    vN.assign(normalize(mat3(modelWorldMatrix).mul(vec3(positionLocal.xy, 0.0))));
    vV.assign(cameraPosition.sub(w.xyz));
    return cameraProjectionMatrix.mul(cameraViewMatrix.mul(w));
  });

  const frag = Fn(() => {
    const f0 = abs(dot(normalize(vN), normalize(vV)));
    const f = mix(0.6, f0.mul(f0).mul(float(0.8).add(sin(vZ.mul(90.0).sub(uTime.mul(70.0))).mul(0.2))), uF);
    const col = mix(vec3(1.5, 0.42, 0.08), vec3(3.6, 2.0, 0.8), f.mul(f).mul(uF))
      .mul(uA)
      .mul(mix(1.0, f, uF))
      .mul(smoothstep(0.0, 0.02, vZ))
      .mul(smoothstep(1.0, 0.8, vZ));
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
