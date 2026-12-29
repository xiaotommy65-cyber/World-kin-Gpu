// 雲下超近距微距攝影與海洋／PBR 實拍驗證腳本
// 用法：node tools/photo-closeup.mjs [--out <輸出資料夾>]
// 直接飛入 r=1.0175 雲殼底下、鎖定正對日光半球的座標，拍攝真實 FFT 海浪、動態前後幀演進、低空海洋星與實拍 PBR 海岸岩崖。
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const OUT = outIdx >= 0 && args[outIdx + 1] ? path.resolve(args[outIdx + 1]) : path.join(ROOT, '.shots', 'closeup');
fs.mkdirSync(OUT, { recursive: true });

const require = createRequire(path.join(ROOT, 'package.json'));
const { chromium } = require('playwright');
const { settle } = await import(new URL('./scenes.mjs', import.meta.url).href);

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
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port })));
}

const SHOTS = [
  {
    id: 'wave_skim',
    label: '海面掠射角 FFT 巨湧 (雲下)',
    planetMode: 'ocean',
    alt: 1.0115,
    sunAngleDeg: 68,
    latOffset: 0.12,
    pitchDownDeg: 18,
    yawTowardSunDeg: 0,
    fov: 30,
    hideShip: true,
    timeSec: 12.0,
    hero: true,
  },
  {
    id: 'wave_overhead',
    label: '日光俯視 FFT 浪紋與白沫 (雲下)',
    planetMode: 'ocean',
    alt: 1.014,
    sunAngleDeg: 48,
    latOffset: 0.18,
    pitchDownDeg: 42,
    yawTowardSunDeg: 12,
    fov: 26,
    hideShip: true,
    timeSec: 12.0,
  },
  {
    id: 'ocean_daylight',
    label: '海洋星低空日光實機飛行',
    planetMode: 'ocean',
    alt: 1.075,
    sunAngleDeg: 58,
    latOffset: 0.14,
    pitchDownDeg: 22,
    yawTowardSunDeg: 18,
    fov: 38,
    hideShip: false,
    shipPos: [0.16, -0.025], // 在相機正前方 0.16 處，完整展示船身＋海洋星雲海（船體約 0.42 寬）
    timeSec: 12.0,
  },
  {
    id: 'shore_pbr',
    label: '類地大陸與海岸實拍 PBR 近景 (雲下)',
    planetMode: 'terra',
    alt: 1.0155,
    sunAngleDeg: -32,
    latOffset: 0.18,
    pitchDownDeg: 32,
    yawTowardSunDeg: 15,
    fov: 28,
    hideShip: true,
    timeSec: 12.0,
    hero: true,
  },
];

const { server, port } = await startServer(path.join(ROOT, 'dist'));
const br = await chromium.launch({
  headless: true,
  ...findBrowser(),
  args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan,UseSkiaRenderer', '--ignore-gpu-blocklist'],
});

