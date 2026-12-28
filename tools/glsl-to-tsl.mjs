// 本機 Three.js r188 GLSL → TSL 轉譯工具（使用 node_modules/three/examples/jsm/transpiler/）
// 用法：
//   node tools/glsl-to-tsl.mjs src/shaders/lib-noise.glsl
//   node tools/glsl-to-tsl.mjs src/shaders/meter.frag --ref
//   node tools/glsl-to-tsl.mjs --audit
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Transpiler from 'three/addons/transpiler/Transpiler.js';
import GLSLDecoder from 'three/addons/transpiler/GLSLDecoder.js';
import TSLEncoder from 'three/addons/transpiler/TSLEncoder.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHADERS = path.join(ROOT, 'src', 'shaders');

function skipBalanced(s, i, open, close) {
  let d = 0;
  for (; i < s.length; i++) {
    if (s[i] === open) d++;
    else if (s[i] === close && --d === 0) return i + 1;
  }
  return s.length;
}

// 展開 #if/#else/#endif 與 #define（支援無參數與函式型巨集），並補齊 GLSLDecoder 所需的 for 迴圈大括號
export function preprocessGLSL(src, defines = {}) {
  // 移除註解（保留換行）
  src = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*/g, '');
  const defs = { ...defines };
  const fnMacros = new Map();
  const lines = src.split(/\r?\n/);
  const out = [];
  const stack = [];
  const isActive = () => stack.every(s => s.active);

  const evalCond = expr => {
    let e = expr.trim();
    e = e.replace(/defined\s*\(\s*(\w+)\s*\)/g, (_, k) => (k in defs && defs[k] !== undefined ? '1' : '0'));
    e = e.replace(/defined\s+(\w+)/g, (_, k) => (k in defs && defs[k] !== undefined ? '1' : '0'));
    e = e.replace(/\b([A-Za-z_]\w*)\b/g, (_, k) => (k in defs ? String(defs[k]) : '0'));
    try {
      return !!Function(`"use strict"; return (${e});`)();
    } catch {
      return false;
    }
  };

  for (const raw of lines) {
    const line = raw.trim();
    let m;
    if ((m = /^#ifdef\s+(\w+)/.exec(line))) {
      const cond = isActive() && m[1] in defs && defs[m[1]] !== undefined && defs[m[1]] !== 0 && defs[m[1]] !== false;
      stack.push({ active: cond, matched: cond });
      continue;
    }
    if ((m = /^#ifndef\s+(\w+)/.exec(line))) {
      const has = m[1] in defs && defs[m[1]] !== undefined && defs[m[1]] !== 0 && defs[m[1]] !== false;
      const cond = isActive() && !has;
      stack.push({ active: cond, matched: cond });
      continue;
    }
    if ((m = /^#if\s+(.+)$/.exec(line))) {
      const cond = isActive() && evalCond(m[1]);
      stack.push({ active: cond, matched: cond });
      continue;
    }
    if ((m = /^#elif\s+(.+)$/.exec(line))) {
      const top = stack[stack.length - 1];
      const parentOk = stack.slice(0, -1).every(s => s.active);
      const cond = parentOk && !top.matched && evalCond(m[1]);
      top.active = cond;
      if (cond) top.matched = true;
      continue;
    }
    if (/^#else\b/.test(line)) {
      const top = stack[stack.length - 1];
      const parentOk = stack.slice(0, -1).every(s => s.active);
      top.active = parentOk && !top.matched;
      top.matched = true;
      continue;
    }
    if (/^#endif\b/.test(line)) {
      stack.pop();
      continue;
    }
    if (!isActive()) continue;
    if (/^precision\s+\w+\s+\w+\s*;/.test(line)) continue;
    if ((m = /^#define\s+(\w+)\(([^)]*)\)\s*(.*)$/.exec(line))) {
      fnMacros.set(m[1], { args: m[2].split(',').map(a => a.trim()).filter(Boolean), body: m[3] });
      continue;
    }
    if ((m = /^#define\s+(\w+)(?:\s+(.*))?$/.exec(line))) {
      defs[m[1]] = m[2] !== undefined ? m[2].trim() : '1';
      continue;
    }
    out.push(raw);
  }

  let code = out.join('\n');
  // 展開函式型 #define
  for (let pass = 0; pass < 4 && fnMacros.size; pass++) {
    for (const [name, { args, body }] of fnMacros) {
      const re = new RegExp(`\\b${name}\\s*\\(`, 'g');
      let res = '', last = 0, m;
      while ((m = re.exec(code))) {
        const start = m.index + m[0].length - 1;
        const end = skipBalanced(code, start, '(', ')');
        const inner = code.slice(start + 1, end - 1);
        const callArgs = [];
        let cur = '', depth = 0;
        for (const ch of inner) {
          if (ch === '(') depth++;
          else if (ch === ')') depth--;
          if (ch === ',' && depth === 0) { callArgs.push(cur.trim()); cur = ''; }
          else cur += ch;
        }
        if (cur.trim()) callArgs.push(cur.trim());
        let rep = body;
        args.forEach((a, idx) => {
          rep = rep.replace(new RegExp(`\\b${a}\\b`, 'g'), callArgs[idx] ?? '');
        });
        res += code.slice(last, m.index) + rep;
        last = re.lastIndex = end;
      }
      code = res + code.slice(last);
    }
  }
  // 展開物件型 #define（不含純數字旗標如 BAKE/REAL 除非被用到）
  for (const [k, v] of Object.entries(defs)) {
    if (k === 'BAKE' || k === 'REAL' || k === 'VOL' || k === 'NEAR' || k === 'PLATE') continue;
    if (typeof v === 'string' && v.length && v !== '1') {
      code = code.replace(new RegExp(`\\b${k}\\b`, 'g'), v);
    }
  }
  // 移除 GLSL 特殊修飾字（invariant gl_Position;）
  code = code.replace(/\binvariant\s+\w+\s*;/g, '');
  // 補齊巢狀無括號 for(...) for(...) { ... } 與單行 for(...);
  code = wrapBracelessFor(code);
  return code;
}

function wrapBracelessFor(code) {
  let changed = true;
  for (let iter = 0; iter < 6 && changed; iter++) {
    changed = false;
    const re = /\bfor\s*\(/g;
    let m;
    while ((m = re.exec(code))) {
      const headerEnd = skipBalanced(code, m.index + m[0].length - 1, '(', ')');
      let j = headerEnd;
      while (j < code.length && /\s/.test(code[j])) j++;
      if (code[j] === '{') continue;
      // 找出單一敘述的結尾（可能是另一個 for / if 或到 ;）
      let stmtEnd = findStmtEnd(code, j);
      code = code.slice(0, headerEnd) + '{' + code.slice(j, stmtEnd) + '}' + code.slice(stmtEnd);
      changed = true;
      break;
    }
  }
  return code;
}

function findStmtEnd(code, i) {
  if (code.startsWith('for', i) && /\bfor\s*\(/.test(code.slice(i, i + 10))) {
    const p = code.indexOf('(', i);
    const h = skipBalanced(code, p, '(', ')');
    let j = h;
    while (j < code.length && /\s/.test(code[j])) j++;
    return findStmtEnd(code, j);
  }
  if (code[i] === '{') return skipBalanced(code, i, '{', '}');
  let d = 0;
  for (let j = i; j < code.length; j++) {
    if (code[j] === '(') d++;
    else if (code[j] === ')') d--;
    else if (code[j] === ';' && d === 0) return j + 1;
  }
  return code.length;
}

export function transpileGLSL(glslSource, { reference = false, defines = {} } = {}) {
  const pre = preprocessGLSL(glslSource, defines);
  const decoder = new GLSLDecoder();
  const encoder = new TSLEncoder();
  encoder.reference = reference;
  const transpiler = new Transpiler(decoder, encoder);
  return transpiler.parse(pre);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.includes('--audit')) {
    const all = fs.readdirSync(SHADERS).sort();
    let ok = 0, fail = 0;
    const fails = [];
    for (const f of all) {
      const s = fs.readFileSync(path.join(SHADERS, f), 'utf8').replace(/\$\{[^}]+\}/g, '');
      try {
        transpileGLSL(s, { reference: true, defines: { BAKE: 0, REAL: 0, VOL: 0, uType: 0, uPass: 0, NEAR: 0, PLATE: 0, HUBS: 6 } });
        ok++;
      } catch (e) {
        fail++;
        fails.push(`${f.padEnd(28)} -> ${e.message.split('\n')[0]}`);
      }
    }
    console.log(`GLSLDecoder Audit: OK=${ok}/${all.length}, FAIL=${fail}`);
    for (const l of fails) console.log(' ', l);
    process.exit(0);
  }
  const file = args.find(a => !a.startsWith('-'));
  if (!file) {
    console.error('用法: node tools/glsl-to-tsl.mjs <shader路徑> [--ref] [--define K=V] | --audit');
    process.exit(1);
  }
  const ref = args.includes('--ref');
  const defines = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--define' && args[i + 1]) {
      const [k, v = '1'] = args[++i].split('=');
      defines[k] = Number.isNaN(Number(v)) ? v : Number(v);
    }
  }
  const full = path.isAbsolute(file) ? file : path.join(ROOT, file);
  const src = fs.readFileSync(full, 'utf8');
  console.log(transpileGLSL(src, { reference: ref, defines }));
}
