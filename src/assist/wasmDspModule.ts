/* ───────────── 標量 7 核 DSP WebAssembly 模組組裝器（純 ES2024，零 DOM 依賴） ───────────── */

import {
  encodeFuncType,
  encodeSection,
  encodeStr,
  encodeU32,
  TYPE_F32,
  TYPE_F64,
  TYPE_I32,
} from './wasmEncoder';
import {
  buildBiquadNotchStepBody,
  buildGoertzelBankBody,
  buildGoertzelWindowedBody,
  buildKalmanStep1DBody,
} from './wasmDspSignalKernels';
import {
  buildDtwBandBody,
  buildZnccPatchBody,
  buildZnccSearchGridBody,
} from './wasmDspVisionKernels';

/**
 * 建構包含 7 個原生標量 DSP 核心的合法 WebAssembly 模組（2 pages = 128 KiB 線性記憶體）：
 *   0: goertzel_windowed  1: zncc_patch        2: dtw_band
 *   3: goertzel_bank      4: zncc_search_grid  5: biquad_notch_step
 *   6: kalman_step_1d
 */
export function buildDspWasmBinary(): Uint8Array {
  const t0 = encodeFuncType([TYPE_I32, TYPE_I32, TYPE_I32, TYPE_F64, TYPE_F64], [TYPE_F64]);
  const t1 = encodeFuncType(
    [TYPE_I32, TYPE_I32, TYPE_I32, TYPE_F32, TYPE_I32, TYPE_I32, TYPE_I32],
    [TYPE_F32],
  );
  const t2 = encodeFuncType([TYPE_I32, TYPE_I32, TYPE_I32, TYPE_I32, TYPE_I32], [TYPE_F32]);
  const t3 = encodeFuncType(
    [TYPE_I32, TYPE_I32, TYPE_I32, TYPE_I32, TYPE_I32, TYPE_I32, TYPE_I32, TYPE_F64],
    [],
  );
  const t4 = encodeFuncType(
    [
      TYPE_I32, TYPE_I32, TYPE_I32, TYPE_F32,
      TYPE_I32, TYPE_I32, TYPE_I32, TYPE_I32,
      TYPE_I32, TYPE_I32, TYPE_I32,
    ],
    [TYPE_F32],
  );
  const t5 = encodeFuncType([TYPE_I32, TYPE_F64], [TYPE_F64]);
  const t6 = encodeFuncType(
    [TYPE_I32, TYPE_F64, TYPE_F64, TYPE_F64, TYPE_F64, TYPE_F64, TYPE_F64],
    [TYPE_I32],
  );

  const typeSection = encodeSection(1, [...encodeU32(7), ...t0, ...t1, ...t2, ...t3, ...t4, ...t5, ...t6]);
  const funcSection = encodeSection(3, [...encodeU32(7), 0, 1, 2, 3, 4, 5, 6]);
  const memSection = encodeSection(5, [...encodeU32(1), 0x01, ...encodeU32(2), ...encodeU32(4)]);
  const exportSection = encodeSection(7, [
    ...encodeU32(8),
    ...encodeStr('memory'), 0x02, 0,
    ...encodeStr('goertzel_windowed'), 0x00, 0,
    ...encodeStr('zncc_patch'), 0x00, 1,
    ...encodeStr('dtw_band'), 0x00, 2,
    ...encodeStr('goertzel_bank'), 0x00, 3,
    ...encodeStr('zncc_search_grid'), 0x00, 4,
    ...encodeStr('biquad_notch_step'), 0x00, 5,
    ...encodeStr('kalman_step_1d'), 0x00, 6,
  ]);

  const codeSection = encodeSection(10, [
    ...encodeU32(7),
    ...buildGoertzelWindowedBody(),
    ...buildZnccPatchBody(),
    ...buildDtwBandBody(),
    ...buildGoertzelBankBody(),
    ...buildZnccSearchGridBody(),
    ...buildBiquadNotchStepBody(),
    ...buildKalmanStep1DBody(),
  ]);

  return new Uint8Array([
    0x00, 0x61, 0x73, 0x6d,
    0x01, 0x00, 0x00, 0x00,
    ...typeSection,
    ...funcSection,
    ...memSection,
    ...exportSection,
    ...codeSection,
  ]);
}
