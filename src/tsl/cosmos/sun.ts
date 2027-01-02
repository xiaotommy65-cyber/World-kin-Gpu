/* ───────────── 恆星：表面、光暈、吸積流與日冕環 ───────────── */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { makeNodeMat, modelWorldMatrix, positionLocal, refU } from '../helpers';
import { fbm, h33, rdg, vn } from '../lib/noise';
import { GLOW_OPTS, makeCz } from './dirs';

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
  mat3,
  floor,
  fract,
  abs,
  sqrt,
  pow,
  exp,
  sin,
  cos,
  asin,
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
  select,
  attribute,
  uv,
  cameraPosition,
  cameraViewMatrix,
  cameraProjectionMatrix,
  modelViewMatrix,
  varying,
} = TSL as any;

/** 7. sun.frag（恆星本體：主序星、紅巨星、白矮星、磁星） */
export function createSunBallMat(U: Record<string, any>) {
  const uC = refU(U.uC, 'vec3');
  const uTime = refU(U.uTime, 'float');
  const uNr = refU(U.uNr, 'float');
  const uFl = refU(U.uFl, 'float');
  const uK = refU(U.uK, 'int');

  const vO = varying(vec3(0.0), 'vSunO');
  const vN = varying(vec3(0.0), 'vSunN');
  const vV = varying(vec3(0.0), 'vSunV');

  const vert = Fn(() => {
    vO.assign(positionLocal);
    const q = positionLocal.toVar();
    If(uK.equal(int(1)), () => {
      q.mulAssign(
        float(1.0).add(
          float(0.075).mul(fbm(positionLocal.mul(1.7).add(vec3(0.0, uTime.mul(0.006), 3.0)), int(3)).sub(0.5)),
        ),
      );
    });
    const w = modelWorldMatrix.mul(vec4(q, 1.0));
    vN.assign(normalize(mat3(modelWorldMatrix).mul(positionLocal)));
    vV.assign(normalize(cameraPosition.sub(w.xyz)));
    return cameraProjectionMatrix.mul(cameraViewMatrix).mul(w);
  })();

  const heat: any = Fn(([t]: any) => {
    const pExp = mix(17.0, 3.2, smoothstep(0.0, 1.05, t)).mul(mix(1.0, 0.34, smoothstep(0.0, 0.25, uC.b.sub(uC.r))));
    return pow(max(uC, 0.0), vec3(pExp)).mul(mix(0.1, 1.55, t.mul(t)));
  });

  const sunCell: any = Fn(([p, T]: any) => {
    const i = floor(p);
    const f = p.sub(i);
    const a = float(9.0).toVar();
    const b = float(9.0).toVar();
    const k = float(0.0).toVar();
    Loop({ start: -1, end: 2, type: 'int', name: 'x' }, ({ x }: any) => {
      Loop({ start: -1, end: 2, type: 'int', name: 'y' }, ({ y }: any) => {
        Loop({ start: -1, end: 2, type: 'int', name: 'z' }, ({ z }: any) => {
          const g = vec3(float(x), float(y), float(z));
          const h = h33(i.add(g).add(0.5));
          const r = g
            .add(0.5)
            .add(sin(T.mul(float(0.6).add(h.z)).add(h.mul(6.28))).mul(0.38))
            .sub(f);
          const d = dot(r, r);
          If(d.lessThan(a), () => {
            b.assign(a);
            a.assign(d);
            k.assign(h.x);
          }).ElseIf(d.lessThan(b), () => {
            b.assign(d);
          });
        });
      });
    });
    return vec3(sqrt(a), sqrt(b).sub(sqrt(a)), k);
  });

  const frag = Fn(() => {
    const m = max(dot(normalize(vN), normalize(vV)), 0.0);
    const T = uTime;
    const out = vec3(0.0).toVar();

    If(uNr.lessThan(0.01), () => {
      out.assign(uC.mul(float(0.35).add(pow(m, 0.6).mul(0.65))).mul(4.0));
    })
      .ElseIf(uK.equal(int(1)), () => {
        const w = vO
          .add(
            vec3(
              vn(vO.mul(3.0).add(T.mul(0.02))),
              vn(vO.mul(3.0).add(9.0).sub(T.mul(0.017))),
              vn(vO.mul(3.0).add(21.0)),
            )
              .sub(0.5)
              .mul(0.34),
          )
          .add(
            vec3(vn(vO.mul(9.0)), vn(vO.mul(9.0).add(5.0)), vn(vO.mul(9.0).sub(5.0)))
              .sub(0.5)
              .mul(0.09),
          );
        const c1 = sunCell(w.mul(2.3), T.mul(0.045));
        const c2 = sunCell(w.mul(7.5).add(4.0), T.mul(0.1));
        const wall = smoothstep(0.0, 0.26, c1.y);
        const up = smoothstep(0.75, 0.05, c1.x).mul(wall);
        const big = fbm(vO.mul(1.3).add(vec3(0.0, T.mul(0.004), 7.0)), int(4));
        const fil = rdg(w.mul(6.0).add(T.mul(0.01)), int(5));
        const t = float(0.1)
          .add(up.mul(0.46).mul(float(0.35).add(c1.z.mul(0.9))))
          .add(big.sub(0.36).mul(0.62))
          .mul(mix(0.36, 1.0, wall))
          .add(
            smoothstep(0.55, 0.0, c2.x)
              .mul(0.17)
              .sub(smoothstep(0.3, 0.0, c2.y).mul(0.07))
              .mul(float(0.35).add(up)),
          )
          .add(fil.sub(0.42).mul(0.2))
          .add(
            rdg(w.mul(19.0).sub(T.mul(0.02)), int(4))
              .sub(0.42)
              .mul(0.2),
          )
          .add(vn(w.mul(70.0)).sub(0.5).mul(0.1));
        const tCl = clamp(t, 0.0, 1.2).mul(mix(0.3, 1.0, pow(m, 0.75)));
        const c0 = mix(vec3(0.085, 0.007, 0.002), vec3(0.62, 0.085, 0.016), smoothstep(0.0, 0.42, tCl));
        const c1m = mix(c0, vec3(1.35, 0.42, 0.085), smoothstep(0.34, 0.8, tCl));
        const c2m = mix(c1m, vec3(2.1, 1.15, 0.46), smoothstep(0.78, 1.15, tCl)).add(
          vec3(0.55, 0.06, 0.014)
            .mul(pow(max(float(1.0).sub(m), 0.0), 2.2))
            .mul(float(0.4).add(fil.mul(0.9))),
        );
        out.assign(mix(uC.mul(float(0.35).add(pow(m, 0.6).mul(0.65))).mul(3.0), c2m, uNr));
      })
      .ElseIf(uK.equal(int(2)), () => {
        const b = fbm(vO.mul(2.6).add(vec3(0.0, T.mul(0.03), 0.0)), int(4));
        const g = float(1.0).sub(
          abs(
            vn(vO.mul(26.0).add(T.mul(0.15)))
              .mul(2.0)
              .sub(1.0),
          ),
        );
        const c = mix(
          vec3(0.1, 0.24, 0.8),
          vec3(0.86, 1.12, 1.6),
          clamp(
            pow(m, 0.7).mul(
              float(0.42)
                .add(
                  smoothstep(0.25, 0.72, b)
                    .mul(0.48)
                    .mul(float(0.45).add(g.mul(0.55))),
                )
                .add(g.mul(0.22)),
            ),
            0.0,
            1.0,
          ),
        ).mul(mix(0.22, 0.55, pow(m, 0.6)));
        out.assign(mix(uC.mul(4.0), c, uNr));
      })
      .ElseIf(uK.equal(int(3)), () => {
        const w = vO.add(
          vec3(vn(vO.mul(5.0)), vn(vO.mul(5.0).add(9.0)), vn(vO.mul(5.0).sub(9.0)))
            .sub(0.5)
            .mul(0.4),
        );
        const e = sunCell(w.mul(2.7), float(0.0));
        const e2 = sunCell(w.mul(7.0), float(0.0));
        const ck = smoothstep(0.1, 0.0, e.y).add(smoothstep(0.09, 0.0, e2.y).mul(0.55));
        const pl = fbm(w.mul(9.0), int(4));
        const p = float(0.55).add(sin(T.mul(1.7).add(e.z.mul(6.28))).mul(0.45));
        const c = mix(vec3(0.035, 0.075, 0.062), vec3(0.17, 0.3, 0.24), pl)
          .mul(float(0.25).add(m.mul(0.75)))
          .mul(float(0.7).add(e.z.mul(0.6)))
          .add(
            mix(vec3(0.55, 1.75, 1.05), vec3(3.2, 0.75, 0.62), clamp(uFl, 0.0, 1.0))
              .mul(ck)
              .mul(float(0.35).add(p.mul(0.5)).add(uFl.mul(1.3))),
          )
          .add(
            vec3(0.5, 0.95, 0.7)
              .mul(smoothstep(0.8, 0.97, abs(vO.y)))
              .mul(float(0.7).add(pl.mul(0.6))),
          )
          .add(vec3(0.25, 0.8, 0.5).mul(pow(max(float(1.0).sub(m), 0.0), 3.0)));
        out.assign(mix(uC.mul(4.0), c, uNr));
      })
      .Else(() => {
        const a = vec3(
          vn(vO.mul(4.0).add(T.mul(0.03))),
          vn(vO.mul(4.0).add(9.0).sub(T.mul(0.025))),
          vn(vO.mul(4.0).add(21.0)),
        ).sub(0.5);
        const w = vO.add(a.mul(0.3)).add(
          vec3(vn(vO.mul(13.0).add(T.mul(0.06))), vn(vO.mul(13.0).add(5.0)), vn(vO.mul(13.0).sub(T.mul(0.05))))
            .sub(0.5)
            .mul(0.07),
        );
        const cell = float(1.0).sub(
          abs(
            vn(w.mul(30.0).add(vec3(0.0, T.mul(0.22), 0.0)))
              .mul(2.0)
              .sub(1.0),
          ),
        );
        const fine = float(1.0).sub(
          abs(
            vn(w.mul(82.0).sub(vec3(T.mul(0.4), 0.0, 0.0)))
              .mul(2.0)
              .sub(1.0),
          ),
        );
        const big = fbm(w.mul(3.2).add(vec3(T.mul(0.02), 0.0, T.negate().mul(0.015))), int(5));
        const str = rdg(vec3(w.x.mul(9.0), w.y.mul(21.0), w.z.mul(9.0)).add(a.mul(7.0)).add(T.mul(0.02)), int(4));
        const belt = smoothstep(0.62, 0.38, abs(vO.y)).mul(smoothstep(0.05, 0.16, abs(vO.y)));
        const sp = fbm(w.mul(7.5).add(vec3(3.0, 0.0, T.mul(0.006))), int(4))
          .mul(0.72)
          .add(belt.mul(0.3));
        const pen = smoothstep(0.7, 0.775, sp);
        const um = smoothstep(0.775, 0.815, sp);
        const act = smoothstep(0.55, 0.72, sp).mul(float(1.0).sub(pen));
        const t = float(0.3)
          .add(big.mul(0.5))
          .add(cell.mul(cell).mul(0.2))
          .add(fine.mul(0.1))
          .add(str.sub(0.42).mul(0.24))
          .add(
            act
              .mul(0.42)
              .mul(pow(max(str, 0.0), 1.5))
              .mul(1.6),
          )
          .toVar();
        t.assign(mix(t, float(0.34).add(str.mul(0.3)), pen.mul(0.85)));
        t.assign(mix(t, 0.05, um));
        t.mulAssign(mix(0.5, 1.0, pow(m, 0.55)));
        const fil = smoothstep(
          0.955,
          1.0,
          float(1.0).sub(
            abs(
              vn(vO.mul(3.1).add(40.0).add(T.mul(0.006)).add(a.mul(0.8)))
                .mul(2.0)
                .sub(1.0),
            ),
          ),
        ).mul(smoothstep(0.5, 0.62, vn(vO.mul(2.0).add(3.0))));
        t.mulAssign(float(1.0).sub(fil.mul(0.55)));
        const c = heat(clamp(t, 0.0, 1.25)).add(
          pow(max(uC, 0.0), vec3(9.0))
            .mul(pow(max(float(1.0).sub(m), 0.0), 4.0))
            .mul(0.9),
        );
        out.assign(
          mix(
            uC
              .mul(float(0.35).add(pow(m, 0.6).mul(0.65)))
              .mul(float(0.7).add(big.mul(0.4)))
              .mul(4.0),
            c,
            uNr,
          ),
        );
      });

    return vec4(out, 1.0);
  })();

  return makeNodeMat({ vertexNode: vert, fragmentNode: frag, uniforms: U });
}

