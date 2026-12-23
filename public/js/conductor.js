// The composer. Pure logic, no audio, no DOM: give it pad states, it returns one bar at a time.
// All musical rules live here; test/rules.test.mjs checks them over many seeds.

export const PLAYERS = ['Violin I', 'Violin II', 'Viola', 'Cello'];
export const ROLES = {
  sing:    { name: 'Sing',    hint: 'Carries the tune' },
  echo:    { name: 'Echo',    hint: 'Answers the tune a bar later' },
  hold:    { name: 'Hold',    hint: 'Long, warm chords' },
  ripple:  { name: 'Ripple',  hint: 'Flowing broken chords' },
  pulse:   { name: 'Pulse',   hint: 'Short, driving bows' },
  pluck:   { name: 'Pluck',   hint: 'Pizzicato' },
  shimmer: { name: 'Shimmer', hint: 'Trembling bows' },
};
const CODE = { S: 'sing', E: 'echo', H: 'hold', R: 'ripple', P: 'pulse', K: 'pluck', T: 'shimmer', '-': 'rest' };
export const SCENES = {
  opening: { name: 'Opening',    bars: 4, energy: .16, sets: ['--HH', '-HHH', 'H-HH', '-R-H'] },
  theme:   { name: 'Theme',      bars: 8, energy: .4, sets: ['SHHH', 'S-HH', 'SHHK', 'SRHH'] },
  lift:    { name: 'Lift',       bars: 8, energy: .64, sets: ['SHPH', 'SPHH', 'SHRH', 'SHHK'] },
  bloom:   { name: 'Full bloom', bars: 8, energy: .92, sets: ['SHPH', 'SSHH', 'SSPH'] },
  triumph: { name: 'Triumph',    bars: 16, energy: 1,  sets: ['SSPH', 'SSHH', 'SSTH'] },
  hush:    { name: 'Hush',       bars: 8, energy: .14, sets: ['S--H', 'S-HH', '-SHH', 'H-SH'] },
  duet:    { name: 'Cello song', bars: 8, energy: .5,  sets: ['HHHS', '-HHS', 'HRHS', 'H-KS'] },
};
const FORM = [
  ['opening'], ['theme'], ['lift'], ['bloom'], ['hush'], ['duet'], ['lift'], ['triumph', { modulate: true }], ['hush', { newMotif: true }],
];
export const MOODS = {
  courtship: { name: 'Courtship', hint: 'Bright and hopeful', mode: 'major', bpm: 130, beats: 4, key: 8, bias: { 4: 1.3, 3: 1.4, 5: 1.4 }, color: .15 },
  yearning:  { name: 'Yearning',  hint: 'Slow and tender',    mode: 'major', bpm: 72,  beats: 4, key: 5, bias: { 5: 1.6, 1: 1.6, 2: 1.8 }, color: .4 },
  scandal:   { name: 'Scandal',   hint: 'Dark and urgent',    mode: 'minor', bpm: 132, beats: 4, key: 9, bias: { 5: 1.5, 6: 1.3 }, color: .1 },
  waltz:     { name: 'Waltz',     hint: 'Turning in three',   mode: 'major', bpm: 144, beats: 3, key: 7, bias: { 1: 1.4 }, color: .15 },
  electric:  { name: 'Electric',  hint: 'Modern pop with synths', mode: 'major', bpm: 122, beats: 4, key: 2, bias: {}, color: .1, electric: true,
    loops: [[5, 3, 0, 4, 5, 3, 4, 0], [0, 3, 5, 4, 0, 3, 4, 0], [0, 5, 3, 4, 0, 5, 4, 0], [5, 1, 3, 4, 5, 3, 4, 0]] }, // the pop progressions, closing like a period
};

const SCALE = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10] };
// Functional harmony: which chord may follow which, and how naturally.
const GRAMMAR = {
  major: { 0: { 3: 3, 4: 3, 5: 3, 1: 1.5, 2: 1 }, 1: { 4: 5, 3: 1 }, 2: { 5: 3, 3: 3 }, 3: { 0: 2, 4: 4, 1: 1.5, 5: 1 }, 4: { 0: 4, 5: 3, 3: 1 }, 5: { 3: 4, 1: 2, 4: 2, 2: 1 } },
  minor: { 0: { 5: 3, 3: 2, 6: 2, 2: 1.5, 4: 1 }, 2: { 5: 2, 6: 2, 3: 1 }, 3: { 4: 3, 0: 2, 6: 1 }, 4: { 0: 4, 5: 2 }, 5: { 2: 3, 6: 3, 3: 1, 4: 1 }, 6: { 2: 2, 0: 3, 5: 1 } },
};
const SUBSTITUTE = { major: { 0: [5, 2], 1: [3], 2: [0, 5], 3: [1], 5: [0, 3] }, minor: { 0: [2, 5], 2: [0, 5], 3: [5, 6], 5: [3, 2], 6: [3] } };
export const degreesOf = mode => Object.keys(GRAMMAR[mode]).map(Number);
export const follows = (mode, from, to) => GRAMMAR[mode][from]?.[to] || 0;

const FRAME = [[67, 84], [57, 76], [50, 69], [36, 55]];       // where each player sits in chords
export const RANGE = [[55, 93], [55, 84], [48, 79], [36, 69]]; // never outside this
const TUNE = [[64, 89], [58, 79], [53, 74], [45, 67]];        // where each player sings best

const BREATHE = [.02, 0, -.015, .03, 0, -.02, 0, .06]; // rubato: move forward inside a phrase, take time at its end
const mod = (a, n) => ((a % n) + n) % n;
export function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const pick = (r, a) => a[Math.floor(r() * a.length)];
function weighted(r, entries) { let x = r() * entries.reduce((s, e) => s + e[1], 0); for (const [v, w] of entries) if ((x -= w) <= 0) return v; return entries.at(-1)[0]; }

