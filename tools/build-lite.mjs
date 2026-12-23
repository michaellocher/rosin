// Cuts smaller sample packs for phones out of public/samples: fewer pitches, same recordings, nothing re-encoded.
// Usage: node tools/build-lite.mjs   (run after build-samples or build-percussion)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const DIR = 'public/samples', OUT = `${DIR}/lite`, full = JSON.parse(readFileSync(`${DIR}/manifest.json`)), lite = {}; mkdirSync(OUT, { recursive: true });
const thin = ps => { // keep the ends and as few pitches as possible between them, never more than 7 semitones apart
  const out = [ps[0]]; for (let i = 1; i < ps.length; i++) if (i === ps.length - 1 || ps[i + 1] - out.at(-1) > 7) out.push(ps[i]); return out;
};
let total = 0;
for (const [name, list] of Object.entries(full)) {
  if (name === 'perc') { lite.perc = list; continue; } // small already, shared with the full set
  const raw = readFileSync(`${DIR}/${name}.bin`), trem = name.endsWith('-trem'), chunks = []; let pos = 0; lite[name] = [];
  for (const l of trem ? [1] : [0, 1]) {
    const own = list.filter(s => s.l === l), keep = name === 'violin-arco' ? null : new Set(thin([...new Set(own.map(s => s.m))].sort((a, b) => a - b))); // the tune keeps every pitch
    for (const s of own) if (!keep || keep.has(s.m)) { chunks.push(raw.subarray(s.o, s.o + s.n)); lite[name].push({ ...s, o: pos }); pos += s.n; }
  }
  writeFileSync(`${OUT}/${name}.bin`, Buffer.concat(chunks)); total += pos; console.log(name.padEnd(13), `${list.length} -> ${lite[name].length}`, (pos / 1e6).toFixed(2) + ' MB');
}
writeFileSync(`${OUT}/manifest.json`, JSON.stringify(lite)); console.log('total', (total / 1e6).toFixed(1), 'MB');
