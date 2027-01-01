// 機甲的體型圖：全黑剪影、站直的分色圖、遊戲裡帶裝備的姿勢，各有正面、側面、背面、斜前方。改體型或加新的頭時先看這張。
// 用法：node tools/profile.mjs [頭的代號…]   例：node tools/profile.mjs edge horn。只用簡單的平面著色自己畫，不開 3D，幾秒就好；真正的材質另外拍。
import { start, ROOT } from '../tests/harness.mjs';
import fs from 'node:fs'; import path from 'node:path';
const heads = process.argv.slice(2), out = path.join(ROOT, '.shots', 'profile.png'); fs.mkdirSync(path.dirname(out), { recursive: true });
const g = await start({ blind: true, width: 800, height: 600, query: '?q=low' }), p = g.page;
await p.evaluate(() => { WORLDKILN.hold = true; });
const url = await p.evaluate(async heads => {
  const W = WORLDKILN, S = W.ship, M0 = W.mecha;
  S.morph(true, true); for (let i = 0; i < 240; i++) W.advance(1 / 60);
  const rows = [], tint = { 0: [205, 203, 195], 1: [20, 105, 80], 2: [255, 150, 40], 3: [90, 60, 40], 5: [70, 73, 78], 6: [225, 100, 25], 7: [255, 190, 70], 8: [120, 240, 230], 9: [150, 153, 160], 10: [48, 52, 56] };
  const CW = 420, CH = 620, K = 1550;
  for (const h of heads.length ? heads : [null]) {
    if (h) { S.head(h); S.arm(); for (let i = 0; i < 5; i++) W.advance(1 / 60); }
    const G = S.hull.geometry, P = G.attributes.position.array, B = G.attributes.aB.array, Mt = G.attributes.aM.array, n = P.length / 3;
    const rest = (() => { const J = M0.J; for (const k in J) { J[k].rotation.set(0, 0, 0); } J.upL.rotation.z = -.16; J.upR.rotation.z = .16; J.blade.rotation.x = 1.05; J.thL.rotation.z = -.07; J.thR.rotation.z = .07; M0.J.root.position.y = 0; return M0.rest(); })();
    for (const gear of [0, 1]) for (const dark of gear ? [0] : [1, 0]) {
      const cv = document.createElement('canvas'); cv.width = CW * 4; cv.height = CH; const x = cv.getContext('2d'), im = x.createImageData(CW * 4, CH), D = im.data; D.fill(255); const Z = new Float32Array(CW * 4 * CH).fill(-1e9);
      if (!dark) for (let i = 0; i < D.length; i += 4) { D[i] = D[i + 1] = D[i + 2] = 120; }
      const Ms = gear ? S.u.uB.value : rest;
      [0, Math.PI / 2, Math.PI, .7].forEach((a, c) => {
        const ca = Math.cos(a), sa = Math.sin(a), Q = [0, 0, 0].map(() => [0, 0, 0]);
        for (let i = 0; i < n; i += 3) {
          const b = B[i]; if (!gear && (b < 8 || b === 19 || (b > 19 && b < 25))) continue; if (b === 19) continue; const m = Ms[b]; if (!m) continue; const e = m.elements;
          for (let k = 0; k < 3; k++) { const X = P[(i + k) * 3], Y = P[(i + k) * 3 + 1], ZZ = P[(i + k) * 3 + 2], wx = e[0] * X + e[4] * Y + e[8] * ZZ + e[12], wy = e[1] * X + e[5] * Y + e[9] * ZZ + e[13], wz = e[2] * X + e[6] * Y + e[10] * ZZ + e[14];
            Q[k][0] = CW / 2 - (wx * ca - wz * sa) * K; Q[k][1] = CH * .46 - wy * K; Q[k][2] = -(wx * sa + wz * ca) * K; }
          const [A, E, F] = Q, ar = (E[0] - A[0]) * (F[1] - A[1]) - (E[1] - A[1]) * (F[0] - A[0]); if (Math.abs(ar) < 1e-6) continue;
          const nx = (E[1] - A[1]) * (F[2] - A[2]) - (E[2] - A[2]) * (F[1] - A[1]), ny = (E[2] - A[2]) * (F[0] - A[0]) - (E[0] - A[0]) * (F[2] - A[2]), nl = Math.hypot(nx, ny, ar) || 1, s = ar < 0 ? -1 : 1;
          const L = .25 + .75 * Math.max(0, (-.45 * nx * s - .6 * ny * s + .66 * Math.abs(ar)) / nl), t = tint[Math.round(Mt[i])] || [255, 0, 255], col = dark ? [0, 0, 0] : t.map(v => v * L);
          for (let y = Math.max(0, Math.ceil(Math.min(A[1], E[1], F[1]))); y <= Math.min(CH - 1, Math.max(A[1], E[1], F[1])); y++) for (let xx = Math.max(0, Math.ceil(Math.min(A[0], E[0], F[0]))); xx <= Math.min(CW - 1, Math.max(A[0], E[0], F[0])); xx++) {
            const u = ((E[0] - xx) * (F[1] - y) - (E[1] - y) * (F[0] - xx)) / ar, v = ((F[0] - xx) * (A[1] - y) - (F[1] - y) * (A[0] - xx)) / ar, w = 1 - u - v; if (u < 0 || v < 0 || w < 0) continue;
            const z = u * A[2] + v * E[2] + w * F[2], o = y * CW * 4 + c * CW + xx; if (z <= Z[o]) continue; Z[o] = z; D[o * 4] = col[0]; D[o * 4 + 1] = col[1]; D[o * 4 + 2] = col[2]; }
        }
      });
      x.putImageData(im, 0, 0); rows.push(cv);
    }
    W.advance(1 / 60);
  }
  const o = document.createElement('canvas'); o.width = CW * 4; o.height = CH * rows.length; rows.forEach((c, i) => o.getContext('2d').drawImage(c, 0, i * CH)); return o.toDataURL('image/png');
}, heads);
fs.writeFileSync(out, Buffer.from(url.split(',')[1], 'base64')); await g.stop(); console.log('體型圖：.shots/profile.png'); if (g.log.errors.length) { console.log(g.log.errors[0].slice(0, 300)); process.exitCode = 1; }
