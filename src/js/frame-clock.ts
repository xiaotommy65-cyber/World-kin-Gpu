/* ───────────── 整張畫面花了顯示卡多久（?prof=1 的小面板用） ─────────────
   結果要等顯示卡做完才讀得回來，讀回來之前不量下一張。分段的毫秒在 gpu.ts 的 mark。 */
import * as THREE from './three';

type Timer = { begin(): void; end(): Promise<{ delta: number } | undefined> };

export class FrameClock {
  private timer: Timer | null = null;
  private busy = false;
  private failed = false;

  /** 開始量，回傳這一張有沒有在量 */
  begin(renderer: unknown) {
    const Make = (THREE as unknown as { GPUTimer?: new (r: unknown) => Timer }).GPUTimer;
    if (this.busy || this.failed || !Make) return false;
    try {
      (this.timer ||= new Make(renderer)).begin();
      return true;
    } catch {
      this.failed = true;
      return false;
    }
  }
  end(out: { gpuMs: number }) {
    this.busy = true;
    const fail = () => {
      this.busy = false;
      this.failed = true;
    };
    try {
      Promise.resolve(this.timer!.end()).then(r => {
        this.busy = false;
        if (r && Number.isFinite(r.delta)) out.gpuMs = out.gpuMs >= 0 ? out.gpuMs * 0.9 + r.delta * 0.1 : r.delta;
      }, fail);
    } catch {
      fail();
    }
  }
}