async function runPass(query, waitAAA, captureMotion) {
  const pg = await br.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(`http://127.0.0.1:${port}/${query}`, { waitUntil: 'domcontentloaded' });
  await pg.waitForFunction(() => !!window.WORLDKILN && !!document.querySelector('#go'), null, { timeout: 60000 });
  await pg.waitForTimeout(500);
  await pg.click('#go');
  await pg.waitForTimeout(350);
  await pg.evaluate(settle);
  if (waitAAA) {
    await pg.evaluate(() => window.WORLDKILN.pbrPack?.load?.());
    await pg.waitForFunction(() => window.WORLDKILN.aaaU?.uBioPBR?.value === 1, null, { timeout: 30000 }).catch(() => {});
  }
  await pg.evaluate(() => {
    const st = document.createElement('style');
    st.textContent = '.hud, #title, #boot, #guide, #cue, #hint, #notice, #radio, #wk-split, #wk-prof, #sheet { display: none !important; opacity: 0 !important; }';
    document.head.appendChild(st);
  });

  // 先拍 Terra（母星系 index 1），再拍 Ocean（遠距 warp），避免切走後回不到母星系
  const ordered = [
    ...SHOTS.filter(s => s.planetMode === 'terra'),
    ...SHOTS.filter(s => s.planetMode === 'ocean'),
  ];

  const imgs = {};
  let motionB = null;
  let diag = null;
  let currentPlanet = 'terra';

  for (const s of ordered) {
    const res = await pg.evaluate(({ s, currentPlanet }) => {
      const W = window.WORLDKILN;
      const u = W.univ;
      const V = W.camera.position.constructor;
      const drain = () => { for (let i = 0; i < 600 && (u.job || u.low.length); i++) u.step(true); };

      W.cockpit.toggle(false);
      W.ship.morph(false, true);

      if (s.planetMode === 'terra' && currentPlanet !== 'terra') {
        const q = u.planets[1];
        if (u.focus !== q) { u.dropFocus(); u.finish(q); u.setFocus(q); drain(); }
      } else if (s.planetMode === 'ocean' && currentPlanet !== 'ocean') {
        const star = W.stars.near(u.gal, 400).map(x => x.s).find(st => !W.info(st).kind && W.systemOf(st).some(p => p.type === 5));
        u.dropFocus();
        u.enter(star);
        const oi = u.planets.findIndex(p => p.type === 5);
        const q = u.planets[oi];
        u.finish(q);
        u.setFocus(q);
        drain();
      }

      const q = u.focus;
      W.rig.mode = 'orbit';
      W.rig.pos.copy(q.pos);
      if (W.exodus) { W.exodus.p = null; W.exodus.clear(); }

      const sunW = q.pos.clone().negate().normalize();
      const upRef = Math.abs(sunW.y) < 0.9 ? new V(0, 1, 0) : new V(1, 0, 0);
      const horiz = new V().crossVectors(upRef, sunW).normalize();
      const upW = new V().crossVectors(sunW, horiz).normalize();

      const sa = (s.sunAngleDeg * Math.PI) / 180;
      const n = sunW.clone().multiplyScalar(Math.cos(sa))
        .addScaledVector(horiz, Math.sin(sa))
        .addScaledVector(upW, s.latOffset)
        .normalize();

      const camPos = n.clone().multiplyScalar(s.alt);
      const toSunT = sunW.clone().addScaledVector(n, -sunW.dot(n)).normalize();
      if (s.yawTowardSunDeg) toSunT.applyAxisAngle(n, (s.yawTowardSunDeg * Math.PI) / 180);

      const pd = (s.pitchDownDeg * Math.PI) / 180;
      const viewDir = toSunT.clone().multiplyScalar(Math.cos(pd)).addScaledVector(n, -Math.sin(pd)).normalize();

      W.camera.up.copy(n);
      W.camera.position.copy(camPos);
      W.camera.fov = s.fov;
      W.camera.near = 0.0015;
      W.camera.far = 200;
      W.camera.updateProjectionMatrix();
      W.camera.lookAt(camPos.clone().addScaledVector(viewDir, 0.5));
      W.camera.updateMatrixWorld(true);

      // 保持船體在視野內（hideShip 時隱藏以拍純淨微距波浪與岩崖）
      W.ship.g.visible = !s.hideShip;
      if (!s.hideShip) {
        const [fwdD, downD] = s.shipPos || [0.16, -0.025];
        W.ship.g.scale.setScalar(0.18);
        W.ship.g.position.copy(camPos).addScaledVector(viewDir, fwdD).addScaledVector(n, downD);
        W.ship.g.lookAt(camPos.clone().addScaledVector(viewDir, 0.5));
        W.ship.g.updateMatrixWorld(true);
      }

      // 同步星球自轉反矩陣下的 uSun / uCam
      const invQ = W.world.getWorldQuaternion(W.camera.quaternion.clone()).invert();
      W.game.t = s.timeSec;
      W.U.uTime.value = s.timeSec;
      W.world.updateMatrixWorld(true);
      W.U.uSun.value.copy(sunW).applyQuaternion(invQ);
      W.U.uCam.value.copy(camPos).applyQuaternion(invQ);

      // 同步更新 FFT 海洋、大氣、IBL 與陰影
      if (W.oceanFFT) {
        W.oceanFFT.lastTime = -1;
        W.oceanFFT.update(s.timeSec, 1 / 60, true);
      }
      W.air.update();
      W.spaceIBL?.update?.();
      W.ship.light?.();
      W.ship.shade?.();

      W.shakeCam.copy(W.camera);
      W.shakeCam.fov = s.fov;
      W.shakeCam.near = 0.0015;
      W.shakeCam.far = 200;
      W.shakeCam.updateProjectionMatrix();
      W.shakeCam.updateMatrixWorld(true);

      W.post.fresh = true;
      W.post.render(W.world.parent, W.shakeCam, 0);
      W.post.render(W.world.parent, W.shakeCam, 1 / 60);

      const tA = W.U?.tA?.value;
      const td = W.renderer?.backend?.get?.(tA);
      const ot = W.aaaU?.tOcean?.value;
      const otd = ot ? W.renderer?.backend?.get?.(ot) : null;
      return {
        planetMode: s.planetMode,
        planetName: q.name,
        planetType: q.type,
        diag: {
          rt: [W.post.pic.width, W.post.pic.height],
          tAMipLevels: td?.texture?.mipLevelCount ?? null,
          oceanMipLevels: otd?.texture?.mipLevelCount ?? null,
          uOceanFFT: W.aaaU?.uOceanFFT?.value ?? 0,
          uBioPBR: W.aaaU?.uBioPBR?.value ?? 0,
          isWebGPU: W.renderer?.backend?.isWebGPUBackend ?? false,
        },
      };
    }, { s, currentPlanet });

    currentPlanet = res.planetMode;
    diag = res.diag;
    await pg.waitForTimeout(90);
    const raw = (await pg.screenshot({ type: 'png' }));
    imgs[s.id] = raw;
    console.log(`[${query || 'AAA'}] ${s.id} (${res.planetName}, type ${res.planetType})`);

    // 拍攝 wave_motion：同一機位推進 1.6 秒（8 子步），驗證 FFT 真實動態波浪演進與白沫衰減
    if (captureMotion && s.id === 'wave_skim') {
      await pg.evaluate(() => {
        const W = window.WORLDKILN;
        const steps = 8;
        const dt = 0.2;
        for (let i = 1; i <= steps; i++) {
          const t = 12.0 + i * dt;
          W.game.t = t;
          W.U.uTime.value = t;
          W.oceanFFT?.update?.(t, dt, true);
        }
        W.spaceIBL?.update?.();
        W.post.fresh = true;
        W.post.render(W.world.parent, W.shakeCam, 0);
        W.post.render(W.world.parent, W.shakeCam, 1 / 60);
      });
      await pg.waitForTimeout(90);
      motionB = await pg.screenshot({ type: 'png' });
    }
  }

  await pg.close();
  return { imgs, motionB, errs, diag };
}

