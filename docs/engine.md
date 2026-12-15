# How the instrument works

A scene is both the composition and its animation. There is no backing track.

## The clock is musical

The board is 1,000 × 680 logical units. Display size never changes a score. Each
source releases a marble every 2, 4, 8, or 16 beats, beginning at a sixteenth-note
offset. The integrator advances 120 times per beat, regardless of display refresh
rate or tempo. Tempo stretches the time between hits, not their pitch.

A marble has no influence on the other marbles. That lets each source simulate a
single flight, with up to eight beats of history. For each step:

1. Integrate gravity and limit the distance moved to less than the radius.
2. Project the center onto each finite string, including the end caps.
3. Resolve penetration and reflect the normal component of incoming velocity.
   String order breaks ties at intersections. Weak contacts and fast retriggers
   are suppressed so a marble resting against a string doesn't buzz.
4. Keep the position and any audible impacts, with contact point, note, and strength.

The renderer replays these positions with linear interpolation. The event list
repeats all releases over 16 beats and wraps impacts at the end. Thus a marble
released in bar four may still be moving in bar one. The display and the sound
share a single periodic timeline; there is no missing first note on replay.

## Sound, not samples

Each impact excites a bank of damped modes. For angular frequency w and decay
constant t, the complex oscillator advances by multiplying its state by
`exp((-1/t + i*w) / sampleRate)`. Its imaginary part supplies the waveform.
The three materials change the modes and their relative lifetimes. Stereo position
comes from the point of contact, not the position of the source.

The renderer sums into a four-bar circular buffer at 32 kHz, including the ends of
notes across the seam. Two short cross-channel reflections, a dotted echo and a
soft limiter complete the signal. WAV export writes the resulting stereo signal as
16-bit signed PCM. The playback volume control does not alter the exported samples.

A type-0 Standard MIDI File carries tempo, time signature, program, pitches,
velocities and four bars of timing at 480 ticks per beat. MIDI doesn't contain
the synthesis or echoes. Coincident unisons share a note, and a retrigger ends a
previous note of the same pitch before starting the next one. A player can supply
its own instrument.

## File format

A score code is a base64url-encoded JSON array without padding:

```text
[1, name, bpm, gravity, scaleIndex, voiceIndex, strings, sources]
string = [x1, y1, x2, y2, scaleDegree]
source = [x, y, periodInBeats, offsetInSixteenths]
```

Use the `encode` and `decode` functions from `score.js` rather than relying on
UI state. Unknown versions, invalid coordinates, oversized payloads and unexpected
values are rejected. Version 1 permits 24 strings, eight sources and a plain ASCII
title of up to 30 characters. A score is **not secret**: anyone with its code can
read the title and geometry. No login or remote file access is needed.

## Reproducing the score in Node.js

```js
const fs = require('node:fs');
const model = require('./score.js');
const audio = require('./audio.js');

const drawing = model.preset(0);
drawing.bpm = 96;
const compiled = model.compile(drawing);
console.table(compiled.events.slice(0, 8));
fs.writeFileSync('afterglow.wav', audio.wav(audio.render(compiled)));
fs.writeFileSync('afterglow.mid', audio.midi(compiled));
```

Run `node --test` from the repository root with Node.js 20 or later. Tests use no
third-party packages. They independently parse the generated binary files, check
the bar boundary, and compare each strike with a visible marble.
