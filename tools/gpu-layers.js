// 每一層各花多少時間：在 WebGPU 版的瀏覽器主控台（F12）貼上整份，或由工具腳本執行。畫面停在哪裡就量哪裡。
// 做法：同一張畫面「全開、關掉這一層」交錯畫，取中位數相減，所以機器忽快忽慢影響不大。數字是每張毫秒與佔全部的百分比。
(async (rounds = 7) => {
  const W = WORLDKILN,
    P = W.post,
    dev = W.renderer.backend.device,
    held = W.hold;
  if (!dev) return '這裡是 WebGL2 備援，量不到';
  W.hold = true;
  const shot = async () => {
      const a = performance.now();
      await P.render(W.world.parent, W.shakeCam, 0);
      await dev.queue.onSubmittedWorkDone();
      return performance.now() - a;
    },
    mid = a => a.sort((x, y) => x - y)[a.length >> 1],
    hide = o => () => {
      const d = Object.getOwnPropertyDescriptor(o, 'visible'),
        v = o.visible;
      Object.defineProperty(o, 'visible', { configurable: true, get: () => false, set() {} });
      return () => Object.defineProperty(o, 'visible', { ...d, value: v });
    },
    bare = () => {
      const back = W.world.parent.children.filter(o => o.visible).map(o => hide(o)());
      return () => back.forEach(f => f());
    },
    L = { 整個場景: bare, 地表: hide(W.globe), 雲: hide(W.clouds), 大氣: hide(W.atmo), 機體: hide(W.ship.g) };
  for (const p of P.graph.passes)
    if (p.enabled(P.passCtx))
      L['後製 ' + p.name] = () => {
        const e = p.enabled;
        p.enabled = () => false;
        return () => (p.enabled = e);
      };
  const out = [];
  for (let i = 0; i < 3; i++) await shot();
  for (const k in L) {
    const on = [],
      off = [];
    for (let i = 0; i < rounds; i++) {
      on.push(await shot());
      const back = L[k]();
      off.push(await shot());
      back();
    }
    const a = mid(on),
      d = a - mid(off);
    out.push([d, `${k} ${d.toFixed(1)} 毫秒（${((d / a) * 100).toFixed(0)}%，全部 ${a.toFixed(1)}）`]);
  }
  W.hold = held;
  return out
    .sort((x, y) => y[0] - x[0])
    .map(x => x[1])
    .join('\n');
})();
