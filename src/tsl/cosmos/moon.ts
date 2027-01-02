/* ───────────── 衛星 ───────────── */
import * as TSL from 'three/tsl';
import { makeNodeMat, positionLocal, refArr, refTex2D, refU } from '../helpers';
import { fbm, h31, vn } from '../lib/noise';
import { hot } from '../lib/ramp';
import { mulTransposeMat3 } from './dirs';

const {
  Fn,
  If,
  Loop,
  Discard,
  float,
  int,
  vec2,
  vec3,
  vec4,
  floor,
  abs,
  sqrt,
  log2,
  sin,
  cos,
  dot,
  cross,
  length,
  distance,
  normalize,
  min,
  max,
  clamp,
  mix,
  smoothstep,
  dFdx,
  dFdy,
  attribute,
  uv,
  cameraPosition,
  cameraViewMatrix,
  cameraProjectionMatrix,
  screenCoordinate,
  varying,
} = TSL as any;

/** 2. 衛星（moon.vert + moon.frag） */
export function createMoonMat(U: Record<string, any>) {
  const tM = refTex2D(U.tM);
  const tG = refTex2D(U.tG);
  const uSh = refU(U.uSh, 'vec3');
  const uB0 = refU(U.uB0, 'vec3');
  const uB1 = refU(U.uB1, 'vec3');
  const uB2 = refU(U.uB2, 'vec3');
  const uSunW = refU(U.uSunW, 'vec3');
  const uV = refU(U.uV, 'vec3');
  const uSunC = refU(U.uSunC, 'vec3');
  const uC0 = refU(U.uC0, 'vec3');
  const uC1 = refU(U.uC1, 'vec3');
  const uFill = refU(U.uFill, 'vec3');
  const uFd = refU(U.uFd, 'vec3');
  const uRot = refU(U.uRot, 'mat3');
  const uOpen = refU(U.uOpen, 'float');
  const uRel = refU(U.uRel, 'float');
  const uT = refU(U.uT, 'float');
  const uLag = refU(U.uLag, 'float');
  const uR = refU(U.uR, 'float');
  const uHp = refU(U.uHp, 'float');
  const uDark = refU(U.uDark, 'float');
  const uHeat = refU(U.uHeat, 'float');
  const uNear = refU(U.uNear, 'float');
  const uFade = refU(U.uFade, 'float');
  const uSd = refArr(U.uSd, 'vec3');
  const uHit = refArr(U.uHit, 'vec4');

  const aS = attribute('aS', 'vec3');
  const aK = attribute('aK', 'vec2');
  const vUv = varying(vec2(0.0), 'vMnUv');
  const vO = varying(vec3(0.0), 'vMnO');
  const vS = varying(vec3(0.0), 'vMnS');
  const vV = varying(vec3(0.0), 'vMnV');
  const vU = varying(vec3(0.0), 'vMnU');
  const vP = varying(vec3(0.0), 'vMnP');
  const vI = varying(float(0.0), 'vMnI');

  const tw: any = Fn(([v, k, a]: any) => {
    const c = cos(a);
    return v
      .mul(c)
      .add(cross(k, v).mul(sin(a)))
      .add(k.mul(dot(k, v)).mul(float(1.0).sub(c)));
  });

  const vert = Fn(() => {
    const uUv = uv();
    vUv.assign(uUv);
    vO.assign(positionLocal);
    vI.assign(aK.x);
    const r = mix(float(1.0).add(tM.sample(uUv).level(1.0).a.sub(0.5).mul(uRel)), 0.42, aK.x);
    const a = uOpen.mul(aK.y.sub(0.5)).mul(5.0);
    const ax = normalize(aS.yzx.add(vec3(0.3, 0.1, 0.2)));
    const pv = aS.mul(0.7);
    const q0 = positionLocal.mul(uSh).mul(r);
    const q = tw(q0.sub(pv), ax, a)
      .add(pv)
      .add(aS.mul(uOpen).mul(float(0.3).add(aK.y.mul(0.8))));
    const s = max(uT.sub(uLag.mul(aK.y)), 0.0);
    const i = float(1.0).sub(s);
    const vp = uB0
      .mul(i.mul(i))
      .add(uB1.mul(2.0).mul(i).mul(s))
      .add(uB2.mul(s.mul(s)))
      .add(uRot.mul(q).mul(uR));
    vP.assign(vp);
    vS.assign(tw(mulTransposeMat3(uRot, uSunW), ax, a.negate()));
    vV.assign(tw(mulTransposeMat3(uRot, cameraPosition.sub(vp)), ax, a.negate()));
    vU.assign(tw(mulTransposeMat3(uRot, uV), ax, a.negate()));
    return cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(vp, 1.0));
  })();

  const trlLocal = (p: any, qIn: any, fVal: any, ft: any) => {
    const w = p.mul(p).toVar();
    w.assign(w.mul(w));
    w.assign(w.mul(w));
    w.divAssign(w.x.add(w.y).add(w.z));
    w.assign(max(w.sub(0.05), 0.0));
    w.divAssign(w.x.add(w.y).add(w.z));
    const q = qIn.mul(fVal);
    const l = max(ft.add(log2(float(fVal))), 0.0);
    const a = vec4(0.5).toVar();
    const b = vec4(0.5).toVar();
    const c = vec4(0.5).toVar();
    If(w.x.greaterThan(0.0), () => {
      a.assign(tG.sample(q.yz).level(l));
    });
    If(w.y.greaterThan(0.0), () => {
      b.assign(tG.sample(q.zx.add(0.37)).level(l));
    });
    If(w.z.greaterThan(0.0), () => {
      c.assign(tG.sample(q.xy.add(0.71)).level(l));
    });
    const m = a.a.mul(w.x).add(b.a.mul(w.y)).add(c.a.mul(w.z));
    const gx = a.gb.sub(0.5).mul(w.x);
    const gy = b.gb.sub(0.5).mul(w.y);
    const gz = c.gb.sub(0.5).mul(w.z);
    return {
      v: vec4(
        vec3(gy.y.add(gz.x), gx.x.add(gz.y), gx.y.add(gy.x)).mul(20.0),
        a.r.mul(w.x).add(b.r.mul(w.y)).add(c.r.mul(w.z)),
      ),
      m,
    };
  };

  const frag = Fn(() => {
    // 預先於統一控制流內計算導數與 tM 取樣（WGSL 規範）
    const p = normalize(vO);
    const dxP = dFdx(p);
    const dyP = dFdy(p);
    const ft = log2(max(dot(dxP, dxP).mul(dot(dyP, dyP)), 1e-24))
      .mul(0.25)
      .add(9.2);
    const mTex = tM.sample(vUv);

    If(
      uFade
        .lessThan(1.0)
        .and(h31(floor(vec3(screenCoordinate.x, screenCoordinate.y, screenCoordinate.x))).greaterThan(uFade)),
      () => {
        Discard();
      },
    );
    const S = normalize(vS);
    const V = normalize(vV);
    const far = mix(0.38, 1.0, smoothstep(0.25, 1.5, length(vV)));
    const out = vec3(0.0).toVar();

    If(vI.greaterThan(0.004), () => {
      const n = fbm(p.mul(7.0).add(vI.mul(3.0)), int(4));
      const k = abs(vn(p.mul(13.0).add(vI.mul(5.0))).sub(0.5));
      out.assign(
        uC1
          .mul(float(0.35).add(n))
          .mul(uSunC)
          .mul(float(0.1).add(max(dot(p, S), 0.0).mul(0.5)))
          .add(
            hot(
              vI
                .mul(0.62)
                .sub(0.1)
                .add(n.sub(0.5).mul(0.5))
                .add(smoothstep(0.1, 0.0, k).mul(vI).mul(0.3))
                .mul(uHeat)
                .mul(far),
            ),
          ),
      );
    }).Else(() => {
      const s = max(sqrt(max(float(1.0).sub(p.y.mul(p.y)), 0.0)), 0.05);
      const E = vec3(p.z, 0.0, p.x.negate()).div(s);
      const No = cross(p, E);
      const a1 = vn(p.mul(2.1).add(uC0.mul(9.0)));
      const a2 = vn(p.mul(5.3).add(4.0));
      const sea = smoothstep(0.46, 0.62, a1.mul(0.7).add(a2.mul(0.3)));
      const g = mTex.rg.sub(0.5).mul(2.0);
      const N = p
        .sub(
          E.mul(g.x)
            .add(No.mul(g.y))
            .mul(float(1.0).sub(sea.mul(0.35))),
        )
        .toVar();
      const al = mix(1.0, 0.56, sea)
        .mul(float(0.62).add(mTex.b.mul(0.76)))
        .toVar();
      const c = mix(uC0, uC1, clamp(a2.mul(1.5).sub(0.35), 0.0, 1.0));
      If(uNear.greaterThan(0.01), () => {
        const r1 = trlLocal(p, p, 3.1, ft);
        const r2 = trlLocal(p.zxy, p.zxy, 17.0, ft);
        const b = r1.v.xyz.mul(0.05).add(r2.v.xyz.yzx.mul(0.035));
        N.subAssign(b.sub(p.mul(dot(b, p))).mul(uNear));
        al.mulAssign(float(1.0).add(uNear.mul(r1.m.sub(0.5).mul(0.5).add(r2.m.sub(0.5).mul(0.7)))));
      });
      N.assign(normalize(N));
      const sd = dot(p, S);
      const nl0 = max(dot(N, S), 0.0);
      const nv = max(dot(N, V), 0.0);
      const nl = nl0
        .mul(mix(1.0, float(1.75).div(float(1.0).add(nv.div(max(nl0, 0.06)))), 0.55))
        .mul(smoothstep(-0.03, 0.1, sd));
      const sc = float(0.0).toVar();
      const ht = float(0.0).toVar();
      Loop(6, ({ i }: any) => {
        const h = uHit.element(i);
        If(h.w.greaterThan(0.0), () => {
          const x = distance(p, h.xyz)
            .add(a2.sub(0.5).mul(0.1))
            .add(vn(p.mul(17.0)).sub(0.5).mul(0.05));
          sc.assign(max(sc, smoothstep(0.34, 0.1, x)));
          ht.assign(max(ht, smoothstep(min(h.w, 1.0).mul(0.17).add(0.02), 0.0, x).mul(h.w).mul(0.8)));
        });
      });
      al.mulAssign(float(1.0).sub(sc.mul(0.78)));
      const col = c
        .mul(al)
        .mul(
          uSunC
            .mul(nl)
            .mul(1.55)
            .mul(mix(vec3(0.05, 0.014, 0.008), vec3(1.0), uDark))
            .add(uFill.mul(max(dot(N, uFd), 0.0)))
            .add(vec3(0.013, 0.017, 0.024)),
        )
        .toVar();
      If(uHp.greaterThan(0.01), () => {
        const q = normalize(
          p.add(sin(p.yzx.mul(9.0).add(vec3(1.0, 2.0, 3.0))).mul(0.09)).add(sin(p.zxy.mul(21.0)).mul(0.05)),
        );
        const d1 = float(-2.0).toVar();
        const d2 = float(-2.0).toVar();
        Loop(14, ({ i }: any) => {
          const dd = dot(q, uSd.element(i));
          If(dd.greaterThan(d1), () => {
            d2.assign(d1);
            d1.assign(dd);
          }).ElseIf(dd.greaterThan(d2), () => {
            d2.assign(dd);
          });
        });
        const k = smoothstep(1.02, 0.5, vn(p.mul(2.7).add(7.0)).add(float(1.0).sub(uHp).mul(1.1))).mul(uHp);
        const e = d1.sub(d2).div(float(0.007).add(k.mul(uHp).mul(0.02)));
        col.mulAssign(float(1.0).sub(k.mul(smoothstep(4.0, 0.6, e)).mul(0.75)));
        ht.assign(max(ht, smoothstep(1.0, 0.0, e).mul(k).mul(0.74).mul(uHeat)));
      });
      const en0 = max(dot(N, vU), 0.0);
      const en = en0.mul(en0).mul(smoothstep(1.75, 1.05, length(vP)));
      out.assign(
        col.add(
          hot(
            max(
              ht,
              en.mul(
                float(0.25)
                  .add(a2.mul(0.55))
                  .add(vn(p.mul(9.0)).mul(0.25)),
              ),
            ).mul(far),
          ),
        ),
      );
    });
    return vec4(out, 1.0);
  })();

  return makeNodeMat({ vertexNode: vert, fragmentNode: frag, uniforms: U });
}
