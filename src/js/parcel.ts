/* ───────────── 一張畫面只交件一次 ─────────────
   引擎每畫一道就交一次件（queue.submit），一張畫面二十幾次。每交一次，瀏覽器都要把整疊指令送去另一個程序、再交給驅動，手機特別慢。
   這裡先收著，等這段程式跑完（瀏覽器把畫面送上螢幕之前）再一次交出去，順序不變。
   唯一要小心的：寫資料（writeBuffer）會排在收著的那幾道「前面」。所以要寫的那一塊若有人正要用，就先把手上的交出去。 */
type Any = any;
let wait: Any[] = [],
  open = 0, // 還在錄、沒交出來的有幾份
  armed = false;
const used = new Set<object>(), // 手上這幾道會讀到的資料塊
  holds = new WeakMap<object, object[]>(); // 每一組綁定用到哪些資料塊
let send: (L: Any[]) => void = () => {};

/** 把手上的全部交出去 */
function flush() {
  if (!wait.length) return;
  const L = wait;
  wait = [];
  if (!open) used.clear(); // 還有在錄的就留著：不知道是誰用的，寧可多交一次
  send(L);
}
const use = (b: object | undefined) => void (b && used.add(b));

/** 接到瀏覽器的 WebGPU 上。改的是原型，卡頓測試（gpu.watch）包在外面那一層拆掉時才不會一起拆掉 */
export function parcel(device: Any) {
  const P = (o: Any) => Object.getPrototypeOf(o),
    wrap = (p: Any, k: string, f: (was: Any) => Any) => p?.[k] && (p[k] = f(p[k])),
    first = (p: Any, keys: string[]) => {
      for (const k of keys)
        wrap(
          p,
          k,
          was =>
            function (this: Any, ...a: Any[]) {
              flush();
              return was.apply(this, a);
            },
        );
    },
    Q = P(device.queue),
    W = window as Any,
    submit = Q.submit;
  send = L => submit.call(device.queue, L);
  Q.submit = function (L: Any[]) {
    for (const c of L) wait.push(c);
    if (armed) return;
    armed = true;
    queueMicrotask(() => {
      armed = false;
      flush();
    });
  };
  wrap(
    Q,
    'writeBuffer',
    was =>
      function (this: Any, b: Any, at: Any, d: Any, o: Any, n: Any) {
        if (wait.length && used.has(b)) flush();
        return was.call(this, b, at, d, o, n);
      },
  );
  first(Q, ['writeTexture', 'copyExternalImageToTexture', 'onSubmittedWorkDone']);
  first(W.GPUBuffer?.prototype, ['destroy', 'mapAsync']);
  first(W.GPUTexture?.prototype, ['destroy']);
  first(W.GPUQuerySet?.prototype, ['destroy']);
  wrap(
    P(device),
    'createBindGroup',
    was =>
      function (this: Any, d: Any) {
        const g = was.call(this, d),
          L = [];
        for (const e of d.entries) if (e.resource.buffer) L.push(e.resource.buffer);
        if (L.length) holds.set(g, L);
        return g;
      },
  );
  wrap(
    P(device),
    'createCommandEncoder',
    was =>
      function (this: Any, d: Any) {
        open++;
        return was.call(this, d);
      },
  );
  wrap(
    W.GPUCommandEncoder?.prototype,
    'finish',
    was =>
      function (this: Any, d: Any) {
        open--;
        return was.call(this, d);
      },
  );
  for (const p of [
    W.GPURenderPassEncoder?.prototype,
    W.GPUComputePassEncoder?.prototype,
    W.GPURenderBundleEncoder?.prototype,
  ]) {
    wrap(
      p,
      'setBindGroup',
      was =>
        function (this: Any, i: Any, g: Any, ...a: Any[]) {
          const L = g && holds.get(g);
          if (L) for (const b of L) used.add(b);
          return was.call(this, i, g, ...a);
        },
    );
    for (const [k, i] of [
      ['setVertexBuffer', 1],
      ['setIndexBuffer', 0],
      ['drawIndirect', 0],
      ['drawIndexedIndirect', 0],
      ['dispatchWorkgroupsIndirect', 0],
    ] as [string, number][])
      wrap(
        p,
        k,
        was =>
          function (this: Any, ...a: Any[]) {
            use(a[i]);
            return was.apply(this, a);
          },
      );
  }
  for (const k of ['copyBufferToBuffer', 'copyBufferToTexture', 'copyTextureToBuffer', 'resolveQuerySet'])
    wrap(
      W.GPUCommandEncoder?.prototype,
      k,
      was =>
        function (this: Any, ...a: Any[]) {
          for (const x of a) if (x && typeof x === 'object') use(x.buffer || x);
          return was.apply(this, a);
        },
    );
}