/** Scale step (0 = tonic near middle C) to MIDI. In minor, the dominant gets its raised leading tone. */
export function stepToMidi(s, key, mode, chord) {
  const d = mod(s, 7);
  return 60 + (key > 6 ? key - 12 : key) + 12 * Math.floor(s / 7) + SCALE[mode][d] + (mode === 'minor' && d === 6 && chord?.deg === 4 ? 1 : 0);
}
export const chordSteps = c => [0, 2, 4, ...(c.sev ? [6] : [])].map(i => mod(c.deg + i, 7));
export const chordPcs = (c, key, mode) => chordSteps(c).map(s => mod(stepToMidi(s, key, mode, c), 12));

// ---------- spelling ----------
const LETTERS = 'CDEFGAB', NAT = [0, 2, 4, 5, 7, 9, 11];
const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const TONICS = { major: ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'], minor: ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'] };
export const keyName = (key, mode) => TONICS[mode][mod(key, 12)] + (mode === 'minor' ? 'm' : '');
export function spell(midi, key, mode) {
  const pc = mod(midi, 12), li = LETTERS.indexOf(TONICS[mode][mod(key, 12)][0]);
  for (let d = 0; d < 7; d++) for (const up of mode === 'minor' && d >= 5 ? [0, 1] : [0]) {
    if (mod(key + SCALE[mode][d] + up, 12) !== pc) continue;
    const l = mod(li + d, 7), acc = mod(pc - NAT[l] + 6, 12) - 6;
    return { letter: LETTERS[l], acc, oct: Math.floor((midi - acc) / 12) - 1 };
  }
  const n = SHARPS[pc]; return { letter: n[0], acc: n.length - 1, oct: Math.floor(midi / 12) - 1 };
}
export function chordName(c, key, mode) {
  const at = i => { const n = spell(60 + mod(stepToMidi(mod(c.deg + i, 7), key, mode, c), 12), key, mode); return n.letter + (n.acc > 0 ? '♯'.repeat(n.acc) : '♭'.repeat(-n.acc)); };
  const [r, t] = chordPcs(c, key, mode);
  return at(0) + (mod(t - r, 12) === 3 ? 'm' : '') + (c.sev ? (mod(chordPcs(c, key, mode)[3] - r, 12) === 11 ? 'maj7' : '7') : '') + (c.inv ? '/' + at(2) : '');
}

// ---------- the theme ----------
const HOOKS = { // two-bar rhythms with a clear shape and room to breathe: [start, length]
  4: [
    [[[0, 1.5], [1.5, .5], [2, 2]], [[0, 1.5], [1.5, .5], [2, 2]]], [[[0, 1.5], [1.5, 1.5], [3, 1]], [[0, 3]]],
    [[[0, .5], [.5, .5], [1, 1], [2, 2]], [[0, .5], [.5, .5], [1, 1], [2, 1.5]]], [[[0, 1], [1, .5], [1.5, 1.5], [3, 1]], [[0, 1.5], [1.5, 2]]],
    [[[1, .5], [1.5, .5], [2, 1], [3, 1]], [[0, 3]]], [[[0, 2], [2, 1], [3, 1]], [[0, 3]]], [[[0, 1.5], [1.5, .5], [2, 1], [3, 1]], [[0, 1.5], [1.5, 1.5]]],
    [[[0, 1], [1, 1], [2, 1.5], [3.5, .5]], [[0, 2.5]]],
  ],
  3: [[[[0, 2], [2, 1]], [[0, 3]]], [[[0, 1], [1, 1], [2, 1]], [[0, 2], [2, 1]]], [[[0, 1.5], [1.5, .5], [2, 1]], [[0, 2.5]]], [[[0, 2], [2, 1]], [[0, 2], [2, 1]]], [[[1, 1], [2, 1]], [[0, 2.5]]]],
};
const POP = [ // pushed off the beat, like a sung chorus
  [[[0, .75], [.75, .75], [1.5, .5], [2, 2]], [[0, .75], [.75, .75], [1.5, 2]]], [[[0, 1.5], [1.5, 1], [2.5, 1.5]], [[0, 3]]],
  [[[.5, .5], [1, .5], [1.5, 1], [2.5, 1.5]], [[0, 1.5], [1.5, 2]]], [[[0, .5], [.5, .5], [1, .5], [1.5, 1], [2.5, 1.5]], [[0, 2.5]]], [[[0, .75], [.75, .75], [1.5, 2.5]], [[0, .75], [.75, .75], [1.5, 2]]],
];
/** Write many short hooks, keep the most memorable one that also sits on these chords unchanged. */
export function makeMotif(r, beats, loop = [0, 4, 5, 4, 0, 4, 4, 0], hooks = HOOKS[beats]) {
  let best = null, top = -1e9;
  for (let k = 0; k < 160; k++) {
    const shape = pick(r, hooks), start = pick(r, [0, 2, 2, 4, 4]), n = shape.flat().length, leapAt = 1 + Math.floor(r() * (n - 1)), up = r() < .75 ? 1 : -1; let c = 0, i = 0;
    const bars = shape.map(b => b.map(([t, d]) => { if (i) c += i === leapAt ? up * pick(r, [2, 3, 4]) : pick(r, [0, 0, -1, -1, -1, 1, 1]); i++; return { t, d, c }; }));
    const flat = bars.flat(), cs = flat.map(x => x.c), hi = Math.max(...cs), lo = Math.min(...cs), same = cs.filter((x, j) => j && x === cs[j - 1]).length;
    let v = r() * 1.5 - Math.abs(hi - lo - 4) * 1.2 - (cs.filter(x => x === hi).length > 2 ? 2 : 0) + Math.min(same, 2) * 1.2 - Math.max(0, same - 2) * 2;
    v -= Math.max(0, 4 - new Set(cs).size) * 2.5 + Math.max(0, 5 - n) * 1.5; // a tune needs a shape
    if (bars[1].length > 1 && bars[1].length === bars[0].length) { const d = bars[1][0].c - bars[0][0].c; if (bars[0].every((x, j) => bars[1][j].c - x.c === d)) v += d ? 4 : 1.5; } // answer rhymes with the call
    for (const at of [0, 2, 4]) bars.forEach((b, j) => b.forEach((x, q) => { const s = mod(start + x.c, 7), ch = [0, 2, 4].map(z => mod(loop[at + j] + z, 7)); if (isStrong(x, beats, q === b.length - 1)) v += ch.includes(s) ? .6 : -1.6; if (![3, 6].includes(s)) v += .15; }));
    for (const at of [0, 2, 4]) { const over = (c, j) => mod(start + c - loop[(at + j) % 8], 7), a = over(bars[0].at(-1).c, 0), b = over(bars[1][0].c, 1); if (a === b && [0, 4].includes(a) && bars[0].at(-1).c !== bars[1][0].c) v -= 2.5; } // no parallel fifths or octaves with the roots
    if ([0, 2, 4].includes(mod(start + cs.at(-1), 7))) v += 1;
    if (v > top) { top = v; best = bars; best.start = start; }
  }
  return best;
}
const isStrong = (n, B, lastN) => Number.isInteger(n.t) && (B === 3 ? n.t === 0 : n.t % 2 === 0) || n.d >= 1.5 || lastN;
/** Turn notes the user played ({t,d,s} over two bars) into a motif. */
export function motifFrom(played, beats) {
  const q = played.map(n => ({ t: Math.round(n.t * 2) / 2, s: n.s })).filter(n => n.t >= 0 && n.t < beats * 2).sort((a, b) => a.t - b.t).filter((n, i, a) => !i || n.t !== a[i - 1].t);
  if (q.length < 2) return null;
  const bars = [[], []];
  for (const n of q) bars[n.t >= beats ? 1 : 0].push({ t: n.t % beats, c: n.s - q[0].s });
  for (const b of bars) { if (!b.length) b.push({ t: 0, c: 0 }); b.forEach((n, i) => n.d = (b[i + 1]?.t ?? beats) - n.t); }
  bars.start = mod(q[0].s, 7); return bars;
}
// Quiet scenes sing the same hook with fewer notes, so it is still recognised.
const sparse = b => b.map(x => { const o = []; for (const n of x) if (o.length && n.d <= .5) o.at(-1).d = n.t + n.d - o.at(-1).t; else o.push({ ...n }); return o; });

