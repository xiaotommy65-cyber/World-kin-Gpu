/* ───────────── WebAssembly Core & SIMD 1.0 二進位編碼基礎原語（純 ES2024，零 DOM 依賴） ───────────── */

export const TYPE_I32 = 0x7f;
export const TYPE_F32 = 0x7d;
export const TYPE_F64 = 0x7c;
export const TYPE_V128 = 0x7b;
export const FUNC_TYPE = 0x60;
export const VOID_BLOCK = 0x40;

export const OP_BLOCK = 0x02;
export const OP_LOOP = 0x03;
export const OP_IF = 0x04;
export const OP_END = 0x0b;
export const OP_BR_IF = 0x0d;
export const OP_RETURN = 0x0f;
export const OP_CALL = 0x10;
export const OP_LOCAL_GET = 0x20;
export const OP_LOCAL_SET = 0x21;
export const OP_LOCAL_TEE = 0x22;
export const OP_F32_LOAD = 0x2a;
export const OP_F64_LOAD = 0x2b;
export const OP_I32_LOAD8_U = 0x2d;
export const OP_I32_STORE = 0x36;
export const OP_F32_STORE = 0x38;
export const OP_F64_STORE = 0x39;
export const OP_I32_CONST = 0x41;
export const OP_F32_CONST = 0x43;
export const OP_F64_CONST = 0x44;
export const OP_I32_LT_S = 0x48;
export const OP_I32_GT_S = 0x4a;
export const OP_I32_LE_S = 0x4c;
export const OP_F32_LT = 0x5d;
export const OP_F32_GT = 0x5e;
export const OP_F32_LE = 0x5f;
export const OP_F64_GT = 0x64;
export const OP_I32_ADD = 0x6a;
export const OP_I32_SUB = 0x6b;
export const OP_I32_MUL = 0x6c;
export const OP_I32_SHL = 0x74;
export const OP_F32_SQRT = 0x91;
export const OP_F32_ADD = 0x92;
export const OP_F32_SUB = 0x93;
export const OP_F32_MUL = 0x94;
export const OP_F32_DIV = 0x95;
export const OP_F32_MIN = 0x96;
export const OP_F32_MAX = 0x97;
export const OP_F64_SQRT = 0x9f;
export const OP_F64_ADD = 0xa0;
export const OP_F64_SUB = 0xa1;
export const OP_F64_MUL = 0xa2;
export const OP_F64_DIV = 0xa3;
export const OP_F64_MIN = 0xa4;
export const OP_F64_MAX = 0xa5;
export const OP_F32_CONVERT_I32_S = 0xb2;

// SIMD 128-bit prefix (Wasm SIMD 1.0 spec)
export const OP_SIMD_PREFIX = 0xfd;

export function encodeU32(value: number): number[] {
  const out: number[] = [];
  let v = value >>> 0;
  do {
    let byte = v & 0x7f;
    v >>>= 7;
    if (v !== 0) byte |= 0x80;
    out.push(byte);
  } while (v !== 0);
  return out;
}

export function encodeS32(value: number): number[] {
  const out: number[] = [];
  let v = value | 0;
  let more = true;
  while (more) {
    let byte = v & 0x7f;
    v >>= 7;
    if ((v === 0 && (byte & 0x40) === 0) || (v === -1 && (byte & 0x40) !== 0)) {
      more = false;
    } else {
      byte |= 0x80;
    }
    out.push(byte);
  }
  return out;
}

export function encodeF32(value: number): number[] {
  const buf = new ArrayBuffer(4);
  new DataView(buf).setFloat32(0, value, true);
  return Array.from(new Uint8Array(buf));
}

export function encodeF64(value: number): number[] {
  const buf = new ArrayBuffer(8);
  new DataView(buf).setFloat64(0, value, true);
  return Array.from(new Uint8Array(buf));
}

export function encodeStr(str: string): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < str.length; i += 1) {
    bytes.push(str.charCodeAt(i) & 0x7f);
  }
  return [...encodeU32(bytes.length), ...bytes];
}

export function encodeSection(id: number, payload: number[]): number[] {
  return [id, ...encodeU32(payload.length), ...payload];
}

export function encodeFuncType(params: number[], results: number[]): number[] {
  return [FUNC_TYPE, ...encodeU32(params.length), ...params, ...encodeU32(results.length), ...results];
}

export function encodeCodeBody(localGroups: Array<[number, number]>, instrs: number[]): number[] {
  const body: number[] = [...encodeU32(localGroups.length)];
  for (const [count, valType] of localGroups) {
    body.push(...encodeU32(count), valType);
  }
  body.push(...instrs, OP_END);
  return [...encodeU32(body.length), ...body];
}
