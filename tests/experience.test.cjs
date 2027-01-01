const test = require('node:test');
const assert = require('node:assert/strict');
const { preferences, defaults, policy } = require('../.test-build/utils/preferences');
const {
  artists,
  daily,
  eligible,
  shuffle,
  record,
  mood,
  allowed,
} = require('../.test-build/utils/discovery');
const { backup, restore, snapshot } = require('../.test-build/utils/backup');
const { createLibraryStore } = require('../.test-build/services/LibraryStore');
const { parseTimedLines, activeAt, wordTiming } = require('../.test-build/utils/words');
const { zone, doubleTap, volumeAt } = require('../.test-build/utils/taps');
const { createQueue } = require('../.test-build/services/PlayerService');
const song = (id, artist = 'Demo') => ({
  id: String(id),
  title: 'Track ' + id,
  artist,
  url: 'https://example.invalid/temporary',
  artwork: '',
  duration: 80,
});
const rows = n => Array.from({ length: n }, (_, i) => song(i, 'Demo ' + (i % 4)));
const library = [{ id: 'liked', name: 'Liked Songs', songs: rows(3) }];
const now = new Date(2026, 8, 19, 17).getTime();

test('settings ignore unknown, malformed and unsafe imported fields', () => {
  const p = preferences({
    mode: 'custom',
    speed: 50,
    accent: 'url',
    cacheMB: -1,
    discovery: NaN,
    fade: 49,
    lowMemory: 'false',
    blocked: [1, 'a', 'a'],
    languages: ['Marathi', 'bad'],
    gestures: { pair: 'Other', down: 'Queue' },
    profiles: { Speaker: { bands: [1, 2] } },
  });
  assert.deepEqual(
    [p.mode, p.speed, p.accent, p.cacheMB, p.discovery, p.fade, p.lowMemory],
    ['Normal', 2, defaults.accent, 10, 40, 8, false]
  );
  assert.deepEqual(p.blocked, ['a']);
  assert.deepEqual(p.languages, ['Marathi']);
  assert.equal(p.gestures.pair, 'Play / pause');
  assert.equal(p.gestures.down, 'Queue');
  assert.deepEqual(p.profiles.Speaker.bands, defaults.profiles.Speaker.bands);
});
test('independent output profiles preserve adjustments through reload', () => {
  const p = preferences({ profiles: { Bluetooth: { bands: Array(10).fill(-12), bass: 14, level: true } } });
  assert.equal(p.profiles.Bluetooth.bands[0], -9);
  assert.equal(p.profiles.Bluetooth.bass, 6);
  assert.equal(p.profiles.Speaker.bass, 0);
  assert.deepEqual(preferences(JSON.parse(JSON.stringify(p))), p);
});
for (const [value, expected] of [
  [-1, false],
  [0, true],
  [15, true],
  [16, false],
  [100, false],
]) {
  test('battery threshold ' + value, () => assert.equal(policy(defaults, value, false).saving, expected));
}
test('data and memory modes shrink the queue, limit overlap and cap adaptive audio', () => {
  const p = { ...defaults, fade: 5, mode: 'Party' };
  assert.equal(policy(p, 90, false).fade, 5);
  assert.equal(policy({ ...p, mode: 'Sleep' }, 90, false).fade, 0);
  assert.equal(policy({ ...p, lowMemory: true }, 90, false).ahead, 4);
  assert.equal(policy({ ...p, preload: false }, 90, false).ahead, 1);
  assert.equal(policy(p, 90, true).bitrate, 128);
  assert.equal(policy({ ...p, dataSaver: true }, 90, false).bitrate, 96);
  assert.equal(policy({ ...p, quality: 96 }, 90, true).bitrate, 96);
  assert.equal(policy({ ...p, reduce: true }, 90, false).motion, false);
});
test('visibility filters use complete artist names, including collaborators', () => {
  assert.deepEqual(artists(song('1', 'A, B feat. C')), ['a', 'b', 'c']);
  const p = preferences({ artists: ['b'], blocked: ['42'] });
  assert.equal(allowed(song(1, 'A, B'), p), false);
  assert.equal(allowed(song(1, 'Bob'), p), true);
  assert.equal(allowed(song(42), p), false);
  assert.equal(allowed({ ...song(2), explicit: true }, { ...p, mode: 'Family' }), false);
});
test('24 hour boundary, duplicate removal and optional language selection', () => {
  const heard = [
    { song: song(0), at: now - 86400000 },
    { song: song(1), at: now - 86399999 },
  ];
  const choices = [
    ...rows(3),
    song(0),
    { ...song(4), language: 'Hindi' },
    { ...song(5), language: 'Marathi' },
  ];
  assert.deepEqual(
    eligible(choices, { ...defaults, languages: ['Marathi'] }, heard, now).map(s => s.id),
    ['0', '2', '5']
  );
  assert.equal(eligible(choices, { ...defaults, avoid: false }, heard, now).length, 5);
});
test('daily discovery is stable across the day and changes the next day', () => {
  const pool = rows(50),
    outside = rows(100).slice(50);
  const a = daily(pool, outside, defaults, [], now);
  assert.equal(a.length, 30);
  assert.equal(new Set(a.map(s => s.id)).size, 30);
  assert.equal(a.filter(s => Number(s.id) >= 50).length, 12);
  assert.deepEqual(a, daily(pool, outside, defaults, [], now + 12000));
  assert.notDeepEqual(a, daily(pool, outside, defaults, [], now + 86400000));
});
test('0 and 100 percent discovery with an empty library or missing suggestions', () => {
  for (const amount of [0, 100]) {
    const list = daily(rows(31), rows(62).slice(31), { ...defaults, discovery: amount }, [], now);
    assert.ok(list.every(s => Number(s.id) >= 31 === (amount === 100)));
  }
  assert.equal(daily(rows(2), [], defaults, [], now).length, 2);
  assert.equal(daily([], rows(4), defaults, [], now).length, 4);
  assert.deepEqual(daily([], [], defaults, [], now), []);
});
test('smart shuffle separates adjacent artists when possible', () => {
  const input = ['A', 'A', 'B', 'B'].map((a, i) => song(i, a));
  assert.deepEqual(
    shuffle(input, true, () => 0.99).map(x => x.artist),
    ['A', 'B', 'A', 'B']
  );
  assert.equal(
    shuffle(
      Array.from({ length: 3000 }, (_, i) => song(i)),
      true
    ).length,
    3000
  );
});
test('recent tracks have a hard size bound and no playback URLs', () => {
  const heard = rows(301).reduce((a, r) => record(a, r, now), []);
  assert.equal(heard.length, 300);
  assert.equal(record(heard, song(300), now).length, 300);
  assert.ok(heard.every(h => h.song.url === ''));
  assert.equal(mood([], new Date(2026, 1, 1, 1)), 'chill');
});
test('metadata backup deduplicates and preserves device-specific privacy and lock', () => {
  const raw = backup([{ ...library[0], songs: [...rows(3), song(2)] }], { ...defaults, skin: 'Retro' });
  assert.ok(!raw.includes('temporary'));
  const parsed = restore(raw, { ...defaults, lock: true, privateMode: true });
  assert.equal(parsed.playlists[0].songs.length, 3);
  assert.equal(parsed.settings.skin, 'Retro');
  assert.equal(parsed.settings.lock, true);
  assert.equal(parsed.settings.privateMode, true);
});
test('bad restores reject foreign formats, duplicate IDs, invalid songs and unsafe artwork', () => {
  for (const data of [
    null,
    {},
    [],
    { koda: 2, settings: {}, playlists: library },
    { koda: 1, settings: {}, playlists: [...library, ...library] },
    ...[{}, song('../abc'), { ...song(1), artwork: 'file:///private' }, { ...song(1), artwork: 45 }].map(
      s => ({ koda: 1, settings: {}, playlists: [{ ...library[0], songs: [s] }] })
    ),
  ]) {
    assert.throws(() => restore(JSON.stringify(data), defaults));
  }
});
test('automatic backup precedes a library edit and failed backup preserves original', async () => {
  const data = new Map([['user_playlists', JSON.stringify(library)]]);
  let fail = true;
  const store = createLibraryStore(
    {
      getItem: async k => data.get(k),
      setItem: async (k, v) => {
        if (fail && k === 'KODA_PREVIOUS_LIBRARY') throw Error('space');
        data.set(k, v);
      },
    },
    () => {},
    () => true
  );
  await store.load();
  const remove = () => [{ ...library[0], songs: [] }];
  await assert.rejects(store.update(remove));
  assert.deepEqual(JSON.parse(data.get('user_playlists')), library);
  fail = false;
  await store.update(remove);
  assert.deepEqual(JSON.parse(data.get('KODA_PREVIOUS_LIBRARY')), library);
  assert.deepEqual(JSON.parse(data.get('user_playlists')), remove());
});
test('resume stores current and future IDs only, resets at end and rejects absent items', () => {
  assert.equal(snapshot([], '0', 1), null);
  assert.equal(snapshot([song('koda-test-1')], 'koda-test-1', 1), null);
  assert.equal(snapshot(rows(3), '1', 79.8).position, 0);
  const saved = snapshot(rows(600), '3', 14);
  assert.equal(saved.queue.length, 250);
  assert.equal(saved.position, 14);
  assert.equal(saved.queue[0].id, '3');
  assert.ok(!JSON.stringify(saved).includes('temporary'));
});
test('extended timed text accepts multiple time tags, offsets, Unicode and slashes', () => {
  const lines = parseTimedLines(
    '[offset:+100]\n[00:01.2][00:04]A / B | C\n[00:00.025]मराठी\n[00:00.025]second\n[00:61]bad'
  );
  assert.deepEqual(
    lines.map(x => x.text),
    ['मराठी', 'A / B | C', 'A / B | C']
  );
  assert.equal(lines[0].time, 0.125);
  assert.equal(activeAt(lines, 0.124), -1);
  assert.equal(activeAt(lines, 1.3), 1);
  assert.equal(activeAt(lines, 50), 2);
});
test('word tags override estimates, invalid order falls back without exposing markup', () => {
  const line = wordTiming({ time: 1, text: '<00:01.00>Test <00:02.500>two' }, 3);
  assert.equal(line.estimated, false);
  assert.equal(activeAt(line.words, 2.49), 0);
  assert.equal(activeAt(line.words, 2.5), 1);
  assert.equal(line.words.map(x => x.text).join(''), 'Test two');
  const bad = wordTiming({ time: 1, text: '<00:02.00>Demo <00:01.0>text' }, 3);
  assert.equal(bad.estimated, true);
  assert.equal(bad.text, 'Demo text');
});
test('estimated timestamps stay in order and within short lines', () => {
  const line = wordTiming({ time: 1, text: 'One two three four' }, 1.4);
  assert.equal(line.estimated, true);
  assert.equal(line.words.length, 4);
  assert.ok(line.words.every((w, i) => w.time < 1.4 && (!i || w.time > line.words[i - 1].time)));
  assert.deepEqual(wordTiming({ time: 0, text: '' }).words, []);
});
test('tap zones, maximum interval, drift and volume boundaries', () => {
  assert.deepEqual(
    [20, 100, 200, 201].map(x => zone(x, 300)),
    ['tapLeft', 'tapMiddle', 'tapMiddle', 'tapRight']
  );
  const t = { x: 100, y: 40, time: 0 };
  assert.ok(doubleTap(t, { ...t, time: 320 }));
  assert.ok(!doubleTap(t, { ...t, time: 321 }));
  assert.ok(!doubleTap(t, { ...t, x: 150, time: 220 }));
  assert.equal(volumeAt(0.5, 300, 200), 0);
  assert.equal(volumeAt(0.5, -300, 200), 1);
});
test('queue restoration respects resource limits, playback position, blocks and no radio', async () => {
  const native = [],
    events = [];
  const q = createQueue(
    {
      getQueue: () => native,
      getActiveMediaItemIndex: () => 0,
      setMediaItems: xs => native.push(...xs),
      addMediaItems: xs => native.push(...xs),
      play: () => events.push('play'),
    },
    {
      getSongDetails: async id => song(id),
      getRecommendations: async () => {
        events.push('radio');
        return [];
      },
      search: async () => [],
    },
    msg => events.push(msg),
    { ahead: () => 1, allow: s => s.id !== '1', start: (_, position) => events.push(position) }
  );
  await q.select(song(0), rows(8), false, 23, false);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(events, [23, 'play']);
  assert.deepEqual(
    native.map(x => x.mediaId),
    ['0', '2']
  );
  assert.equal(q.remaining().length, 5);
});