export class Conductor {
  constructor({ seed = Date.now(), mood = 'courtship' } = {}) {
    this.r = rng(seed);
    this.evolve = true; this.drums = true; this.song = false; this.roles = ['rest', 'rest', 'rest', 'rest']; this.queued = [null, null, null, null];
    this.pins = [0, 0, 0, 0]; this.formAt = 0; this.n = 0; this.pos = 0; this.left = 0; this.scene = null; this.nextScene = null;
    this.prev = null; this.energy = .28; this.period = 0; this.ending = 0; this.modDir = 2;
    this.setMood(mood); this.key = this.nextKey ?? this.key; this.applyMood();
  }
  // ----- things the user can do; all take effect on the next bar -----
  setMood(id) { this.pendingMood = id; }
  setKey(k) { this.pendingKey = mod(k, 12); }
  setBpm(b) { this.bpm = b; }
  press(p, role) { const now = this.queued[p] ?? this.roles[p]; this.queued[p] = now === role ? 'rest' : role; this.pins[p] = 8; return this.queued[p]; }
  launch(scene) { this.nextScene = scene; this.pins = [0, 0, 0, 0]; }
  setEnergy(e) { this.energyHold = e; this.pinsEnergy = 8; }
  chooseChord(deg) { this.wish = deg; }
  newTheme() { this.motifs = { 4: makeMotif(this.r, 4, this.loop, this.electric ? POP : undefined), 3: makeMotif(this.r, 3, this.loop) }; }
  teach(motif) { this.motifs[this.beats] = this.taught = motif; }
  skip() { this.left = 0; this.forced = true; } // on to the next scene of the form
  finish() { if (!this.ending) this.ending = 1; }

  applyMood() {
    if (this.pendingMood) {
      const m = MOODS[this.mood = this.pendingMood]; this.pendingMood = null;
      const fresh = !this.loop || this.mode !== m.mode;
      const turn = this.n && this.electric !== !!m.electric; this.mode = m.mode; this.beats = m.beats; this.electric = !!m.electric; this.bpm = m.bpm; if (this.pendingKey == null && (fresh || !this.n)) this.key = m.key;
      this.loop = this.makeLoop(); if (!this.motifs || (turn && !(this.taught && this.taught === this.motifs[4]))) this.newTheme(); this.prevStep = null; // pop needs a pop hook, unless the tune is yours
      if (this.n) { this.lifted = true; this.prev = null; this.pos = 0; if (this.left) this.left = this.len(this.scene); }
    }
    if (this.pendingKey != null) { if (this.pendingKey !== this.key) { this.key = this.pendingKey; this.prev = null; this.prevStep = null; } this.pendingKey = null; }
  }

  // ----- harmony -----
  walk(from, len, last) { // random walk through the grammar that is guaranteed to arrive at `last`
    const G = GRAMMAR[this.mode], bias = MOODS[this.mood].bias;
    const reach = (d, n) => n === 0 ? d === last : Object.keys(G[d]).some(x => reach(+x, n - 1));
    const out = [from]; let c = from;
    for (let i = len - 2; i >= 0; i--) { c = weighted(this.r, Object.entries(G[c]).filter(([x]) => reach(+x, i)).map(([x, w]) => [+x, w * (bias[x] || 1) * (out.includes(+x) ? .35 : 1)])); out.push(c); }
    return out;
  }
  makeLoop() {
    const own = MOODS[this.mood].loops; if (own) return [...pick(this.r, own)];
    // 8-bar period: question (half cadence on V), answer (V -> home, or V -> vi to keep going)
    const a = this.walk(0, 4, 4), again = follows(this.mode, a[1], 4) ? [0, a[1], 4] : this.walk(0, 3, 4); // same chords come round again, so the hook can too
    return [...a, ...again, this.r() < .6 ? 0 : 5];
  }
  mutateLoop() { // evolve: swap one chord for a cousin with the same function
    if (this.electric) return; // a pop song keeps its progression
    const i = pick(this.r, [1, 2, 5]), L = this.loop, ok = (SUBSTITUTE[this.mode][L[i]] || []).filter(d => follows(this.mode, L[i - 1], d) && follows(this.mode, d, L[i + 1]));
    if (ok.length) { const was = L[i]; L[i] = pick(this.r, ok); if (i === 1 && L[5] === was && follows(this.mode, L[4], L[i]) && follows(this.mode, L[i], L[6])) L[5] = L[i]; } L[7] = L[7] === 0 ? 5 : 0;
  }
  chordAt(pos) { return this.loop[pos % 8]; }
  /** Chord degrees that lead on naturally from the bar now sounding, 0..1. */
  suggestions() { const from = this.chord?.deg ?? 0, w = GRAMMAR[this.mode][from] || {}, m = Math.max(...Object.values(w)); return Object.fromEntries(degreesOf(this.mode).map(d => [d, (w[d] || 0) / m])); }