/** 8. sun-glow.frag（恆星日冕、日珥與眩光） */
export function createSunGlowMat(U: Record<string, any>) {
  const uC = refU(U.uC, 'vec3');
  const uI = refU(U.uI, 'float');
  const uCo = refU(U.uCo, 'float');
  const uTime = refU(U.uTime, 'float');
  const uNr = refU(U.uNr, 'float');
  const uSz = refU(U.uSz, 'float');
  const uK = refU(U.uK, 'int');

  const vQ = varying(vec2(0.0), 'vSgQ');

  const vert = Fn(() => {
    const q = positionLocal.xy;
    vQ.assign(q);
    const m = modelViewMatrix.mul(vec4(0.0, 0.0, 0.0, 1.0)).toVar();
    m.xy.addAssign(q.mul(uSz));
    return cameraProjectionMatrix.mul(m);
  })();

  const frag = Fn(() => {
    const r = length(vQ);
    If(r.greaterThan(1.0), () => {
      Discard();
    });
    const hh = r.div(uCo).sub(1.0);
    const out = vec3(0.0).toVar();

    If(uK.equal(int(1)), () => {
      const u = vQ.div(max(r, 1e-4));
      const n = fbm(vec3(u.mul(1.7), uTime.mul(0.006)), int(4));
      const z = rdg(vec3(u.mul(3.2), hh.mul(1.6).sub(uTime.mul(0.008))), int(4));
      const e = max(hh, 0.0);
      const ex = smoothstep(0.0, 0.05, hh);
      const c = vec3(1.0, 0.17, 0.045)
        .mul(
          exp(e.negate().mul(float(26.0).sub(n.mul(14.0))))
            .mul(0.55)
            .add(
              exp(e.negate().mul(float(5.2).sub(n.mul(2.6))))
                .mul(0.2)
                .mul(float(0.35).add(z.mul(1.1)))
                .mul(ex),
            ),
        )
        .add(
          vec3(0.8, 0.26, 0.1)
            .mul(exp(e.negate().mul(1.7)))
            .mul(0.055),
        );
      out.assign(
        mix(
          vec3(1.0)
            .mul(smoothstep(uCo.mul(1.25), uCo.mul(0.8), r))
            .mul(4.0)
            .mul(uC)
            .add(uC.mul(exp(max(r.sub(uCo), 0.0).negate().mul(9.0))).mul(0.8)),
          c,
          uNr,
        )
          .mul(smoothstep(1.0, 0.45, r))
          .mul(uI)
          .mul(1.2),
      );
    }).Else(() => {
      const pr = float(0.0).toVar();
      If(
        uNr
          .greaterThan(0.0)
          .and(uK.equal(int(0)))
          .and(hh.greaterThan(-0.05)),
        () => {
          const u = vQ.div(max(r, 1e-4));
          const n = fbm(vec3(u.mul(3.2), uTime.mul(0.012)), int(4));
          const l = float(0.03).add(smoothstep(0.5, 0.72, n).mul(0.34));
          const z = rdg(vec3(u.mul(5.5), hh.mul(4.5).sub(uTime.mul(0.03))), int(4));
          pr.assign(
            pow(max(z, 0.0), 2.4)
              .mul(smoothstep(l, l.mul(0.2), hh))
              .mul(smoothstep(-0.03, 0.005, hh))
              .mul(smoothstep(0.47, 0.56, n))
              .mul(uNr),
          );
        },
      );
      const e = max(r.sub(uCo), 0.0);
      const g = uCo.mul(uCo).div(r.mul(r).add(uCo.mul(uCo).mul(0.6)));
      const rim = select(uK.equal(int(0)), vec3(1.4, 0.3, 0.1), vec3(1.0));
      const farTerm = mix(vec3(1.0), uC, 0.35)
        .mul(exp(e.negate().mul(26.0)).mul(2.2).add(g.mul(0.9)))
        .add(uC.mul(exp(e.negate().mul(7.0))).mul(0.16))
        .add(
          vec3(0.35, 0.62, 1.0).mul(
            exp(abs(vQ.y).negate().mul(110.0))
              .mul(exp(abs(vQ.x).negate().mul(2.6)))
              .mul(0.9)
              .add(exp(e.negate().mul(3.2)).mul(0.035)),
          ),
        );
      const nearTerm = uC
        .mul(exp(e.negate().mul(15.0)))
        .mul(0.42)
        .add(
          uC
            .mul(uC)
            .mul(uC)
            .mul(exp(e.negate().mul(4.5)))
            .mul(0.09),
        );
      out.assign(
        vec3(1.0)
          .mul(smoothstep(uCo.mul(1.25), uCo.mul(0.8), r))
          .mul(6.0)
          .mul(float(1.0).sub(uNr))
          .add(
            pow(max(uC, 0.0), vec3(3.0))
              .mul(vec3(3.4, 0.92, 0.26))
              .mul(pr)
              .mul(2.4),
          )
          .add(
            rim
              .mul(uC)
              .mul(exp(max(hh, 0.0).negate().mul(60.0)))
              .mul(uNr)
              .mul(0.5),
          )
          .add(mix(farTerm, nearTerm, uNr))
          .mul(smoothstep(1.0, 0.35, r))
          .mul(uI),
      );
    });
    return vec4(out, 1.0);
  })();

  return makeNodeMat({ vertexNode: vert, fragmentNode: frag, uniforms: U, ...GLOW_OPTS });
}

