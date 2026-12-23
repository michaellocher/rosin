import { newPlayers, perform } from './perform.js';
// Sampled strings and percussion (VSCO 2 CE and VCSL, CC0) on Web Audio. Works on a live or an offline context.
const SEATS = [ // pan, low shelf dB, presence dB, level; bias = borrow samples from this many semitones away
  { pan: -.8, low: 0, hi: 1, gain: 1 }, { pan: -.42, low: 1, hi: -1.5, gain: .86 }, { pan: .42, low: 3, hi: -2, gain: .92 }, { pan: .75, low: 1.5, hi: 1.5, gain: 1.12 }, { pan: 0, low: 0, hi: 2, gain: 1.1 },
];
// Library has no solo viola or cello: a solo violin tuned down and a solo bass tuned up stand in.
const SETS = { solo: [['violin', 0], ['violin', 2.5], ['violin', -5], ['bass', 7], ['violin', 0]], grand: [['violin', 0], ['violins', 0], ['violas', 0], ['celli', 0], ['violin', 0]], full: [['violins', 0], ['violins', 2.5], ['violas', 0], ['celli', 0], ['violin', 0]] };
const ART = { arco: 'arco', legato: 'arco', spic: 'spic', pizz: 'pizz', trem: 'trem' };
const LEVEL = { arco: 1, spic: 1.5, pizz: 2.1, trem: .55 };

// Phones and tablets get smaller packs and shorter sustains: a fraction of the download and memory.
const LITE = globalThis.matchMedia?.('(pointer: coarse)').matches || navigator.connection?.saveData, DIR = LITE ? 'samples/lite/' : 'samples/', KEEP = { arco: 5, trem: 3.5, pizz: 1.8 };
const packs = new Map(); let manifest;
function trim(b, max) { // keep the first seconds, with a fade
  if (!max || b.duration <= max) return b; const n = Math.floor(max * b.sampleRate), o = new AudioBuffer({ length: n, numberOfChannels: 1, sampleRate: b.sampleRate }), d = b.getChannelData(0).slice(0, n), f = Math.floor(.3 * b.sampleRate);
  for (let i = 0; i < f; i++) d[n - 1 - i] *= i / f; o.copyToChannel(d, 0); return o;
}
/** Loads an ensemble. With `first`, only the bowed notes: enough to begin while the rest follows. */
export async function loadBank(ctx, ensemble, onProgress = () => {}, first = false) {
  manifest ??= await (await fetch(`${DIR}manifest.json`)).json();
  const names = [...new Set([...SETS[ensemble], ...(ensemble === 'grand' ? SETS.full : [])].map(s => s[0]))].flatMap(i => (first ? ['arco'] : ['arco', 'pizz', 'spic', 'trem']).map(a => `${i}-${a}`));
  if (!first) names.push('perc');
  const total = names.reduce((s, n) => s + manifest[n].length, 0); let done = 0;
  await Promise.all(names.map(async n => {
    if (!packs.has(n)) packs.set(n, (async () => {
      const res = await fetch(`${n === 'perc' ? 'samples/' : DIR}${n}.bin`); if (!res.ok) throw new Error(`Could not load ${n}`);
      const buf = await res.arrayBuffer(), max = LITE && KEEP[n.split('-')[1]], one = async s => { const b = trim(await ctx.decodeAudioData(buf.slice(s.o, s.o + s.n)), max); onProgress(++done / total); return { ...s, d: Math.min(s.d ?? b.duration, b.duration), b }; };
      if (!LITE) return Promise.all(manifest[n].map(one)); const out = []; for (const s of manifest[n]) out.push(await one(s)); return out; // one at a time keeps the memory peak low
    })().catch(e => { packs.delete(n); throw e; }));
    packs.set(n, await packs.get(n));
  }));
  onProgress(1);
}

