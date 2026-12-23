// How the written notes are played. Turns a bar into gestures: timing, weight, slides, vibrato, breaths.
// The score stays exact; only the performance bends.
const LEAN = [.004, .0015, .0025, -.003]; // seconds: the cello leads a touch, the tune floats on top
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

export const newPlayers = () => [0, 1, 2, 3, 4].map(() => ({ drift: 0, mood: 0, last: null }));
/** Returns per player [{...note, at, len, v, glide, tied}] with at/len in seconds from the bar line. */
export function perform(bar, spb, players, rand = Math.random) {
  const wob = () => rand() * 2 - 1, tight = bar.beat?.length && bar.energy > .7 ? .55 : 1; // a driving beat pulls everyone together
  return bar.notes.map((written, p) => {
    const me = players[p], ns = [...written].sort((a, b) => a.t - b.t); if (!ns.length || p > 3) { me.last = null; return ns.map(n => ({ ...n, at: n.t * spb, len: n.d * spb, glide: 0, tied: false })); }
    const sings = ['sing', 'echo'].includes(bar.roles?.[p]), mean = ns.reduce((s, n) => s + n.p, 0) / ns.length, breath = sings && (bar.pos % 4 === 3) && !bar.rise;
    let chordAt = null, shared = null;
    return ns.map((n, i) => {
      const together = n.t === chordAt; chordAt = n.t; // double stops move as one
      if (!together) { // each player wanders slowly instead of jittering at random
        me.drift = clamp(me.drift * .82 + wob() * .0022, -.006, .006); me.mood = clamp(me.mood * .75 + wob() * .06, -.14, .14);
        const beatPart = n.t % 1, fast = n.d <= .5, prev = me.last, leap = prev && n.a === 'legato' ? n.p - prev.p : 0;
        let push = me.drift + LEAN[p], v = n.v * (1 + me.mood);
        if (fast) { push += beatPart === 0 ? 0 : beatPart === .25 ? .004 : beatPart === .5 ? .004 : -.002; v *= beatPart === 0 ? 1.06 : beatPart === .5 ? .95 : .88; } // lean on the beat, let the rest run
        if (sings) { v *= 1 + clamp((n.p - mean) * .014, -.1, .12) + (n.d >= 1.5 ? .05 : 0); if (leap >= 4) push += .009; } // sing upwards; take time for a big leap
        const slide = sings && Math.abs(leap) >= 2 && Math.abs(leap) <= 9 && n.d >= 1 && rand() < .55 ? clamp(leap * .3, -1.5, 1.5) : 0;
        const vib = sings && ['arco', 'legato'].includes(n.a) && n.d * spb > .5 ? { depth: 7 + 9 * n.v + rand() * 3, rate: 5.1 + n.v * .5 + wob() * .25 } : null; // long sung notes warm up with vibrato
        shared = { push: push * tight, k: v / n.v, slide, vib };
      }
      const next = ns.slice(i + 1).find(m => m.t > n.t), end = i === ns.length - 1 || !next, tied = n.a === 'legato' && !(end && breath);
      const at = Math.max(n.t ? 0 : -.02, n.t * spb + shared.push), len = Math.max(.06, n.d * spb * (n.a === 'legato' || n.d > .5 ? 1 : .94) - (end && breath ? Math.min(.16, n.d * spb * .2) : 0));
      if (end || !together) me.last = n; return { ...n, at, len, v: clamp(n.v * shared.k, .06, 1), glide: shared.slide, vib: shared.vib, tied };
    });
  });
}
