// 機甲：讀遊戲匯出的網格與骨架，在這裡擺姿勢（遊戲裡的戰鬥動作沒有搬過來，只有站、抬頭、蹲、飛）
import { BufferGeometry, BufferAttribute, InterleavedBuffer, InterleavedBufferAttribute, Group, Matrix4 } from './three.js';
export async function load(tick) {
  const J = await (await fetch('mecha.json')).json(), size = J.verts * 32 + J.index * 4, r = await fetch('mecha.bin');
  if (!r.ok) throw new Error('模型下載失敗 ' + r.status);
  const rd = r.body.getReader(), b = new Uint8Array(size); let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; b.set(value, n); n += value.length; tick(n / size); }
  const V = J.verts, g = new BufferGeometry(), s = new Int16Array(b.buffer, 0, V * 16), u = new Uint16Array(b.buffer, 0, V * 16), c = new Int8Array(b.buffer, 0, V * 32), q = new Uint8Array(b.buffer, 0, V * 32);
  const S = new InterleavedBuffer(s, 16), U = new InterleavedBuffer(u, 16), C = new InterleavedBuffer(c, 32), Q = new InterleavedBuffer(q, 32);
  g.setAttribute('position', new InterleavedBufferAttribute(S, 3, 0, true)); g.setAttribute('aB', new InterleavedBufferAttribute(U, 1, 3, false)); g.setAttribute('aN', new InterleavedBufferAttribute(S, 3, 4, true));
  g.setAttribute('aG', new InterleavedBufferAttribute(C, 3, 16, true)); g.setAttribute('aE', new InterleavedBufferAttribute(U, 4, 10, true)); g.setAttribute('aX', new InterleavedBufferAttribute(Q, 4, 28, true));
  g.setIndex(new BufferAttribute(new Uint32Array(b.buffer, V * 32, J.index), 1));
  const T = {}; for (const k in J.J) { const [p, at, ord] = J.J[k], o = (T[k] = new Group()); o.position.set(...at); o.rotation.order = ord; T[p]?.add(o); }
  const bones = J.B.map(() => new Matrix4()), local = J.B.map(x => x.m && new Matrix4().fromArray(x.m)), y0 = T.root.position.y;
  const sole = .158 + .0295; // 站直時髖關節到腳底
  return { geo: g, bones, pieces: J.pieces, T,
    // c 蹲多低 0–1，h 低頭 0–1，f 飛行 0–1，t 時間
    pose(t, { c = 0, h = 0, f = 0, look = 0 }) {
      const br = Math.sin(t * 1.2), ax = .05 + c * .78 - f * .22, s = .074 * Math.sin(ax) / .084, kn = -Math.asin(Math.min(.98, s)) - ax - f * .4, az = .085 + c * .05;
      const a0 = .05 + c * .78, H = (.074 * Math.cos(a0) + .084 * Math.cos(Math.asin(Math.min(.98, .074 * Math.sin(a0) / .084)))) * Math.cos(az) + sole - .158 + .008;
      T.root.position.y = H; T.root.rotation.set(-f * 1.25, 0, 0);
      T.waist.rotation.set(-c * .30 + br * .004, 0, 0); T.chest.rotation.set(-.03 - c * .22 + br * .007, 0, 0); T.head.rotation.set(-h * .30 + c * .42 + f * .95 + br * .006, look, 0);
      for (const [k, d] of [['L', -1], ['R', 1]]) {
        T['up' + k].rotation.set(-.02 - c * .55 - f * .35, 0, d * (.20 + br * .006 + c * .16 + f * .05)); T['fo' + k].rotation.set(.20 + c * .35, 0, 0); T['ha' + k].rotation.set(0, 0, 0); T['pa' + k].rotation.set(0, 0, d * (.06 + c * .05)); T['cl' + k].rotation.set(0, 0, 0);
        T['th' + k].rotation.set(ax, -d * .10, d * az); T['sh' + k].rotation.set(kn, 0, 0); T['an' + k].rotation.set(-(ax + kn) * (1 - f) - f * .7, 0, -d * az); T['to' + k].rotation.x = -f * .3;
        T['kf' + k].rotation.x = Math.max(0, (ax - .12) * .82); T['ks' + k].rotation.set(ax * .3, 0, d * .03); T['kr' + k].rotation.x = Math.min(0, (ax + .06) * .8) * 0;
        T['fi' + k].rotation.x = .28; T['ti' + k].rotation.x = .36; T['tu' + k].rotation.x = .2;
      }
      T.root.updateMatrixWorld(true);
      J.B.forEach((B, i) => { if (B.bone != null) return; if (i === 19 || i === 4 || i === 5) return bones[i].makeScale(0, 0, 0); bones[i].copy(T[B.j].matrixWorld); if (local[i]) bones[i].multiply(local[i]); });
      J.B.forEach((B, i) => { if (B.bone != null) bones[i].copy(bones[B.bone]); });
    } };
}
