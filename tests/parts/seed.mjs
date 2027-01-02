// 宇宙生成的固定結果：同一顆恆星永遠是同一套行星，否則舊存檔的傷痕會貼到別的星球上。
// 答案在 tests/universe.json。只有「確定要改變宇宙、也處理好舊存檔」時，才用 GOLDEN=1 重寫
import { ok, open } from '../kit.mjs';
import { ROOT } from '../harness.mjs';
import fs from 'node:fs';
import path from 'node:path';

export default async function seed() {
  const g = await open({ width: 500, height: 320 }), { ev } = g, F = path.join(ROOT, 'tests', 'universe.json'); await g.hold();
  const now = await ev(() => { const W = WORLDKILN, r = v => typeof v === 'number' ? +v.toPrecision(9) : Array.isArray(v) ? v.map(r) : v ?? null, H = W.HOME;
    const L = W.stars.L.flatMap(o => W.stars.cells(o.l, ...[H.x, H.y, H.z].map((v, i) => o.flat && i === 1 ? 0 : Math.floor(v / o.S)), []) || []), near = W.stars.near(H, 60).map(x => x.s).filter(s => !s.home), odd = W.stars.wonders(H).map(x => x.s), all = [H, ...near, ...odd, ...L.filter((s, i) => i % 5 === 0)], out = {};
    for (const s of all) { const i = W.info(s), b = W.belt.of(s); out[s.id] = { 星: [i.name, i.cls, i.kind || '', ...r([s.x, s.y, s.z, i.R, i.T])], 帶: b ? r([b.R, b.w]) : null, 行星: W.systemOf(s).filter(p => !p.host).map(p => [p.name, p.type, p.kind, p.ring ? 1 : 0, ...r([p.a, p.e, p.R, p.w, p.M0, p.inc, p.tilt, p.st.alive, ...p.seed])]) }; }
    return out; });
  if (process.env.GOLDEN) fs.writeFileSync(F, '{\n' + Object.entries(now).map(([k, v]) => JSON.stringify(k) + ':' + JSON.stringify(v)).join(',\n') + '\n}\n');
  const was = JSON.parse(fs.readFileSync(F, 'utf8')), bad = Object.keys(was).filter(k => JSON.stringify(was[k]) !== JSON.stringify(now[k])), v = Object.values(was), types = new Set(v.flatMap(s => s.行星.map(p => p[1]))), kinds = new Set(v.map(s => s.星[2]).filter(Boolean));
  ok(v.length >= 60 && types.size === 12 && kinds.size === 6, '固定答案涵蓋十二種行星與六種特殊恆星', `${v.length} 個恆星系、${types.size} 種行星、${kinds.size} 種特殊恆星`);
  const marks = await ev(() => WORLDKILN.stars.marks(WORLDKILN.HOME).map(x => x.s.id)); ok(marks.length > 0 && marks.every(id => !was[id] || bad.includes(id)) && bad.every(id => marks.includes(id)) && Object.keys(now).length === v.length, '宇宙生成和固定答案完全相同，只有地標星系被改寫', bad.some(id => !marks.includes(id)) ? `${bad.length} 個不同，例如 ${was[bad[0]].星[0]}（${bad[0]}）` : ''); await g.close('宇宙固定結果段');
}
