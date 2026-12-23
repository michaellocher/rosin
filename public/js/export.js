export function wav(buf) {
  const n = buf.length, L = buf.getChannelData(0), R = buf.getChannelData(1), v = new DataView(new ArrayBuffer(44 + n * 4)), s = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  let pk = 1e-4; for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i])); const g = .89 / pk * 32767;
  s(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, buf.sampleRate, true); v.setUint32(28, buf.sampleRate * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, n * 4, true);
  for (let i = 0, o = 44; i < n; i++, o += 4) { v.setInt16(o, L[i] * g, true); v.setInt16(o + 2, R[i] * g, true); } return new Blob([v], { type: 'audio/wav' });
}
export function midi(bars) {
  const Q = 480, vl = n => { const b = [n & 127]; while (n >>= 7) b.unshift(n & 127 | 128); return b; }, u32 = n => [n >>> 24, n >>> 16 & 255, n >>> 8 & 255, n & 255];
  const track = ev => { ev.sort((a, b) => a.t - b.t || a.o - b.o); let at = 0; const d = ev.flatMap(e => { const x = [...vl(e.t - at), ...e.b]; at = e.t; return x; }); d.push(0, 255, 47, 0); return [77, 84, 114, 107, ...u32(d.length), ...d]; };
  const cond = [], parts = ['Violin I', 'Violin II', 'Viola', 'Cello', 'Solo', 'Sub bass', 'Drums', 'Synth'].map((n, c) => [{ t: 0, o: -2, b: [255, 3, n.length, ...new TextEncoder().encode(n)] }]), prog = [], PG = [40, 40, 41, 42, 40], KIT = { kick: 36, tom: 41, clap: 39, snare: 38, hat: 42, crash: 49 }; let t = 0, beats = 0;
  for (const b of bars) {
    const us = Math.round(6e7 / b.bpm); cond.push({ t, o: 0, b: [255, 81, 3, us >> 16 & 255, us >> 8 & 255, us & 255] }); if (beats !== b.beats) cond.push({ t, o: 0, b: [255, 88, 4, beats = b.beats, 2, 24, 8] });
    b.notes.forEach((ns, c) => ns.forEach(n => { const a = t + Math.round(n.t * Q), pg = n.a === 'pizz' ? 45 : n.a === 'trem' ? 44 : PG[c]; if (prog[c] !== pg) parts[c].push({ t: a, o: 1, b: [192 | c, prog[c] = pg] }); parts[c].push({ t: a, o: 2, b: [144 | c, n.p, Math.max(1, Math.round(n.v * 112 + 12))] }, { t: a + Math.max(20, Math.round(n.d * Q * (n.a === 'spic' ? .5 : .97))), o: 0, b: [128 | c, n.p, 0] }); }));
    for (const h of b.beat || []) { const a = t + Math.round(h.t * Q); if (h.k === 'pad' || h.k === 'arp') { if (!prog[7]) parts[7].push({ t: a, o: 1, b: [198, prog[7] = 81] }); for (const p of h.ps ?? [h.p]) parts[7].push({ t: a, o: 2, b: [150, p, Math.max(1, Math.round(h.v * (h.ps ? 60 : 85)))] }, { t: a + Math.round(h.d * Q), o: 0, b: [134, p, 0] }); continue; } const sub = h.k === 'sub', p = sub ? h.p : KIT[h.k], ch = sub ? 5 : 9, tr = parts[sub ? 5 : 6]; if (!p) continue; if (sub && !prog[5]) tr.push({ t: a, o: 1, b: [192 | 5, prog[5] = 38] }); tr.push({ t: a, o: 2, b: [144 | ch, p, Math.max(1, Math.min(127, Math.round(h.v * 120)))] }, { t: a + Math.round((h.d ?? .2) * Q), o: 0, b: [128 | ch, p, 0] }); }
    t += b.beats * Q;
  }
  const used = parts.filter((p, c) => c < 4 || p.length > 1); return new Blob([new Uint8Array([77, 84, 104, 100, 0, 0, 0, 6, 0, 1, 0, used.length + 1, Q >> 8, Q & 255, ...track(cond), ...used.flatMap(track)])], { type: 'audio/midi' });
}
export async function save(blob, name) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
