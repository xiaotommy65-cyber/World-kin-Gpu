// 雙後端（WebGPU + WebGL2 降級）與原版 3 欄並排視覺比對工具
// 用法：
//   node tools/compare-webgpu.mjs --baseline            （M0：用未改動的原版拍攝全部基準圖至 .shots/baseline/）
//   node tools/compare-webgpu.mjs --milestone M1        （各里程碑雙後端比對，輸出 .shots/compare/M<n>_<scene>.png）
//   node tools/compare-webgpu.mjs --milestone M2 --scenes orbit,night,low
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build, ROOT } from './build.mjs';
import { freeze, settle, setup, VIEW } from './scenes.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.webp': 'image/webp',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};

const BASELINE_DIR = path.join(ROOT, '.shots', 'baseline');
const COMPARE_DIR = path.join(ROOT, '.shots', 'compare');

export const MILESTONE_SCENES = {
  M0: [
    'orbit', 'night', 'low', 'pitlow', 'gas', 'ocean', 'crystal', 'city',
    'belt', 'cloud', 'sun', 'hole',
    'ship', 'mech', 'cockpit', 'helm',
    'battle', 'foes', 'fort', 'lance',
  ],
  M1: ['orbit'],
  M2: ['orbit', 'night', 'low', 'pitlow', 'gas', 'ocean', 'crystal', 'city', 'belt', 'cloud', 'sun', 'hole'],
  M3: ['ship', 'mech', 'cockpit', 'helm'],
  M4: ['orbit', 'night', 'low', 'gas', 'crystal', 'city', 'ship', 'mech', 'cockpit', 'helm', 'battle', 'foes', 'fort', 'lance'],
  A1: ['ship', 'mech', 'cockpit', 'helm', 'orbit', 'ocean', 'crystal', 'night'],
  A2: ['city', 'mech', 'ship', 'orbit', 'low', 'cockpit'],
  A3: ['orbit', 'night', 'low', 'fort', 'city', 'gas', 'sun'],
  A4: ['orbit', 'night', 'low', 'gas', 'crystal', 'city', 'ship', 'mech', 'cockpit', 'helm', 'battle', 'foes', 'fort', 'lance'],
};

function findBrowser() {
  const local = process.env.LOCALAPPDATA;
  if (local) {
    const dir = path.join(local, 'ms-playwright');
    if (fs.existsSync(dir)) {
      const dirs = fs.readdirSync(dir).filter(d => d.startsWith('chromium-')).sort().reverse();
      for (const d of dirs) {
        for (const rel of ['chrome-win64/chrome.exe', 'chrome-win/chrome.exe']) {
          const p = path.join(dir, d, rel);
          if (fs.existsSync(p)) return { executablePath: p };
        }
      }
    }
  }
  return { channel: 'chrome' };
}

