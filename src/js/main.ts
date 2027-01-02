/* ───────────── 啟動 ─────────────
   進入點。模組之間可以互相 import，但載入當下只能用底層的東西（core、state、render、planet、space、fx、pool、spring、range），
   其餘要等這裡呼叫 init()、join() 或第一幀之後才用，這樣載入順序才不會有影響。 */
import { bus, emit } from './bus';
import './nav';
import './wire';
import './tally';
import './notices';
import './haptics';
import './feel';
import './witness';
import * as THREE from './three';
import * as Sim from '../sim/index';
import { GFX, PLANETS, Q, TUNE } from './core';
import { game } from './state';
import { bake, camera, eye, post, renderer, scene, shakeCam } from './render';
import { fold } from './fold';
import { Glow } from './glow';
import { U, air, deck, detail, scars, skins, surf, world, land, globe, clouds, atmo } from './planet';
import { fx, parts, rocks, toLocal, toWorld } from './fx';
import { swarm } from './swarm';
import { damage } from './damage';
import { FEATS, packScar, store, unpackScar } from './store';
import { AU, HOME, LY, ODD, galaxy, info } from '../sim/index';
import { far } from './far';
import { heaven, skyJob } from './heaven';
import { rig } from './rig';
import { stars } from './stars';
import { comp, kepler, systemOf, systems } from './system';
import { niceDir, univ } from './universe';
import { belt } from './belt';
import { city } from './city';
import { drift } from './drift';
import { comet } from './comet';
import { moves, soon } from './moves';
import { motion } from './motion';
import { HEADS } from './heads';
import { mecha } from './mecha';
import { plates } from './mecha-plates';
import { entities, range, refit } from './range';
import { ink } from './ink';
import { mark } from './hits';
import { shot } from './shot';
import { dof } from './dof';
import { sway } from './sway';
import { plasma, plasmaC } from './plasma';
import { vfx } from './vfx';
import { laser, ship } from './ship';
import { cockpit } from './cockpit';
import { ride } from './ride';
import { frames } from './frames';
import { helm } from './helm';
import { suit } from './suit';
import { flight } from './flight';
import { heading } from './heading';
import { pike } from './pike';
import { rack } from './rack';
import { WEAPONS } from './weapons';
import { missiles, shell } from './shots/throw';
import { blade, crescent } from './blade';
import { foes } from './foes';
import { exodus } from './exodus';
import { fort } from './fort';
import { fist } from './fist';
import { arcweb } from './arcweb';
import { grapple } from './grapple';
import { rift } from './rift';
import { lance } from './lance';
import { moon } from './moon';
import { react } from './react';
import { radio } from './radio';
import { SoundManager, sfx } from './sound';
import { music } from './music';
import { ruin } from './ruin';
import { input, pick, mid } from './input';
import { hud } from './hud';
import { chime, sessionTake, ui } from './ui';
import { guide } from './guide';
import { trigger } from './keys';
import { bay } from './bay';
import { map } from './map';
import { shutter } from './shutter';
import { advance, begin, fit, pace, perf, resize, scale } from './loop';
import { hand, pwa, stick, wheel } from './touch';
import { gpu } from './gpu';
import { late, openAssist, openStudio } from './late';
import { assets } from './assets';
import { models } from './models';
import { line } from './line';
import { bgm } from './stream';
import { back } from './back';
import { course } from './course';
import { trace } from './trace';
import { latch } from './latch';
import { yard } from './yard';
import { scree } from './scree';
import { tracks } from './tracks';
import { wear } from './wear';
import { gyro } from './gyro';
import { aaa } from './aaa';
import { gpuCompute } from './compute';
import { spaceIBL } from './ibl';
import { aaaU } from './aaa';
import { paint } from './paint';

BOOT.to(0.62, '正在準備畫面…');
await renderer.init();
aaa.init(renderer);
if (aaa.isWebGPU && post.rt.samples) post.rt.samples = 4; // WebGPU 只有 1 或 4，標準畫質寫的 2 等於沒有抗鋸齒
fold.arm(post.rt, renderer, scene, post.mips);
if (Q.get('lamp') !== '0') Glow.make(renderer, post.mips).then(g => (post.lamp = g), console.warn); // ?lamp=0 比較用
if (aaa.on && aaa.isWebGPU) {
  // 延遲載入 WebGPU 專屬後製／Compute／CC0 PBR 塊（WebGL2 與省電檔零下載）
  late.postAAA.load().catch(() => {});
  late.gpuFx.load().catch(() => {});
  late.pbr
    .load()
    .then(m => m.pbrPack.load())
    .catch(() => {});
}
BOOT.to(0.64, '正在讀取存檔…');
ship.init();
cockpit.init();
helm.init();
fort.join(foes);
await store.open();
paint.wear(store.meta?.paint);
frames.init();
BOOT.to(0.65, '正在準備畫面…');
const quick = !!sessionTake('quick'),
  testing = sessionTake('bench') || Q.get('bench') === '1';