function room(ctx, seconds) { // ballroom: early reflections, then a tail that darkens as it fades
  const sr = ctx.sampleRate, N = Math.floor(sr * seconds * 1.15), ir = ctx.createBuffer(2, N, sr);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c); let lp = 0;
    for (let i = 0; i < N; i++) { const t = i / sr, k = Math.exp(-2 * Math.PI * (7000 * Math.exp(-t * 2.2) + 900) / sr); lp = lp * k + (Math.random() * 2 - 1) * (1 - k); d[i] = t < .018 ? 0 : lp * Math.exp(-6.9 * t / seconds) * Math.min(1, (t - .018) / .03) * 1.6; }
    for (let r = 0; r < 9; r++) d[Math.floor(sr * (.011 + r * .0068 + Math.random() * .005))] += (r % 2 ? -1 : 1) * .32 * .82 ** r;
  }
  return ir;
}

export const DRUMS = .5; // a clear beat, with the strings still in front

/** Final glue: limiter and a soft ceiling. Returns its input node. */
function master(ctx) {
  const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -7; lim.ratio.value = 4; lim.knee.value = 8; lim.attack.value = .004; lim.release.value = .18;
  const lift = ctx.createGain(); lift.gain.value = 1.9; const half = ctx.createGain(), clip = ctx.createWaveShaper(); half.gain.value = .4; // soft ceiling: never harsh, never above 0.97
  clip.curve = Float32Array.from({ length: 4097 }, (_, i) => { const x = (i / 2048 - 1) / .4, a = Math.abs(x); return Math.sign(x) * (a < .6 ? a : .6 + .37 * Math.tanh((a - .6) / .37)); });
  lift.connect(lim).connect(half).connect(clip).connect(ctx.destination); return lift;
}