function startServer(distDir) {
  const server = http.createServer((q, r) => {
    const p = decodeURIComponent(q.url.split('?')[0]);
    if (p === '/favicon.ico') { r.writeHead(204); return r.end(); }
    const f = path.join(distDir, p === '/' ? 'index.html' : p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end('not found'); }
    r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(r);
  });
  return new Promise(resolve => {
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

// 擴充 scenes.mjs setup，補上 ship / mech / cockpit / sun / hole 的專屬構圖
const setupExtra = ([id]) => {
  const W = window.WORLDKILN;
  const u = W.univ;
  const V = W.camera.position.constructor;
  const adv = s => { for (let i = 0; i < s * 60; i++) W.advance(1 / 60); };
  if (id === 'ship' || id === 'mech') {
    const q = u.planets[1];
    if (u.focus !== q) { u.dropFocus(); u.finish(q); u.setFocus(q); }
    W.rig.pos.copy(q.pos);
    const s = u.focus.pos.clone().negate().setY(0).normalize();
    W.camera.position.copy(s.applyAxisAngle(new V(0, 1, 0), -0.55).setY(0.18).setLength(2.2));
    W.ship.morph(id === 'mech', true);
    if (id === 'mech') W.ship.arm?.();
    adv(1.5);
    W.camera.position.setLength(2.2);
    adv(1 / 60);
    W.shakeCam.copy(W.camera);
    W.ship.light?.();
    W.air.update();
    W.ship.shade?.();
    return true;
  }
  if (id === 'cockpit') {
    const q = u.planets[1];
    if (u.focus !== q) { u.dropFocus(); u.finish(q); u.setFocus(q); }
    W.rig.pos.copy(q.pos);
    const s = u.focus.pos.clone().negate().setY(0).normalize();
    W.camera.position.copy(s.applyAxisAngle(new V(0, 1, 0), -0.55).setY(0.2).setLength(3.2));
    W.ship.morph(false, true);
    W.cockpit.toggle(true);
    adv(2);
    W.shakeCam.copy(W.camera);
    W.ship.light?.();
    W.air.update();
    W.ship.shade?.();
    return true;
  }
  if (id === 'sun' || id === 'hole') {
    let ok = true;
    if (id === 'sun') {
      u.dropFocus(); u.undock();
    } else {
      const x = W.stars.wonders(u.gal).find(x => W.info(x.s).kind === 'hole');
      if (!x) return false;
      u.dropFocus(); u.enter(x.s); u.undock();
    }
    for (let i = 0; i < 600 && (u.job || u.low.length); i++) u.step(true);
    const R = W.info(u.star).R;
    const [d, y] = id === 'sun' ? [2.6, 0.25] : [24, 0.1];
    W.rig.pos.copy(new V(0.8, y, 0.6).normalize().multiplyScalar(R * d));
    W.camera.up.set(0, 1, 0);
    W.camera.position.set(0, 0, 0);
    W.camera.lookAt(W.rig.pos.clone().negate());
    W.rig.vel.set(0, 0, 0);
    W.rig.thr = 0;
    adv(0.2);
    W.shakeCam.copy(W.camera);
    W.ship.light?.();
    W.ship.shade?.();
    return ok;
  }
  if (id === 'battle') {
    const s = u.focus.pos.clone().negate().setY(0).normalize();
    W.camera.position.copy(s.applyAxisAngle(new V(0, 1, 0), -0.55).setY(0.2).setLength(3.4));
    adv(1);
    W.camera.position.setLength(3.4);
    adv(1 / 60);
    const w0 = innerWidth, h0 = innerHeight;
    for (const [w, fx, fy] of [[3, 0.45, 0.44], [2, 0.54, 0.52], [1, 0.50, 0.40], [7, 0.43, 0.56], [5, 0.55, 0.44]]) {
      const hit = W.pick(w0 * fx, h0 * fy);
      if (hit) W.WEAPONS[w].fire(W.toLocal(hit));
      for (let i = 0; i < 30; i++) { adv(1 / 60); W.scars.drain?.(); }
    }
    W.scars.drain?.();
    W.shakeCam.copy(W.camera);
    W.ship.light?.();
    W.air.update();
    W.ship.shade?.();
    return true;
  }
  if (id === 'pitlow') {
    const s = u.focus.pos.clone().negate().setY(0).normalize();
    W.camera.position.copy(s.applyAxisAngle(new V(0, 1, 0), -0.6).setY(0.2).setLength(2.4));
    adv(1);
    u.undock();
    const P = u.near.p, n = W.camera.position.clone().normalize(), t = new V(0, 1, 0).cross(n).normalize();
    W.rig.pos.copy(P.pos).addScaledVector(n, P.R * 1.13);
    W.camera.position.set(0, 0, 0);
    W.camera.up.copy(n);
    W.camera.lookAt(t.addScaledVector(n, -0.35));
    W.camera.up.set(0, 1, 0);
    W.input.over = false;
    adv(1);
    const w0 = innerWidth, h0 = innerHeight;
    for (const [fx, fy, r] of [[0.5, 0.55, 0.13], [0.35, 0.72, 0.075], [0.68, 0.72, 0.062], [0.25, 0.62, 0.047], [0.75, 0.60, 0.038], [0.5, 0.85, 0.05]]) {
      const p = W.pick(w0 * fx, h0 * fy);
      if (p) W.scars.stamp(W.toLocal(p), { r, depth: 0.95, heat: 0, dark: 2 });
    }
    adv(1 / 30);
    W.scars.drain?.();
    W.shakeCam.copy(W.camera);
    W.ship.light?.();
    W.air.update();
    W.ship.shade?.();
    return true;
  }
  if (id === 'lance') {
    const s = u.focus.pos.clone().negate().setY(0).normalize();
    W.camera.position.copy(s.applyAxisAngle(new V(0, 1, 0), -0.55).setY(0.2).setLength(3.4));
    W.ship.morph(true, true);
    W.hud.arm(12);
    adv(2);
    Object.assign(W.input, { over: true, x: innerWidth * 0.5, y: innerHeight * 0.48, cd: 0, down: true });
    adv(3.5);
    W.scars.drain?.();
    W.shakeCam.copy(W.camera);
    W.ship.light?.();
    W.air.update();
    W.ship.shade?.();
    return true;
  }
  if (id === 'foes' || id === 'fort') {
    if (id === 'fort' && u.planets[4]) {
      const q = u.planets[4];
      u.dropFocus(); u.finish(q); u.setFocus(q);
      W.rig.pos.copy(q.pos);
      for (let i = 0; i < 600 && (u.job || u.low.length); i++) u.step(true);
    }
    const s = u.focus.pos.clone().negate().setY(0).normalize();
    W.camera.position.copy(s.applyAxisAngle(new V(0, 1, 0), -0.55).setY(0.2).setLength(3.4));
    adv(0.5);
    W.foes.clear();
    let fortOk = false;
    if (id === 'fort') {
      try {
        const st = W.fort?.st;
        if (st) { st.stage = 3; W.fort.wait = 0.01; fortOk = true; }
      } catch {}
    }
    if (!fortOk) {
      W.foes.spawn?.(id === 'fort' ? { jet: 4, swarm: 4, boat: 2, aegis: 1 } : { jet: 3, boat: 1, aegis: 1 });
    }
    adv(2.5);
    W.shakeCam.copy(W.camera);
    W.ship.light?.();
    W.air.update();
    W.ship.shade?.();
    return true;
  }
  return false;
};

async function captureRun({ distDir, backend, scenes, width = 640, height = 360, extraQuery = '' }) {
  const { server, port } = await startServer(distDir);
  const browserOpt = findBrowser();
  const args = [
    '--headless=new',
    '--enable-unsafe-webgpu',
    '--ignore-gpu-blocklist',
    '--autoplay-policy=no-user-gesture-required',
  ];
  const browser = await chromium.launch({ ...browserOpt, headless: true, args });
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  ctx.setDefaultTimeout(120000);

  const errors = [];
  const warnings = [];
  page.on('console', m => {
    if (m.type() === 'error') { errors.push(m.text()); console.error(`[${backend} console.error]`, m.text()); }
    else if (m.type() === 'warning') warnings.push(m.text());
  });
  page.on('pageerror', e => {
    const msg = `pageerror: ${e.message}\n${e.stack || ''}`;
    errors.push(msg);
    console.error(`[${backend} pageerror]`, msg);
  });
  await page.route(u => /^https?:$/.test(u.protocol) && u.hostname !== 'localhost', r => {
    errors.push('外部請求: ' + r.request().url());
    r.abort();
  });

  // 保留 Three.js WebGL2 _clientWaitAsync 與 compileAsync (COMPLETION_STATUS_KHR) 的 rAF 輪詢，避免非同步回讀與著色器編譯被凍結卡住
  await page.addInitScript(() => {
    let s = 1234567, vt = 0, n = 0;
    Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const raf = requestAnimationFrame.bind(window);
    window.requestAnimationFrame = f => {
      const src = f ? String(f) : '';
      if (src.includes('clientWaitSync') || src.includes('COMPLETION_STATUS_KHR')) return raf(f);
      return raf(() => {
        let up = false;
        try { up = !!window.WORLDKILN; } catch {}
        if (up && ++n > 3) { window.parked = true; return; }
        f((vt += 1000 / 60));
      });
    };
  });

  const backendParam = backend === 'webgl' ? '&backend=webgl' : '';
  const query = `?q=mid&wear=0&foes=0&start=0&cine=0&hush=0&dawn=0${backendParam}${extraQuery}`;
  await page.goto(`http://localhost:${port}/${query}`);
  await page.waitForFunction(() => window.WORLDKILN?.game?.mode === 'play', null, { timeout: 60000 });
  await page.waitForFunction(() => window.parked, null, { polling: 50, timeout: 60000 });

  const backendInfo = await page.evaluate(() => {
    const r = window.WORLDKILN.renderer;
    const b = r.backend;
    return {
      isWebGPURenderer: !!r.isWebGPURenderer,
      isWebGPUBackend: !!b?.isWebGPUBackend,
      isWebGLBackend: !!b?.isWebGLBackend,
      isWebGLRenderer: !!r.isWebGLRenderer,
    };
  });

  // 隱藏 HUD 讓純 3D 畫面更容易肉眼比對（保留頭盔 HUD 線條在 3D 畫布內）
  await page.evaluate(() => {
    const s = document.createElement('style');
    s.textContent = '#hud,#top,#pad,#bars,#msg,#radio,#title,#boot{display:none!important}';
    document.head.appendChild(s);
  });

  await page.evaluate(settle);
  // 等待武器輪盤 3D 縮圖非同步烘焙完成，確保 WebGPU 與 WebGL2 的所有圖示皆已填滿
  await page.evaluate(async () => {
    const W = window.WORLDKILN;
    if (W.bay?.load) await Promise.race([W.bay.load(), new Promise(r => setTimeout(r, 15000))]);
  });

  const shots = {};
  for (const id of scenes) {
    // 每張場景都先乾淨回到母星系第 1 顆行星軌道，避免黑洞／外星系／飛行狀態互相影響
    await page.evaluate(() => {
      const W = window.WORLDKILN, u = W.univ;
      if (W.input) W.input.down = false;
      if (W.cockpit?.on) W.cockpit.toggle(false);
      W.ship?.morph(false, true);
      if (u.star !== W.HOME) { u.dropFocus(); u.enter(W.HOME); }
      const q = u.planets[1] || u.planets[0];
      if (q) {
        if (u.focus !== q) { u.dropFocus(); u.finish(q); u.setFocus(q); }
        if (W.rig.mode !== 'orbit') {
          W.rig.pos.copy(q.pos).addScaledVector(q.pos.clone().normalize(), -q.R * 3.4);
          u.dock(true);
          for (let k = 0; k < 240 && W.rig.mode !== 'orbit'; k++) W.advance(1 / 60);
        }
        W.rig.pos.copy(q.pos);
        for (let i = 0; i < 600 && (u.job || u.low.length); i++) u.step(true);
      }
    });

    const handled = await page.evaluate(setupExtra, [id]);
    if (!handled) {
      await page.evaluate(setup, [id, false]);
    }

    // 等非同步 GPU 回讀（scars 人口分布）到位，若期間有新回讀則重建城市並更新畫面
    await page.evaluate(async () => {
      const W = window.WORLDKILN;
      const hadPending = (W.scars?.pending?.length || 0) > 0;
      if (W.scars?.wait) await Promise.race([W.scars.wait(), new Promise(r => setTimeout(r, 2000))]);
      if (W.univ?.focus) {
        if (W.city && (hadPending || !W.city.town)) {
          const g = W.city.build(W.univ.focus);
          while (!g.next().done) {}
          W.city.born = -99;
        }
        W.city?.gather?.(W.shakeCam);
      }
      W.hud?.tick?.(0);
      W.ship?.light?.();
      W.spaceIBL?.update?.();
      W.post.fresh = true;
      await W.post.render(W.world.parent, W.shakeCam, 0);
      await W.post.render(W.world.parent, W.shakeCam, 0);
    });

    const buf = await page.screenshot({ type: 'png' });
    shots[id] = buf;
  }

  await browser.close();
  server.close();
  return { backendInfo, shots, errors, warnings };
}

async function compositeAndDiff(scenes, baselineMap, gpuMap, glMap, outDir, prefix) {
  fs.mkdirSync(outDir, { recursive: true });
  const browserOpt = findBrowser();
  const browser = await chromium.launch({ ...browserOpt, headless: true, args: ['--headless=new'] });
  const page = await browser.newPage();

  const report = [];
  for (const id of scenes) {
    const b0 = baselineMap[id]?.toString('base64') || null;
    const b1 = gpuMap[id]?.toString('base64') || null;
    const b2 = glMap[id]?.toString('base64') || null;

    const res = await page.evaluate(async ([s0, s1, s2, label]) => {
      const load = async b64 => {
        if (!b64) return null;
        const img = new Image();
        img.src = 'data:image/png;base64,' + b64;
        await img.decode();
        return img;
      };
      const [i0, i1, i2] = await Promise.all([load(s0), load(s1), load(s2)]);
      const ref = i0 || i1 || i2;
      const w = ref.width, h = ref.height;
      const getData = img => {
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const x = c.getContext('2d');
        x.drawImage(img, 0, 0, w, h);
        return x.getImageData(0, 0, w, h).data;
      };
      const diffImgs = (a, b) => {
        if (!a || !b) return null;
        const da = getData(a), db = getData(b);
        const B = 8, cols = Math.floor(w / B), rows = Math.floor(h / B);
        const cellAvg = d => {
          const out = new Float64Array(cols * rows * 3);
          for (let y = 0; y < rows * B; y++)
            for (let x = 0; x < cols * B; x++)
              for (let k = 0; k < 3; k++)
                out[(((y / B) | 0) * cols + ((x / B) | 0)) * 3 + k] += d[(y * w + x) * 4 + k] / (B * B);
          return out;
        };
        const ca = cellAvg(da), cb = cellAvg(db);
        let maxCell = 0, changed = 0, sumAbs = 0;
        for (let i = 0; i < ca.length; i += 3) {
          const e = Math.max(Math.abs(ca[i] - cb[i]), Math.abs(ca[i + 1] - cb[i + 1]), Math.abs(ca[i + 2] - cb[i + 2]));
          if (e > maxCell) maxCell = e;
          if (e > 10) changed++;
          sumAbs += (Math.abs(ca[i] - cb[i]) + Math.abs(ca[i + 1] - cb[i + 1]) + Math.abs(ca[i + 2] - cb[i + 2])) / 3;
        }
        return {
          meanDiff: +(sumAbs / (cols * rows)).toFixed(2),
          maxCell: +maxCell.toFixed(1),
          changedPct: +((changed / (cols * rows)) * 100).toFixed(2),
        };
      };

      const dGpuVsOrig = diffImgs(i0, i1);
      const dGlVsOrig = diffImgs(i0, i2);
      const dGpuVsGl = diffImgs(i1, i2);

      // 輸出 3 欄並排圖（含頂部標題列）
      const bar = 28, gap = 6;
      const cv = document.createElement('canvas');
      cv.width = w * 3 + gap * 2;
      cv.height = h + bar;
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#111';
      ctx.fillRect(0, 0, cv.width, cv.height);
      const cols = [
        [i0, `Original (${label})`],
        [i1, `WebGPU${dGpuVsOrig ? ` | mean=${dGpuVsOrig.meanDiff} max=${dGpuVsOrig.maxCell} chg=${dGpuVsOrig.changedPct}%` : ''}`],
        [i2, `WebGL2${dGlVsOrig ? ` | mean=${dGlVsOrig.meanDiff} max=${dGlVsOrig.maxCell} chg=${dGlVsOrig.changedPct}%` : ''}`],
      ];
      ctx.font = '13px monospace';
      ctx.fillStyle = '#eee';
      cols.forEach(([img, title], idx) => {
        const x = idx * (w + gap);
        ctx.fillText(title, x + 8, 19);
        if (img) ctx.drawImage(img, x, bar, w, h);
      });
      return {
        png: cv.toDataURL('image/png').split(',')[1],
        dGpuVsOrig,
        dGlVsOrig,
        dGpuVsGl,
      };
    }, [b0, b1, b2, id]);

    const outPath = path.join(outDir, `${prefix}_${id}.png`);
    fs.writeFileSync(outPath, Buffer.from(res.png, 'base64'));
    report.push({ scene: id, outPath, ...res, png: undefined });
  }

  await browser.close();
  return report;
}

const args = process.argv.slice(2);
const isBaseline = args.includes('--baseline');
const mIdx = args.indexOf('--milestone');
const milestone = mIdx >= 0 ? args[mIdx + 1] : 'M1';
const sIdx = args.indexOf('--scenes');
const customScenes = sIdx >= 0 ? args[sIdx + 1].split(',').filter(Boolean) : null;
const scenes = customScenes || MILESTONE_SCENES[isBaseline ? 'M0' : milestone] || MILESTONE_SCENES.M1;

const distDir = path.join(ROOT, '.cache', 'compare-dist');
await build(distDir, { raw: false });

if (isBaseline) {
  fs.mkdirSync(BASELINE_DIR, { recursive: true });
  console.log(`[M0 Baseline] 拍攝原版基準截圖 (${scenes.length} 場景)...`);
  const res = await captureRun({ distDir, backend: 'original', scenes });
  console.log('Backend info:', JSON.stringify(res.backendInfo));
  for (const [id, buf] of Object.entries(res.shots)) {
    fs.writeFileSync(path.join(BASELINE_DIR, `${id}.png`), buf);
  }
  console.log(`完成！基準圖存於 ${BASELINE_DIR}`);
  console.log(`Errors: ${res.errors.length}`, res.errors);
  if (res.errors.length) process.exit(1);
} else {
  console.log(`[${milestone}] 啟動 WebGPU 與 WebGL2 雙後端拍攝 (${scenes.length} 場景)...`);
  const gpuRes = await captureRun({ distDir, backend: 'webgpu', scenes });
  const glRes = await captureRun({ distDir, backend: 'webgl', scenes });

  console.log('WebGPU backend info:', JSON.stringify(gpuRes.backendInfo));
  console.log('WebGL2 backend info:', JSON.stringify(glRes.backendInfo));
  console.log('WebGPU errors:', gpuRes.errors.length, gpuRes.errors.slice(0, 5));
  console.log('WebGL2 errors:', glRes.errors.length, glRes.errors.slice(0, 5));

  const baselineMap = {};
  for (const id of scenes) {
    const f = path.join(BASELINE_DIR, `${id}.png`);
    if (fs.existsSync(f)) baselineMap[id] = fs.readFileSync(f);
  }

  const report = await compositeAndDiff(scenes, baselineMap, gpuRes.shots, glRes.shots, COMPARE_DIR, milestone);
  console.log('\n=== 視覺比對報告 ===');
  for (const r of report) {
    console.log(
      `${r.scene.padEnd(10)} | GPU vs Orig: ${r.dGpuVsOrig ? `mean=${r.dGpuVsOrig.meanDiff} max=${r.dGpuVsOrig.maxCell} chg=${r.dGpuVsOrig.changedPct}%` : 'N/A'} | GL2 vs Orig: ${r.dGlVsOrig ? `mean=${r.dGlVsOrig.meanDiff} max=${r.dGlVsOrig.maxCell} chg=${r.dGlVsOrig.changedPct}%` : 'N/A'} | GPU vs GL2: ${r.dGpuVsGl ? `mean=${r.dGpuVsGl.meanDiff} max=${r.dGpuVsGl.maxCell}` : 'N/A'}`
    );
  }

  let fail = false;
  if (!gpuRes.backendInfo.isWebGPUBackend) { console.error('FAIL: WebGPU 模式未實際啟用 WebGPUBackend！'); fail = true; }
  if (!glRes.backendInfo.isWebGLBackend) { console.error('FAIL: WebGL2 降級模式未實際啟用 WebGLBackend！'); fail = true; }
  if (gpuRes.errors.length > 0) { console.error('FAIL: WebGPU 模式有 console/page 錯誤！'); fail = true; }
  if (glRes.errors.length > 0) { console.error('FAIL: WebGL2 降級模式有 console/page 錯誤！'); fail = true; }
  if (fail) process.exit(1);
}
