import { ok, open, ORBIT, redo, saver } from '../kit.mjs';

export default async function save() {
  const g = await open(), { p, ev, adv, fire, until, snap } = g; await g.hold(); const again = saver(g);
  await fire('3', 480, 300); await adv(2); await fire('6', 560, 260); await adv(2); await fire('8', 420, 360); await adv(12);
  const rt = await ev(() => { const im = WORLDKILN.scars.snapshot(), z = WORLDKILN.packScar(im), b = WORLDKILN.unpackScar(z).data; let bad = 0; for (let i = 0; i < b.length; i++) if (b[i] !== im.data[i]) bad++; return { bad, kb: z.length / 1024 }; }); ok(rt.bad === 0 && rt.kb < 700, '傷痕壓縮後可完整還原', `${rt.kb.toFixed(0)} KB（原始 2048 KB）`);
  { const r = await ev(async () => { const W = WORLDKILN, p = W.univ.focus, im = W.scars.snapshot(), z = W.packScar(im); p.st.snap = im; p.st.integrity = 90; W.store.later(p); const sync = p.st.snap === im; for (let i = 0; i < 200 && !p.st.snap.z; i++) await new Promise(r => setTimeout(r, 20)); const b = p.st.snap.z, same = !!b && b.length === z.length && z.every((v, i) => v === b[i]) && W.store.pl.get(p.key).snap === b; const im2 = W.scars.snapshot(), im3 = W.scars.snapshot(); p.st.snap = im2; W.store.later(p); p.st.snap = im3; W.store.put(p); const now = p.st.snap; await new Promise(r => setTimeout(r, 400)); return { sync, same, newest: p.st.snap === now && !!now.z }; });
    ok(r.sync && r.same && r.newest, '存檔在背景壓縮，內容與當場壓縮逐位元相同，舊的不會蓋掉新的', JSON.stringify(r)); }
  const look = () => ev(() => { const W = WORLDKILN, S = W.scars.scar.d, a = []; for (let i = 0; i < S.length; i += 4 * 211) a.push(S[i]); return { i: W.game.integrity, al: W.game.alive, b: W.surf.bores.map(b => b.d), f: W.surf.frost.length, n: W.univ.focus?.name, s: W.univ.star.id, a, m: W.game.mode }; }), A = await look(); await again(); let B = await look();
  const same = A.a.filter((v, i) => Math.abs(v - B.a[i]) < 40).length / A.a.length; ok(Math.abs(A.i - B.i) < 1e-6 && Math.abs(A.al - B.al) < 1 && same > .98 && A.b.length === B.b.length && B.b[0] === 1 && B.f === A.f, '關掉再開：完整度、人口、傷痕、貫穿孔、冰霜都在', `${B.i.toFixed(1)}%，傷痕相符 ${(same * 100).toFixed(1)}%`);
  await ev(() => WORLDKILN.univ.jump(WORLDKILN.stars.near(WORLDKILN.univ.gal, 1)[0].s)); await until(ORBIT); await ev(() => { WORLDKILN.game.integrity = .5; }); await fire('3', 480, 300); await until("W.game.mode==='dead'", 12); await adv(2); const C = await look(); await again(); B = await look(); ok(B.n === C.n && B.s === C.s && B.m === 'dead' && await ev(() => WORLDKILN.store.s.dead) === 1, '重開後停在同一個恆星系，毀滅的星球仍是殘骸', B.n);
  await ev(() => WORLDKILN.univ.jump(WORLDKILN.systemOf(WORLDKILN.HOME)[1])); await until(ORBIT); ok(Math.abs((await snap()).integrity - A.i) < .01, '再躍遷回青釉，先前的損傷也還在'); await redo(p); await adv(2); await again(); ok((await snap()).integrity === 100 && await ev(() => !WORLDKILN.store.pl.has('home/1')), '重建後存檔同步清除');
  // 只打碎衛星、星球還沒受傷就離開：衛星不能復活。看過的提示要記得
  await ev(() => { const W = WORLDKILN, q = W.univ.focus; q.st.moon = 1; W.store.s.guideMoon = 1; }); await again(); const mb = await ev(() => { const W = WORLDKILN, q = W.univ.focus, r = [q.st.moon, W.game.integrity, W.store.s.guideMoon]; q.st.moon = 0; return r; }); ok(mb[0] === 1 && mb[1] === 100 && mb[2] === 1, '星球沒受傷時，打掉的衛星與看過的提示也會存', JSON.stringify(mb));
  // 寫完的同一瞬間離開頁面，那一筆也要留住（關掉分頁就是這種情況）
  await Promise.all([p.waitForEvent('load', { timeout: 60000 }), ev(() => { const W = WORLDKILN; W.store.tx(o => o.put({ probe: 7 }, 'probe')); W.store.off = true; location.reload(); }).catch(() => {})]); await p.waitForFunction(() => window.WORLDKILN, null, { timeout: 240000 }); await g.hold();
  ok(await ev(() => { const k = WORLDKILN.store.pl.get('probe')?.probe; WORLDKILN.store.pl.delete('probe'); WORLDKILN.store.tx(o => o.delete('probe')); return k; }) === 7, '寫完存檔立刻離開頁面，最後一筆不會遺失');
  // 設定頁換頭：預設原型，點了當場換，關掉再開還戴著
  const face = () => ev(() => { const W = WORLDKILN; W.ui.open('set'); const on = [...document.querySelectorAll('#heads button')].map(b => b.getAttribute('aria-pressed') ?? b.className); return { s: W.store.s.head, n: on.length, on: on.join('|'), top: W.plates.top?.id ?? W.plates.top }; });
  const f0 = await face(); await ev(() => document.querySelectorAll('#heads button')[2].click()); const f1 = await face(); await again(); const f2 = await face();
  ok(f0.s === 0 && f0.n === 4 && f0.top === 'origin' && f1.s === 2 && f1.top === 'slit' && f1.on !== f0.on && f2.s === 2 && f2.top === 'slit' && f2.on === f1.on, '設定頁換頭：當場換上，關掉再開還戴著', JSON.stringify([f0, f1, f2]));
  await g.close('存檔段');
}
