import { ok, open, looks, dig, VOLS } from '../kit.mjs';

export default async function skins() {
  // 地表的特製版：軌道、貼近、受傷之後，挑到的那一支要和原本那一支逐點相同；受傷後不能再用沒受傷的那支
  { const g = await open({ query: '?q=high', width: 480, height: 270 }); await g.hold(); const r = await g.ev(() => { const W = WORLDKILN, u = W.univ, K = W.skins, R = W.renderer, gl = R.getContext(), V = W.camera.position.constructor, out = []; for (let i = 0; i < 900 && (u.job || u.low.length); i++) u.step(true); K.ok.fill(true);
      const px = on => { K.on = on; W.air.update(); W.post.fresh = true; W.post.render(W.world.parent, W.shakeCam, 0); R.setRenderTarget(null); const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, b = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b); return b; };
      const look = d => { W.camera.position.copy(u.focus.pos.clone().negate().setY(0).normalize().applyAxisAngle(new V(0, 1, 0), -.55).setY(.2).setLength(d)); W.advance(1 / 60); W.camera.position.setLength(d); W.advance(1 / 60); W.shakeCam.copy(W.camera); W.shakeCam.updateMatrixWorld(); const a = px(false), b = px(true); let n = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++; const k = K.pick(W.U.uCam.value.length()); return [Object.keys(k.defines).join('+'), n]; };
      out.push(look(3.4), look(1.9)); W.scars.stamp({ x: 0, y: .3, z: .95 }, { r: .2 }); out.push(look(3.4), look(1.9)); K.on = true; return out; });
    ok(r.every(x => x[1] === 0) && r.map(x => x[0]).join() === 'QUIET+AFAR,QUIET,AFAR,', '地表著色器的特製版和原版逐點相同，受傷後會換掉', JSON.stringify(r)); await g.close('地表特製版'); }
  const { g, s } = await looks('low'); ok(s.in[0] < s.out[0] * .7 && s.out[0] >= 480, '省電：畫布維持螢幕解析度，3D 用較小的內部解析度'); ok(!s.sh, '省電：不開自陰影');
  const l = await dig(g); ok(!l.on && !l.diff, '坑洞視差：省電畫質不啟用'); ok(!(await g.ev(VOLS)), '立體雲：省電畫質不編進著色器'); await g.close('畫面段（省電）');
}
