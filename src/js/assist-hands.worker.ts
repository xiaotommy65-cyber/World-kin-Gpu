/* 看手的背景程式：一次只處理一張 320×240 的畫面，算完就丟，不存檔也不連網。
   主程式把手勢模型與 MediaPipe 的網址給它（都放在自己的網站），它只送回關節的座標。
   「身體任何部位」不用模型：先找一直在動的那一塊，再跟著它走。 */
import { HandLandmarker } from '@mediapipe/tasks-vision';
import { MultiHandArbitrator } from '../assist/arbitrator';
import { ForegroundSaliencyAutoLocker } from '../assist/foregroundAutoLock';
import { palmScale2D, type HandObservation } from '../assist/hands';
import { extractLumaGridAndLighting, PatchBridgeTracker } from '../assist/patchTracker';
import { adaptMediaPipeHandResult } from '../assist/visionAdapter';
import { Sway } from '../sim/assist';

type Ask =
  | { go: 'init'; part: number; js: string; wasm: string; model: string }
  | { go: 'part'; part: number }
  | { go: 'see'; pic: ImageBitmap; t: number };
// 它把「用哪種方式算」這種說明也當成錯誤印出來
const shout = console.error;
console.error = (...a: unknown[]) => (/^INFO/.test(String(a[0])) ? undefined : shout(...a));
const W = 160,
  H = 120;
let part = 0,
  eyes: HandLandmarker | null = null,
  at = { x: 0.5, y: 0.5 };
const pick = new MultiHandArbitrator(),
  find = new ForegroundSaliencyAutoLocker(4),
  track = new PatchBridgeTracker(),
  sway = new Sway(),
  ctx = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true })!,
  send = (m: unknown) => postMessage(m);

/** 縮成小張的黑白圖：看手機晃多少、跟著身體部位走都用它 */
function gray(pic: ImageBitmap) {
  ctx.drawImage(pic, 0, 0, W, H);
  return extractLumaGridAndLighting(ctx.getImageData(0, 0, W, H).data, W, H).grid;
}
/** 扣掉手機自己晃的份 */
function calm(o: HandObservation): HandObservation {
  const off = (p: { x: number; y: number }) => ({ x: p.x - sway.x, y: p.y - sway.y });
  return {
    ...o,
    wrist2D: off(o.wrist2D),
    middleMcp2D: off(o.middleMcp2D),
    indexMcp2D: off(o.indexMcp2D),
    pinkyMcp2D: off(o.pinkyMcp2D),
  };
}
function hand(pic: ImageBitmap, t: number): HandObservation | null {
  if (!eyes) return null;
  const r = eyes.detectForVideo(pic, t * 1000),
    all = adaptMediaPipeHandResult(r, t, 'Right', true);
  // 旁人的手伸進畫面時，留在原本那一隻：離上次位置最近的優先
  const cal = { centerX: at.x, centerY: at.y, halfSpanX: 0.2, halfSpanY: 0.2, baseScale: 0.15, baseWristX: 0.5, baseWristY: 0.5 }; // prettier-ignore
  let o = pick.selectPrimary(all, 'Right', cal, false).selected;
  if (!o && all.length === 1) o = all[0]; // 只有一隻又離得遠：人換了位置
  if (!o) return null;
  at = { ...o.middleMcp2D };
  if (part === 1) {
    const tip = r.landmarks[all.indexOf(o)]?.[8]; // 食指指尖
    if (tip) o = { ...o, middleMcp2D: { x: tip.x, y: tip.y } };
  }
  return o;
}
function anything(grid: Uint8Array, t: number): HandObservation | null {
  if (track.isAnyPartLocked()) {
    const r = track.trackDropout(grid, W, H, t);
    if (r.obs) return { ...r.obs, confidence: 0.9 };
    track.reset();
    find.reset();
  }
  const f = find.observe(grid, W, H);
  if (f.readyToLock && f.candidateNorm) track.lockCustomAnchor(grid, W, H, f.candidateNorm);
  return null;
}
const start = async (a: { js: string; wasm: string; model: string }) => {
  const buf = new Uint8Array(await (await fetch(a.model)).arrayBuffer());
  eyes = await HandLandmarker.createFromOptions(
    { wasmLoaderPath: a.js, wasmBinaryPath: a.wasm },
    { baseOptions: { modelAssetBuffer: buf, delegate: 'CPU' }, runningMode: 'VIDEO', numHands: 2 },
  );
};
onmessage = async (e: MessageEvent<Ask>) => {
  const m = e.data;
  try {
    if (m.go === 'see') {
      const c0 = performance.now(),
        g = gray(m.pic),
        o = part === 2 ? anything(g, m.t) : hand(m.pic, m.t);
      m.pic.close();
      sway.step(g, W, H, m.t, o && { ...o.middleMcp2D, r: Math.max(0.12, palmScale2D(o) * 1.3) });
      return send({ obs: o && calm(o), t: m.t, sway: sway.rate, ms: performance.now() - c0 });
    }
    part = m.part;
    track.reset();
    find.reset();
    sway.reset();
    if (m.go === 'init') {
      if (m.part !== 2) await start(m);
      send({ ready: true });
    }
  } catch (x) {
    send({ bad: String((x as Error)?.message || x) });
  }
};
