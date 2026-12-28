// 本機 Three.js r188 GLSL → TSL 轉譯工具（使用 node_modules/three/examples/jsm/transpiler/）
// 用法：
//   node tools/glsl-to-tsl.mjs src/shaders/lib-noise.glsl
//   node tools/glsl-to-tsl.mjs src/shaders/meter.frag --ref
//   node tools/glsl-to-tsl.mjs src/shaders/bake.frag --define BAKE=1 --define uType=0 --define uPass=0
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Transpiler from 'three/addons/transpiler/Transpiler.js';
import GLSLDecoder from 'three/addons/transpiler/GLSLDecoder.js';
import TSLEncoder from 'three/addons/transpiler/TSLEncoder.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHADERS = path.join(ROOT, 'src', 'shaders');

// 簡易 C 前置處理器：展開 #if / #ifdef / #ifndef / #else / #endif 與純值 #define，保留原始數學算式
export function preprocessGLSL(src, defines = {}) {
  const defs = { ...defines };
  // 先展開簡單巨集（無參數）與處理條件編譯
  const lines = src.split(/\r?\n/);
  const out = [];
  const stack = []; // { active, matched }
  const isActive = () => stack.every(s => s.active);

  const evalCond = expr => {
    let e = expr.trim();
    e = e.replace(/defined\s*\(\s*(\w+)\s*\)/g, (_, k) => (k in defs && defs[k] !== undefined ? '1' : '0'));
    e = e.replace(/defined\s+(\w+)/g, (_, k) => (k in defs && defs[k] !== undefined ? '1' : '0'));
    e = e.replace(/\b([A-Za-z_]\w*)\b/g, (_, k) => {
      if (k in defs) return String(defs[k]);
      return '0';
    });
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
    out.push(raw);
  }
  return out.join('\n');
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
  const file = args.find(a => !a.startsWith('-'));
  if (!file) {
    console.error('用法: node tools/glsl-to-tsl.mjs <shader路徑> [--ref] [--define K=V]');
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
