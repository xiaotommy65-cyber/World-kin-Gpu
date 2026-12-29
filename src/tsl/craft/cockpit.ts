/* ───────────── 第一人稱駕駛艙與機甲頭盔外殼（M3 TSL 轉譯：cockpit.frag + uPm[6]） ───────────── */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { makeNodeMat, refArr, refFlatVec3, refTex2D, refU } from '../helpers';
import { vn } from '../lib/noise';
import { makeWorldLight } from '../lib/worldlight';
import { film } from '../lib/film';
import { plasma } from '../lib/plasma';

const {
  Fn,
  If,
  float,
  int,
  vec2,
  vec3,
  vec4,
  floor,
  abs,
  pow,
  exp,
  sin,
  atan,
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
  positionLocal,
  cameraProjectionMatrix,
  modelViewMatrix,
  dFdx,
  dFdy,
  fwidth,
  varying,
} = TSL as any;

/** 共用座艙頂點變換（uPm[6] 活動件矩陣） */
function makeCockpitVert(U: Record<string, any>) {
  const aM = attribute('aM', 'float');
  const aP = attribute('aP', 'float');
  const aQ = attribute('aQ', 'vec2');
  const uPm = refArr(U.uPm, 'mat4');

  const vM = varying(float(0.0), 'vM');
  const vQ = varying(vec2(0.0), 'vQ');
  const vO = varying(vec3(0.0), 'vO');
  const vV = varying(vec3(0.0), 'vV');

  const vert = Fn(() => {
    vM.assign(aM);
    vQ.assign(aQ);
    vO.assign(positionLocal);
    const p = modelViewMatrix.mul(uPm.element(int(aP.add(0.5))).mul(vec4(positionLocal, 1.0)));
    vV.assign(p.xyz);
    return cameraProjectionMatrix.mul(p);
  });

  return { vert, vM, vQ, vO, vV };
}

