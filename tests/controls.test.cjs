const test = require('node:test');
const assert = require('node:assert/strict');
const { singleSwipe, artworkGesture } = require('../.test-build/utils/playerGesture.js');
const { formatTime, seekPosition } = require('../.test-build/utils/timeFormat.js');

const touch = (identifier, pageX, pageY) => ({ identifier, pageX, pageY });
const pair = (dy1, dy2, dx = 0) => [touch(0, 100 + dx, 200 + dy1), touch(1, 140 + dx, 210 + dy2)];

for (const [label, dx, dy, expected] of [
  ['left', -72, 0, 'next'], ['right', 72, 20, 'prev'],
  ['up', 0, -100, 'queue'], ['down', 5, 100, 'close'],
  ['tap', 0, 0, null], ['diagonal', 100, 100, null],
  ['short flick', 71, 0, null], ['small drag', 0, -99, null],
]) {
  test('single finger ' + label, () => assert.equal(singleSwipe(dx, dy), expected));
}

for (const [label, a, b, dx, expected] of [
  ['up', -65, -60, 0, 'toggle'], ['down', 60, 160, 3, 'toggle'],
  ['second finger barely moves', 100, 59, 0, null],
  ['pinch', -80, 80, 0, null], ['sideways', 80, 80, 160, null],
  ['diagonal', 90, 90, 60, null], ['tap', 0, 0, 0, null],
]) {
  test('two fingers ' + label, () => {
    const gesture = artworkGesture();
    gesture.sample([touch(0, 100, 200)]);
    gesture.sample(pair(0, 0));
    gesture.sample(pair(a, b, dx).reverse());
    gesture.lift();
    gesture.sample([touch(0, 500, 500)]);
    // The last finger's movement must never select a different action.
    assert.equal(gesture.finish(300, 100), expected);
  });
}

test('a third finger cancels even a previously valid swipe', () => {
  const gesture = artworkGesture();
  gesture.sample(pair(0, 0));
  gesture.sample(pair(80, 80));
  gesture.sample([...pair(90, 90), touch(2, 125, 350)]);
  gesture.lift();
  assert.equal(gesture.finish(0, 200), null);
});

test('a replacement finger cannot finish a two-finger gesture', () => {
  const gesture = artworkGesture();
  gesture.sample(pair(0, 0));
  gesture.sample(pair(-100, -100));
  gesture.lift();
  gesture.sample(pair(-110, -110));
  assert.equal(gesture.finish(0, -130), null);
});

test('time and slider handle corrupt or unknown durations', () => {
  for (const value of [undefined, NaN, -10, Infinity, 0]) {
    assert.equal(formatTime(value), '0:00');
    assert.equal(seekPosition(15, value), 0);
    assert.equal(seekPosition(value, 15), 0);
  }
  assert.equal(formatTime(65.9), '1:05');
  assert.equal(formatTime(3601), '60:01');
  assert.equal(seekPosition(12.5, 30), 12.5);
  assert.equal(seekPosition(31, 30), 30);
});