  // ----- form -----
  len(scene) { return SCENES[scene].bars * (this.beats === 3 && !['opening', 'triumph'].includes(scene) ? 2 : 1); } // waltz bars are short
  /** Seconds still to come if nothing else is pressed, or null when the piece is endless. */
  remaining() {
    if (!this.song || !this.evolve) return this.ending ? 0 : null; let n = Math.max(0, this.left);
    if (this.scene !== 'triumph') for (let i = this.scene ? this.formAt + 1 : 0; i < FORM.length; i++) { n += this.len(FORM[i][0]); if (FORM[i][0] === 'triumph') break; }
    return this.ending ? 0 : (n + 3) * this.beats * 60 / this.bpm;
  }
  enter(scene, opt = {}) {
    this.scene = scene; this.left = this.len(scene); this.pos = 0; this.opt = opt;
    const set = pick(this.r, SCENES[scene].sets.filter(s => s !== this.lastSet)); this.lastSet = set;
    [...set].forEach((c, p) => { if (!this.pins[p] && !this.queued[p]) this.roles[p] = CODE[c]; });
    if (opt.newMotif) this.newTheme();
  }
  direct() {
    if (this.nextScene) { this.formAt = Math.max(0, FORM.findIndex(f => f[0] === this.nextScene)); this.enter(this.nextScene, FORM[this.formAt][1]); this.nextScene = null; }
    else if (!this.scene) this.enter('opening');
    else if (this.left <= 0 && this.song && this.evolve && this.scene === 'triumph') this.finish(); // the last climax closes the song
    else if (this.left <= 0) {
      if (this.evolve || this.forced) {
        this.forced = false;
        this.formAt = (this.formAt + 1) % FORM.length; if (!this.formAt) this.formAt = 1;
        this.period++; if (this.period % 2 === 0) this.mutateLoop();
        this.enter(...FORM[this.formAt]);
      } else { this.left = this.len(this.scene); this.pos = 0; }
    } else if (this.evolve && this.pos === 4 && this.r() < .6) { // small change halfway: one accompanist gets a new idea
      const p = pick(this.r, [1, 2, 3].filter(i => !this.pins[i] && !['sing', 'rest'].includes(this.roles[i])).concat(-1));
      if (p > 0) this.roles[p] = CODE[pick(this.r, SCENES[this.scene].sets)[p]].replace(/sing|rest/, 'hold');
    }
    this.queued.forEach((q, p) => { if (q) { this.roles[p] = q; this.queued[p] = null; } });
    this.pins = this.pins.map(x => Math.max(0, x - 1));
  }

  /** The bar that hurls the music into a climax: dominant harmony, a rising run, a crescendo. */
  rises() {
    if (this.left !== 1 || this.scene !== 'lift') return false;
    const to = this.nextScene ?? (this.evolve ? FORM[(this.formAt + 1) % FORM.length][0] : null); return to === 'bloom' || to === 'triumph';
  }
  modulate() { this.key = mod(this.key + this.modDir, 12); this.modDir *= -1; this.prevStep = null; }