/** 1. 座艙／目鏡／頭盔外殼主材質（cockpit.frag） */
export function createCockpitMat(U: Record<string, any>, opts: { pike?: boolean } = {}) {
  const { pike = false } = opts;
  const { vert, vM, vQ, vO, vV } = makeCockpitVert(U);
  const { worldDiffuse, worldSpec } = makeWorldLight(U);

  const uSunV = refU(U.uSunV, 'vec3');
  const uSunC = refU(U.uSunC, 'vec3');
  const uE = refU(U.uE, 'mat3');
  const uWL_In = refFlatVec3(U.uWL_In);
  const uCh = refU(U.uCh, 'float');
  const uTime = refU(U.uTime, 'float');
  const uWarn = refU(U.uWarn, 'float');
  const uLit = refU(U.uLit, 'float');
  const t0 = refTex2D(U.t0);
  const t1 = refTex2D(U.t1);
  const t2 = refTex2D(U.t2);
  const uV = refArr(U.uV, 'float');
  const uPl = pike ? refU(U.uPl, 'vec2') : null;

  const dial = Fn(([k, q]: any) => {
    const p = q.mul(2.0).sub(1.0);
    const r = length(p);
    const s0 = t0.sample(q).level(0.0).rgb;
    const s1 = t1.sample(q).level(0.0).rgb;
    const s2 = t2.sample(q).level(0.0).rgb;
    const raw = select(k.equal(int(0)), s0, select(k.equal(int(1)), s1, s2));
    const c = pow(max(raw, vec3(0.0)), vec3(2.2)).toVar();
    const a = atan(p.x, p.y);
    const x = a.div(3.14159265).add(0.75).div(1.5);
    const on = step(x, uV.element(k)).mul(step(0.0, x)).mul(step(0.74, r)).mul(step(r, 0.86));
    c.addAssign(vec3(1.25, 0.36, 0.06).mul(on));
    const g = smoothstep(0.02, 0.0, abs(p.y.sub(p.x.mul(0.5)).sub(0.42)).sub(0.1))
      .mul(0.035)
      .mul(step(r, 0.95));
    return c.mul(1.02).add(g);
  });

  const frag = Fn(() => {
    // 預先於 uniform control flow 計算全部 dFdx / dFdy / fwidth
    const dxV = dFdx(vV);
    const dyV = dFdy(vV);
    const px = length(fwidth(vO)).mul(0.7);
    const dQx = vec2(dFdx(vQ.x), dFdy(vQ.x));
    const dQy = vec2(dFdx(vQ.y), dFdy(vQ.y));

    const V = normalize(vV).negate();
    const nRaw = normalize(cross(dxV, dyV));
    const n = select(dot(nRaw, V).lessThan(0.0), nRaw.negate(), nRaw).toVar();
    const id = floor(vM.add(0.5));

    // 先算四種內裝料的 H 與其導數（保持在 uniform control flow 內，避免 WGSL 報錯）
    const e = min(vQ.x, vQ.y);
    const lo = vn(vO.mul(vec3(13.0, 13.0, 7.0)));
    const md = vn(vO.mul(47.0));
    const fd = smoothstep(0.0024, 0.0007, px);
    const fi = mix(0.5, vn(vO.mul(select(id.equal(2.0), vec3(38.0, 240.0, 240.0), vec3(170.0)))), fd);
    const H = select(
      id.lessThan(0.5).or(id.equal(3.0)),
      fi.sub(0.5).mul(0.00013),
      select(
        id.lessThan(1.5),
        fi.sub(0.5).mul(0.00018),
        select(id.lessThan(2.5), fi.sub(0.5).mul(0.0001), float(0.0)),
      ),
    );
    const dHx = dFdx(H);
    const dHy = dFdy(H);

    const out = vec4(0.0, 0.0, 0.0, 1.0).toVar();

    If(id.greaterThan(11.5), () => {
      // 頭盔面罩玻璃防眩鍍膜
      const k = vQ.x;
      const s0 = max(dot(normalize(vV.xy), uSunV.xy), 0.0);
      const g = smoothstep(0.0, 1.0, k);
      const s = s0.mul(s0).mul(smoothstep(-0.35, 0.25, uSunV.z.negate()));
      const col = mix(film(475.0, 1.0), film(600.0, 1.0).mul(vec3(1.0, 0.8, 0.65)), smoothstep(0.75, 1.0, k).mul(0.7)).mul(uSunC);
      out.assign(vec4(col, g.mul(g).mul(0.34).mul(s).mul(s)));
    })
      .ElseIf(id.greaterThan(10.5), () => {
        const k = vQ.x;
        const y = abs(sin(vQ.y.mul(6.2831853 * 2.0)));
        const tint = mix(vec3(0.08, 0.34, 0.86), vec3(2.0, 0.35, 0.06), uWarn.mul(step(0.0, sin(uTime.mul(18.0)))));
        const glow = exp(k.sub(0.62).mul(5.0).mul(k.sub(0.62).mul(5.0)).negate());
        out.assign(vec4(tint.mul(uLit).mul(glow).mul(float(0.25).add(y.mul(y).mul(0.75))).mul(0.6), smoothstep(0.0, 1.0, k)));
      })
      .ElseIf(id.greaterThan(9.5), () => {
        const tint = mix(vec3(0.4, 0.8, 1.45), vec3(2.2, 0.5, 0.1), uWarn.mul(step(0.0, sin(uTime.mul(18.0)))));
        out.assign(vec4(tint.mul(uLit), 1.0));
      })
      .ElseIf(id.greaterThan(6.5), () => {
        out.assign(vec4(dial(int(id).sub(int(7)), vQ), 1.0));
      })
      .Else(() => {
        const m = float(0.0).toVar();
        const ro = float(0.5).toVar();
        const F0 = float(0.045).toVar();
        const ao = float(1.0).toVar();
        const wr = float(0.0).toVar();
        const al = vec3(0.06, 0.071, 0.077).toVar();

        If(id.lessThan(0.5).or(id.equal(3.0)), () => {
          al.assign(select(id.lessThan(0.5), mix(vec3(0.06, 0.071, 0.077), vec3(0.082, 0.094, 0.099), lo), vec3(0.6, 0.125, 0.016).mul(float(0.8).add(lo.mul(0.3)))));
          ro.assign(float(0.5).add(md.sub(0.5).mul(0.2)).sub(smoothstep(0.55, 0.85, lo).mul(0.16)));
          const q = md
            .mul(0.6)
            .add(fi.mul(0.3))
            .add(lo.mul(0.3))
            .sub(0.52)
            .sub(e.mul(70.0))
            .sub(smoothstep(0.02, 0.005, vQ.x.add(vQ.y)).mul(0.4));
          const sf = float(0.06).add(px.mul(40.0));
          al.assign(mix(al, vec3(0.034, 0.033, 0.031), smoothstep(float(-0.12).sub(sf), 0.0, q).mul(0.55)));
          wr.assign(smoothstep(float(0.04).sub(sf), float(0.06).add(sf), q).mul(0.8));
          al.assign(mix(al, vec3(0.17, 0.178, 0.18), wr));
          F0.assign(mix(F0, 0.42, wr));
          ro.assign(mix(ro, 0.34, wr));
        })
          .ElseIf(id.lessThan(1.5), () => {
            al.assign(vec3(0.015, 0.017, 0.018).mul(float(0.75).add(lo.mul(0.5))));
            ro.assign(float(0.74).add(md.sub(0.5).mul(0.12)));
            F0.assign(0.035);
            ao.assign(mix(0.25, 1.0, smoothstep(0.0, 0.007, e)));
          })
          .ElseIf(id.lessThan(2.5), () => {
            al.assign(vec3(0.17, 0.18, 0.182).mul(float(0.8).add(fi.mul(0.4))));
            ro.assign(float(0.32).add(lo.sub(0.5).mul(0.18)).add(fi.sub(0.5).mul(0.1)));
            F0.assign(0.46);
          })
          .Else(() => {
            al.assign(vec3(0.02));
            ro.assign(0.6);
            m.assign(select(id.lessThan(4.5), float(1.0), select(id.lessThan(5.5), float(2.0), float(3.0))));
          });

        // 高度與倒角法線擾動
        const g1 = cross(dyV, n);
        const g2 = cross(n, dxV);
        const D = dot(dxV, g1);
        const invD = select(abs(D).greaterThan(1e-14), float(1.0).div(D), float(0.0));
        const bn = g1.mul(dHx).add(g2.mul(dHy)).mul(invD);
        const dq = select(vQ.x.lessThan(vQ.y), dQx, dQy);
        const ge = g1.mul(dq.x).add(g2.mul(dq.y)).mul(invD);
        const bw = float(0.004).add(px.mul(1.2));
        n.assign(
          normalize(
            n
              .sub(bn.mul(fd))
              .sub(
                ge
                  .div(max(length(ge), 1e-5))
                  .mul(0.6)
                  .mul(smoothstep(bw, 0.0, e))
                  .mul(step(e, bw))
                  .mul(min(1.0, float(0.0016).div(px))),
              ),
          ),
        );

        const d = max(dot(n, uSunV), 0.0);
        const nv = max(dot(n, V), 0.02);
        const sh = smoothstep(-0.25, 0.35, uSunV.z.negate().add(0.25)).mul(0.55).add(smoothstep(0.0, 0.6, n.y).mul(0.45));
        const f1 = float(1.0).sub(nv);
        const f5 = f1.mul(f1).mul(f1).mul(f1).mul(f1);

        const c = al
          .mul(uSunC.mul(d).mul(1.9).mul(sh).add(worldDiffuse(uE.mul(n)).mul(2.0).add(uWL_In).mul(ao)))
          .toVar();
        const h = normalize(uSunV.add(V));
        const A = ro.mul(ro);
        const A2 = A.mul(A);
        const nh = max(dot(n, h), 0.0);
        const qSpec = nh.mul(nh).mul(A2.sub(1.0)).add(1.0);
        c.addAssign(uSunC.mul(min(A2.div(qSpec.mul(qSpec)).mul(F0).mul(0.5), 2.5)).mul(d).mul(sh));
        c.addAssign(worldSpec(uE.mul(reflect(V.negate(), n)), ro).mul(F0.add(float(1.0).sub(F0).mul(f5).mul(float(1.0).sub(ro)))).mul(ao));
        c.addAssign(al.mul(vec3(3.4, 1.5, 0.5)).mul(uCh).mul(max(dot(n, normalize(vec3(0.0, -0.25, -1.0).sub(vO.mul(0.3)))), 0.0)).mul(1.6));

        If(m.greaterThan(0.5).and(m.lessThan(1.5)), () => {
          c.assign(
            vec3(1.9, 1.2, 0.55)
              .mul(float(0.55).add(sin(uTime.mul(2.0).add(vO.x.mul(90.0))).mul(0.15)))
              .add(vec3(2.6, 0.5, 0.1).mul(uWarn).mul(step(0.0, sin(uTime.mul(18.0))))),
          );
        });
        If(m.greaterThan(1.5).and(m.lessThan(2.5)), () => {
          c.assign(vec3(0.85, 1.05, 1.0).mul(0.75));
        });
        If(m.greaterThan(2.5), () => {
          c.assign(vec3(2.6, 0.62, 0.1));
        });

        if (pike) {
          const b = vn(vec3(vO.xy.mul(22.0), vO.z.mul(16.0).add(uTime.mul(2.4))));
          const f = float(1.0).sub(max(dot(n, V), 0.0));
          const ht = clamp(uPl.x.sub(1.0), 0.0, 2.0);
          If(id.equal(2.0), () => {
            c.assign(plasma(min(float(0.7).add(ht.mul(0.5)), 1.7)).mul(float(0.4).add(b.mul(0.4))).mul(uPl.y));
          });
          c.addAssign(
            plasma(float(0.12).add(ht.mul(0.3)))
              .mul(f.mul(f).mul(0.7))
              .add(plasma(float(0.8).add(ht.mul(0.45))).mul(smoothstep(0.5, 0.85, b)).mul(0.16))
              .mul(uPl.y)
              .mul(min(uPl.x, 1.0)),
          );
        }

        out.assign(vec4(c, 1.0));
      });

    return out;
  });

  return makeNodeMat({
    vertexNode: vert(),
    fragmentNode: frag(),
    uniforms: U,
    side: THREE.DoubleSide,
    transparent: true,
  });
}

/** 2. 座艙深度遮罩材質（取代 gl.depthRange，同步套用 uPm[6] 頂點變換並壓在最近深度面 0.0） */
export function createCockpitMaskMat(U: Record<string, any>) {
  const { vert } = makeCockpitVert(U);
  return makeNodeMat({
    vertexNode: vert(),
    fragmentNode: vec4(0.0, 0.0, 0.0, 0.0),
    depthNode: float(0.0),
    uniforms: U,
    side: THREE.DoubleSide,
    colorWrite: false,
    depthTest: false,
    depthWrite: true,
  });
}
