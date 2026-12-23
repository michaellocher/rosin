// Engraves bars as a real quartet score with VexFlow.
import { keyName, spell } from './conductor.js';
const CLEF = ['treble', 'treble', 'alto', 'bass', 'treble'], REST = { treble: 'b/4', alto: 'c/4', bass: 'd/3' }, LABEL = ['Vln. I', 'Vln. II', 'Vla.', 'Vc.', 'You'];
const DUR = { 4: 'w', 3: 'hd', 2: 'h', 1.5: 'qd', 1: 'q', .75: '8d', .5: '8', .25: '16' };
const pieces = (t, d) => { // split a length into note values that respect the beat
  const out = []; while (d > .01) { const off = t % 1, max = off ? 1 - off : d; const x = [4, 3, 2, 1.5, 1, .75, .5, .25].find(v => v <= max + .001 && v <= d + .001) ?? .25; out.push([t, x]); t += x; d -= x; } return out;
};
function voice(VF, b, p) {
  const clef = CLEF[p], out = [], ties = []; let t = 0; const q = x => Math.round(x * 4) / 4;
  const spelled = p => { const s = spell(p, b.key, b.mode); return `${s.letter.toLowerCase()}${s.acc > 0 ? '#'.repeat(s.acc) : 'b'.repeat(-s.acc)}/${s.oct}`; };
  const make = (keys, x, rest) => { const n = new VF.StaveNote({ keys, duration: DUR[x] + (rest ? 'r' : ''), clef, autoStem: !rest }); if (DUR[x].includes('d')) VF.Dot.buildAndAttach([n], { all: true }); return n; };
  const rest = (a, len) => pieces(a, len).forEach(([, x]) => out.push(make([REST[clef]], x, true)));
  const ns = (b.notes[p] || []).map(n => ({ ...n, t: q(n.t), d: Math.max(.25, q(n.d)) })).filter(n => n.t < b.beats).sort((x, y) => x.t - y.t || x.p - y.p);
  if (!ns.length) { out.push(new VF.StaveNote({ keys: [REST[clef]], duration: 'wr', clef, alignCenter: true })); return { out, ties }; }
  ns.forEach((n, i) => {
    if (n.t < t) return; if (n.t > t) rest(t, n.t - t);
    const end = Math.min(n.t + n.d, ns.slice(i + 1).find(m => m.t > n.t)?.t ?? b.beats, b.beats);
    const keys = [...new Set(ns.filter(m => m.t === n.t).map(m => m.p))].map(spelled); let prev = null; // double stops share a stem
    for (const [, x] of pieces(n.t, end - n.t)) {
      const v = make(keys, x);
      if (n.a === 'spic') v.addModifier(new VF.Articulation('a.').setPosition(v.getStemDirection() === 1 ? 4 : 3));
      if (n.a === 'trem') v.addModifier(new VF.Tremolo(3));
      if (prev) ties.push([prev, v]); prev = v; out.push(v);
    }
    t = end;
  });
  if (t < b.beats) rest(t, b.beats - t); return { out, ties };
}
const technique = b => p => b.notes[p]?.length ? (b.notes[p][0].a === 'pizz' ? 'pizz.' : 'arco') : null;

