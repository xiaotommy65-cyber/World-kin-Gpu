/* ───────────── 瀏覽器超低延遲 AudioWorklet 聲學微觸發感測器（AcousticMicroTriggerSensor） ─────────────
   目的：以 Web Audio AudioWorklet（專屬音訊執行緒 128-sample / 2.7ms 幀）即時推送 PCM 至
   AcousticMicroTriggerEngine，並於不支援 Worklet 或嚴格 CSP 阻擋 Blob URL 時無縫降級至 AnalyserNode 輪詢。
   隱私與安全紅線：
   - 絕不錄音、絕不保存音訊、絕不傳送網路；
   - 支援外部即時注入 getSafetyState() 與 isAsrGated()（嚴守硬不變量 #3 與 #4）。
*/

import {
  AcousticMicroTriggerEngine,
  type AcousticFrameAnalysis,
  type AcousticMicroTriggerConfig,
  type AcousticMicroTriggerEvent,
  type ControlSafetyState,
} from './acousticMicroTrigger';

export interface AcousticSensorStatus {
  readonly supported: boolean;
  readonly active: boolean;
  readonly backend: 'AUDIOWORKLET' | 'ANALYSER_FALLBACK' | 'IDLE';
  readonly sampleRateHz: number;
  readonly error: string | null;
  readonly lastAnalysis: AcousticFrameAnalysis | null;
}

export interface AcousticSensorOptions {
  readonly config?: Partial<AcousticMicroTriggerConfig>;
  readonly getSafetyState?: () => ControlSafetyState;
  readonly isAsrGated?: () => boolean;
  readonly onTrigger?: (event: AcousticMicroTriggerEvent, analysis: AcousticFrameAnalysis) => void;
  readonly onFrame?: (analysis: AcousticFrameAnalysis) => void;
}

const WORKLET_PROCESSOR_NAME = 'assist-acoustic-micro-trigger';

const WORKLET_INLINE_SOURCE = `
class AssistAcousticMicroTriggerProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._buf = new Float32Array(256);
    this._offset = 0;
  }
  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0]) return true;
    const ch = input[0];
    for (let i = 0; i < ch.length; i += 1) {
      this._buf[this._offset++] = ch[i];
      if (this._offset >= this._buf.length) {
        const copy = new Float32Array(this._buf);
        this.port.postMessage(copy.buffer, [copy.buffer]);
        this._offset = 0;
      }
    }
    return true;
  }
}
registerProcessor('${WORKLET_PROCESSOR_NAME}', AssistAcousticMicroTriggerProcessor);
`;

export function supportsAcousticMicroTriggerSensor(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices !== 'undefined' &&
    typeof navigator.mediaDevices.getUserMedia === 'function' &&
    typeof window !== 'undefined' &&
    (typeof window.AudioContext === 'function' ||
      typeof (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext === 'function')
  );
}

export class AcousticMicroTriggerSensor {
  readonly engine: AcousticMicroTriggerEngine;
  private readonly getSafetyState: () => ControlSafetyState;
  private readonly isAsrGated: () => boolean;
  private readonly onTrigger?: (event: AcousticMicroTriggerEvent, analysis: AcousticFrameAnalysis) => void;
  private readonly onFrame?: (analysis: AcousticFrameAnalysis) => void;

  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private analyser: AnalyserNode | null = null;
  private fallbackBuf: Float32Array<ArrayBuffer> = new Float32Array(256);
  private fallbackTimer: ReturnType<typeof setInterval> | null = null;
  private active = false;
  private backend: 'AUDIOWORKLET' | 'ANALYSER_FALLBACK' | 'IDLE' = 'IDLE';
  private error: string | null = null;
  private lastAnalysis: AcousticFrameAnalysis | null = null;

  constructor(options: AcousticSensorOptions = {}) {
    this.engine = new AcousticMicroTriggerEngine(options.config);
    this.getSafetyState = options.getSafetyState ?? (() => 'ACTIVE');
    this.isAsrGated = options.isAsrGated ?? (() => false);
    this.onTrigger = options.onTrigger;
    this.onFrame = options.onFrame;
  }

