# Rosin

[![An open manuscript page titled Rosin, with a line of string quartet score](public/og.png)](https://michaellocher.github.io/rosin/)

A browser launchpad for string quartet. Press Begin and the piece writes itself; tap pads to steer it.

Play it: https://michaellocher.github.io/rosin/

    npm start    # http://localhost:5173 (PORT=... to change)
    npm test     # checks the musical rules over many generated pieces

Static site: deploy the `public` folder to any HTTPS host. No build step, no dependencies to install.

- `public/js/conductor.js` the composer: harmony, voice leading, melody, form. Pure logic.
- `public/js/perform.js` how notes are played: timing, phrasing, slides, vibrato, breaths.
- `public/js/engine.js` sample playback, orchestra layer, recorded percussion and the synths of the Electric mood, `score.js` notation, `export.js` WAV and MIDI, `app.js` interface.
- `tools/analyse.mjs` measures the style of audio files (form, dynamics, timing, balance). Reference tracks go in `input/`, which is never published or committed.
- `tools/build-samples.mjs` and `build-percussion.mjs` rebuild the sample packs from the raw recordings; `build-lite.mjs` then cuts the smaller packs for phones and tablets. Raise `MEDIA` in `public/sw.js` when they change.

## Licence

The code is [MIT](LICENSE). Included work by others keeps its own licence. Recordings: VSCO 2 Community Edition and VCSL by Versilian Studios (CC0). Notation: VexFlow (MIT). Fonts: Bodoni Moda, Instrument Sans (OFL).