/** 10. 雙星氣流（suns.ts flow） */
export function createFlowMat(U: Record<string, any>) {
  const uEye = refU(U.uEye, 'vec3');
  const uUn = refU(U.uUn, 'float');
  const uP = refU(U.uP, 'vec3');
  const uQ = refU(U.uQ, 'vec3');
  const uN = refU(U.uN, 'vec3');
  const uRp = refU(U.uRp, 'float');
  const uRq = refU(U.uRq, 'float');
  const uCp = refU(U.uCp, 'vec3');
  const uCq = refU(U.uCq, 'vec3');
  const uTime = refU(U.uTime, 'float');
  const uA = refU(U.uA, 'float');
  const cz = makeCz(uEye, uUn);

  const vS = varying(vec2(0.0), 'vFlS');
  const vF = varying(float(0.0), 'vFlF');
  const vO = varying(vec3(0.0), 'vFlO');

  const pathAt: any = Fn(([u]: any) => {
    const x = normalize(uQ.sub(uP));
    const y = cross(uN, x);
    const a = uP.add(x.mul(uRp).mul(0.8));
    const w = float(2.35).add(max(u, 0.42).sub(0.42).div(0.58).mul(7.4));
    const r = uRq.mul(mix(1.95, 1.03, smoothstep(0.42, 1.0, u)));
    const hi = uQ.add(
      x
        .mul(cos(w))
        .sub(y.mul(sin(w)))
        .mul(r),
    );
    const b = uQ.add(
      x
        .mul(Math.cos(2.35))
        .sub(y.mul(Math.sin(2.35)))
        .mul(uRq)
        .mul(1.95),
    );
    const t = normalize(x.mul(-Math.sin(2.35)).sub(y.mul(Math.cos(2.35))));
    const c = b.sub(t.mul(distance(a, b)).mul(0.55));
    const s = clamp(u.div(0.42), 0.0, 1.0);
    const lo = mix(mix(a, c, s), mix(c, b, s), s);
    return select(u.greaterThan(0.42), hi, lo);
  });

  const vert = Fn(() => {
    const uUv = uv();
    const u = uUv.x;
    const g = uUv.y.mul(6.2831853);
    const p0 = pathAt(u);
    const t = normalize(pathAt(min(u.add(0.004), 1.0)).sub(pathAt(max(u.sub(0.004), 0.0))));
    const s = normalize(cross(t, uN));
    const r = mix(uRp.mul(0.4), uRq.mul(0.13), smoothstep(0.0, 0.36, u));
    const k = vec2(cos(g), sin(g));
    const n = s.mul(k.x).add(uN.mul(k.y));
    const p = p0.add(
      s
        .mul(k.x)
        .add(uN.mul(k.y).mul(mix(1.0, 0.5, smoothstep(0.2, 0.6, u))))
        .mul(r),
    );
    vS.assign(uUv);
    vO.assign(vec3(u.mul(9.0), k.mul(1.4)));
    vF.assign(abs(dot(n, normalize(uEye.sub(p)))));
    return cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(cz(p), 1.0));
  })();

  const frag = Fn(() => {
    const n = fbm(vec3(vO.x.mul(1.3).sub(uTime.mul(0.55)), vO.yz.mul(1.7)), int(4));
    const z = rdg(vec3(vO.x.mul(0.7).sub(uTime.mul(0.35)), vO.yz.mul(3.6)), int(4));
    const a = pow(max(vF, 0.0), 1.6)
      .mul(smoothstep(0.22, 0.72, n.mul(0.55).add(z.mul(0.55))))
      .mul(smoothstep(0.0, 0.05, vS.x))
      .mul(smoothstep(1.0, 0.84, vS.x));
    const col = mix(pow(max(uCp, 0.0), vec3(3.0)).mul(1.1), uCq.mul(1.2), smoothstep(0.15, 0.85, vS.x))
      .mul(a)
      .mul(float(1.0).add(vS.x.mul(0.9)))
      .mul(uA);
    return vec4(col, 1.0);
  })();

  return makeNodeMat({ vertexNode: vert, fragmentNode: frag, uniforms: U, ...GLOW_OPTS, side: THREE.DoubleSide });
}