  async start(): Promise<boolean> {
    if (this.active) return true;
    this.error = null;
    if (!supportsAcousticMicroTriggerSensor()) {
      this.error = '此瀏覽器環境不支援低延遲聲學微觸發感測。';
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        video: false,
      });

      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) {
        for (const t of stream.getTracks()) t.stop();
        this.error = '無法建立低延遲 AudioContext。';
        return false;
      }

      const ctx = new Ctor({ latencyHint: 'interactive' });
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }

      const source = ctx.createMediaStreamSource(stream);
      this.stream = stream;
      this.audioCtx = ctx;
      this.sourceNode = source;
      this.engine.reset();

      const attachedWorklet = await this.tryAttachWorklet(ctx, source);
      if (!attachedWorklet) {
        this.attachAnalyserFallback(ctx, source);
      }

      this.active = true;
      return true;
    } catch (err) {
      this.stop();
      this.error = err instanceof Error ? err.message : '麥克風存取失敗或遭拒絕。';
      return false;
    }
  }

  private async tryAttachWorklet(
    ctx: AudioContext,
    source: MediaStreamAudioSourceNode,
  ): Promise<boolean> {
    if (
      typeof ctx.audioWorklet === 'undefined' ||
      typeof AudioWorkletNode === 'undefined' ||
      typeof Blob === 'undefined' ||
      typeof URL === 'undefined' ||
      typeof URL.createObjectURL !== 'function'
    ) {
      return false;
    }
    let blobUrl: string | null = null;
    try {
      const blob = new Blob([WORKLET_INLINE_SOURCE], { type: 'application/javascript' });
      blobUrl = URL.createObjectURL(blob);
      await ctx.audioWorklet.addModule(blobUrl);
      const node = new AudioWorkletNode(ctx, WORKLET_PROCESSOR_NAME);
      node.port.onmessage = (ev: MessageEvent<ArrayBuffer>) => {
        if (!this.active || !(ev.data instanceof ArrayBuffer)) return;
        this.handlePcmBlock(new Float32Array(ev.data), ctx.sampleRate);
      };
      source.connect(node);
      this.workletNode = node;
      this.backend = 'AUDIOWORKLET';
      return true;
    } catch {
      return false;
    } finally {
      if (blobUrl) {
        try {
          URL.revokeObjectURL(blobUrl);
        } catch {
          // Ignore revoke error
        }
      }
    }
  }

  private attachAnalyserFallback(ctx: AudioContext, source: MediaStreamAudioSourceNode): void {
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0;
    source.connect(analyser);
    this.analyser = analyser;
    this.fallbackBuf = new Float32Array(analyser.fftSize);
    this.backend = 'ANALYSER_FALLBACK';
    this.fallbackTimer = setInterval(() => {
      if (!this.active || !this.analyser) return;
      this.analyser.getFloatTimeDomainData(this.fallbackBuf);
      this.handlePcmBlock(this.fallbackBuf, ctx.sampleRate);
    }, 8);
  }

  private handlePcmBlock(pcm: Float32Array, sampleRateHz: number): void {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const analysis = this.engine.processFrame(pcm, sampleRateHz, nowMs, {
      safetyState: this.getSafetyState(),
      asrGated: this.isAsrGated(),
    });
    this.lastAnalysis = analysis;
    this.onFrame?.(analysis);
    if (analysis.triggeredEvent) {
      this.onTrigger?.(analysis.triggeredEvent, analysis);
    }
  }

  getStatus(): AcousticSensorStatus {
    return {
      supported: supportsAcousticMicroTriggerSensor(),
      active: this.active,
      backend: this.backend,
      sampleRateHz: this.audioCtx?.sampleRate ?? 0,
      error: this.error,
      lastAnalysis: this.lastAnalysis,
    };
  }

  stop(): void {
    this.active = false;
    this.backend = 'IDLE';
    if (this.fallbackTimer !== null) {
      clearInterval(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    if (this.workletNode) {
      try {
        this.workletNode.port.onmessage = null;
        this.workletNode.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      this.workletNode = null;
    }
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      this.sourceNode = null;
    }
    this.analyser = null;
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      }
      this.stream = null;
    }
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
  }

  destroy(): void {
    this.stop();
  }
}
