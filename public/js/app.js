import { Conductor, PLAYERS, ROLES, SCENES, MOODS, chordName, chordPcs, degreesOf, keyName, motifFrom, spell, stepToMidi } from './conductor.js';
import { Engine, DRUMS, loadBank, renderTake, barSeconds } from './engine.js';
import { engrave } from './score.js';
import { wav, midi, save } from './export.js';

const $ = id => document.getElementById(id), el = (tag, o = {}, ...kids) => { const e = Object.assign(document.createElement(tag), o); e.append(...kids); return e; };
const ICON = {
  sing: 'M2 16C10 2 18 2 26 11S44 22 62 5', echo: 'M2 14C7 5 12 5 17 11S26 16 31 8M35 17C40 10 44 10 48 14S57 18 62 12', hold: 'M2 12H62M2 12L32 7L62 12L32 17Z',
  ripple: 'M4 18h.1M12 13h.1M20 8h.1M28 4h.1M36 8h.1M44 13h.1M52 18h.1M60 13h.1', pulse: 'M4 4V20M12 9V20M20 9V20M28 4V20M36 9V20M44 9V20M52 4V20M60 9V20', pluck: 'M6 17h.1M23 8h.1M40 17h.1M57 8h.1', shimmer: 'M2 12L6 6L10 18L14 6L18 18L22 6L26 18L30 6L34 18L38 6L42 18L46 6L50 18L54 6L58 18L62 12',
};
const pickOne = a => a[Math.floor(Math.random() * a.length)];
const invent = mood => mood === 'waltz' ? pickOne(['The Duchess Takes the Floor', 'A Waltz Past Midnight', 'Third Dance, Same Partner']) : mood === 'electric' ? pickOne(['After the Ball, the Lights', 'Corsets and Neon', 'Dance Till the Carriages Come', 'Chandelier Season']) : pickOne(['A Letter Left Unsealed', 'The Season Opens', 'Promenade in the Rain', 'What the Orangery Heard', 'A Glance Across the Ballroom', 'Her Second Refusal', 'Candles at Eleven', 'The Long Way Round the Garden']);

let ctx, engine, ready = false, playing = false, source = null, nextAt = 0, timer = null, visuals = [], cond = new Conductor(), take = null, live = null, barAt = 0, page = [], wakeLock = null, teach = null, replay = false, runId = 0, paused = false, replayBars = null, chosenKey = null, shared = null;
const steered = () => { if (take && !replay) take.steered = true; }; // a link replays the piece as composed, without later changes
let ensemble = 'grand', drumLevel = DRUMS; const cells = {};
const say = (t, ms = 3200) => { $('say').textContent = t; clearTimeout(say.t); if (ms) say.t = setTimeout(() => $('say').textContent = '', ms); };

