/* ───────────── 無縫細節貼圖與立體雲團烘焙（detail.frag + puff.frag 轉譯） ───────────── */
import * as TSL from 'three/tsl';
import { makePassMat, passUV, refU } from '../helpers';

const {
  Fn,
  If,
  Loop,
  float,
  vec2,
  vec3,
  vec4,
  floor,
  fract,
  mod,
  dot,
  mix,
  min,
  max,
  abs,
  sqrt,
  cos,
  sin,
  clamp,
  step,
  smoothstep,
} = TSL as any;

const g2: any = /*@__PURE__*/ Fn(([p]: any) => {
  const q = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.1030, 0.0973))).toVar();
  q.addAssign(dot(q, q.yzx.add(33.33)));
  const a = fract(q.x.add(q.y).mul(q.z)).mul(6.2831853);
  return vec2(cos(a), sin(a));
}).setLayout({ name: 'wk_g2', type: 'vec2', inputs: [{ name: 'p', type: 'vec2' }] });

const gn: any = /*@__PURE__*/ Fn(([x, n, s]: any) => {
  const i = floor(x);
  const f = x.sub(i);
  const u = f.mul(f).mul(f).mul(f.mul(f.mul(6.0).sub(15.0)).add(10.0));
  const a = mod(i, n).add(s);
  const b = mod(i.add(1.0), n).add(s);
  return float(0.5).add(
    float(0.72).mul(
      mix(
        mix(dot(g2(a), f), dot(g2(vec2(b.x, a.y)), f.sub(vec2(1.0, 0.0))), u.x),
        mix(dot(g2(vec2(a.x, b.y)), f.sub(vec2(0.0, 1.0))), dot(g2(b), f.sub(1.0)), u.x),
        u.y,
      ),
    ),
  );
}).setLayout({
  name: 'wk_gn',
  type: 'float',
  inputs: [
    { name: 'x', type: 'vec2' },
    { name: 'n', type: 'float' },
    { name: 's', type: 'float' },
  ],
});

const h3_2: any = /*@__PURE__*/ Fn(([p]: any) => {
  const q = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.1030, 0.0973))).toVar();
  q.addAssign(dot(q, q.yxz.add(33.33)));
  return fract(q.xxy.add(q.yzz).mul(q.zyx));
}).setLayout({ name: 'wk_h3_2', type: 'vec3', inputs: [{ name: 'p', type: 'vec2' }] });

const roof: any = /*@__PURE__*/ Fn(([u, n, s, w]: any) => {
  const x = u.mul(n);
  const i = floor(x);
  const f = x.sub(i).toVar();
  const h = h3_2(mod(i, n).add(s)).toVar();
  If(h.z.greaterThan(0.5), () => {
    const c = float(0.35).add(float(0.3).mul(h.x));
    const k = step(c, f.x).toVar();
    f.x.assign(TSL.select(k.greaterThan(0.5), f.x.sub(c).div(float(1.0).sub(c)), f.x.div(c)));
    h.assign(h3_2(mod(i, n).add(s).add(float(7.0).mul(float(1.0).add(k)))));
  });
  const e = min(f, float(1.0).sub(f));
  return vec2(smoothstep(w, w.mul(2.2), min(e.x, e.y)).mul(float(0.25).add(float(0.75).mul(h.y))), h.x);
}).setLayout({
  name: 'wk_roof',
  type: 'vec2',
  inputs: [
    { name: 'u', type: 'vec2' },
    { name: 'n', type: 'float' },
    { name: 's', type: 'float' },
    { name: 'w', type: 'float' },
  ],
});

const gem: any = /*@__PURE__*/ Fn(([u, n, s]: any) => {
  const x = u.mul(n);
  const i = floor(x);
  const f = x.sub(i);
  const r = vec2(0.0).toVar();
  const a = float(9.0).toVar();
  const k = vec3(0.0).toVar();
  Loop({ start: -1, end: 2, type: 'int', name: 'y' }, ({ y }: any) => {
    Loop({ start: -1, end: 2, type: 'int', name: 'z' }, ({ z }: any) => {
      const g = vec2(float(z), float(y));
      const h = h3_2(mod(i.add(g), n).add(s));
      const d = g.add(h.xy).sub(f);
      const l = dot(d, d);
      If(l.lessThan(a), () => {
        a.assign(l);
        r.assign(d);
        k.assign(h);
      });
    });
  });
  return vec2(
    float(0.5)
      .add(dot(r, h3_2(k.xy.mul(91.0).add(s)).xy.sub(0.5)).mul(1.5))
      .add(k.z.sub(0.5).mul(0.25)),
    k.z,
  );
}).setLayout({
  name: 'wk_gem',
  type: 'vec2',
  inputs: [
    { name: 'u', type: 'vec2' },
    { name: 'n', type: 'float' },
    { name: 's', type: 'float' },
  ],
});