if (testing) store.guest();
if (!Q.has('head')) plates.pick(HEADS[store.s.head]?.id ?? '');
FEATS.find(f => f.id === 'arms')!.goal = WEAPONS.length;
for (const w of WEAPONS) refit(w.id);
refit('blade');
resize();
// 別人分享的星標網址（?star=…&p=…）優先，沒有才回到上次離開的地方。用過就從網址拿掉，重新整理才不會又跳回去
const visit = Sim.readStar(Q.get('star'), Q.get('p'));
if (visit) {
  Q.delete('star');
  Q.delete('p');
  try {
    history.replaceState(history.state, '', location.pathname + (Q.size ? '?' + Q : '') + location.hash);
  } catch {}
}
{
  const m = visit || store.meta?.at,
    L = systemOf(m?.star || HOME);
  const p = L[m ? m.i : 1] || L[0];
  wear.ask(p); // 和著色器同時準備
  await gpu.first(p);
  BOOT.to(0.9, '正在生成星球…');
  for (let i = 0; i < 60 && wear.due(p); i++) await new Promise(r => setTimeout(r, 40)); // 最多多等兩秒多，還沒好就先開場
  gpu.boot = false;
}
detail.bake();
hud.init();
gyro.init();
if (store.s.mech) ship.morph(true, true);
cockpit.set(store.s.fpv as number);
{
  const m = visit || store.meta?.at;
  univ.t = store.meta?.t || 0;
  univ.enter(m?.star || HOME);
  const p = univ.planets[m ? m.i : 1] || univ.planets[0];
  univ.finish(p);
  univ.setFocus(p);
  // 不能在背景編譯的裝置，趁開始畫面還蓋著先把同一個恆星系的都畫好
  if (!gpu.side) for (let i = 0; i < 200 && (univ.job || univ.low.length); i++) univ.step(true);
  if (visit || !m) store.arrive(p);
  camera.position.copy(niceDir(p)).multiplyScalar(fit(p));
  if (!m) univ.aim(univ.planets[0]); // 新遊戲先帶去熔岩星；之後由領航決定
  univ.update(0, 0);
  heaven.bake();
  skyJob.update(univ.gal, 0, true);
}
BOOT.to(0.96, '正在開啟畫面…');
await ui.worn; // 介面的材質圖換好了才掀開
ship.idle();
if (Q.get('start') !== '0' && !testing && !Q.has('vfx')) {
  if (sessionTake('go')) {
    guide.meet();
  } else ui.enter();
}
// 語音預設就開著：這個瀏覽器聽得懂、沒有自己關掉的人才載。閒下來再載，不拖慢開場
if (store.s.aid.cam) openAssist();
else if (store.s.aid.mic !== 0 && ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window))
  (window.requestIdleCallback || ((f: () => void) => setTimeout(f, 800)))(() => openAssist(), { timeout: 3000 });
if (!ui.title) back.arm();
addEventListener('pagehide', () => store.save());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    store.save();
    dispatchEvent(new Event('blur')); // 有些手機切走時不送 blur：手指與按鍵一律當作放開，回來才不會自己一直開火
  }
  sfx.hide(document.hidden);
});
window.WORLDKILN = {
  globe,
  fold,
  clouds,
  atmo,
  city,
  wear,
  eroder: Sim.eroder,
  civOf: Sim.civOf,
  bake,
  land,
  bus,
  course,
  trace,
  latch,
  gyro,
  gpu,
  air,
  detail,
  deck,
  cockpit,
  ride,
  frames,
  helm,
  suit,
  foes,
  fort,
  moon,
  music,
  line,
  exodus,
  react,
  radio,
  chime,
  trigger,
  damage,
  motion,
  moves,
  rack,
  soon,
  flight,
  heading,
  get scale() {
    return scale;
  },
  game,
  scars,
  fx,
  parts,
  swarm,
  rocks,
  entities,
  perf,
  pace,
  advance,
  camera,
  shakeCam,
  world,
  U,
  post,
  renderer,
  aaa,
  spaceIBL,
  sfx,
  missiles,
  ruin,
  range,
  ink,
  plasma,
  plasmaC,
  vfx,
  shell,
  sway,
  shot,
  dof,
  eye,
  mark,
  mid,
  SoundManager,
  pick,
  toLocal,
  toWorld,
  univ,
  tracks,
  yard,
  scree,
  far,
  rig,
  ship,
  stars,
  map,
  laser,
  skyJob,
  TUNE,
  get bench() {
    return late.tuner.now?.bench;
  },
  WEAPONS,
  surf,
  skins,
  store,
  packScar,
  unpackScar,
  FEATS,
  ui,
  guide,
  hud,
  shutter,
  stick,
  hand,
  wheel,
  mecha,
  plates,
  blade,
  lance,
  grapple,
  rift,
  fist,
  arcweb,
  pike,

  crescent,
  pwa,
  input,
  bay,
  late,
  assets,
  models,
  bgm,
  THREE: {
    WebGLRenderTarget: THREE.WebGLRenderTarget,
    RenderTarget: THREE.RenderTarget,
    NodeMaterial: THREE.NodeMaterial,
    PlaneGeometry: THREE.PlaneGeometry,
    Scene: THREE.Scene,
    Camera: THREE.Camera,
    Mesh: THREE.Mesh,
    DataTexture: THREE.DataTexture,
    LinearFilter: THREE.LinearFilter,
  },
  PLANETS,
  GFX,
  systemOf,
  systems,
  info,
  belt,
  drift,
  comet,
  ODD,
  kepler,
  galaxy,
  HOME,
  AU,
  LY,
  comp,
  neb: Sim.nebulaeNear,
  compute: gpuCompute,
  aaaU,
  paint,
  get oceanFFT() {
    return late.gpuFx.now?.gpuFx.oceanFFT;
  },
  get pbrPack() {
    return late.pbr.now?.pbrPack;
  },
  get gpuFx() {
    return late.gpuFx.now?.gpuFx;
  },
}; // 除錯與自動驗證用
requestAnimationFrame(t => {
  begin(t);
  BOOT.done();
  setTimeout(() => {
    gpu.eager = !!testing;
    const warm = gpu.warm();
    if (testing) late.tuner.load().then(m => m.bench.auto(warm, quick));
    models.start();
    vfx.load();
    if (Q.has('vfx')) openStudio(Q.get('vfx') || '');
    if (store.slow) emit('save.slow', {});
  }, 30);
});
