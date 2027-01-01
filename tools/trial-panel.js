// 試玩頁最上面的「開始量」：自動飛到熔岩星低空連續轟炸，再到遠景，最後停住畫面逐層關掉比較，結果可以一鍵複製。
// 由 tools/trial.mjs --panel 放進試玩頁，不進遊戲本體。流程和驗收那兩頁（修改前、修改後）一樣，數字可以直接比。
(() => {
  const V = document.title,
    bar = document.createElement('div');
  bar.style.cssText =
    'position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:99999;font:600 15px/1.5 system-ui,sans-serif;color:#eaf6ff;background:rgba(8,16,26,.92);border:1px solid #6fd3ff;border-radius:12px;padding:10px 16px;max-width:min(92vw,680px);max-height:80vh;overflow:auto;white-space:pre-wrap;text-align:center;pointer-events:auto;touch-action:auto';
  const B = (t, f) => {
    const b = document.createElement('button');
    b.textContent = t;
    b.style.cssText =
      'margin:6px 4px 0;padding:10px 18px;border-radius:9px;border:0;background:#8fe0ff;color:#04121c;font:700 15px system-ui,sans-serif;cursor:pointer';
    b.onclick = e => (e.stopPropagation(), f(b));
    for (const k of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend'])
      b.addEventListener(k, e => e.stopPropagation());
    return b;
  };
  const say = (t, ...b) => {
    bar.textContent = t;
    if (b.length) bar.append(document.createElement('br'), ...b);
  };
  const wait = ms => new Promise(r => setTimeout(r, ms)),
    raf = () => new Promise(r => requestAnimationFrame(r)),
    mid = a => a.sort((x, y) => x - y)[a.length >> 1];
  const collect = async (ms, tick) => {
    const d = [];
    let a = await raf();
    const t0 = a;
    while (a - t0 < ms) {
      tick?.((a - t0) / 1000);
      const b = await raf();
      d.push(b - a);
      a = b;
    }
    d.sort((x, y) => x - y);
    return { avg: d.reduce((x, y) => x + y, 0) / d.length, p95: d[Math.floor(d.length * 0.95)], max: d.at(-1), slow: d.filter(x => x > 50).length };
  };
  const row = (n, r) =>
    `${n}：平均 ${r.avg.toFixed(1)} 毫秒（${(1000 / r.avg).toFixed(0)} FPS）、較慢的 5% ${r.p95.toFixed(1)}、最慢 ${r.max.toFixed(0)}、超過 50 毫秒 ${r.slow} 次`;
  // 各段的顯示卡時間（gpu.mark）
  const parts = s => {
    if (!s || !Object.keys(s).length) return '　各段：這個瀏覽器不開放計時';
    const L = Object.entries(s).map(([n, v]) => [n, v[0] / v[1], v[2]]);
    return `　各段（顯示卡毫秒，合計 ${L.reduce((n, x) => n + x[1], 0).toFixed(1)}）：${L.sort((a, b) => b[1] - a[1]).filter(x => x[1] > 0.02).map(x => `${x[0]} ${x[1].toFixed(2)}`).join('、')}`;
  };
  // 停住畫面，逐個物件拿掉再畫，差多少就是它花的時間
  async function layers(W, rounds) {
    const dev = W.renderer.backend.device;
    if (!dev) return '';
    W.hold = true;
    await raf();
    const sc = W.world.parent,
      shot = async () => {
        await dev.queue.onSubmittedWorkDone();
        const a = performance.now();
        for (let i = 0; i < 3; i++) W.post.render(sc, W.shakeCam, 0);
        await dev.queue.onSubmittedWorkDone();
        return (performance.now() - a) / 3;
      };
    const shown = o => !o || (o.visible && shown(o.parent)),
      name = o => {
        for (const k in W) {
          const v = W[k];
          if (v === o || v?.mesh === o || v?.m === o || v?.g === o) return k;
        }
        return o.name || '物件' + o.id;
      },
      L = [];
    sc.traverse(o => {
      const g = o.geometry;
      if (g && shown(o) && !(g.isInstancedBufferGeometry && !g.instanceCount)) L.push(o);
    });
    for (let i = 0; i < 4; i++) await shot();
    const out = [],
      all = [];
    for (const [i, o] of L.entries()) {
      say(`正在逐層比較（${i + 1}／${L.length}）…畫面會閃，是正常的`);
      const on = [],
        off = [],
        P = o.parent,
        at = P.children.indexOf(o);
      for (let k = 0; k < rounds; k++) {
        on.push(await shot());
        P.children.splice(at, 1);
        off.push(await shot());
        P.children.splice(at, 0, o);
      }
      const a = mid(on);
      all.push(a);
      const g = o.geometry;
      out.push([a - mid(off), `${name(o)}(${g.attributes.position?.count || 0}×${g.isInstancedBufferGeometry ? g.instanceCount : 1})`]);
    }
    W.hold = false;
    return `逐層（拿掉省幾毫秒，整張 ${mid(all).toFixed(1)}）：${out
      .sort((a, b) => b[0] - a[0])
      .filter(x => x[0] > 0.15)
      .map(x => `${x[1]} ${x[0].toFixed(1)}`)
      .join('、')}`;
  }
  async function go() {
    const W = window.WORLDKILN,
      u = W.univ,
      R = W.rig,
      C = W.camera,
      I = W.input,
      Vec = C.position.constructor;
    W.store.s.guide = 99;
    say('準備中：飛到熔岩星低空…');
    const q = u.planets[0];
    if (u.focus !== q) {
      u.dropFocus();
      u.finish(q);
      u.setFocus(q);
    }
    R.pos.copy(q.pos);
    await wait(2500);
    const s = q.pos.clone().negate().setY(0).normalize();
    C.position.copy(s.applyAxisAngle(new Vec(0, 1, 0), -0.6).setY(0.2).setLength(2.4));
    await raf();
    await raf();
    const n = C.position.clone().normalize(),
      t = new Vec(0, 1, 0).cross(n).normalize(),
      f = t.clone().addScaledVector(n, -0.42);
    u.undock();
    const at = n.clone().multiplyScalar(q.R * 1.13);
    W.ship.morph(true, true);
    W.hud.arm(W.WEAPONS.findIndex(x => x.id === 'grapple'), true);
    const keep = () => {
      R.pos.copy(q.pos).add(at);
      R.vel.set(0, 0, 0);
      R.thr = 0;
      if (W.game.integrity < 60 && W.game.mode === 'play') W.game.integrity = 100;
    };
    C.up.copy(n);
    C.position.set(0, 0, 0);
    C.lookAt(f);
    C.up.set(0, 1, 0);
    I.over = true;
    I.touch = false;
    let k = -1,
      c = 0;
    const fire = x => {
      keep();
      I.over = true;
      const i = Math.floor(x / 1.5);
      if (i !== k) {
        k = i;
        I.x = innerWidth * (0.3 + 0.4 * ((i * 0.618) % 1));
        I.y = innerHeight * (0.55 + 0.25 * ((i * 0.382) % 1));
      }
      I.down = (x / 1.5) % 1 < 0.72;
      if (x > c) {
        c = x + 0.35;
        const d = n
          .clone()
          .addScaledVector(t, 0.05 + 0.2 * ((c * 0.77) % 1))
          .addScaledVector(n.clone().cross(t), 0.16 * ((c * 1.31) % 1) - 0.08)
          .normalize();
        W.scars.stamp(W.toLocal(d), { r: 0.012, depth: 0.5, heat: 1, dark: 2, jag: 0.5 });
      }
    };
    say('暖機 8 秒，請不要切到別的分頁…');
    await collect(8000, fire);
    c = 0;
    k = -1;
    say('正在量：熔岩星低空連續轟炸（20 秒）…');
    const a = await collect(20000, fire);
    W.gpu.time(true); // 分段計時自己也要一點時間，另外量，不混進上面的 FPS
    await collect(5000, fire);
    const ga = W.gpu.time(false);
    I.down = false;
    const la = await layers(W, 5);
    say('正在量：太空遠景（12 秒）…');
    const far = n.clone().multiplyScalar(q.R * 6);
    const stay = () => {
      R.pos.copy(q.pos).add(far);
      R.vel.set(0, 0, 0);
      R.thr = 0;
    };
    C.lookAt(n.clone().negate());
    await collect(3000, stay);
    const b = await collect(12000, stay);
    W.gpu.time(true);
    await collect(3000, stay);
    const gb = W.gpu.time(false),
      P = W.post,
      m = W.renderer.info.memory,
      r = P.rtD?.width > 8 ? P.rtD : P.rt;
    const txt = [
      '星窯速度 ' + V,
      row('熔岩星低空轟炸', a),
      parts(ga),
      la,
      row('太空遠景', b),
      parts(gb),
      `畫質 ${W.aaa.tier}、${W.gpu.backendName}、視窗 ${innerWidth}×${innerHeight}@${devicePixelRatio}、內部畫面 ${r.width}×${r.height}、模型 ${m.geometries}、貼圖 ${m.textures}`,
    ]
      .filter(Boolean)
      .join('\n');
    window.RESULT = txt;
    say(
      txt + '\n',
      B('複製結果', async b => {
        let ok = true;
        try {
          await navigator.clipboard.writeText(txt);
        } catch {
          const e = document.createElement('textarea');
          e.value = txt;
          document.body.append(e);
          e.select();
          ok = document.execCommand('copy');
          e.remove();
        }
        b.textContent = ok ? '複製好了' : '複製失敗，請截圖';
      }),
      B('再量一次', go),
      B('關掉，自己玩', () => bar.remove()),
    );
  }
  const boot = async () => {
    document.body.append(bar);
    say(V + '\n載入中…');
    for (let i = 0; i < 1200; i++) {
      if (window.WORLDKILN?.univ.focus && window.WORLDKILN.game.mode === 'play') break;
      await wait(250);
    }
    say(
      V + '\n按下去會自動飛到熔岩星轟炸，約一分半後給你數字。',
      B('開始量', () => go().catch(e => say('量測出錯：' + e.message))),
      B('先自己玩', () => bar.remove()),
    );
  };
  document.readyState === 'loading' ? addEventListener('DOMContentLoaded', boot) : boot();
})();