export function createDetailMat(uniforms: { uKind: { value: number } }) {
  const uKind = refU(uniforms.uKind, 'float');

  const H: any = Fn(([uIn]: any) => {
    const u = uIn.add(vec2(gn(uIn.mul(4.0), 4.0, 71.0), gn(uIn.mul(4.0), 4.0, 93.0)).sub(0.5).mul(0.16)).toVar();
    const n = float(5.0).toVar();
    const a = float(0.5).toVar();
    const s = float(0.0).toVar();
    const w = float(0.0).toVar();
    const c = float(1.0).toVar();
    Loop(6, ({ i }: any) => {
      const o = float(i).mul(37.0);
      const v = gn(u.mul(n), n, o).toVar();
      If(uKind.greaterThan(0.5), () => {
        v.assign(float(1.0).sub(abs(v.mul(2.0).sub(1.0))));
        v.assign(v.mul(v).mul(c));
        c.assign(clamp(v.mul(1.5), 0.0, 1.0));
      });
      s.addAssign(a.mul(v));
      w.addAssign(a);
      a.mulAssign(0.5);
      n.mulAssign(2.0);
    });
    return s.div(w);
  });

  const HK: any = Fn(([u]: any) => {
    const out = vec2(0.0).toVar();
    If(uKind.greaterThan(2.5), () => {
      const a = gem(u, 6.0, 11.0);
      const b = gem(u, 15.0, 37.0);
      const c = gem(u, 37.0, 71.0);
      out.assign(
        vec2(
          a.x.mul(0.55).add(b.x.mul(0.3)).add(c.x.mul(0.15)),
          a.y.mul(0.4).add(b.y.mul(0.35)).add(c.y.mul(0.25)),
        ),
      );
    }).Else(() => {
      const a = roof(u, 6.0, 5.0, 0.035);
      const b = roof(u, 17.0, 31.0, 0.06);
      const c = roof(u, 43.0, 67.0, 0.09);
      out.assign(
        vec2(
          a.x.mul(0.42).add(b.x.mul(0.36).mul(step(0.1, a.x))).add(c.x.mul(0.22)),
          a.y.mul(0.4).add(b.y.mul(0.35)).add(c.y.mul(0.25)),
        ),
      );
    });
    return out;
  });

  const frag = Fn(() => {
    const vUv = passUV();
    const e = float(1.0 / 512.0);
    const out = vec4(0.0).toVar();
    If(uKind.greaterThan(1.5), () => {
      const k = HK(vUv);
      const g = vec2(
        HK(vUv.add(vec2(e, 0.0))).x.sub(HK(vUv.sub(vec2(e, 0.0))).x),
        HK(vUv.add(vec2(0.0, e))).x.sub(HK(vUv.sub(vec2(0.0, e))).x),
      ).div(e.mul(2.0));
      out.assign(vec4(k.x, clamp(g.mul(0.05).add(0.5), 0.0, 1.0), k.y));
    }).Else(() => {
      const h = H(vUv);
      const g = vec2(
        H(vUv.add(vec2(e, 0.0))).sub(H(vUv.sub(vec2(e, 0.0)))),
        H(vUv.add(vec2(0.0, e))).sub(H(vUv.sub(vec2(0.0, e)))),
      ).div(e.mul(2.0));
      const m = gn(vUv.mul(6.0), 6.0, 11.0)
        .mul(0.55)
        .add(gn(vUv.mul(13.0), 13.0, 29.0).mul(0.3))
        .add(gn(vUv.mul(29.0), 29.0, 47.0).mul(0.15));
      out.assign(vec4(h, clamp(g.mul(0.05).add(0.5), 0.0, 1.0), m));
    });
    return out;
  })();

  return makePassMat(frag, uniforms);
}

const h2_puff: any = /*@__PURE__*/ Fn(([p]: any) => {
  const q = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.1030, 0.0973))).toVar();
  q.addAssign(dot(q, q.yzx.add(33.33)));
  return fract(q.xx.add(q.yz).mul(q.zy));
});

const ballPuff: any = /*@__PURE__*/ Fn(([u, n, s]: any) => {
  const x = u.mul(n);
  const i = floor(x);
  const f = x.sub(i);
  const a = float(0.0).toVar();
  Loop({ start: -1, end: 2, type: 'int', name: 'y' }, ({ y }: any) => {
    Loop({ start: -1, end: 2, type: 'int', name: 'z' }, ({ z }: any) => {
      const g = vec2(float(z), float(y));
      const h = h2_puff(mod(i.add(g), n).add(s));
      const d = g.add(0.15).add(h.mul(0.7)).sub(f);
      const r = float(0.62).add(float(0.4).mul(fract(h.x.mul(7.0).add(h.y.mul(3.0)))));
      a.assign(max(a, float(1.0).sub(dot(d, d).div(r.mul(r)))));
    });
  });
  return sqrt(max(a, 0.0));
});

export function createPuffMat() {
  const frag = Fn(() => {
    const u0 = passUV();
    const u = u0.add(vec2(ballPuff(u0, 5.0, 3.0), ballPuff(u0, 5.0, 8.0)).sub(0.5).mul(0.03));
    const a = ballPuff(u, 5.0, 11.0);
    const b = ballPuff(u, 12.0, 23.0);
    const c = ballPuff(u, 27.0, 41.0);
    const d = ballPuff(u, 58.0, 67.0);
    return vec4(
      a.mul(0.46).add(b.mul(0.29)).add(c.mul(0.16)).add(d.mul(0.09)),
      b.mul(0.2).add(c.mul(0.45)).add(d.mul(0.35)),
      0.0,
      1.0,
    );
  })();
  return makePassMat(frag, {});
}