// ---------- build the board ----------
for (const [id, m] of Object.entries(MOODS)) $('moods').append(cells['m' + id] = el('button', { textContent: m.name, title: m.hint, onclick: () => { chosenKey = shared = null; steered(); cond.setMood(id); if (!playing) { cond.applyMood(); if (!take) $('title').value = invent(id); } refresh(); } }));
for (const [id, S] of Object.entries(SCENES)) { const b = cells['s' + id] = el('button', { className: 'scene', textContent: S.name, onclick: () => { steered(); cond.launch(id); refresh(); } }); b.style.setProperty('--e', S.energy); $('scenes').append(b); }
// the quartet as a score system: one line per player, one column per way of playing
$('grid').append(el('span'), ...Object.values(ROLES).map(R => el('small', { className: 'role', textContent: R.name, title: R.hint })));
PLAYERS.forEach((name, p) => {
  const h = el('h2', { ariaLabel: name }); h.append(el('span', { className: 'long', textContent: name }), el('span', { className: 'short', textContent: ['Vln I', 'Vln II', 'Vla', 'Vc'][p] })); $('grid').append(h);
  for (const [role, R] of Object.entries(ROLES)) {
    const b = el('button', { className: 'pad', title: `${R.name}: ${R.hint}`, onclick: () => { steered(); cond.press(p, role); refresh(); if (!playing && ready) preview(p, role); } });
    b.innerHTML = `<svg viewBox="0 0 64 24" aria-hidden="true"><path d="${ICON[role]}" fill="none" stroke="currentColor" stroke-width="${role === 'pluck' || role === 'ripple' ? 6 : 2.6}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    b.setAttribute('aria-label', `${name}: ${R.name}`); $('grid').append(cells[p + role] = b);
  }
});
{ const l = el('label', { className: 'switch beat' }); l.innerHTML = '<span id="beatHint"></span><input type="checkbox" id="drums" checked role="switch" aria-label="Beat">'; $('grid').append(el('h2', { textContent: 'Beat' }), l); }
for (let i = 0; i < 6; i++) $('chords').append(cells['c' + i] = el('button', { onclick: e => { steered(); cond.chooseChord(+e.currentTarget.dataset.deg); refresh(); } }));
const held = new Map();
for (let i = 0; i < 8; i++) {
  const b = cells['k' + i] = el('button'); b.append(el('span'), el('small', { textContent: i + 1 }));
  b.onpointerdown = e => { e.preventDefault(); b.setPointerCapture(e.pointerId); down('p' + i, i); }; b.onpointerup = b.onpointercancel = () => up('p' + i);
  b.onkeydown = e => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); e.stopPropagation(); down('b' + i, i); } }; b.onkeyup = b.onblur = () => up('b' + i); $('keys').append(b);
}
for (let k = 0; k < 12; k++) $('key').append(el('option', { value: k }));

function refresh(bar = live) {
  const now = playing && bar ? bar.roles : cond.roles;
  for (let p = 0; p < 4; p++) for (const r in ROLES) { const c = cells[p + r], q = replay ? null : cond.queued[p], on = now[p] === r && !(q && !playing); c.classList.toggle('on', on || (!playing && q === r)); c.classList.toggle('queued', playing && q === r && !on); c.setAttribute('aria-pressed', on || q === r); }
  for (const s in SCENES) { cells['s' + s].classList.toggle('on', playing && bar?.scene === s); cells['s' + s].classList.toggle('queued', cond.nextScene === s); cells['s' + s].setAttribute('aria-pressed', playing && bar?.scene === s); }
  for (const m in MOODS) { const q = cond.pendingMood === m; cells['m' + m].classList.toggle('on', cond.mood === m && !cond.pendingMood); cells['m' + m].classList.toggle('queued', q); cells['m' + m].setAttribute('aria-pressed', cond.mood === m); }
  const fit = cond.suggestions(); degreesOf(cond.mode).forEach((d, i) => { const c = cells['c' + i]; c.dataset.deg = d; c.textContent = chordName({ deg: d }, cond.key, cond.mode); c.style.setProperty('--fit', fit[d]); c.classList.toggle('queued', cond.wish === d); c.classList.toggle('on', playing && bar?.chord.deg === d); });
  const ch = bar?.chord ?? { deg: 0 }, pcs = chordPcs(ch, cond.key, cond.mode);
  for (let i = 0; i < 8; i++) { const c = cells['k' + i], m = soloPitch(i); c.firstChild.textContent = chordNameOf(m); c.classList.toggle('home', pcs.includes(m % 12)); }
  [...$('key').options].forEach((o, k) => o.textContent = keyName(k, cond.mode).replace('#', '♯').replace(/(?<=[A-G])b/, '♭') .replace(/m$/, ' minor') + (cond.mode === 'major' ? ' major' : '')); $('key').value = cond.pendingKey ?? cond.key;
  if (document.activeElement !== $('bpm')) $('bpm').value = cond.bpm; $('bpmOut').textContent = Math.round(cond.bpm); if (document.activeElement !== $('energy')) $('energy').value = cond.energy * 100;
  $('beatHint').textContent = MOODS[cond.pendingMood ?? cond.mood].electric ? 'Synths and drums join as it builds' : 'Soft drums join as the music builds';
  $('tempo').textContent = `${cond.beats === 3 ? 'Tempo di valse' : cond.bpm < 76 ? 'Adagio' : cond.bpm < 108 ? 'Andante' : cond.bpm < 120 ? 'Moderato' : cond.bpm < 138 ? 'Allegro' : 'Vivace'}, ♩ = ${Math.round(cond.bpm)}`;
  $('surprise').disabled = !ready;
  $('playLabel').textContent = !ready ? 'Tuning…' : paused ? 'Resume' : playing ? 'Pause' : 'Begin'; $('finish').textContent = paused || replay ? 'Stop' : 'Finish'; $('finish').disabled = !playing || (!paused && !replay && !!cond.ending); $('keep').disabled = !takes.length && !(playing && take?.bars.length);
}
const chordNameOf = m => { const s = spell(m, cond.key, cond.mode); return s.letter + (s.acc > 0 ? '♯' : s.acc < 0 ? '♭' : ''); };
const soloStep = i => i + 7 - (stepToMidi(7, cond.key, cond.mode) > 74 ? 7 : 0);
const soloPitch = i => stepToMidi(soloStep(i), cond.key, cond.mode, live?.chord);

// ---------- sound ----------
async function load() {
  ctx = new AudioContext({ latencyHint: 'interactive' });
  try { await loadBank(ctx, 'solo', f => $('play').style.setProperty('--load', f), true); engine = new Engine(ctx, ensemble, drumLevel); ready = true; $('play').disabled = false; refresh();
    loadBank(ctx, 'solo').then(() => loadBank(ctx, 'grand')).catch(e => { console.error(e); say('Some instruments could not be loaded. The quartet plays on without them.'); }); }
  catch (e) { console.error(e); $('playLabel').textContent = 'No sound'; say('The instruments could not be loaded. Check the connection, then reload the page.', 0); }
}
async function preview(p, role) { await ctx.resume(); const m = [76, 67, 60, 44][p], a = { pulse: 'spic', pluck: 'pizz', shimmer: 'trem', ripple: 'legato' }[role] || 'arco'; const t = ctx.currentTime + .08; if (a === 'arco' || a === 'trem') engine.play(p, { p: m, v: .55, a }, t, .9); else [0, 4, 7].forEach((x, i) => engine.play(p, { p: m + x, v: .55, a }, t + i * .2, .2)); }

const clock = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),50)'], { type: 'text/javascript' }))); // keeps time in background tabs
clock.onmessage = () => {
  if (!playing) return;
  while (playing && source && nextAt - ctx.currentTime < .4) {
    const b = source.next(); if (!b) { source = null; visuals.push({ at: nextAt + 1.5, fn: () => stop(true) }); break; }
    const at = nextAt, spb = 60 / b.bpm; engine.bar(b, at, spb); nextAt += barSeconds(b);
    if (!replay) take.bars.push(b);
    visuals.push({ at, fn: () => onBar(b, at, spb) });
    b.notes.forEach((ns, p) => p < 4 && ns.forEach(n => visuals.push({ at: at + n.t * spb, fn: () => blink(p, b.roles[p], n) })));
  }
  visuals.sort((a, b) => a.at - b.at);
};
const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function clockText() {
  const all = replay ? replayBars : take?.bars; if (!playing || !all) return ''; let past = 0; for (const b of page.slice(0, -1)) past += barSeconds(b);
  const now = live ? past + Math.min(barSeconds(live), Math.max(0, ctx.currentTime - barAt)) : 0, total = all.reduce((s, b) => s + barSeconds(b), 0), rest = replay ? 0 : cond.remaining();
  return mmss(now) + (rest == null ? '' : ` / ${mmss(total + rest)}`);
}
function frame() { const t = clockText(); if ($('clock').textContent !== t) $('clock').textContent = t; if (playing) { const t = ctx.currentTime - (ctx.outputLatency || 0); while (visuals.length && visuals[0].at <= t) visuals.shift().fn(); } requestAnimationFrame(frame); }
requestAnimationFrame(frame);
const still = matchMedia('(prefers-reduced-motion: reduce)');
function blink(p, role, n) { const c = cells[p + role]; if (c && !still.matches) c.animate([{ scale: 1 + .05 * n.v, filter: 'brightness(1.12)' }, { scale: 1, filter: 'none' }], { duration: Math.min(420, 160 + n.d * 200), easing: 'ease-out' }); }
function onBar(b, at, spb) {
  live = b; barAt = at; live.spb = spb; page.push(b);
  if (teach?.state === 'wait') { teach = { state: 'rec', from: at, notes: [], beats: b.beats, spb, n: b.n }; say('Listening. Play your tune now.', 0); }
  else if (teach?.state === 'rec' && b.n >= teach.n + 2) learn();
  refresh(b); draw();
}
function draw() { const s = Math.floor((page.length - 1) / 4) * 4, wide = matchMedia('(min-width: 901px)').matches, line = matchMedia('(min-width: 601px) and (max-width: 900px)').matches; try { engrave($('score'), page.slice(s), { width: line ? 1000 : wide ? 640 : 520, slots: 4, perLine: line ? 4 : 2, solo: false, now: page.length - 1 - s }); } catch (e) { console.error('score', e); } }
for (const q of ['(min-width: 901px)', '(min-width: 601px)']) matchMedia(q).addEventListener('change', () => page.length && draw());

async function start(bars, name = 'Your piece', level = drumLevel) {
  if (!ready) return; const id = ++runId; await ctx.resume(); if (id !== runId) return;
  engine.hush(.05); engine.setDrums(level); visuals = []; page = []; live = null; replay = !!bars; replayBars = bars ?? null;
  if (bars) { let i = 0; source = { next: () => bars[i++] ?? null }; }
  else {
    const seed = shared?.seed ?? crypto.getRandomValues(new Uint32Array(1))[0], mine = renew(seed); shared = null; cond.evolve = $('evolve').checked; cond.drums = $('drums').checked; cond.song = $('length').value === 'song'; source = cond;
    take = { recipe: { seed, mood: cond.mood, key: cond.key, bpm: Math.round(cond.bpm), song: cond.song, evolve: cond.evolve, drums: cond.drums }, steered: mine, id: Date.now(), title: $('title').value.trim() || invent(cond.mood), ensemble, drums: drumLevel, bars: [] }; $('title').value = take.title; }
  playing = true; paused = false; nextAt = ctx.currentTime + .25; refresh();
  navigator.wakeLock?.request('screen').then(w => { wakeLock = w; if (!playing) w.release(); }).catch(() => {});
  if ('mediaSession' in navigator) { navigator.mediaSession.metadata = new MediaMetadata({ title: bars ? name : take.title, artist: 'Rosin', artwork: [{ src: 'icon-512.png', sizes: '512x512', type: 'image/png' }, { src: 'icon-180.png', sizes: '180x180', type: 'image/png' }] }); }
  media();
}
async function pause() { if (!playing || paused) return; paused = true; [...held.keys()].forEach(up); await ctx.suspend(); media(); refresh(); }
async function resume() { if (!paused) return; paused = false; await ctx.resume(); media(); refresh(); }
const toggle = () => !playing ? start() : paused ? resume() : pause();

// Media keys: browsers only hand them to pages with a playing media element, so a silent loop runs alongside.
const silence = new Audio(); silence.loop = true;
{ const n = 8000 * 12, v = new DataView(new ArrayBuffer(44 + n)), s = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0))); s(0, 'RIFF'); v.setUint32(4, 36 + n, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); s(36, 'data'); v.setUint32(40, n, true); new Uint8Array(v.buffer).fill(128, 44); silence.src = URL.createObjectURL(new Blob([v], { type: 'audio/wav' })); }
function media() {
  if (playing && !paused) silence.play().catch(() => {}); else silence.pause();
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = !playing ? 'none' : paused ? 'paused' : 'playing';
}
if ('mediaSession' in navigator) for (const [k, fn] of Object.entries({ play: () => playing ? resume() : start(), pause, stop: () => stop(), nexttrack: () => { if (playing && !replay) { resume(); steered(); cond.skip(); say('Next scene from the next bar.'); } } })) try { navigator.mediaSession.setActionHandler(k, fn); } catch {}

function renew(seed) { // a fresh piece that keeps your mood, key, tempo, tune and any pads you just pressed; tells whether it carries such pads or a tune
  const o = cond, touched = o.queued.map((q, p) => q ?? null); cond = new Conductor({ seed, mood: o.pendingMood || o.mood }); cond.queued = touched; cond.nextScene = o.nextScene; if (!o.pendingMood) cond.bpm = o.bpm; if (chosenKey != null) { cond.setKey(chosenKey); cond.applyMood(); }
  if (o.taught && o.taught === o.motifs[cond.beats]) { cond.teach(o.taught); cond.taught = o.taught; }
  return touched.some(Boolean) || !!cond.nextScene || !!cond.taught;
}
function stop(natural = false, discard = false) {
  if (!playing) return; playing = false; runId++; if (paused) { paused = false; ctx.resume(); } source = null; visuals = []; if (!natural) engine.hush(); held.forEach((_, k) => up(k)); teach = null; $('teach').classList.remove('arming'); wakeLock?.release(); wakeLock = null;
  if (!replay && !discard && take?.bars.length) { if (!natural && live) take.bars = take.bars.filter(b => b.n <= live.n); if (take.bars.length) { take.title = $('title').value.trim() || take.title; takes.unshift(take); tidy(); const stored = persist(take), t = `“${take.title}”`, all = stored.length === takes.length; if (!stored.includes(take)) say(`${t} is too long for this browser to store. Save it as Audio or MIDI under Keep before you close the page.`, 9000); else say(all ? `${t} is saved under Keep.` : `${t} is saved under Keep. Older pieces no longer fit and will be gone after a reload.`, all ? 3200 : 7000); } $('title').value = invent(cond.mood); }
  take = null; replay = false; live = null; media(); refresh();
}

// ---------- you, the soloist ----------
function down(id, i, vel = .8) {
  if (!ready || held.has(id)) return; if (paused) resume(); else if (ctx.state !== 'running') ctx.resume();
  const p = soloPitch(i), s = soloStep(i), h = engine.play(4, { p, v: vel, a: 'legato' }, ctx.currentTime); held.set(id, { h, i, p, s, vel, at: ctx.currentTime - (ctx.outputLatency || 0) }); cells['k' + i % 8]?.classList.add('down');
}
function up(id) {
  const n = held.get(id); if (!n) return; held.delete(id); n.h.release(); cells['k' + n.i % 8]?.classList.remove('down'); if (!playing || replay || !live) return;
  if (teach?.state === 'rec') teach.notes.push({ t: (n.at - teach.from) / teach.spb, s: n.s });
  let at = barAt, b = live; const prev = take.bars[take.bars.indexOf(live) - 1]; if (n.at < at && prev) { at -= barSeconds(prev); b = prev; } // began in the bar before
  const spb = 60 / b.bpm, t = Math.round((n.at - at) / spb * 4) / 4; if (t < 0 || t >= b.beats) return;
  const d = Math.min(b.beats - t, Math.max(.25, Math.round((ctx.currentTime - (ctx.outputLatency || 0) - n.at) / spb * 4) / 4)); (b.notes[4] ??= []).push({ t, d, p: n.p, v: n.vel, a: 'legato' });
}
function learn() {
  const m = motifFrom(teach.notes, teach.beats); teach = null; $('teach').classList.remove('arming');
  if (m) { steered(); cond.teach(m); cond.taught = m; if (!cond.roles.includes('sing')) cond.launch('theme'); say('Learned. The quartet will develop your tune.'); } else say('I need at least two notes. Try again with keys 1 to 8.');
}
$('teach').onclick = async () => { if (teach) { teach = null; $('teach').classList.remove('arming'); say(''); return; } if (replay) stop(); if (paused) await resume(); if (!playing) await start(); if (!playing) return; teach = { state: 'wait' }; $('teach').classList.add('arming'); say('Get ready. Two bars, keys 1 to 8, starting on the next bar.', 0); };
function newTheme() { steered(); cond.newTheme(); cond.taught = null; if (playing && !cond.roles.includes('sing')) cond.launch('theme'); refresh(); say('New theme from the next bar.'); }

// ---------- keep ----------
let takes = []; try { takes = JSON.parse(localStorage.getItem('quartet.takes')) || []; } catch {}
const KEEP = 8; // the newest pieces; pinned ones stay on top of that
function tidy() { let n = 0; takes = takes.filter(t => t.pinned || n++ < KEEP); }
/** Stores what fits in the browser: gives up the oldest unpinned pieces first, never an older one for a newcomer that is too big anyway. Returns what was stored. */
function persist(newest) {
  const put = list => { try { localStorage.setItem('quartet.takes', JSON.stringify(list)); return true; } catch { return false; } };
  const shrink = list => { for (list = [...list]; !put(list);) { const i = list.findLastIndex(t => !t.pinned && t !== newest); if (i < 0) return null; list.splice(i, 1); } return list; };
  return shrink(takes) ?? (newest && shrink(takes.filter(t => t !== newest))) ?? [];
}
// ---------- links: the starting point of a piece, small enough for an address ----------
async function shareLink(t) {
  const r = t.recipe, q = new URLSearchParams({ s: r.seed.toString(36), m: r.mood, k: r.key, b: r.bpm, t: t.title.replace(/ \(so far\)$/, '').slice(0, 80) }); if (!r.song) q.set('endless', 1); if (!r.evolve) q.set('stay', 1); if (!r.drums) q.set('strings', 1);
  const url = `${location.origin}${location.pathname}#${q}`, note = t.steered ? ' It plays the piece as composed, without the changes you made.' : '';
  if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ title: `${t.title} (Rosin)`, url }); } catch (e) { if (e.name !== 'AbortError') throw e; return; } if (note) say(`Shared.${note}`, 6000); }
  else { await navigator.clipboard.writeText(url); say(`Link copied.${note}`, note ? 6000 : 3200); }
}
function openLink() {
  const q = new URLSearchParams(location.hash.slice(1)), seed = parseInt(q.get('s'), 36), mood = q.get('m'), key = +q.get('k'), bpm = +q.get('b'); if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff || !Object.hasOwn(MOODS, mood)) return;
  if (playing) stop(); chosenKey = Number.isInteger(key) && key >= 0 && key < 12 ? key : null; cond = new Conductor({ seed, mood }); if (chosenKey != null) { cond.setKey(chosenKey); cond.applyMood(); } if (bpm >= 50 && bpm <= 170) cond.setBpm(bpm);
  $('evolve').checked = !q.has('stay'); $('drums').checked = !q.has('strings'); $('length').value = q.has('endless') ? 'endless' : 'song'; $('title').value = (q.get('t') || invent(mood)).slice(0, 80); shared = { seed }; refresh(); say('Someone shared this piece with you. Press Begin to hear it.', 8000);
}
const file = t => t.title.replace(/[^\p{L}\p{N} '-]/gu, '').trim() || 'Quartet';
function remove(t, row) { // gone at once, but one tap brings it back while the list is open
  const at = takes.indexOf(t); if (at < 0) return; takes.splice(at, 1); persist();
  const undo = el('button', { textContent: 'Undo', onclick: () => { takes.splice(Math.min(at, takes.length), 0, t); tidy(); persist(); listTakes(); refresh(); } });
  row.replaceChildren(el('div', { className: 'top' }, el('span', { textContent: `“${t.title}” deleted.` }), undo)); undo.focus(); refresh();
}
function listTakes() {
  const all = playing && !replay && take?.bars.length ? [{ ...take, title: `${$('title').value} (so far)`, bars: take.bars.slice() }, ...takes] : takes;
  $('takes').replaceChildren(...all.map(t => {
    const secs = Math.round(t.bars.reduce((s, b) => s + barSeconds(b), 0)), btn = (label, fn) => el('button', { textContent: label, onclick: async e => { const b = e.currentTarget; b.disabled = true; try { await fn(b); } catch (x) { console.error(x); say(`${label} did not work: ${x.message}`); } b.disabled = false; b.textContent = label; } });
    const kept = takes.includes(t), row = el('div', { className: 'take' }, el('div', { className: 'top' }, el('b', { textContent: t.title }), ...(kept ? [el('button', { className: 'pin', textContent: t.pinned ? 'Pinned' : 'Pin', title: 'Pinned pieces are never pushed out by new ones', ariaLabel: `Pin ${t.title}`, ariaPressed: !!t.pinned, onclick: e => { t.pinned = !t.pinned; e.currentTarget.textContent = t.pinned ? 'Pinned' : 'Pin'; e.currentTarget.ariaPressed = t.pinned; persist(); } }), el('button', { textContent: 'Delete', ariaLabel: `Delete ${t.title}`, onclick: () => remove(t, row) })] : [])), el('small', { textContent: `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}, ${t.bars.length} ${t.bars.length === 1 ? 'bar' : 'bars'}` }), el('div', {},
      btn('Play', async () => { if (playing) stop(); $('keepMenu').hidePopover(); await useEnsemble(t.ensemble); await start(t.bars, t.title, t.drums); }),
      btn('Audio', async b => { b.textContent = 'Recording…'; await save(wav(await renderTake(t.bars, t.ensemble, t.drums)), file(t) + '.wav'); }),
      btn('MIDI', () => save(midi(t.bars), file(t) + '.mid')), btn('Sheet music', () => printTake(t)), ...(t.recipe ? [btn('Link', () => shareLink(t))] : []))); return row;
  }));
}
$('keepMenu').addEventListener('beforetoggle', e => { if (e.newState === 'open') listTakes(); });
async function printTake(t) { const h = el('h1', { textContent: t.title }), out = $('print'); out.replaceChildren(h); for (let i = 0; i < t.bars.length; i += 3) { const d = el('div', { className: 'sys' }); out.append(d); engrave(d, t.bars.slice(i, i + 3), { beatsBefore: t.bars[i - 1]?.beats, width: 860, perLine: 3, slots: 3, ink: '#000' }); } $('keepMenu').hidePopover(); print(); }

// ---------- controls ----------
$('surprise').onclick = async () => { // a random mood, key and tempo; a piece you barely started is not worth a place under Keep
  if (!ready) return; if (playing) stop(false, !replay && page.length < 8);
  const mood = pickOne(Object.keys(MOODS).filter(m => m !== cond.mood)); cond = new Conductor({ mood }); chosenKey = Math.floor(Math.random() * 12); shared = null;
  cond.setBpm(Math.round(MOODS[mood].bpm * (.93 + Math.random() * .14))); $('title').value = invent(mood); await start();
};
$('play').onclick = () => toggle();
$('finish').onclick = () => { if (paused || replay) return stop(); steered(); cond.finish(); refresh(); say('Two last bars: the dominant, then home.'); };
$('evolve').onchange = e => { steered(); cond.evolve = e.target.checked; say(e.target.checked ? 'The quartet moves the piece along by itself.' : 'The quartet stays in this scene until you change it.'); };
$('drums').onchange = e => { steered(); cond.drums = e.target.checked; say(e.target.checked ? 'The beat joins from the theme onwards.' : 'Stripped down: strings only.'); };
$('key').onchange = e => { steered(); cond.setKey(chosenKey = +e.target.value); if (!playing) cond.applyMood(); refresh(); };
$('bpm').oninput = e => { steered(); cond.setBpm(+e.target.value); $('bpmOut').textContent = e.target.value; };
$('energy').oninput = e => { steered(); cond.setEnergy(e.target.value / 100); };
$('drumLevel').value = drumLevel * 100; $('drumLevel').oninput = e => { drumLevel = e.target.value / 100; engine?.setDrums(drumLevel); if (take) take.drums = drumLevel; };
$('length').onchange = e => { steered(); cond.song = e.target.value === 'song'; };
$('newTheme').onclick = newTheme;
async function useEnsemble(v) { if (v === ensemble) return; say('Seating the players…', 0); await loadBank(ctx, v); ensemble = engine.ensemble = v; $('ensemble').value = v; say(''); }
$('ensemble').onchange = e => useEnsemble(e.target.value).catch(x => { console.error(x); $('ensemble').value = ensemble; say('Those players could not be loaded.'); });
$('midiIn').onclick = async () => {
  if (!navigator.requestMIDIAccess) return say('This browser has no MIDI support. Chrome, Edge and Firefox do.');
  try { const a = await navigator.requestMIDIAccess(), hook = () => { for (const i of a.inputs.values()) i.onmidimessage = ({ data: [s, n, v] }) => { const c = s & 0xf0, w = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6][n % 12] + 7 * Math.floor((n - 60) / 12); if (c === 0x90 && v) down('n' + n, w, .35 + v / 127 * .6); else if (c === 0x80 || c === 0x90) up('n' + n); }; }; a.onstatechange = hook; hook(); say(a.inputs.size ? 'Connected. White keys play the notes of the current key.' : 'Ready. Plug in a keyboard.'); } catch { say('MIDI access was not allowed.'); }
};
// Space always plays or pauses, except on a control that was reached with the keyboard: there it presses that control.
let byKeyboard = false; addEventListener('pointerdown', () => byKeyboard = false, true); addEventListener('keydown', e => { if (e.key === 'Tab') byKeyboard = true; }, true);
const spaceIsOurs = e => e.code === 'Space' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.target.matches?.('input:not([type=checkbox],[type=range]), select') && !(byKeyboard && e.target.matches?.('button, input'));
addEventListener('keydown', e => { if (spaceIsOurs(e)) { e.preventDefault(); e.stopPropagation(); if (!e.repeat) toggle(); } }, true); addEventListener('keyup', e => { if (spaceIsOurs(e)) e.preventDefault(); }, true);
addEventListener('keydown', e => { if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.target.matches('input:not([type=checkbox],[type=range]), select')) return; const i = '12345678'.indexOf(e.key); if (i >= 0) down('q' + i, i); });
addEventListener('keyup', e => { const i = '12345678'.indexOf(e.key); if (i >= 0) up('q' + i); }); addEventListener('blur', () => [...held.keys()].forEach(up));
$('title').onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };
$('title').value = invent('courtship'); cond.applyMood(); refresh(); openLink(); addEventListener('hashchange', openLink); load();
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
globalThis.quartet = { get state() { return { playing, paused, cond, take, takes, page, ready, engine }; }, renderTake };
