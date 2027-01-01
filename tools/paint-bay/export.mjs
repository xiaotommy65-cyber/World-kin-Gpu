// 改裝所樣稿用：把遊戲裡的機甲網格、骨架與收起武器的位置匯出成一個檔。用法：node tools/paint-bay/export.mjs 輸出資料夾
// 每個頂點 32 位元組，排列見 pack()；同樣的頂點只留一份。機甲造型改了就重跑一次。
import fs from 'node:fs';
import path from 'node:path';
import { start } from '../../tests/harness.mjs';
const out = process.argv[2];
fs.mkdirSync(out, { recursive: true });
const g = await start({ blind: true, query: '?q=low' });
const r = await g.page.evaluate(() => {
  const W = WORLDKILN, S = W.ship;
  W.hold = true;
  S.morph(true, true);
  W.hud.arm(W.WEAPONS.findIndex(w => w.id === 'missile'));
  for (let i = 0; i < 400; i++) W.advance(1 / 60);
  const G = S.hull.geometry, A = {}, M = W.mecha || S.mecha;
  for (const k in G.attributes) A[k] = Array.from(G.attributes[k].array);
  const J = M.J, name = new Map(Object.entries(J).map(([k, v]) => [v, k])), Q = {};
  for (const k in J) Q[k] = [name.get(J[k].parent) || '', J[k].position.toArray().map(v => +v.toFixed(5)), J[k].rotation.order];
  const inv = o => o.matrixWorld.clone().invert(), B = [];
  for (let i = 0; i < 46; i++) {
    if (M.PA[i] != null) { B.push({ bone: M.PA[i] }); continue; }
    if (i === 0) { const o = M.B[0]; B.push({ j: 'chest', m: inv(J.chest).multiply(o.matrixWorld).elements.slice() }); continue; }
    if (i < 8) { const j = i === 2 || i === 3 ? 'pel' : 'chest'; B.push({ j, m: inv(J[j]).multiply(M.M[i]).elements.slice() }); continue; }
    B.push({ j: name.get(M.B[i]) });
  }
  return { A, n: G.attributes.position.count, cut: S.cut, J: Q, B, weapon: W.rack?.id };
});
await g.stop();
console.log(g.log.errors.slice(0, 3), r.n, r.cut, r.weapon);
// 8 位元組：座標與零件編號；8：平滑法線；4：跨邊法線；8：到四條邊的距離；4：陰影、材質、深淺
const { aB, aM, aO, aN, aG, aE, position: P } = r.A, seen = new Map(), idx = new Uint32Array(r.n), rows = [], pieces = Array(46).fill(0);
const buf = Buffer.alloc(32), i16 = (v, o) => buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(v * 32767))), o);
for (let i = 0; i < r.n; i++) {
  for (let k = 0; k < 3; k++) { i16(P[i * 3 + k] / 0.4, k * 2); i16(aN[i * 3 + k], 8 + k * 2); buf.writeInt8(Math.round(aG[i * 3 + k] * 127), 16 + k); }
  for (let k = 0; k < 4; k++) buf.writeUInt16LE(Math.round(Math.max(0, Math.min(1, aE[i * 4 + k] / 0.5)) * 65535), 20 + k * 2);
  const id = Math.round(aM[i]);
  buf.writeUInt16LE(aB[i], 6); buf[28] = Math.round(aO[i] * 255); buf[29] = id; buf[30] = Math.round((aM[i] - id) * 250 + 128);
  const key = buf.toString('latin1');
  if (!seen.has(key)) { seen.set(key, rows.length); rows.push(Buffer.from(buf)); }
  idx[i] = seen.get(key);
  if (!i || aM[i] !== aM[i - 1] || aB[i] !== aB[i - 1]) pieces[aB[i]]++;
}
fs.writeFileSync(path.join(out, 'mecha.bin'), Buffer.concat([...rows, Buffer.from(idx.buffer)]));
fs.writeFileSync(path.join(out, 'mecha.json'), JSON.stringify({ verts: rows.length, index: r.n, J: r.J, B: r.B.map(b => b.m ? { ...b, m: b.m.map(v => +v.toFixed(5)) } : b), pieces }));
console.log('頂點', rows.length, '三角形', r.n / 3, '板件', pieces.reduce((a, b) => a + b));
