// Packs a small recorded percussion kit (VCSL, CC0). Usage: node tools/build-percussion.mjs <rawDir> <samplesDir>   (raw files: <kind>__<name>.wav)
import { execFileSync } from 'node:child_process'; import { readdirSync, readFileSync, writeFileSync } from 'node:fs'; import { join } from 'node:path';
const [raw, out] = process.argv.slice(2), SR = 48000, MAX = { kick: 1.1, box: .6, clap: .7, shaker: .3, frame: 1.4, mallet: .9, swell: 9, cymbal: 4 }, list = [], chunks = []; let o = 0;
for (const f of readdirSync(raw).sort()) {
  const k = f.split('__')[0], b = execFileSync('ffmpeg', ['-v', 'error', '-i', join(raw, f), '-ac', '1', '-ar', SR, '-f', 'f32le', '-'], { maxBuffer: 1 << 28 }); let x = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  let pk = 0, at = 0; x.forEach((v, i) => { if (Math.abs(v) > pk) { pk = Math.abs(v); at = i; } }); const on = k === 'swell' ? 0 : Math.max(0, x.findIndex(v => Math.abs(v) > pk * .05) - 96);
  x = x.slice(on, on + Math.min(MAX[k] * SR, k === 'swell' ? at - on + SR * 1.5 : 1e9)).map(v => v / pk * .9); const fade = Math.min(x.length >> 1, SR * (k === 'swell' ? 1.2 : .25)); for (let i = 0; i < fade; i++) x[x.length - 1 - i] *= i / fade;
  const enc = execFileSync('ffmpeg', ['-v', 'error', '-f', 'f32le', '-ar', SR, '-ac', '1', '-i', '-', '-c:a', 'libopus', '-b:a', '80k', '-f', 'ogg', '-'], { input: Buffer.from(x.buffer), maxBuffer: 1 << 26 });
  const v = +(f.match(/_v(\d)_/)?.[1] ?? 0), loud = /_(f|ff)_|_f1/.test(f) || v >= (k === 'kick' ? 5 : 3); chunks.push(enc); list.push({ k, l: loud ? 1 : 0, o, n: enc.length, p: +((at - on) / SR).toFixed(3) }); o += enc.length;
}
writeFileSync(join(out, 'perc.bin'), Buffer.concat(chunks)); const mf = join(out, 'manifest.json'), m = JSON.parse(readFileSync(mf)); m.perc = list; writeFileSync(mf, JSON.stringify(m));
console.log(list.length, (o / 1e6).toFixed(2) + 'MB', list.map(s => s.k + s.l + '@' + s.p).join(' '));
