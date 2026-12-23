// Turns the raw VSCO-2-CE wavs (CC0) into one Opus pack per instrument+articulation plus a manifest.
// Usage: node tools/build-samples.mjs <rawDir> <outDir>
import { execFileSync } from 'node:child_process';
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const [raw, out] = process.argv.slice(2);
const SR = 48000, PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const MAXLEN = { arco: 9, trem: 6, pizz: 2.6, spic: 1.3 };

function detect(x, from, guess) { // normalised autocorrelation within ±2.5 semitones of a guess
  const N = Math.min(8192 * 2, x.length - from - 4000), f0 = 440 * 2 ** ((guess - 69) / 12);
  if (N < 3000) return null;
  const lo = Math.floor(SR / (f0 * 2 ** (2.5 / 12))), hi = Math.ceil(SR / (f0 / 2 ** (2.5 / 12))), r = [];
  for (let l = lo - 1; l <= hi + 1; l++) {
    let a = 0, b = 0, c = 0;
    for (let i = 0; i < N; i++) { const p = x[from + i], q = x[from + i + l]; a += p * q; b += p * p; c += q * q; }
    r.push(a / Math.sqrt(b * c + 1e-12));
  }
  let k = 1; for (let i = 1; i < r.length - 1; i++) if (r[i] > r[k]) k = i;
  const d = (r[k - 1] - r[k + 1]) / (2 * (r[k - 1] - 2 * r[k] + r[k + 1]) || 1);
  return { midi: 69 + 12 * Math.log2(SR / (lo - 1 + k + d) / 440), conf: r[k] };
}

const manifest = {};
for (const set of readdirSync(raw).filter(d => d.includes('-'))) {
  const art = set.split('-')[1], chunks = [], list = []; let pos = 0, odd = [];
  for (const f of readdirSync(join(raw, set)).sort()) {
    const m = f.match(/_([A-G])(s?)(\d)_(p|f|v\d)/); if (!m) { console.log('skip', f); continue; }
    let written = PC[m[1]] + (m[2] ? 1 : 0) + 12 * (+m[3] + 1);
    if (set === 'celli-trem' && f.startsWith('trem_B2')) written -= 12; // mislabelled in the library
    const loud = m[4] === 'f' || (m[4] !== 'p' && m[4] !== 'v1');
    const b = execFileSync('ffmpeg', ['-v', 'error', '-i', join(raw, set, f), '-ac', '1', '-ar', SR, '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
    let x = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    const W = 240, env = []; for (let i = 0; i + W < x.length; i += W) { let s = 0; for (let j = 0; j < W; j++) s += x[i + j] ** 2; env.push(Math.sqrt(s / W)); }
    const peak = Math.max(...env), on = Math.max(0, env.findIndex(e => e > peak * .06) - 1);
    x = x.slice(on * W, on * W + MAXLEN[art] * SR); const e = env.slice(on);
    const sus = art === 'arco' || art === 'trem';
    const ref = sus ? (() => { const s = e.slice(60, 400).sort((a, b) => a - b); return s[s.length >> 1] || peak; })() : peak;
    const att = Math.max(0, e.findIndex(v => v > ref * .6)) * W / SR;
    // library octave names vary per folder: try both, trust correlation
    const from = Math.min(x.length >> 2, Math.floor((att + (sus ? .4 : .06)) * SR));
    const shift = /violin-(arco|pizz)$/.test(set) ? 0 : 12;
    const a = detect(x, from, written + shift);
    let midi = written + shift, cents = 0;
    if (a && a.conf > .8 && Math.abs(a.midi - midi) < 1.5) cents = Math.round((a.midi - midi) * 100); else odd.push(`${f}:${a ? a.midi.toFixed(2) + '@' + a.conf.toFixed(2) : '-'}`);
    if (Math.abs(cents) > 45 ) odd.push(`${f} cents=${cents}`);
    const g = .12 / (ref || 1), fade = Math.min(x.length, Math.floor((sus ? .3 : .15) * SR));
    let pk = 0; for (let i = 0; i < x.length; i++) { x[i] *= g; if (i > x.length - fade) x[i] *= (x.length - i) / fade; pk = Math.max(pk, Math.abs(x[i])); }
    const scale = pk > .95 ? .95 / pk : 1; if (scale < 1) x = x.map(v => v * scale);
    const enc = execFileSync('ffmpeg', ['-v', 'error', '-f', 'f32le', '-ar', SR, '-ac', '1', '-i', '-', '-c:a', 'libopus', '-b:a', '80k', '-f', 'ogg', '-'], { input: Buffer.from(x.buffer), maxBuffer: 1 << 26 });
    chunks.push(enc);
    list.push({ m: midi, c: cents, l: loud ? 1 : 0, o: pos, n: enc.length, a: +att.toFixed(3), g: +(1 / scale).toFixed(3), d: +(x.length / SR).toFixed(2) });
    pos += enc.length;
  }
  writeFileSync(join(out, set + '.bin'), Buffer.concat(chunks));
  manifest[set] = list;
  const at = list.map(s => s.a).sort((a, b) => a - b), cs = list.map(s => s.c);
  console.log(set, list.length, (pos / 1e6).toFixed(2) + 'MB', 'range', Math.min(...list.map(s => s.m)), Math.max(...list.map(s => s.m)), 'att med/max', at[at.length >> 1], at.at(-1), 'cents', Math.min(...cs), Math.max(...cs), odd.length ? '\n   odd ' + odd.slice(0, 12).join(' ') : '');
}
writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest));
