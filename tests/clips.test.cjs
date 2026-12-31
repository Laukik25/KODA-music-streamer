const test = require('node:test');
const assert = require('node:assert/strict');
const { testClipIndex, testDurations, silentWav } = require('../.test-build/utils/testClip.js');

test('practice mode uses valid silent WAV files with exact durations', () => {
  assert.deepEqual(testDurations, [60, 30, 15]);
  testDurations.forEach((duration, index) => {
    assert.equal(testClipIndex('koda-test-' + index), index);
    const wav = Buffer.from(silentWav(duration));
    assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
    assert.equal(wav.readUInt32LE(4) + 8, wav.length);
    assert.equal(wav.toString('ascii', 8, 16), 'WAVEfmt ');
    assert.equal(wav.readUInt16LE(20), 1);
    assert.equal(wav.readUInt16LE(22), 1);
    assert.equal(wav.readUInt32LE(24), 8000);
    assert.equal(wav.readUInt16LE(34), 16);
    assert.equal(wav.toString('ascii', 36, 40), 'data');
    assert.equal(wav.readUInt32LE(40), wav.length - 44);
    assert.equal(wav.readUInt32LE(40) / wav.readUInt32LE(28), duration);
    assert.equal(wav.subarray(44).some(Boolean), false);
  });
});

test('invalid test IDs cannot select paths or collide with regular song IDs', () => {
  for (const id of ['42', 'koda-test--1', 'koda-test-3', 'koda-test-../']) {
    assert.equal(testClipIndex(id), -1);
  }
});
