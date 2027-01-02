// 棘輪：每張畫面畫幾趟（換一次畫布算一趟）、合計塗滿幾次螢幕。每一檔畫質、離星球遠與近各量一次，不准比 tests/ratchet.json 的「趟數」多
// 變少之後收緊：UPDATE=1 npm test -- passes。要放寬的做法和其他棘輪一樣，寫在 tests/ratchet.mjs 開頭
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../../tools/build.mjs';
import { ok, open } from '../kit.mjs';

const TIER = { low: 'off', mid: 'mobile', high: 'desktop', ultra: 'ultra' };

export default async function passes() {
  const file = path.join(ROOT, 'tests/ratchet.json'), base = JSON.parse(fs.readFileSync(file, 'utf8')), now = {};
  for (const [q, tier] of Object.entries(TIER)) {
    const g = await open({ query: `?q=${q}&aaa=1`, width: 320, height: 180 }), { ev, p } = g;
    await g.hold();
    await p.waitForFunction(() => WORLDKILN.late.postAAA.now || !WORLDKILN.aaa.on);
    await g.draw(1);
    now[q] = await ev(tier => {
      const W = WORLDKILN, B = W.renderer.backend, begin = B.beginRender, out = {};
      if (tier === 'off') W.aaa.set(false); else { W.aaa.baseTier = tier; W.aaa.set(true); }
      for (const [k, d] of [['遠', 3], ['近', 1.12]]) {
        const one = () => { W.camera.position.setLength(d); W.shakeCam.copy(W.camera); W.shakeCam.updateMatrixWorld(); W.post.render(W.world.parent, W.shakeCam, 1 / 60); };
        W.camera.position.setLength(d); W.advance(1 / 60); one(); // 第一張會順便補做平常不做的事，不算
        let n = 0, px = 0;
        B.beginRender = function (c) { n++; px += c.width * c.height; return begin.call(this, c); };
        one(); delete B.beginRender;
        out[k] = [n, +(px / (320 * 180)).toFixed(1)];
      }
      return out;
    }, tier);
    await g.draw(0);
    await g.close(`趟數 ${q}`);
  }
  if (process.env.UPDATE) {
    const was = base['趟數'] || now;
    base['趟數'] = Object.fromEntries(Object.keys(now).map(q => [q, Object.fromEntries(Object.keys(now[q]).map(k => [k, now[q][k].map((v, i) => Math.min(v, was[q][k][i]))]))]));
    fs.writeFileSync(file, JSON.stringify(base, null, 2) + '\n');
  }
  for (const q in now) for (const k in now[q]) { const [n, px] = now[q][k], [n0, px0] = base['趟數'][q][k]; ok(n > 5 && n <= n0 && px <= px0 + 0.05, `畫質 ${q}，${k}：畫的趟數沒有變多`, `${n} 趟（上限 ${n0}），合計 ${px} 個螢幕（上限 ${px0}）`); }
}