  // ----- compose one bar -----
  next() {
    if (this.ending > 2) return null;
    this.applyMood(); if (!this.ending) this.direct();
    const pos = this.pos; let deg, last = false, stretch = 1; const rise = !this.ending && this.rises(), grand = this.ending && this.energy > .6;
    if (this.ending) { deg = this.ending === 1 ? 4 : 0; last = this.ending === 2; stretch = last ? 1.7 : 1.25; if (last) this.roles = this.roles.map(() => 'hold'); this.ending++; }
    else {
      deg = this.chordAt(pos);
      if (this.wish != null && degreesOf(this.mode).includes(this.wish)) { // the user's chord; bend the following one so it still leads somewhere
        deg = this.wish; if (![3, 6, 7].includes(pos % 8)) {
          this.loop[pos % 8] = deg; const i = pos % 8 + 1;
          if (!follows(this.mode, deg, this.loop[i])) { const fix = degreesOf(this.mode).filter(d => follows(this.mode, deg, d) && follows(this.mode, d, this.loop[i + 1])); if (fix.length && ![3, 6].includes(i)) this.loop[i] = fix[0]; }
        }
      }
      if (rise) { // stay on the dominant; if a key change is coming, already step up to the new key's dominant
        deg = 4; if (!this.nextScene && FORM[(this.formAt + 1) % FORM.length][1]?.modulate) { this.modulate(); this.lifted = true; }
      } else if (this.opt?.modulate && this.pos === 0) { if (!this.lifted) this.modulate(); this.lifted = false; }
    }
    this.wish = null;
    const target = this.pinsEnergy > 0 ? this.energyHold : SCENES[this.scene].energy; if (this.pinsEnergy) this.pinsEnergy--;
    this.energy += (target - this.energy) * (this.pinsEnergy ? .8 : !this.ending && pos === 0 && ['bloom', 'triumph', 'hush'].includes(this.scene) ? 1 : .45); // drops and breakdowns arrive at once
    const e = last ? (grand ? 1 : .3) : this.energy, B = this.beats, cadence = pos % 8 >= 6 || pos % 8 === 3;
    const chord = this.chord = { deg, inv: 0, sev: !last && (deg === 4 ? this.r() < (cadence || this.ending ? .7 : .35) : [1, 3].includes(deg) && this.r() < MOODS[this.mood].color) };

    const notes = [[], [], [], []], singer = this.roles.indexOf('sing');
    let tune = null;
    if (singer >= 0) { tune = this.melody(singer, pos % 8, chord, e, rise); notes[singer] = tune.notes; }
    const frame = this.voice(chord, pos % 8, singer, tune?.notes[0]?.p, last);
    const ctx = { chord, frame, e, B, pos: pos % 8, last, suspended: false, tune: tune?.notes || [] };
    this.roles.forEach((role, p) => {
      if (role === 'rest' || p === singer) return;
      notes[p] = role === 'sing' ? this.second(p, tune, e) : this[role](p, ctx);
    });
    const swell = [-.03, .01, .04, -.03, .03, .08, .04, -.06][pos % 8];
    for (let p = 0; p < 4; p++) for (const n of notes[p]) {
      while (n.p < RANGE[p][0]) n.p += 12; while (n.p > RANGE[p][1]) n.p -= 12;
      if (rise && n.a === 'arco') n.a = 'trem';
      n.v = Math.max(.08, Math.min(1, n.v + swell + (rise || (grand && !last) ? .36 * (n.t / B) - .1 : 0)));
    }
    this.prevFrame = frame; const beat = this.drums ? this.beat(pos, chord, e, { rise, last, grand }) : []; // rubato only without drums
    const bar = { n: this.n, scene: this.ending ? 'finale' : this.scene, pos, chord, chordName: chordName(chord, this.key, this.mode), key: this.key, mode: this.mode, beats: B, bpm: this.bpm / (stretch * (beat.length ? 1 : 1 + BREATHE[pos % 8] * (this.bpm >= 100 ? .2 : 1))), energy: e, roles: [...this.roles], frame, notes, beat, last, rise, electric: this.electric };
    this.prev = { frame, chord, key: this.key, roles: [...this.roles], singer, tuneEnd: tune?.notes.at(-1).p }; this.n++; this.pos++; this.left--;
    return bar;
  }

