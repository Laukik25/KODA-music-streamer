const test = require('node:test');
const assert = require('node:assert/strict');
const { createLibraryStore, readLibrary, toggleSong } = require('../.test-build/services/LibraryStore.js');
const configure = require('../app.config.js');
const { expo } = require('../app.json');

const track = { id: '42', title: 'Song', artist: 'Artist', url: 'temporary', artwork: '' };
const other = { id: 'other', name: 'My list', songs: [track] };
const toggle = list => toggleSong(list, 'liked', track);

test('fresh installs get Liked Songs, existing lists survive and the built-in list is unique', () => {
  const fresh = readLibrary(null);
  assert.deepEqual(fresh, [{ id: 'liked', name: 'Liked Songs', songs: [] }]);
  assert.deepEqual(readLibrary(JSON.stringify([other])), [...fresh, other]);
  assert.deepEqual(readLibrary(JSON.stringify([other, ...fresh])), [other, ...fresh]);
});

test('malformed saved data is never overwritten', async () => {
  for (const raw of ['{', 'null', '{}', '[null]', '[{"id":"a"}]', JSON.stringify([other, other]),
    JSON.stringify([{ ...other, songs: [null] }])]) {
    let writes = 0;
    const store = createLibraryStore({
      getItem: async () => raw,
      setItem: async () => { writes++; },
    }, () => assert.fail('corrupt data reached the UI'));
    await assert.rejects(store.load());
    await assert.rejects(store.update(toggle));
    assert.equal(writes, 0);
  }
});

test('two quick taps and a late import are serialized against the latest saved state', async () => {
  const writes = [];
  let active = 0;
  let latest;
  const store = createLibraryStore({
    getItem: async key => { assert.equal(key, 'user_playlists'); return null; },
    setItem: async (key, value) => {
      assert.equal(key, 'user_playlists');
      assert.equal(++active, 1);
      await new Promise(resolve => setImmediate(resolve));
      writes.push(JSON.parse(value));
      active--;
    },
  }, value => { latest = value; });
  await store.load();
  await Promise.all([store.update(toggle), store.update(list => [other, ...list]), store.update(toggle)]);
  assert.equal(writes.length, 3);
  assert.equal(writes[0][0].songs[0].url, '');
  assert.equal(writes[1][1].songs.length, 1);
  assert.equal(latest[1].songs.length, 0);
  assert.deepEqual(latest[0], other);
});

test('a failed write leaves UI unchanged and the next save can succeed', async () => {
  let latest;
  let fail = true;
  const store = createLibraryStore({
    getItem: async () => null,
    setItem: async () => { if (fail) throw new Error('disk full'); },
  }, value => { latest = value; });
  await store.load();
  await assert.rejects(store.update(toggle));
  assert.equal(latest[0].songs.length, 0);
  fail = false;
  await store.update(toggle);
  assert.equal(latest[0].songs.length, 1);
});

test('production and development have distinct, predictable Android IDs', () => {
  const previous = process.env.KODA_VARIANT;
  try {
    delete process.env.KODA_VARIANT;
    assert.equal(configure({ config: expo }).android.package, 'com.yourname.kodaplayer');
    process.env.KODA_VARIANT = 'development';
    assert.equal(configure({ config: expo }).android.package, 'com.yourname.kodaplayer.dev');
    assert.equal(expo.android.package, 'com.yourname.kodaplayer');
  } finally {
    if (previous === undefined) delete process.env.KODA_VARIANT;
    else process.env.KODA_VARIANT = previous;
  }
});