export class Engine {
  constructor(ctx, ensemble = 'solo', drums = DRUMS, raw = false) {
    this.ctx = ctx; this.ensemble = ensemble; this.voices = new Set(); this.last = []; this.rr = 0; this.players = newPlayers(); this.bow = [];
    this.master = ctx.createGain(); this.master.gain.value = .85;
    this.out = raw ? ctx.destination : master(ctx); this.master.connect(this.out);
    this.strings = ctx.createGain(); const body = ctx.createBiquadFilter(), air = ctx.createBiquadFilter(); body.type = 'peaking'; body.frequency.value = 560; body.Q.value = .55; body.gain.value = 3; air.type = 'highshelf'; air.frequency.value = 1700; air.gain.value = -6; // warm, close to the measured references
    this.strings.connect(body).connect(air).connect(this.master); // ducks a little under each kick
    this.kit = ctx.createGain(); this.setDrums(drums); const soft = ctx.createBiquadFilter(); soft.type = 'highshelf'; soft.frequency.value = 5000; soft.gain.value = -4; this.kit.connect(soft).connect(this.master);
    this.synths = ctx.createGain(); this.synths.gain.value = drums; this.pump = ctx.createGain(); this.pump.connect(this.synths).connect(this.master); // ducks under every kick
    this.echo = ctx.createDelay(1); const fb = ctx.createGain(), dark = ctx.createBiquadFilter(); fb.gain.value = .34; dark.type = 'lowpass'; dark.frequency.value = 2600; this.echo.connect(dark).connect(fb).connect(this.echo); dark.connect(this.pump);
    this.wet = ctx.createConvolver(); this.wet.buffer = room(ctx, 2.5); const wg = this.air = ctx.createGain(); wg.gain.value = .55; this.wet.connect(wg).connect(this.strings); this.hall = ctx.createGain(); this.hall.gain.value = .3; this.hall.connect(this.wet);
    this.seats = SEATS.map(s => {
      const i = ctx.createGain(), low = ctx.createBiquadFilter(), hi = ctx.createBiquadFilter(), pan = ctx.createStereoPanner(), send = ctx.createGain();
      i.gain.value = s.gain; low.type = 'lowshelf'; low.frequency.value = 260; low.gain.value = s.low; hi.type = 'peaking'; hi.frequency.value = 2800; hi.Q.value = .7; hi.gain.value = s.hi; pan.pan.value = s.pan; send.gain.value = .5;
      i.connect(low).connect(hi).connect(pan); pan.connect(this.strings); pan.connect(send).connect(this.wet); return i;
    });
  }
  full() { return this.ensemble === 'solo' || ['violins', 'violas', 'celli', 'bass'].every(i => Array.isArray(packs.get(`${i}-arco`))); } // until the sections have loaded, soloists cover
  setDrums(level) { this.drums = level; this.kit.gain.value = .8 * level; if (this.synths) this.synths.gain.value = level; }
  pick(player, art, midi, v, layer) {
    const [inst, bias] = layer?.set ?? (this.full() ? SETS[this.ensemble] : SETS.solo)[player], slot = layer ? inst + player : player, all = [ART[art], 'arco'].map(a => packs.get(`${inst}-${a}`)).find(Array.isArray); if (!all) return null; // bowed notes stand in until the rest has loaded
    const want = midi - bias, was = this.last[slot], loud = v > (was?.l ? .48 : .62) ? 1 : 0, by = s => Math.abs(s.m - want) + (s.l === loud ? 0 : 2.6);
    const near = [...all].sort((a, b) => by(a) - by(b)).slice(0, 4).filter((s, i, a) => by(s) <= by(a[0]) + 1.5);
    const fresh = near.filter(s => s !== was), s = ART[art] === 'arco' && was !== near[0] ? near[0] : (fresh.length ? fresh : near)[this.rr++ % (fresh.length || near.length)];
    return this.last[slot] = s;
  }
  /** Plays one note. Without `dur` it sustains until the returned release() is called. */
  play(player, n, when, dur, layer) {
    const s = this.pick(player, n.a, n.p, n.v, layer); if (!s) return { release() {} };
    const { ctx } = this, art = ART[n.a], bowed = art === 'arco' || art === 'trem', legato = n.a === 'legato';
    const src = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    const up_ = n.a === 'spic' && (this.bow[player] = !this.bow[player]); // down-bow, up-bow
    src.buffer = s.b; const rate = src.playbackRate.value = 2 ** ((n.p - s.m - s.c / 100 + (Math.random() - .5) * .06) / 12);
    const bright = 3200 + 9000 * n.v + (n.p - 48) * 30; f.type = 'lowpass'; f.Q.value = .3; f.frequency.value = bright * (up_ ? 1.12 : 1);
    // land the audible start of the bow stroke on the beat
    const spare = legato && dur != null ? Math.max(0, Math.min(.9, s.d - s.a - dur * rate - .8)) : 0; // a slurred note joins the bow mid-stroke, never at the same spot twice
    const skip = bowed ? Math.max(0, s.a - (legato ? .03 : .13)) + Math.random() * spare : Math.max(0, s.a - .05), lead = bowed ? (legato ? .05 : Math.min(.1, s.a * .7)) / rate : Math.min(.05, s.a) / rate;
    const t0 = Math.max(ctx.currentTime, when - lead + (Math.random() - .5) * .003), peak = LEVEL[art] * s.g * 1.12 * n.v ** 1.75 * (layer?.gain ?? 1) * (up_ ? .9 : 1), slow = legato ? .07 : bowed ? .03 : .003;
    const up = Math.min(slow, (dur ?? 1) * .35); // quick notes speak quickly
    if (n.glide) { src.playbackRate.setValueAtTime(rate * 2 ** (-n.glide / 12), t0); src.playbackRate.setTargetAtTime(rate, t0 + .015, .028); }
    if (n.vib && dur > .5 && src.detune) { // starts straight, then widens; the recordings themselves only carry a faint one
      const o = ctx.createOscillator(), w = ctx.createGain(), from = t0 + Math.min(.35, dur * .3); o.frequency.setValueAtTime(n.vib.rate * .93, t0); o.frequency.linearRampToValueAtTime(n.vib.rate * 1.04, t0 + dur);
      w.gain.setValueAtTime(0, from); w.gain.linearRampToValueAtTime(n.vib.depth, from + Math.min(.6, dur * .4)); w.gain.setTargetAtTime(n.vib.depth * .5, t0 + dur * .85, .12); o.connect(w).connect(src.detune); o.start(from); o.stop(t0 + dur + .6);
    }
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(peak * (bowed ? .9 : 1), t0 + up);
    src.connect(f).connect(g).connect(this.seats[player]); src.start(t0, skip);
    const v = { src, g }; this.voices.add(v); src.onended = () => { this.voices.delete(v); g.disconnect(); };
    const end = (t, rel) => { g.gain.setTargetAtTime(0, t, rel / 3); src.stop(t + rel * 2.2); };
    if (dur != null) {
      const stop = when + dur;
      if (bowed) {
        if (dur > .55) { // long notes breathe: they bloom, open up in tone, then ease off or lean into the next note
          const top = .3 + Math.random() * .25, bloom = Math.min(.16, dur * .1), tail = n.tied ? .92 : .74;
          g.gain.linearRampToValueAtTime(peak * (1 + bloom), t0 + dur * top); g.gain.linearRampToValueAtTime(peak * tail, stop);
        }
        end(stop + (n.tied ? .03 : 0), n.tied ? Math.min(.26, .1 + dur * .3) : Math.min(.5, .2 + dur * .3)); // never before the last ramp ends, or the fade is lost and the note is chopped
        const have = (s.b.duration - skip) / rate; // very long notes: change bow before the sample runs out
        if (dur > have - .4) { g.gain.cancelScheduledValues(t0 + have - .5); end(t0 + have - .5, .3); if (dur - have + .5 > .2) this.play(player, { ...n, a: art === 'trem' ? 'trem' : 'legato' }, when + have - .55, dur - have + .55, layer); }
      } else if (art === 'pizz') end(when + Math.max(dur, .5) + .5, .5);
      else end(when + Math.max(dur, .22) + .12, .16);
    }
    return { release: () => { const t = ctx.currentTime; g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(peak * .82, t); end(t, .18); } };
  }
  /** One hit of the recorded kit: bass drum and cajon, hand claps, shaker, frame drum, mallet toms, cymbal. */
  tap(kind, t, gain, { loud = 0, room = 0, into = 0 } = {}) {
    const all = packs.get('perc'); if (!Array.isArray(all)) return; const { ctx } = this, own = all.filter(s => s.k === kind), fit = own.filter(s => s.l === loud), set = fit.length ? fit : own;
    const s = set[this.rr++ % set.length], src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = s.b; g.gain.value = gain; src.connect(g).connect(this.kit); if (room) { const r = ctx.createGain(); r.gain.value = room; g.connect(r).connect(this.hall); }
    if (into) { const late = Math.max(0, into - s.p); src.start(t + late, Math.max(0, s.p - into)); } else { src.playbackRate.value = 1 + (Math.random() - .5) * .025; src.start(Math.max(ctx.currentTime, t - Math.min(.012, s.p))); }
    const v = { src, g }; this.voices.add(v); src.onended = () => { this.voices.delete(v); g.disconnect(); };
  }
  drum(h, when, spb) {
    const t = Math.max(when, this.ctx.currentTime + .001) + (Math.random() - .5) * .004, v = h.v * (.93 + Math.random() * .14), loud = v > .7 ? 1 : 0;
    if (h.k === 'kick') { this.tap('kick', t, .8 * v, { loud, room: .15 }); this.tap('box', t, .42 * v, { loud }); }
    else if (h.k === 'tom') this.tap('frame', t, .6 * v, { loud, room: .5 });
    else if (h.k === 'clap') this.tap('clap', t, .62 * v, { room: .6 });
    else if (h.k === 'snare') this.tap('mallet', t, .5 * v, { loud, room: .4 });
    else if (h.k === 'hat') this.tap('shaker', t, .42 * v, { room: .2 });
    else if (h.k === 'crash') this.tap('cymbal', t, .3 * v, { room: .5 });
    else if (h.k === 'riser') this.tap('swell', t, .4 * v, { room: .4, into: h.d * spb });
  }
  /** Synths for the electric mood: warm filtered bass, soft pad, plucked sparkle. */
  synth(h, when, spb) {
    const { ctx } = this, t = Math.max(when, ctx.currentTime + .001), d = h.d * spb, g = ctx.createGain(), f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.connect(g).connect(this.pump);
    const osc = (type, p, cents, level, end) => { const o = ctx.createOscillator(), a = ctx.createGain(); o.type = type; o.frequency.value = 440 * 2 ** ((p - 69) / 12); o.detune.value = cents; a.gain.value = level; o.connect(a).connect(f); o.start(t); o.stop(end); const v = { src: o, g }; this.voices.add(v); o.onended = () => { this.voices.delete(v); a.disconnect(); }; };
    if (h.k === 'sub') {
      const end = t + d + .12; f.Q.value = 1.5; f.frequency.setValueAtTime(260 + 700 * h.v, t); f.frequency.setTargetAtTime(190, t + .01, .09); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.46 * h.v, t + .008); g.gain.setTargetAtTime(0, t + d, .03);
      osc('sine', h.p, 0, .9, end); osc('sawtooth', h.p + 12, -5, .32, end); osc('sawtooth', h.p + 12, 5, .32, end);
    } else if (h.k === 'pad') {
      const end = t + d + .5; f.Q.value = .4; f.frequency.setValueAtTime(700, t); f.frequency.linearRampToValueAtTime(1500, t + d * .7); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.12 * h.v, t + .06); g.gain.setTargetAtTime(0, t + d - .05, .12);
      for (const p of h.ps) { osc('sawtooth', p, -8, .5, end); osc('sawtooth', p, 8, .5, end); }
    } else {
      const end = t + .6; f.Q.value = 2; f.frequency.setValueAtTime(3400, t); f.frequency.setTargetAtTime(700, t, .07); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.2 * h.v, t + .004); g.gain.setTargetAtTime(0, t + .03, .11);
      osc('triangle', h.p, 0, 1, end); osc('sawtooth', h.p, 6, .25, end); g.connect(this.echo);
    }
  }
  duck(t, v) { for (const [n, k] of [[this.pump, .75], [this.strings, .3]]) { const a = Math.max(t, this.ctx.currentTime); n.gain.setTargetAtTime(1 - k * v, a, .008); n.gain.setTargetAtTime(1, a + .07, .09); } }
  /** The same beat, played by strings. */
  stroke(h, b, at, spb) {
    const back = 1 - .65 * Math.min(1, this.drums / .5), S = this.ensemble === 'solo' ? SETS.solo : SETS.full, low = h.p, hit = (p, set, m, a, v, d, gain) => m && this.play(p, { p: m, v: Math.min(1, v), a }, at, d, { set, gain: gain * back });
    if (h.k === 'kick') { hit(3, S[3], low + 12, 'spic', .35 + h.v * .45, .25, .75); hit(3, ['bass', 0], low, 'pizz', .3 + h.v * .4, .4, .5); }
    else if (h.k === 'tom') hit(3, S[3], low + 12, 'pizz', .3 + h.v * .45, .5, .6);
    else if (h.k === 'clap') { hit(2, S[2], b.frame?.[2], 'spic', .4 + h.v * .4, .2, .6); hit(1, S[1], b.frame?.[1], 'spic', .4 + h.v * .4, .2, .55); }
    else if (h.k === 'snare') hit(2, S[2], b.frame?.[2], 'spic', .2 + h.v * .6, .2, .7);
    else if (h.k === 'sub' && h.d <= 1) this.play(3, { p: low, v: .45 + h.v * .3, a: 'pizz' }, at, h.d * spb, { set: ['bass', 0], gain: .75 });
    else if (h.k === 'sub' && h.d > 1) hit(3, ['bass', 0], low, 'arco', .3 + h.v * .3, h.d * spb, .6);
  }
  bar(b, when, spb) {
    for (const h of b.beat || []) { const at = when + h.t * spb; if (h.synth || h.k === 'pad' || h.k === 'arp') { if (this.drums > 0) this.synth(h, at, spb); continue; } this.stroke(h, b, at, spb); if (this.drums > 0) { this.drum(h, at, spb); if (b.electric && h.k === 'kick') this.duck(at, h.v); } }
    if (b.electric) this.echo.delayTime.setValueAtTime(Math.min(1, .75 * spb), Math.max(when, this.ctx.currentTime));
    // Grand: the orchestra rises behind the soloists with the intensity, double basses an octave below the cello
    const e = b.energy ?? .5, grand = this.ensemble === 'grand' && this.full(), swell = grand ? .35 + .65 * Math.max(0, Math.min(1, (e - .4) / .5)) : 0;
    this.air.gain.setTargetAtTime(.62 + .28 * e, Math.max(when, this.ctx.currentTime), .4);
    const played = perform(b, spb, this.players);
    for (let p = 0; p < 5; p++) for (const n of played[p] || []) {
      const at = when + n.at, d = n.len; this.play(p, n, at, d, grand && p === 0 ? { set: SETS.grand[0], gain: 1 - .35 * swell } : undefined);
      if (!swell || p > 3) continue;
      if (p === 0) this.play(p, { ...n, glide: n.glide * .5, vib: null }, at + .004 + Math.random() * .012, d, { set: SETS.full[p], gain: swell });
      if (p === 3 && e > .5 && n.p - 12 >= 28) this.play(p, { ...n, p: n.p - 12 }, at, d, { set: ['bass', 0], gain: .7 * swell });
    }
  }
  hush(fade = .25) { const t = this.ctx.currentTime; for (const { src, g } of this.voices) { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, fade / 3); try { src.stop(t + fade * 2); } catch {} } }
}
export const barSeconds = b => b.beats * 60 / b.bpm;
/** Offline render in short sections (thousands of pending notes in one context crawl), summed, then mastered once. */
export async function renderTake(bars, ensemble, drums) {
  const SR = 48000, LEAD = .12, TAIL = 4, PART = 6, total = bars.reduce((s, b) => s + barSeconds(b), 0) + LEAD + TAIL, N = Math.ceil(total * SR);
  await loadBank(new OfflineAudioContext(2, 1, SR), ensemble);
  const mix = [new Float32Array(N), new Float32Array(N)], parts = []; let at = 0;
  for (let i = 0; i < bars.length; i += PART) { const part = bars.slice(i, i + PART), secs = part.reduce((s, b) => s + barSeconds(b), 0); parts.push({ part, at, secs }); at += secs; }
  const players = newPlayers(); let next = 0;
  const work = async () => {
    while (next < parts.length) {
      const { part, at, secs } = parts[next++], ctx = new OfflineAudioContext(2, Math.ceil((LEAD + secs + TAIL) * SR), SR), e = new Engine(ctx, ensemble, drums, true); e.players = players;
      e.air.gain.value = .62 + .28 * (part[0].energy ?? .5); let t = LEAD; for (const b of part) { e.bar(b, t, 60 / b.bpm); t += barSeconds(b); }
      const out = await ctx.startRendering(), o = Math.round(at * SR); for (let c = 0; c < 2; c++) { const d = out.getChannelData(c), m = mix[c]; for (let i = 0; i < d.length && o + i < N; i++) m[o + i] += d[i]; }
    }
  };
  await Promise.all(Array.from({ length: Math.max(2, Math.min(6, (navigator.hardwareConcurrency || 4) - 2)) }, work));
  const ctx = new OfflineAudioContext(2, N, SR), buf = ctx.createBuffer(2, N, SR), src = ctx.createBufferSource(); mix.forEach((m, c) => buf.copyToChannel(m, c)); src.buffer = buf; src.connect(master(ctx)); src.start(); return ctx.startRendering();
}
