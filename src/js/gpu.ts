/* ───────────── 顯示卡中斷與復原（WebGPU / WebGL2 雙後端） ───────────── */
import * as THREE from './three';
import { $, PLANETS, typeOf } from './core';
import { bakeMat, camera, canvas, post, quad, renderer, scene } from './render';
import { air, detail, skins } from './planet';
import { store } from './store';
import { EXO, heaven, rig, skyBake, univ } from './universe';
import { ship } from './ship';
import { dof } from './dof';
import { cockpit } from './cockpit';
import { helm } from './helm';
import { pike } from './pike';
import { asteroids, bombs, gates, holes, hoops, rods, shells } from './weapons';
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
  get side() {
    return true;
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
  compiled: new WeakSet<object>(),
  send(list: any[]) {
    const g = new THREE.Group();
    const mats: any[] = [];
    for (const o of list) {
      if (o?.material) {
        this.compiled.add(o.material);
        mats.push(o.material);
      }
      if (o?.isObject3D) g.add(o);
    }
    if (g.children.length) renderer.compileAsync(g, camera).catch(() => {});
    return mats;
  },
  has(m: any) {
    return this.compiled.has(m);
  },
  ready(m: any) {
    return this.compiled.has(m);
  },
  baked(p: any, ks: any) {
    return ks.every((k: any) => {
      const m = bakeMat(typeOf(p).surface, k);
      return this.compiled.has(m) || true;
    });
  },
  async first(p: any) {
    const q = (m: any) => new THREE.Mesh(quad.geometry, m);
    const L: any[] = [detail.m, air.m, air.v, skyBake, heaven.m].map(q);
    for (const k of [0, 1, 2, 3]) L.push(q(bakeMat(typeOf(p).surface, k)));
    const group = new THREE.Group();
    for (const o of L) {
      if (o?.material) this.compiled.add(o.material);
      group.add(o);
    }
    BOOT.to(0.75, '正在準備畫面…');
    try {
      const rt = renderer.getRenderTarget();
      renderer.setRenderTarget(post.rt);
      await renderer.compileAsync(group, camera);
      renderer.setRenderTarget(rt);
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
    const rt = renderer.getRenderTarget();
    renderer.setRenderTarget(post.rt);
    cockpit.build(ship.mech ? 1 : 0);
    await Promise.allSettled([
      renderer.compileAsync(scene, camera),
      renderer.compileAsync(g, camera, scene),
      renderer.compileAsync(cockpit.scene, cockpit.cam),
    ]);
    await Promise.allSettled([dof.warm(camera) as Promise<any>]);
    renderer.setRenderTarget(null);
    await Promise.allSettled([helm.warm()]);
    renderer.setRenderTarget(rt);
    skins.ok.fill(true);
    if (!now) this.stock();
  },
  eager: false,
  made: 0,
  async stock() {
    const T = [...new Set([...univ.planets, ...PLANETS].map(p => (p.surface ?? typeOf(p).surface) as number))];
    for (const t of T) {
      if (this.lost || this.leaving) return;
      const g = new THREE.Group();
      for (const k of [0, 1, 2, 3]) {
        const m = bakeMat(t, k);
        if (!this.compiled.has(m)) {
          g.add(new THREE.Mesh(quad.geometry, m));
          this.compiled.add(m);
        }
      }
      if (g.children.length) {
        while (this.lost || rig.mode === 'warp') await new Promise(r => setTimeout(r, 60));
        await renderer.compileAsync(g, camera).catch(() => {});
      }
    }
    this.full = true;
  },
  full: false,
  gone: -1e9,
  get leaving() {
    return performance.now() - this.gone < 10000;
  },
  tm: null as any,
  mark(_n?: any) {},
  time(_on: boolean) {
    return null;
  },
  poll() {},
  spent: {} as Record<string, number>,
  watch(_on: boolean) {
    this.spent = {};
  },
  waits() {
    return '';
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