/** Draw bars into el. perLine systems; `slots` keeps empty bars so the page does not jump. */
export function engrave(el, bars, { width = 640, perLine = 2, slots = bars.length, now = -1, beatsBefore = 0, ink = '#16271f', solo = true } = {}) {
  const VF = globalThis.VexFlow ?? globalThis.Vex?.Flow; el.replaceChildren(); if (!bars.length) return;
  const staves = solo && bars.some(b => b.notes[4]?.length) ? [4, 0, 1, 2, 3] : [0, 1, 2, 3], gap = 66, sysH = staves.length * gap + 50, lines = Math.ceil(slots / perLine), height = lines * sysH + 14;
  const r = new VF.Renderer(el, VF.Renderer.Backends.SVG); r.resize(width, height); const c = r.getContext(); c.setFillStyle(ink); c.setStrokeStyle(ink);
  const svg = el.querySelector('svg'); svg.setAttribute('viewBox', `0 0 ${width} ${height}`); svg.removeAttribute('width'); svg.removeAttribute('height'); svg.style.cssText = el.style.cssText = ''; // VexFlow pins pixel sizes; let CSS decide
  const last = bars.at(-1);
  for (let l = 0; l < lines; l++) {
    const y = l * sysH + 22, left = 50, first = bars[l * perLine] ?? last, head = 62 + Math.min(6, Math.abs([0, 5, 2, 3, 4, 1, 6, 1, 4, 3, 2, 5][(first.key + (first.mode === 'minor' ? 3 : 0)) % 12])) * 8 + 14, w = (width - left - head - 8) / perLine;
    for (let i = 0; i < perLine; i++) {
      const idx = l * perLine + i; if (idx >= slots) break; const b = bars[idx], x = left + (i ? head + i * w : 0), bw = i ? w : w + head;
      const st = staves.map((p, k) => { const s = new VF.Stave(x, y + k * gap - 12, bw); if (!i) { s.addClef(CLEF[p]).addKeySignature(keyName(first.key, first.mode)); if (first.beats !== (l ? bars[l * perLine - 1]?.beats ?? first.beats : beatsBefore)) s.addTimeSignature(`${first.beats}/4`); } else if (b && bars[idx - 1] && b.key !== bars[idx - 1].key) s.addKeySignature(keyName(b.key, b.mode)); return s; });
      const nx = Math.max(...st.map(s => s.getNoteStartX())) + (i ? 0 : 10); st.forEach(s => s.setNoteStartX(nx));
      if (b && idx === now) { const h = document.createElementNS('http://www.w3.org/2000/svg', 'rect'); const o = { x: nx - 6, y: y + 20, width: x + bw - nx + 4, height: (staves.length - 1) * gap + 60, rx: 6, class: 'now' }; for (const k in o) h.setAttribute(k, o[k]); svg.append(h); }
      st.forEach(s => s.setContext(c).draw());
      if (!i) { new VF.StaveConnector(st[0], st.at(-1)).setType('singleLeft').setContext(c).draw(); new VF.StaveConnector(st[0], st.at(-1)).setType('bracket').setContext(c).draw(); staves.forEach((p, k) => { c.setFont('Instrument Sans', 10); c.fillText(LABEL[p], 4, y + k * gap + 52); }); }
      new VF.StaveConnector(st[0], st.at(-1)).setType(b?.last ? 'boldDoubleRight' : 'singleRight').setContext(c).draw();
      if (!b) continue;
      const vs = staves.map(p => ({ p, ...voice(VF, b, p) })), voices = vs.map(v => { const q = new VF.Voice({ numBeats: b.beats, beatValue: 4 }).setMode(VF.Voice.Mode.SOFT); q.addTickables(v.out); VF.Accidental.applyAccidentals([q], keyName(b.key, b.mode)); return q; });
      const beams = vs.map(v => VF.Beam.generateBeams(v.out.filter(n => !n.isRest() || v.out.length > 1), { groups: [new VF.Fraction(1, 4)] }));
      const f = new VF.Formatter(); voices.forEach(v => f.joinVoices([v])); f.format(voices, x + bw - nx - 18);
      voices.forEach((v, k) => { v.draw(c, st[k]); beams[k].forEach(m => m.setContext(c).draw()); vs[k].ties.forEach(([a, z]) => new VF.StaveTie({ firstNote: a, lastNote: z, firstIndexes: a.keys.map((_, i) => i), lastIndexes: a.keys.map((_, i) => i) }).setContext(c).draw()); });
      c.setFont('Instrument Sans', 11, 'bold'); const high = Math.min(...vs[0].out.slice(0, 2).filter(n => !n.isRest()).flatMap(n => n.getYs()), 1e9); c.fillText(b.chordName, nx, Math.min(y + 14, high - 9)); c.setFont('Bodoni Moda', 10, 'normal', 'italic');
      staves.forEach((p, k) => { const t = technique(b)(p), was = bars[idx - 1] && technique(bars[idx - 1])(p); if (t && t !== was && (t === 'pizz.' || was)) c.fillText(t, nx + (k ? 0 : 46), y + k * gap + 24); });
    }
  }
}
