/* ───────────── 顯示卡中斷與復原（WebGPU / WebGL2 雙後端） ───────────── */
import * as THREE from './three';
import { Q, $, PLANETS, typeOf } from './core';
import { bakeMat, camera, canvas, cook, post, quad, renderer, scene } from './render';
import { fold } from './fold';
import { aaa } from './aaa';
import { city } from './city';
import { air, detail, globe, land, skins } from './planet';
import { store } from './store';
import { heaven, husk, skyBake } from './heaven';
import { rig } from './rig';
import { EXO } from './suns';
import { univ } from './universe';
import { ship } from './ship';
import { dof } from './dof';
import { cockpit } from './cockpit';
import { helm } from './helm';
import { pike } from './pike';
import { asteroids, bombs, gates, shells } from './shots/throw';
import { holes } from './shots/void';
import { hoops, rods } from './shots/cut';
import { piles, ropes } from './arms';
import { fort } from './fort';
import { lances } from './lance';
import { sfx } from './sound';
import { input } from './input';
import { late } from './late';
import { bay } from './bay';

export const gpu = {
  lost: false,
  boot: true,
  t: 0,
  // WebGPURenderer 原生提供非同步 compileAsync
  // 能不能在背景編譯著色器。不能的裝置用到才編
  get side() {
    const b = (renderer as any).backend;
    return !!(b?.isWebGPUBackend || b?.parallel);
  },
  get backendName() {
    const b: any = (renderer as any).backend;
    if (b?.isWebGPUBackend) {
      const info = b.device?.adapterInfo;
      return `WebGPU (${info?.description || info?.vendor || 'Hardware'})`;
    }
    if (b?.isWebGLBackend) {
      const gl = b.gl;
      const ext = gl?.getExtension?.('WEBGL_debug_renderer_info');
      const r = gl ? gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) : 'WebGL2';
      return `WebGL2 Fallback (${r})`;
    }
    return 'Unknown';
  },
  maxTextureSize() {
    const b: any = (renderer as any).backend;
    if (b?.isWebGPUBackend) return b.device?.limits?.maxTextureDimension2D || 4096;
    if (b?.gl) return b.gl.getParameter(b.gl.MAX_TEXTURE_SIZE) || 4096;
    return 4096;
  },
  /* 把這些物件（連同底下的）送去背景編譯。引擎只編看得見的，所以先全部打開，收集完立刻還原；
     物件留在原本的場景裡：搬進別的群組會從畫面上消失 */
  send(list: THREE.Object3D[], cam: any = camera, into: any = scene) {
    const was: [any, boolean, boolean][] = [];
    for (const o of list)
      o.traverse((c: any) => {
        was.push([c, c.visible, c.frustumCulled]);
        c.visible = true;
        c.frustumCulled = false;
      });
    const rt = renderer.getRenderTarget();
    const later = list.flatMap(o => fold.seconds(o));
    list = list.filter(o => o !== fold.mesh); // 它讀的深度要等真的分段時才建，輪到它再編
    renderer.setRenderTarget(post.stage);
    // 引擎預編時看的是畫布有沒有深度，不是上面那塊有沒有：不先打開，編出來的沒有深度、真的要畫時用不上，又得當場重編
    (renderer as any).depth = true;
    const go = (o: THREE.Object3D) =>
      renderer
        .compileAsync(o, cam, into)
        .catch((e: any) => console.warn('著色器編譯失敗', o.name || (o as any).material?.name || o.type, e));
    const jobs = list.map(go);
    renderer.setRenderTarget(fold.full); // 手機分兩段畫時，特效是疊在這一張上
    jobs.push(...later.map(go));
    (renderer as any).depth = false;
    renderer.setRenderTarget(rt);
    for (const [c, v, f] of was) [c.visible, c.frustumCulled] = [v, f];
    return Promise.all(jobs);
  },
  cooking: new Map<object, Promise<void>>(),
  done: new WeakSet<object>(),
  cook(m: any) {
    let p = this.cooking.get(m);
    if (!p) {
      p = cook(m, land.on[0]).then(
        () => void this.done.add(m),
        e => {
          this.done.add(m); // 編不成也放行，畫的時候會再試一次
          console.warn('地表著色器編譯失敗', m.name, e);
        },
      );
      this.cooking.set(m, p);
    }
    return p;
  },
  // 這型星球的這幾層編好了嗎？還沒送出就送出
  baked(p: any, ks: any) {
    return ks
      .map((k: any) => {
        const m = bakeMat(typeOf(p).surface, k);
        this.cook(m);
        return this.done.has(m);
      })
      .every(Boolean);
  },
  async first(p: any) {
    if (Q.get('aa') === '0') post.edge(0); // 關掉抗鋸齒，比較速度用
    const q = (m: any) => new THREE.Mesh(quad.geometry, m);
    const L: any[] = [detail.m, air.m, air.v, skyBake, heaven.m].map(q);
    const B = [0, 1, 2, 3].map(k => this.cook(bakeMat(typeOf(p).surface, k)));
    const group = new THREE.Group();
    for (const o of L) {
      group.add(o);
    }
    BOOT.to(0.75, '正在準備畫面…');
    try {
      const rt = renderer.getRenderTarget();
      renderer.setRenderTarget(post.stage);
      const all = renderer.compileAsync(group, camera);
      renderer.setRenderTarget(rt);
      await Promise.all([all, ...B]);
    } catch (e) {
      console.warn('compileAsync warning:', e);
    }
    BOOT.to(0.88, '正在準備畫面 100%');
  },
  async extra() {
    await Promise.allSettled([bay.load(), fort.load(), late.patches.load(), late.tuner.load(), late.drone.load()]);
  },
  async warm(now?: any) {
    for (const p of [asteroids, gates, bombs, shells, holes, rods, hoops, piles, ropes, lances])
      if (!p.idle.length) p.put(p.get());
    await this.extra();
    pike.build();
    const g = new THREE.Group(),
      q = quad.geometry;
    for (const k in EXO) g.add(new THREE.Mesh(q, (EXO as any)[k].m));
    cockpit.build(ship.mech ? 1 : 0);
    if (aaa.on && aaa.isWebGPU) {
      // 火雨、熱擴散與城市剔除的運算，以及後製
      const [fx] = await Promise.allSettled([late.gpuFx.load(), late.postAAA.load()]);
      if (fx.status === 'fulfilled') {
        city.arm(fx.value.gpuFx.gpuCull);
        await fx.value.gpuFx.warm();
      }
      await post.rehearse();
    }
    if (aaa.isWebGPU) await post.simmer().catch(e => console.warn('調色精簡版編譯失敗', e));
    await Promise.allSettled([
      this.send([...scene.children]),
      this.send([g]),
      this.send([cockpit.scene], cockpit.cam, cockpit.scene),
    ]);
    // 地表有好幾支（沒受傷、受傷……），編好一支才准換上一支：第一次開火就會從沒受傷的換成什麼都會畫的
    for (let i = 0; i < skins.all.length; i++) {
      if (!skins.lean() && i > 1) break; // 遠看的那兩支，電腦的新管線不用
      const m = globe.material;
      globe.material = skins.all[i];
      const job = this.send([globe]);
      globe.material = m;
      await job;
      skins.ok[i] = true;
    }
    const rt = renderer.getRenderTarget();
    renderer.setRenderTarget(post.stage);
    await Promise.allSettled([dof.warm(camera) as Promise<any>]);
    renderer.setRenderTarget(null);
    await Promise.allSettled([helm.warm(), cook(air.h, air.halo), cook(air.b, air.blow), cook(husk.m, husk.rt)]); // 後三支是岩漿餘光、震波推雲與超新星殘骸，用到才畫
    renderer.setRenderTarget(rt);
    if (!now) this.stock();
  },
  eager: false,
  made: 0,
  async stock() {
    const T = [...new Set([...univ.planets, ...PLANETS].map(p => (p.surface ?? typeOf(p).surface) as number))];
    for (const t of T) {
      if (this.lost || this.leaving) return;
      for (const k of [0, 1, 2, 3]) {
        while (this.lost || rig.mode === 'warp') await new Promise(r => setTimeout(r, 60));
        await this.cook(bakeMat(t, k));
      }
    }
    this.full = true;
  },
  full: false,
  gone: -1e9,
  get leaving() {
    return performance.now() - this.gone < 10000;
  },
  // 分段計時（?prof=1 或效能測試時才開）：從 mark(甲) 到下一個 mark 之間送出的繪圖與運算都算在甲頭上。
  // 瀏覽器不開放計時的話量不到，報告會寫明
  tm: null as null | { live: any; name: string; free: any[]; wait: number; sum: Record<string, number[]> },
  mark(n?: string) {
    const T = this.tm;
    if (!T) return;
    const { live, name } = T;
    T.live = null;
    if (live) {
      T.wait++;
      live.end().then((r: any) => {
        T.wait--;
        T.free.push(live);
        if (!r || !(r.delta >= 0 && r.delta < 1e3)) return;
        const s = (T.sum[name] ||= [0, 0, 0]);
        s[0] += r.delta;
        s[1]++;
        s[2] = Math.max(s[2], r.delta);
        const g = post.graph.gpu;
        g[name] = name in g ? g[name] * 0.9 + r.delta * 0.1 : r.delta;
      });
    }
    if (!n || T.wait > 90) return; // 還沒讀回來的太多：這幾段先跳過，不要越積越多
    T.live = T.free.pop() || new (THREE as any).GPUTimer(renderer);
    T.name = n;
    T.live.begin();
  },
  time(on: boolean) {
    const sum = this.tm?.sum;
    if (on) {
      this.tm = (renderer as any).backend?.hasTimestamp ? { live: null, name: '', free: [], wait: 0, sum: {} } : null;
      return null;
    }
    this.mark();
    this.tm = null;
    return sum || null;
  },
  // 卡頓那一幀停在哪（效能測試時才開）：「當場編」是沒有預先編好的著色器，單位是支；其餘是毫秒
  spent: {} as Record<string, number>,
  watch(on: boolean) {
    const b = (renderer as any).backend,
      d = b?.device;
    this.spent = {};
    const hook = (o: any, name: string, keys: string[], count = false) => {
      for (const k of keys) {
        delete o[k]; // 拿掉上一次包的，露出原本的
        if (!on) continue;
        const f = o[k];
        if (!f) continue;
        o[k] = (...a: any[]) => {
          const t = performance.now(),
            r = f.apply(o, a);
          this.spent[name] = (this.spent[name] || 0) + (count ? 1 : performance.now() - t);
          return r;
        };
      }
    };
    if (d) {
      hook(d, '當場編', ['createRenderPipeline', 'createComputePipeline'], true);
      hook(d, '準備著色器', ['createShaderModule']);
      hook(d.queue, '上傳', ['writeBuffer', 'writeTexture', 'copyExternalImageToTexture']);
      hook(d.queue, 'submit', ['submit']);
    } else if (b?.gl) {
      hook(b.gl, '編著色器', ['compileShader', 'linkProgram', 'getProgramParameter']);
      hook(b.gl, '讀回', ['readPixels', 'getBufferSubData', 'clientWaitSync']);
      hook(b.gl, '上傳', ['texImage2D', 'texSubImage2D', 'texSubImage3D', 'bufferData', 'bufferSubData']);
    }
  },
  waits() {
    const s = Object.entries(this.spent)
      .filter(([n, v]) => v >= (n === '當場編' ? 1 : 5))
      .map(([n, v]) => `，${n} ${v.toFixed(0)}${n === '當場編' ? ' 支' : ''}`)
      .join('');
    this.spent = {};
    return s;
  },
  say(s: string) {
    $('#bootmsg').textContent = s;
    $('#boot').classList.remove('off');
    $('#boot').classList.add('halt');
  },
  // 顯示卡中斷後，這個繪圖引擎沒辦法原地重建（舊的著色器與貼圖全部失效，畫面會壞掉），
  // 所以存檔後重新載入，從剛才的地方繼續。剛重載完又中斷就不再自動重來，改成請玩家點一下
  handleLost() {
    if (this.lost) return;
    this.lost = true;
    input.down = false;
    sfx.hide(true);
    store.save();
    this.say('畫面停住，正在重新載入…');
    this.t = setTimeout(() => this.ask(), 8000);
    if ((renderer as any).backend?.isWebGPUBackend) setTimeout(() => this.reload(), 600); // 網頁版 WebGL 要等瀏覽器說顯示卡回來了才重載
  },
  ask() {
    this.say('畫面沒有回來。點一下重新載入，會從剛才的地方繼續。');
    $('#boot').onclick = () => location.reload();
  },
  reload() {
    clearTimeout(this.t);
    try {
      const k = 'worldkiln.lost',
        was = +(sessionStorage.getItem(k) || 0);
      sessionStorage.setItem(k, String(Date.now()));
      if (Date.now() - was < 30000) return this.ask();
    } catch {
      // 瀏覽器不讓存：照樣重新載入
    }
    location.reload();
  },
  init() {
    addEventListener('beforeunload', () => (this.gone = performance.now()));
    // WebGPU Device Lost
    (renderer as any).onDeviceLost = () => this.handleLost();
    // WebGL2 Fallback Context Lost / Restored
    canvas.addEventListener('webglcontextlost', (e: any) => {
      e.preventDefault();
      this.handleLost();
    });
    canvas.addEventListener('webglcontextrestored', () => this.reload());
  },
};
gpu.init();
post.mark = n => gpu.mark(n);
if (post.graph.wantProf) gpu.time(true);