async function stitchSideBySide(pg, outPath, leftBuf, rightBuf, leftLabel, rightLabel) {
  const b64A = leftBuf.toString('base64');
  const b64B = rightBuf.toString('base64');
  const url = await pg.evaluate(async ({ b64A, b64B, leftLabel, rightLabel }) => {
    const load = (b64) => new Promise(res => {
      const im = new Image();
      im.onload = () => res(im);
      im.src = 'data:image/png;base64,' + b64;
    });
    const [imA, imB] = await Promise.all([load(b64A), load(b64B)]);
    const c = document.createElement('canvas');
    c.width = 1280;
    c.height = 382;
    const x = c.getContext('2d');
    x.fillStyle = '#090e16';
    x.fillRect(0, 0, 1280, 382);
    x.drawImage(imA, 0, 22, 640, 360);
    x.drawImage(imB, 640, 22, 640, 360);
    x.fillStyle = '#8be8ff';
    x.font = '600 13px system-ui, sans-serif';
    x.fillText(leftLabel, 10, 15);
    x.fillText(rightLabel, 650, 15);
    x.strokeStyle = 'rgba(139,232,255,0.65)';
    x.lineWidth = 2;
    x.beginPath();
    x.moveTo(640, 0);
    x.lineTo(640, 382);
    x.stroke();
    return c.toDataURL('image/png');
  }, { b64A, b64B, leftLabel, rightLabel });
  fs.writeFileSync(outPath, Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
}

const before = await runPass('?legacy=1', false, false);
const after = await runPass('', true, true);

const pg = await br.newPage({ viewport: { width: 1280, height: 720 } });
for (const s of SHOTS) {
  await stitchSideBySide(
    pg,
    path.join(OUT, `closeup_${s.id}.png`),
    before.imgs[s.id],
    after.imgs[s.id],
    `BEFORE — 原版 1:1 (${s.id})`,
    `AFTER — ${s.label} (${s.id})`,
  );
  if (s.hero) {
    fs.writeFileSync(path.join(OUT, `closeup_hero_${s.id}.png`), after.imgs[s.id]);
  }
}

await stitchSideBySide(
  pg,
  path.join(OUT, 'closeup_wave_motion.png'),
  after.imgs.wave_skim,
  after.motionB,
  'FFT 動態海浪 t = 12.0s',
  'FFT 動態海浪 t = 13.6s (8 子步演進)',
);

await br.close();
server.close();
console.log(JSON.stringify({
  outDir: OUT,
  beforeErrs: before.errs,
  afterErrs: after.errs,
  beforeDiag: before.diag,
  afterDiag: after.diag,
  shots: [...SHOTS.map(s => `closeup_${s.id}.png`), 'closeup_wave_motion.png'],
}, null, 2));
