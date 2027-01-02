/* ───────────── 行星地表著色器：把各段接起來 ─────────────
   各段在 surf/：傷痕 wounds、近看細節 near、生態 biome、陽光 light、海 sea、反光 gloss、發光 glow。
   順序就是產生出來的著色器的順序，貼圖取樣要留在判斷式外面（WGSL 規定），搬動前先看各段開頭。 */
import * as TSL from 'three/tsl';
import { GFX } from '../../js/core';
import { makeNodeMat, square } from '../helpers';
import { bindSkin } from './surf/bind';
import { biomeMasks, biomeTint, photoRock } from './surf/biome';
import { glossOn } from './surf/gloss';
import { cityLights, lavaSea } from './surf/glow';
import { litGround, shadeOf, sunOf } from './surf/light';
import { gasFlow, grainBump, grainOn, grainTint, reliefView } from './surf/near';
import { seaOn } from './surf/sea';
import { surfVert } from './surf/vert';
import { ashOf, blastRings, boreView, frostOn, heatGlow, pitView } from './surf/wounds';

const {
  Fn,
  If,
  float,
  vec2,
  vec3,
  vec4,
  fract,
  abs,
  sqrt,
  pow,
  exp,
  dot,
  cross,
  length,
  normalize,
  min,
  max,
  clamp,
  mix,
  step,
  smoothstep,
  select,
  fwidth,
} = TSL as any;