/** 11. 磁星磁力線（suns.ts coils） */
export function createCoilsMat(U: Record<string, any>) {
  const uEye = refU(U.uEye, 'vec3');
  const uUn = refU(U.uUn, 'float');
  const uR = refU(U.uR, 'float');
  const uTw = refU(U.uTw, 'float');
  const uFl = refU(U.uFl, 'float');
  const uTime = refU(U.uTime, 'float');
  const uPxv = refU(U.uPxv, 'float');
  const uA = refU(U.uA, 'float');
  const uB1 = refU(U.uB1, 'mat3');
  const cz = makeCz(uEye, uUn);

  const aL = attribute('aL', 'vec4');
  const vS = varying(vec2(0.0), 'vCoS');
  const vK = varying(float(0.0), 'vCoK');
  const vH = varying(float(0.0), 'vCoH');
  const vC = varying(vec3(0.0), 'vCoC');

  const lineAt = (u: any) => {
    const L = aL.x;
    const s0 = asin(sqrt(float(1.0).div(L)));
    const th = mix(s0, float(3.14159265).sub(s0), u);
    const s = sin(th);
    const q = s.mul(s);
    const puff = float(1.0).add(uTw.mul(0.1).add(uFl.mul(0.22)).mul(q).mul(q));
    const r = L.mul(q).mul(puff);
    const twK = select(aL.w.lessThan(0.5), float(1.25), select(aL.w.lessThan(1.5), float(0.85), float(0.5)));
    const f = aL.y
      .add(
        uTw
          .mul(twK)
          .mul(cos(th))
          .mul(float(0.8).add(aL.z.mul(0.4))),
      )
      .add(
        uFl
          .mul(0.3)
          .mul(sin(u.mul(17.0).add(aL.z.mul(40.0))))
          .mul(q),
      );
    return uB1.mul(vec3(cos(f).mul(s).mul(r), cos(th).mul(r), sin(f).mul(s).mul(r))).mul(uR);
  };

  const vert = Fn(() => {
    const out = vec4(2.0, 2.0, 2.0, 1.0).toVar();
    const uUv = uv();
    const u = clamp(uUv.x, 0.001, 0.999);
    const P = lineAt(u);
    const a = cz(lineAt(max(u.sub(0.006), 0.0)));
    const b = cz(lineAt(min(u.add(0.006), 1.0)));
    const c = cz(P);
    const A = cameraViewMatrix.mul(vec4(a, 1.0));
    const B = cameraViewMatrix.mul(vec4(b, 1.0));
    const C = cameraViewMatrix.mul(vec4(c, 1.0)).toVar();
    vS.assign(vec2(u, uUv.y.mul(2.0).sub(1.0)));
    vH.assign(aL.z);
    vK.assign(0.0);
    vC.assign(vec3(0.0));
    If(C.z.lessThanEqual(-0.05), () => {
      const t0 = B.xy.div(B.z.negate()).sub(A.xy.div(A.z.negate()));
      const t = select(length(t0).greaterThan(1e-7), normalize(t0), vec2(1.0, 0.0));
      const r0 = uR
        .mul(float(0.05).add(aL.z.mul(0.055)))
        .mul(float(1.0).add(uFl.mul(1.2)))
        .div(uUn)
        .mul(length(c.sub(cameraPosition)))
        .div(max(length(P.sub(uEye).div(uUn)), 1e-4));
      const w = max(r0, C.z.negate().mul(uPxv).mul(1.6)).toVar();
      C.xy.addAssign(vec2(t.y.negate(), t.x).mul(uUv.y.mul(2.0).sub(1.0)).mul(w).mul(2.6));
      const layerK = select(aL.w.lessThan(0.5), float(1.0), select(aL.w.lessThan(1.5), float(0.62), float(0.34)));
      vK.assign(
        layerK
          .mul(min(1.0, r0.div(C.z.negate().mul(uPxv).mul(1.6)).mul(1.5).add(0.25)))
          .mul(smoothstep(0.15, 1.2, C.z.negate()))
          .mul(min(1.0, float(0.012).div(max(w.div(C.z.negate()), 1e-6)))),
      );
      vC.assign(mix(vec3(0.24, 0.92, 0.56), vec3(0.75, 1.25, 0.98), aL.z.mul(0.6)));
      out.assign(cameraProjectionMatrix.mul(C));
    });
    return out;
  })();

  const frag = Fn(() => {
    const y = vS.y.mul(vS.y);
    const g = exp(y.negate().mul(26.0))
      .mul(1.25)
      .add(exp(y.negate().mul(4.2)).mul(0.22))
      .sub(0.004);
    const s = select(vH.greaterThan(0.5), float(1.0), float(-1.0));
    const p = fract(
      vS.x
        .mul(1.5)
        .mul(s)
        .sub(uTime.mul(float(0.22).add(vH.mul(0.2))))
        .add(vH.mul(7.0)),
    );
    const pl = exp(p.negate().mul(7.0))
      .mul(smoothstep(0.0, 0.05, p))
      .mul(1.3)
      .add(0.3);
    const e1 = abs(vS.x.mul(2.0).sub(1.0));
    const e2 = e1.mul(e1);
    const ends = float(0.55).add(e2.mul(e2).mul(0.55));
    const c = mix(vC, vec3(2.3, 0.55, 0.5), clamp(uFl.mul(0.8).add(smoothstep(1.5, 2.6, uTw).mul(0.42)), 0.0, 1.0));
    return vec4(
      max(
        c
          .mul(g)
          .mul(
            pl
              .mul(ends)
              .mul(float(0.75).add(uTw.mul(0.35)))
              .add(uFl.mul(0.9)),
          )
          .mul(vK)
          .mul(uA),
        0.0,
      ),
      1.0,
    );
  })();

  return makeNodeMat({ vertexNode: vert, fragmentNode: frag, uniforms: U, ...GLOW_OPTS, side: THREE.DoubleSide });
}
