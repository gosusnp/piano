// Smoke test: the demo MIDI must parse, and the score builder must turn it into measures with the expected content.
// Run: node tests/smoke.js
const assert = require('assert');
const { parse } = require('../assets/js/midi.js');
const { buildDemoMidi } = require('../assets/js/demo.js');
const N = require('../assets/js/notation.js');

const song = parse(buildDemoMidi());
assert.strictEqual(song.tracks.length, 2, 'two tracks');
assert.strictEqual(song.notes.length, 74, 'note count');
assert.strictEqual(song.measures.length, 12, 'twelve bars');
assert.ok(Math.abs(song.measures[8].time - 19.2) < 1e-6, 'bar 9 starts at 19.2s (tempo map)');
assert.strictEqual(song.keySigs[0].sf, 0, 'key signature C read from the file');

const score = N.buildScore(song, song.tracks.map((t) => !t.drums));
assert.strictEqual(score.key.name, 'C');
assert.strictEqual(score.measures.length, 12);
const bar1 = score.measures[0].staves.treble.voices[0].map((i) => i.kind + ':' + i.dur).join(' ');
assert.strictEqual(bar1, 'note:q note:q note:q note:q', 'bar 1 right hand is four quarter notes');
const bar4 = score.measures[3].staves.treble.voices[0].map((i) => i.dur + i.dots).join(' ');
assert.strictEqual(bar4, 'q1 80 h0', 'bar 4: dotted quarter, eighth, half (legato gaps snapped)');
console.log('smoke test ok');