  // ----- voice leading: try every voicing, keep the one that breaks the fewest rules -----
  voice(chord, pos, singer, tuneP, last) {
    const pcs = chordPcs(chord, this.key, this.mode), [root, third, , seventh] = pcs, lead = chord.deg === 4 ? third : -1;
    const sounding = this.roles.map((r, p) => r !== 'rest' && p !== singer), bass = sounding.lastIndexOf(true), prev = this.prev;
    const strict = [0, 3, 6, 7].includes(pos) || last;
    const cand = FRAME.map(([lo, hi], p) => {
      if (p === singer) return [tuneP];
      if (p === bass && p < 3) { hi = lo + 14; }
      const out = [];
      for (let m = lo; m <= hi; m++) { const pc = m % 12; if (p === bass ? pc === root || (!strict && pc === third) : pcs.includes(pc)) out.push(m); }
      return out;
    });
    const was = prev && prev.frame, wasLead = prev?.chord.deg === 4 ? this.prevPcs?.[1] : -1, wasSev = prev?.chord.sev ? this.prevPcs?.[3] : -1;
    const end = was && singer >= 0 && prev.singer === singer && prev.tuneEnd != null ? was.map((m, p) => p === singer ? prev.tuneEnd : m) : null; // the tune's last note, not only its first
    let best = null, bestCost = Infinity;
    const f = [0, 0, 0, 0];
    const cost = () => {
      let c = 0; const inner = [0, 1, 2, 3].filter(p => sounding[p]);
      for (let i = 0; i < inner.length; i++) {
        const p = inner[i], q = inner[i + 1];
        if (q !== undefined) { if (f[p] <= f[q]) c += f[p] === f[q] ? 25 : 120; if (q !== bass && f[p] - f[q] > 12) c += 24; }
        if (singer === 0 && f[p] >= tuneP) c += 40;
        if (last && p === inner[0] && f[p] % 12 !== root) c += 40; // close with the tonic on top
        if (was) {
          const d = f[p] - was[p]; c += Math.abs(d) * (p === bass ? .25 : 1) + (Math.abs(d) > 7 && p !== bass ? 6 : 0);
          if (sounding[p] && prev.roles[p] !== 'rest' && p !== prev.singer) {
            if (was[p] % 12 === wasLead && [0, 5].includes(chord.deg) && d !== 1) c += p === inner[0] || p === bass ? 60 : 40;
            if (was[p] % 12 === wasSev && !(d === -1 || d === -2) && d !== 0) c += 30;
          }
        } else c += Math.abs(f[p] - (FRAME[p][0] + FRAME[p][1]) / 2) * .4;
      }
      const all = inner.concat(singer >= 0 ? [singer] : []), pc = inner.map(p => f[p] % 12), count = x => pc.filter(y => y === x).length;
      if (inner.length > 1 && !count(third) && (singer < 0 || tuneP % 12 !== third)) c += 30;
      if (count(third) > 1) c += 4;
      if (lead >= 0 && count(lead) + (singer >= 0 && tuneP % 12 === lead ? 1 : 0) > 1) c += 45;
      if (seventh !== undefined && inner.length > 2 && !count(seventh)) c += 5;
      if (seventh !== undefined && count(seventh) > 1) c += 25;
      if (inner.length > 2 && !count(root)) c += 6;
      if (was) for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) if ((parallel(was, f, all[i], all[j]) || (end && all[j] === singer && parallel(end, f, all[i], all[j]))) && prev.roles[all[i]] !== 'rest' && prev.roles[all[j]] !== 'rest') c += 60;
      if (bass >= 0 && f[bass] % 12 === third) c += 2.2;
      return c;
    };
    for (f[0] of cand[0]) for (f[1] of cand[1]) for (f[2] of cand[2]) for (f[3] of cand[3]) { const c = cost(); if (c < bestCost) { bestCost = c; best = [...f]; } }
    chord.inv = bass >= 0 && best[bass] % 12 === third ? 1 : 0; this.prevPcs = pcs; this.bass = bass;
    return best;
  }

  // ----- melody -----
  melody(p, pos, chord, e, rise) {
    const B = this.beats, [lo, hi] = TUNE[p], theme = this.motifs[B], M = this.scene === 'hush' ? sparse(theme) : theme, P = s => stepToMidi(s, this.key, this.mode, chord);
    const mid = (lo + hi) / 2 - 2 + (e - .5) * (e > .75 ? 10 : 5); let centre = 0; while (P(centre) < mid) centre++; while (P(centre) > mid) centre--;
    const isChord = s => chordSteps(chord).includes(mod(s, 7));
    const cell = pos === 7 ? [{ t: 0, d: B, c: 0 }] : M[pos % 2];
    // one fixed register for the whole hook: the octave that suits this player and intensity
    const cs = theme.flat().map(n => n.c), mean = (Math.max(...cs) + Math.min(...cs)) / 2; let home = theme.start ?? 0;
    const off = o => { const top = P(home + 7 * o + Math.max(...cs)), low = P(home + 7 * o + Math.min(...cs)); return Math.max(0, top - hi) * 4 + Math.max(0, lo - low) * 4 + Math.abs(P(home + 7 * o + Math.round(mean)) - mid); };
    home += 7 * [-3, -2, -1, 0, 1, 2].reduce((a, o) => off(o) < off(a) ? o : a);
    if (this.prevSinger !== p) this.prevStep = null;
    if (rise) { // hold, then sweep up the scale from chord note to chord note
      const N = B * 2; let s0 = centre + 13; while (P(s0 + N - 1) > hi || !isChord(s0) || !isChord(s0 + N - 1)) s0--;
      let from = this.prevStep == null ? s0 : Math.max(s0 - 3, Math.min(s0 + 5, this.prevStep)); while (!isChord(from) || P(from) > hi) from--;
      const v = .55 + e * .35, note = (t, d, s) => ({ t, d, p: P(s) + (this.mode === 'minor' && mod(s, 7) === 5 ? 1 : 0), s, v, a: 'legato' }); // melodic minor going up
      const run = [note(0, B / 2, from), ...Array.from({ length: N }, (_, i) => note(B / 2 + i / 4, .25, s0 + i))];
      this.prevStep = s0 + N - 1; this.prevSinger = p; this.prevTuneMidi = P(this.prevStep); return { notes: run, chord };
    }
    let prev = this.prevStep, prevChordal = true, leap = 0, same = 0;
    const was = this.prev?.key === this.key && this.prev.singer === p && prev != null ? this.prev : null, deep = this.roles.reduce((a, r, q) => r !== 'rest' && q !== p ? q : a, -1), root = chordPcs(chord, this.key, this.mode)[0];
    const under = was && deep > p && was.roles[deep] !== 'rest' ? was.frame[deep] : null, basses = []; if (under != null) for (let m = FRAME[deep][0]; m <= FRAME[deep][1]; m++) if (m % 12 === root) basses.push(m);
    const clash = m => under != null && basses.every(b => [this.prevTuneMidi, was.frame[p]].some(u => parallel([u, under], [m, b], 0, 1))); // whatever the bass does, it would be parallel
    const leading = was?.chord.deg === 4 && [0, 5].includes(chord.deg) && mod(prev, 7) === 6, seventh = was?.chord.sev && mod(prev, 7) === mod(was.chord.deg + 6, 7);
    const out = [];
    cell.forEach((n, i) => {
      const lastN = i === cell.length - 1, strong = isStrong(n, B, lastN);
      const target = pos === 7 ? prev ?? home : home + n.c + (pos === 5 && lastN ? 2 : 0); let best = null, score = -1e9; // second time round, the hook reaches higher
      for (let s = centre - 12; s <= centre + 13; s++) {
        const m = P(s); if (m < lo || m > hi) continue;
        const ch = isChord(s), d = prev == null ? 0 : s - prev, ad = Math.abs(d);
        if (strong && !ch) continue;                       // strong beats are chord notes
        if (!ch && prev != null && ad !== 1) continue;     // dissonance is approached by step...
        if (!prevChordal && ad !== 1) continue;            // ...and left by step
        if (!prevChordal && !ch) continue;
        if (ad > 7) continue;                              // no leap beyond an octave
        let v = -Math.abs(s - target) * 3 - ad * .08;
        if (prev != null && ad > 1 && [6, 10, 11].includes(Math.abs(m - this.prevTuneMidi))) v -= 9; // no awkward intervals
        if (Math.abs(leap) >= 4 && (Math.sign(d) === Math.sign(leap) || ad > 2)) v -= 3;           // after a leap, turn back by step
        if (d === 0 && same >= 2) v -= 5;
        if (this.mode === 'minor' && ad === 1 && Math.abs(m - this.prevTuneMidi) === 3) v -= 12;    // no augmented second
        if (i === 0 && leading && d === 1) v += 24;                                                // the leading tone rises home
        if (i === 0 && seventh && d === -1) v += 24;                                               // a seventh falls by step
        if (i === 0 && clash(m)) v -= 16;                                                          // no parallel fifths or octaves with the bass
        if (i === 0 && ad > 1 && under != null && [0, 7].includes(mod(m - root, 12)) && basses.every(b => Math.sign(b - under) === Math.sign(d))) v -= 4; // nor hidden ones by leap
        if (lastN && pos !== 6 && chord.deg === 4 && mod(s, 7) === 6) v -= 7;                      // do not leave tendency tones hanging
        if (lastN && chord.sev && mod(s, 7) === mod(chord.deg + 6, 7)) v -= 7;
        if (pos === 7 && i === 0 && mod(s, 7) === 0 && chord.deg === 0) v += 10;                    // answer ends at home
        if (pos === 6 && lastN && [1, 6].includes(mod(s, 7))) v += 6;                              // ...approached by step
        if (v > score) { score = v; best = s; }
      }
      if (best == null) { best = prev ?? centre; while (!isChord(best)) best += P(best) > mid ? -1 : 1; }
      const d = prev == null ? 0 : best - prev; leap = d; same = d === 0 ? same + 1 : 0;
      prev = best; prevChordal = isChord(best); this.prevTuneMidi = P(best);
      out.push({ t: n.t, d: n.d, p: P(best), s: best, v: .5 + e * .38 + (n.t === 0 ? .04 : 0) + (n.d >= 1.5 ? .03 : 0), a: 'legato' });
    });
    this.prevStep = prev; this.prevSinger = p;
    return { notes: out, chord };
  }
  second(p, tune, e) { // a second singer: thirds/sixths below at medium energy, octaves when everything blooms
    const [lo, hi] = TUNE[p], c = tune.chord, inC = s => chordSteps(c).includes(mod(s, 7)), oct = p === 3 || e > .8;
    const top = Math.max(...tune.notes.map(n => n.p)); let sh = 0; while (top - 12 * sh > hi) sh++; if (oct && !sh) sh = 1;
    return tune.notes.map(n => {
      let s = n.s - 7 * sh;
      if (!oct) { s = n.s - 2; if (n.d >= 1 || n.t % 2 === 0) while (!inC(s)) s--; while (stepToMidi(s, this.key, this.mode, c) > hi) s -= 7; }
      const { s: _, ...rest } = n; return { ...rest, p: stepToMidi(s, this.key, this.mode, c), v: n.v - .1 };
    });
  }

  /** The beat: the engine gives it to low strings and chopping bows, with soft drums behind. They follow the form: silent, heartbeat, build, full, and silent again. */
  beat(pos, chord, e, { rise, last, grand }) {
    const B = this.beats, scene = this.scene, out = [], hit = (k, t, v, x = {}) => out.push({ k, t, v, p: sub, ...x });
    let sub = (this.bass >= 0 ? this.prevFrame[this.bass] % 12 : chordPcs(chord, this.key, this.mode)[0]) + 24; // follow the real bass note
    if (sub < 28) sub += 12; // a double bass ends at low E
    const boom = (t, v, d) => { hit('kick', t, v); hit('tom', t, v * .8); hit('sub', t, v, { p: sub, d }); };
    if (last) { if (grand) { boom(0, 1, B); hit('crash', 0, 1); } return out; }
    if (rise || (grand && this.ending)) { // the build: snare roll doubles in speed and swells
      for (let t = 0; t < B; t += t < B / 2 ? 1 : .5) hit('snare', t, .25 + .6 * t / B);
      for (let t = 0; t < B; t++) hit('kick', t, .6 + .1 * t); hit('riser', 0, .7, { d: B }); return out;
    }
    if (scene === 'opening' || scene === 'hush' || e < .36) return out;
    if (this.electric && B === 4) return this.club(pos, chord, e, hit, out, sub);
    const full = e > .76, slow = this.bpm < 96, half = B / 2;
    if (!full) { // heartbeat, then a steady walk
      const lift = scene === 'lift', k = .2 + e * .5; // a light groove under the theme, four on the floor for the lift
      for (let t = 0; t < B; t += B === 3 ? 3 : lift && !slow ? 1 : 2) hit('kick', t, k);
      for (const t of B === 3 ? [1, 2] : slow ? [2] : [1, 3]) hit('clap', t, k * (lift ? .8 : .5));
      if (lift) { for (let t = .5; t < B; t++) hit('hat', t, .45); hit('sub', 0, .3, { p: sub, d: B }); }
      return out;
    }
    if (pos % 8 === 0) hit('crash', 0, .9);
    if (B === 3) { boom(0, 1, 2.6); hit('clap', 1, .5); hit('clap', 2, .6); if (pos % 2) hit('tom', 2.5, .6); }
    else if (slow) { boom(0, 1, 2.3); hit('kick', 2.5, .8); hit('sub', 2.5, .8, { p: sub, d: 1.4 }); hit('clap', 2, .9); for (let t = 0; t < B; t += .5) hit('hat', t, t % 1 ? .5 : .3); }
    else for (let t = 0; t < B; t++) { hit('kick', t, 1); hit('sub', t + .25, .85, { p: sub, d: .72 }); hit('hat', t + .5, .8); hit('hat', t, .3); if (t === 2) hit('kick', 3.5, .55); if (t % 2) hit('clap', t, .8); if (!t) hit('tom', 0, .9); }
    if (pos % 4 === 3) for (let i = 0; i < 2; i++) hit('tom', B - 1 + i / 2, .5 + i * .2); // fill into the next phrase
    return out;
  }

  /** Electric: four on the floor, synth bass between the kicks, a soft pad and a 3-3-2 sparkle. Every pitch comes from the chord. */
  club(pos, chord, e, hit, out, sub) {
    const full = e > .76, lift = this.scene === 'lift', k = full ? 1 : .3 + e * .55, pad = this.tones(chord, 55, 67), top = this.tones(chord, 74, 88);
    if (full && pos % 8 === 0) hit('crash', 0, .8);
    for (let t = 0; t < 4; t += full || lift ? 1 : 2) hit('kick', t, k);
    for (const t of [1, 3]) hit('clap', t, k * .85);
    if (full || lift) for (let t = .5; t < 4; t++) hit('hat', t, full ? .75 : .5);
    if (full) for (let t = .5; t < 4; t++) hit('sub', t, .85, { d: .45, synth: true }); // the bass answers every kick
    else hit('sub', 0, .35 + e * .3, { d: 3.8, synth: true });
    if (full) hit('pad', 0, .8, { p: pad[0], ps: pad, d: 4 });
    if (full || lift) [0, .75, 1.5, 2, 2.75, 3.5].forEach((t, i) => hit('arp', t, (full ? .7 : .45) * (i % 3 ? .8 : 1), { p: top[[0, 2, 1, 3, 2, 1][i] % top.length], d: .4 }));
    if (pos % 4 === 3) for (let i = 0; i < 2; i++) hit('tom', 3 + i / 2, (.5 + i * .2) * k);
    return out;
  }

  // ----- accompaniment roles -----
  tones(chord, lo, hi) { const pcs = chordPcs(chord, this.key, this.mode), o = []; for (let m = lo; m <= hi; m++) if (pcs.includes(m % 12)) o.push(m); return o; }
  echo(p, c) {
    const M = this.motifs[c.B], cell = c.pos % 8 === 0 ? [{ t: 0, d: c.B, c: 0 }] : M[(c.pos + 1) % 2], t = this.tones(c.chord, TUNE[p][0], TUNE[p][1]);
    let i = t.reduce((b, m, k) => Math.abs(m - c.frame[p]) < Math.abs(t[b] - c.frame[p]) ? k : b, 0);
    return cell.map((n, k) => { if (k) i = Math.max(0, Math.min(t.length - 1, i + Math.sign(n.c - cell[k - 1].c))); return { t: n.t, d: n.d, p: t[i], v: .34 + c.e * .3, a: 'legato' }; });
  }
  hold(p, c) {
    const m = c.frame[p], B = c.B, v = .3 + c.e * .34 + (p === this.bass ? .06 : 0), was = this.prev?.frame[p], d = was - m;
    // true suspension: the old note hangs over the new chord, then resolves down by step
    if (!c.last && !c.suspended && p !== this.bass && this.prev?.roles[p] === 'hold' && this.prev.key === this.key && (d === 1 || d === 2) && c.e < .8 && !chordPcs(c.chord, this.key, this.mode).includes(was % 12) && !c.frame.some((x, q) => q !== p && q !== this.bass && this.roles[q] !== 'rest' && x % 12 === m % 12) && !c.tune.some(n => n.p % 12 === m % 12) && this.r() < .8) {
      c.suspended = true; const h = B === 3 ? 1 : 2; return [{ t: 0, d: h, p: was, v: v + .08, a: 'legato' }, { t: h, d: B - h, p: m, v: v - .04, a: 'legato' }];
    }
    const out = [{ t: 0, d: B, p: m, v: c.last && c.e > .8 ? .9 : v, a: 'arco' }], two = c.last && c.e > .8 && this.stop2(c.chord, p, m);
    if (two) out.push({ ...out[0], p: two }); return out;
  }
  /** A second chord note this player can reach under the first (double stop). */
  stop2(chord, p, m) { return this.tones(chord, Math.max(RANGE[p][0], m - 9), m - 3).at(-1); }
  ripple(p, c) {
    const m = c.frame[p], st = this.bpm >= 100 && c.e < .75 ? 1 : .5, N = c.B / st, bass = p === this.bass;
    const t = bass ? this.tones(c.chord, m, m + 19) : this.tones(c.chord, m, m + 13), k = Math.min(t.length, bass ? 5 : 4);
    const sel = bass && t.length > 4 ? [t[0], t[2], t[3], t[4], t[3], t[2]] : [...t.slice(0, k), ...t.slice(1, k - 1).reverse()];
    return Array.from({ length: N }, (_, i) => ({ t: i * st, d: st, p: sel[i % sel.length], v: .27 + c.e * .3 + (i % (1 / st) === 0 ? .06 : 0), a: i % (2 / st) === 0 ? 'arco' : 'legato' }));
  }
  pulse(p, c) {
    const m = c.frame[p], out = [], B = c.B, bass = p === this.bass, acc = B === 4 && c.e > .5 ? [0, 1.5, 3] : B === 3 ? [0] : [0, 2];
    const up = this.tones(c.chord, m + 1, m + 9)[0] ?? m;
    for (let t = 0; t < B; t += c.e > .75 ? .5 : 1) {
      const a = acc.includes(t);
      const two = a && !bass && c.e > .8 && this.stop2(c.chord, p, m);
      if (two) out.push({ t, d: .5, p: two, v: .4 + c.e * .36, a: 'spic' });
      out.push({ t, d: .5, p: bass ? (a && c.e > .7 && t > 0 ? m + (m + 12 <= 57 ? 12 : 0) : m) : a && t > 0 ? up : m, v: .32 + c.e * .36 + (a ? .14 : 0), a: 'spic' });
    }
    return out;
  }
  pluck(p, c) {
    const m = c.frame[p], B = c.B, v = .42 + c.e * .34, bass = p === this.bass, k = (t, q, d = 1, dv = 0) => ({ t, d, p: q, v: v + dv, a: 'pizz' });
    if (bass) {
      const fifth = chordPcs(c.chord, this.key, this.mode)[2]; let lo = m - 1; while (lo % 12 !== fifth) lo--; if (lo < RANGE[p][0]) lo += 12;
      if (B === 3) return [k(0, m, 1, .08)];
      return c.e > .55 ? [k(0, m, 1, .08), k(1, lo + (lo < m && lo + 12 < 58 ? 12 : 0)), k(2, m, 1, .04), k(3, lo)] : [k(0, m, 1, .08), k(2, lo)];
    }
    if (B === 3) return [k(1, m, 1, -.05), k(2, m, 1, -.08)];
    const t = this.tones(c.chord, m, m + 9);
    return p === 2 || c.e < .4 ? [1, 3].map(x => k(x, m, 1, -.04)) : [.5, 1.5, 2.5, 3.5].map((x, i) => k(x, t[[0, 1, 0, Math.min(2, t.length - 1)][i]], .5, -.05));
  }
  shimmer(p, c) { return [{ t: 0, d: c.B, p: c.frame[p], v: .24 + c.e * .36, a: 'trem' }]; }
}
/** Consecutive perfect fifths/octaves between two players moving the same way. */
export function parallel(a, b, i, j) {
  const x = Math.abs(a[i] - a[j]) % 12, y = Math.abs(b[i] - b[j]) % 12, di = b[i] - a[i], dj = b[j] - a[j];
  return x === y && (x === 0 || x === 7) && di !== 0 && dj !== 0 && Math.sign(di) === Math.sign(dj);
}