export function createPlanetMat(U: Record<string, any>, defines: Record<string, number> = {}) {
  const S = bindSkin(U, defines);
  const { AFAR, REAL, LITE, ctx, uAAA, vn4, vnG, vP, vD, uHurt, uFrac, dentF, glowF, dig, hh } = S;
  const vert = surfVert(S);

  const frag = Fn(() => {
    const pD = normalize(vD);
    const vUvRaw = ctx.uvAt(pD);
    const oWrap = fract(vUvRaw.x);
    const fwWrap = fwidth(oWrap);
    const fwRaw = fwidth(vUvRaw.x);
    const vUv = vec2(select(fwWrap.lessThan(fwRaw.sub(1e-5)), oWrap, vUvRaw.x), vUvRaw.y);

    // 預先在統一控制流內計算導數（WGSL 規範）
    const pInit = normalize(vP);
    const ft = ctx.foot(pInit);

    const p = pInit.toVar();
    const s = max(sqrt(max(float(1.0).sub(p.y.mul(p.y)), 0.0)), 0.03).toVar();
    const E = vec3(p.z, 0.0, p.x.negate()).div(s).toVar();
    const No = cross(p, E).toVar();

    // 坑洞視差
    const { pv, pit } = pitView(S, { p, s, vUv, E, No });

    const na = vn4(p.mul(62.0));
    const nb = vn4(p.mul(150.0));
    const n1 = na.r;
    const n2 = na.g;
    const n3 = nb.r;

    const outRgb = vec3(0.0).toVar();
    const earlyHit = float(0.0).toVar();
    const rim = float(0.0).toVar();

    // 貫穿孔（QUIET 時整段跳過）
    boreView(S, { earlyHit, p, n1, outRgb, rim });

    const gas = step(abs(ctx.uLook.w.sub(4.0)), 0.5);
    const cty = step(6.5, ctx.uLook.w);
    const camLen = length(ctx.uCam);
    // T2 解除軌道微細節封印：WebGPU AAA 在軌道距離（d >= 2.7）仍保有微浮雕與地質凹陷陰影，徹底擺脫水彩平滑球感
    const nrBase = AFAR ? float(0.0) : ctx.uLook.z.mul(smoothstep(REAL ? 2.3 : 2.7, 1.5, camLen));
    const nr = AFAR
      ? float(0.0)
      : LITE
        ? nrBase
        : max(
            nrBase,
            ctx.uLook.z
              .mul(0.48)
              .mul(uAAA)
              .mul(smoothstep(6.8, 2.1, camLen)),
          );
    const cl = AFAR ? float(0.0) : gas.mul(smoothstep(2.6, 1.35, camLen));

    const uvBase = vUv.add(pv).toVar();
    // T2 低空 4 步陡峭視差遮蔽映射（Low-Altitude Relief Parallax）：飛近山脈、峽谷與岩壁時拉出真實 3D 雕刻立體深度
    // 低空視差
    reliefView(S, { gas, cty, camLen, s, p, E, No, uvBase });
    const du = uvBase
      .add(
        vec2(n1, n2)
          .sub(0.5)
          .mul(vec2(float(0.0021).div(s), 0.0042)),
      )
      .toVar();
    gasFlow(S, { gas, p, uvBase });

    const { m2, low, dg, m3, m1, dv, t2 } = grainOn(S, { nr, cty, p, ft, camLen, uvBase, na, nb, s, gas });

    // 統一控制流內讀基礎貼圖（tA 帶 cl*3.2 bias、tB、tC、雲影 tC、tAir）
    const a = ctx.tA.sample(uvBase).bias(cl.mul(3.2));
    const bRaw = ctx.tB.sample(uvBase);
    const b = bRaw.toVar();
    const tCBase = ctx.tC.sample(uvBase).level(0.0);
    const sd = dot(p, ctx.uSun);
    // T3 略微拉大 AAA 雲影視差位移（1.22×），讓浮在高空的雲層與底下銳利地貌拉出明顯立體高度差
    const so = vec2(dot(ctx.uSun, E).div(float(6.2831853).mul(s)), dot(ctx.uSun, No).div(3.14159265))
      .mul(mix(0.0135, 0.0168, uAAA))
      .div(max(sd, 0.18));
    const cloudShadowTex = ctx.tC.sample(vUv.add(so.mul(REAL ? 0.8 : 1.0)).add(vec2(ctx.uCloudRot, 0.0))).level(0.0).r;
    const airTex = ctx.tAir.sample(ctx.airUV(float(1.0), sd)).level(0.0);

    If(earlyHit.lessThan(0.5), () => {
      // 冰霜
      const fz = frostOn(S, { p, n1 });

      if (!AFAR) {
        If(nr.greaterThan(0.01), () => {
          const k = smoothstep(
            0.34,
            0.66,
            b.g.add(m2.sub(0.5).mul(select(ctx.uWear.greaterThan(0.0), float(0.16), float(0.35)))),
          );
          b.g.assign(mix(b.g, mix(k, min(b.g, k), ctx.uLava), nr.mul(float(1.0).sub(gas))));
        });
      }

      const keep = float(1.0).sub(smoothstep(ctx.uHeal.sub(0.01), ctx.uHeal.add(0.01), p.y));
      const d = dentF(du).mul(keep);
      const ht = glowF(du).mul(keep);
      const d0 = dentF(uvBase);
      const dl = float(0.0032);
      const h0 = a.a.mul(0.034).sub(dig(d0));
      const g = vec2(0.0).toVar();
      const cut = ctx.uWear.greaterThan(0.0);
      If(cut, () => {
        g.assign(
          tCBase.ba
            .sub(0.5)
            .mul(ctx.uWear)
            .mul(select(uHurt.greaterThan(0.0), float(1.0), float(1.65))),
        );
      });
      If(cut.not().or(uHurt.greaterThan(0.0)), () => {
        g.addAssign(
          vec2(
            hh(uvBase.add(vec2(dl.div(float(6.2831853).mul(s)), 0.0))).sub(h0),
            hh(uvBase.add(vec2(0.0, dl.div(3.14159265)))).sub(h0),
          ).div(dl),
        );
      });
      if (REAL) {
        If(abs(ctx.uLook.w.sub(3.0)).lessThan(0.5).and(ctx.uWear.lessThanEqual(0.0)), () => {
          g.mulAssign(2.0);
        });
        g.addAssign(
          vec2(n3, nb.g)
            .sub(0.5)
            .mul(float(0.02).add(d.r.mul(0.5)))
            .mul(float(1.0).sub(b.g.mul(float(1.0).sub(d.r)).mul(float(1.0).sub(ctx.uLava)))),
        );
      } else {
        g.addAssign(
          vec2(n3, nb.g)
            .sub(0.5)
            .mul(float(0.1).add(d.r.mul(0.5)))
            .mul(float(1.0).sub(b.g.mul(float(1.0).sub(d.r)).mul(float(1.0).sub(ctx.uLava)))),
        );
      }
      g.mulAssign(float(1.0).sub(gas.mul(smoothstep(2.7, 1.5, camLen))));

      const a2 = a.rgb.mul(a.rgb);
      const veg = smoothstep(0.004, 0.03, a2.g.sub(a2.r)).mul(float(1.0).sub(ctx.uLava)).mul(float(1.0).sub(b.g));
      const steep = smoothstep(0.12, 0.62, length(g));
      const snow = smoothstep(0.22, 0.5, min(a2.r, min(a2.g, a2.b))).mul(float(1.0).sub(ctx.uLava));
      const amp = mix(
        1.0,
        mix(float(0.3).add(max(low, veg).mul(0.35)), 1.25, steep).mul(float(1.0).sub(snow.mul(0.65))),
        float(1.0)
          .sub(cty)
          .mul(float(1.0).sub(step(5.5, ctx.uLook.w).mul(0.6))),
      );

      const cav = AFAR
        ? float(0.0)
        : select(
            gas.greaterThan(0.5).or(nr.lessThan(0.01)),
            float(0.0),
            nr.mul(clamp(a.a.sub(ctx.tA.sample(uvBase).level(GFX.map > 2048 ? 6.5 : 5.5).a).mul(9.0), -1.0, 1.0)),
          );
      const open = float(1.0).add(cav.mul(select(cav.lessThan(0.0), float(0.55), float(0.22))));

      const bump = grainBump(S, { nr, b, d, dg, p, ft, amp, camLen });

      // T2 軌道＋低空強化地形微法線與分區生態專屬程序浮雕（沙丘風紋／沉積岩層理／森林樹冠斑駁）
      const gScale = mix(1.25, 1.88, uAAA);
      const bumpScale = mix(1.0, 1.52, uAAA);
      const V = normalize(ctx.uCam.sub(vP));
      const ck = b.a;
      const water = b.g
        .mul(float(1.0).sub(ctx.uLava))
        .mul(float(1.0).sub(smoothstep(0.1, 0.5, d.r)))
        .toVar();

      // 分區生態微紋理（不需額外貼圖，12 型星球全部受惠）
      const { bioBump, aridMask, strataWave, cliffMask, bioFade, duneWave } = biomeMasks(S, {
        a2,
        water,
        gas,
        cty,
        steep,
        p,
        a,
        n1,
        camLen,
        E,
        No,
      });

      const N = normalize(
        p.sub(E.mul(g.x).mul(gScale)).sub(No.mul(g.y).mul(gScale)).sub(bump.mul(bumpScale)).sub(bioBump),
      ).toVar();
      // 實拍岩石、沙、玄武岩、冰、森林
      const { al, landRough, pbrBlend } = photoRock(S, {
        a2,
        n3,
        gas,
        cty,
        water,
        camLen,
        p,
        snow,
        fz,
        d,
        steep,
        aridMask,
        veg,
        b,
        N,
        E,
        No,
      });
      biomeTint(S, { gas, strataWave, cliffMask, bioFade, duneWave, aridMask, n3, veg, al, water, a, cty, n1 });
      al.assign(
        pow(max(al, 0.0), vec3(mix(ctx.uLook.y, 1.12, cl)))
          .mul(ctx.uLook.x)
          .mul(float(1.0).sub(cl.mul(0.25))),
      );
      grainTint(S, { nr, m2, m3, m1, dv, amp, veg, al, water, gas, cty, cl, p });

      const ash = ashOf(S, { n1, n3, d, d0, g, n2, uvBase });

      if (REAL) {
        If(ctx.uLava.lessThan(0.5).and(gas.lessThan(0.5)), () => {
          const y = dot(al, vec3(0.25, 0.6, 0.15));
          al.assign(mix(mix(vec3(y), al, 0.74), mix(vec3(y), al, 0.8).mul(vec3(0.62, 0.6, 0.66)), water));
          al.mulAssign(
            mix(
              1.0,
              float(0.62).add(dv.mul(0.76)),
              float(1.0)
                .sub(water)
                .mul(nr)
                .mul(smoothstep(3.2, 1.4, camLen)),
            ),
          );
          al.mulAssign(0.92);
        });
      }
      al.assign(mix(al, ash, smoothstep(0.04, 0.62, d.r)));
      al.mulAssign(float(1.0).sub(uFrac.mul(0.35)));
      fz.mulAssign(
        float(1.0)
          .sub(smoothstep(0.04, 0.3, ht.r))
          .mul(float(1.0).sub(smoothstep(0.2, 0.8, d.r).mul(0.75))),
      );
      water.mulAssign(float(1.0).sub(fz));
      If(fz.greaterThan(0.0), () => {
        const vein = float(1.0).sub(smoothstep(0.0, 0.045, abs(vnG(p.mul(17.0)).sub(0.5))));
        al.assign(
          mix(
            al,
            mix(vec3(0.5, 0.7, 0.86), vec3(0.86, 0.94, 1.0), n1.mul(0.6).add(n3.mul(0.5))).mul(
              float(1.0).sub(vein.mul(0.45)),
            ),
            fz.mul(0.94),
          ),
        );
      });

      const nd = max(dot(N, ctx.uSun), 0.0).mul(smoothstep(-0.06, 0.16, sd));
      const { gone, we } = blastRings(S, { p, n1 });

      const sh = shadeOf(S, { pit, cloudShadowTex, gone, gas, sd, E, No, a, s, uvBase, p });

      const { sunc, amb, skyl } = sunOf(S, { sd, airTex, nr });

      const c = litGround(S, {
        al,
        water,
        gas,
        landRough,
        pbrBlend,
        fz,
        N,
        V,
        nd,
        sunc,
        sh,
        nr,
        sd,
        open,
        amb,
        skyl,
        p,
        d,
      });

      // 海面物理液態著色（D1：WebGPU Compute 2D FFT 真物理海洋雙級聯 ＋ Schlick Fresnel ＋ 360° HDRI 鏡映 ＋ 《星際效應》克制光學水色 ＋ Jacobian 折疊白沫）
      seaOn(S, { water, p, N, camLen, n1, n2, E, No, n3, V, sunc, sd, sh, skyl, nd, c });

      glossOn(S, { pbrBlend, sd, V, N, landRough, c, sunc, nd, sh, d, fz, al, n1, p, skyl });

      // 夜面城市燈火
      cityLights(S, { sd, cty, b, d, camLen, p, nr, c, n1, sh });

      // 熔岩海
      lavaSea(S, { p, b, ck, nr, m1, m2, t2, c, d, fz });

      // 熱度、地函、裂紋、餘光、動態光源
      const e = heatGlow(S, { ht, ck, n1, n3, nr, m1, m2, t2, rim, vUv, d, n2, p, we, al, c, camLen, N });

      c.addAssign(e);
      c.addAssign(
        vec3(0.45, 1.0, 0.8)
          .mul(exp(square(p.y.sub(ctx.uHeal).div(0.022)).negate()))
          .mul(2.6),
      );
      outRgb.assign(c);
    });

    const at = ctx.skySample(vP);
    return vec4(outRgb.mul(float(1.0).sub(at.a)).add(at.rgb), 1.0);
  })();

  return makeNodeMat({
    vertexNode: vert,
    fragmentNode: frag,
    uniforms: U,
    defines,
  });
}
