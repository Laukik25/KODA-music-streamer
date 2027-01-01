const test = require('node:test');
const assert = require('node:assert/strict');
const {
  fold,
  suggest,
  vocabulary,
  closeWord,
  searchRows,
  artistSuggestions,
} = require('../.test-build/utils/search');
const { spotifyImport, moveRow, matchTrack, appendLists } = require('../.test-build/utils/spotify');
const { createLibraryStore, loadRaw } = require('../.test-build/services/LibraryStore');
const { backup, restore } = require('../.test-build/utils/backup');
const { preferences } = require('../.test-build/utils/preferences');

const row = (id, title, artist) => ({ id, title, artist, url: '', artwork: '' });
const song = row('one', 'Constellations', 'Alice, Zoë');
const second = row('two', 'Alice', 'Other');
const item = (trackName, artistName = 'Alice') => ({
  track: { trackName, artistName, trackUri: 'spotify:track:1' },
});
const file = (name, value) => ({ name, body: JSON.stringify(value) });
const playlist = (name, items) => ({ name, items });
const exported = file('Playlist1.json', {
  playlists: [
    playlist('Sky', [item('One'), { episode: {} }, item('Two'), item('One'), { track: null }]),
    playlist('Empty', []),
  ],
});

test('cold-start corrections, word completion and learned artist names preserve the input', () => {
  const words = vocabulary([song], 'All');
  assert.equal(suggest('starbiy', words), 'Starboy');
  assert.equal(suggest('starboy', words), '');
  assert.equal(suggest('The Weeknd staroby', words), 'The Weeknd Starboy');
  assert.equal(suggest('arij', words), 'Arijit');
  assert.equal(suggest('constel', words), 'Constellations');
  assert.equal(suggest('Alixe', words), 'Alice');
  assert.equal(suggest('Alice', words), '');
  assert.equal(suggest('Ed', words), '');
  assert.equal(suggest('Starboy', vocabulary([], 'Artists')), '');
  assert.equal(suggest('Starbiy', vocabulary([row('x', 'Starbiy', 'Me')], 'All')), '');
});
test('one typo covers additions, swaps, deletions and substitutions without matching two edits', () => {
  for (const word of ['starboyy', 'strboy', 'staroby', 'starbiy', 'tarboy', 'xstarboy'])
    assert.ok(closeWord('starboy', word));
  for (const word of ['sxyzboy', 'starboy', 'boy', 'starb']) assert.ok(!closeWord('starboy', word));
});
test('artist search uses credited artists, filters song-only matches and deduplicates results', () => {
  assert.deepEqual(searchRows([song, second], [song], 'Alice', 'Artists'), [song]);
  assert.deepEqual(searchRows([song, second], [song], 'Alice', 'Songs'), [second]);
  assert.deepEqual(searchRows([song, second], [], 'Alice', 'All'), [second, song]);
  assert.deepEqual(searchRows([song], [], 'alice const', 'All'), [song]);
  assert.deepEqual(artistSuggestions([song, song], 'zoe'), ['Zoë']);
  assert.equal(fold('ZÖE!'), 'zoe');
  const indian = row('3', 'एक', 'अरिजीत सिंह');
  assert.deepEqual(searchRows([indian], [], 'सिंह', 'Artists'), [indian]);
  assert.deepEqual(searchRows([indian], [], '   ', 'All'), []);
});
test('Spotify export maintains playlist order, repeated occurrences, empty lists and explicit omissions', () => {
  const { lists, total, skipped } = spotifyImport([exported], 'batch');
  assert.deepEqual(
    lists.map(l => l.name),
    ['Sky', 'Empty']
  );
  assert.deepEqual(
    lists[0].songs.map(s => s.title),
    ['One', 'Two', 'One']
  );
  assert.equal(new Set(lists[0].songs.map(s => s.id)).size, 3);
  assert.equal(skipped, 2);
  assert.equal(total, 3);
  assert.ok(lists[0].songs.every(s => s.source === 'spotify' && !s.url));
  assert.ok(!JSON.stringify(lists).includes('spotify:track:'));
});
test('split ZIP files sort numerically and Liked Songs are kept apart from KODA likes', () => {
  const data = spotifyImport(
    [
      file('YourLibrary.json', {
        tracks: [{ track: 'Saved', artist: 'Zoë', uri: 'test' }],
        episodes: [{}],
      }),
      file('Playlist10.json', { playlists: [playlist('Sky', [item('Late')])] }),
      exported,
      file('Playlist2.json', { playlists: [playlist('Sky', [item('Third')])] }),
    ],
    'batch'
  );
  const combined = appendLists([{ name: 'Sky', id: 'a', songs: [] }], data.lists);
  assert.deepEqual(
    combined.map(l => l.name),
    ['Sky', 'Sky (2)', 'Empty', 'Sky (3)', 'Sky (4)', 'Spotify · Liked Songs']
  );
  assert.deepEqual(
    combined.flatMap(l => l.songs.map(s => s.title)),
    ['One', 'Two', 'One', 'Third', 'Late', 'Saved']
  );
});
test('import rejects unknown or malformed files without silently accepting a partial batch', () => {
  for (const bad of [
    { body: '{' },
    file('Other.json', { password: 'unknown' }),
    file('Playlist.json', { playlists: [null] }),
  ])
    assert.throws(() => spotifyImport([exported, bad]));
  const withBom = { ...exported, body: '\ufeff' + exported.body };
  assert.equal(spotifyImport([withBom]).total, 3);
});
test('catalog match rejects wrong artist and alternate versions', () => {
  const a = row('a', 'One', 'Alice');
  const b = row('b', 'One (Live)', 'Alice');
  const c = row('c', 'One', 'Bob');
  assert.equal(matchTrack(a, [b, c]), undefined);
  assert.equal(matchTrack(a, [b, c, row('d', 'ONE', 'Alice, Bob')]).id, 'd');
  assert.equal(matchTrack(a, []), undefined);
});
test('reordering and backup round-trips preserve occurrences, pin and manual match metadata', () => {
  const { lists } = spotifyImport([exported], 'test');
  const original = lists[0].songs;
  lists[0].songs = moveRow(original, original[2].id, original[1].id);
  assert.deepEqual(
    lists[0].songs.map(r => r.title),
    ['One', 'One', 'Two']
  );
  assert.equal(original[1].title, 'Two');
  assert.equal(moveRow(original, 'disappeared', original[1].id), original);
  lists[0].pinned = true;
  lists[0].songs[1].catalogId = 'new_song';
  const p = preferences({});
  const loaded = restore(backup(lists, p), p).playlists[1];
  assert.equal(loaded.pinned, true);
  assert.deepEqual(
    loaded.songs.map(s => s.id),
    lists[0].songs.map(s => s.id)
  );
  assert.equal(loaded.songs[1].catalogId, 'new_song');
  assert.equal(loaded.songs[0].source, 'spotify');
});
test('12,000 entries load after restart, interrupted multipart writes keep the old library and previous backup', async () => {
  const data = new Map();
  let fail = false,
    latest;
  const storage = {
    getItem: async key => data.get(key) ?? null,
    setItem: async (key, val) => {
      assert.ok(Buffer.byteLength(val) < 1900000);
      assert.ok(val.isWellFormed());
      if (fail && key === 'user_playlists:b:1') throw Error('disk full');
      data.set(key, val);
    },
    removeItem: async key => data.delete(key),
  };
  const open = () =>
    createLibraryStore(
      storage,
      rows => {
        latest = rows;
      },
      () => true
    );
  const store = open();
  await store.load();
  const big = spotifyImport([
    file('Playlist.json', { playlists: [playlist('Big', Array(12000).fill(item('🎵'.repeat(28))))] }),
  ]);
  await store.update(prev => appendLists(prev, big.lists));
  const old = latest;
  assert.ok(Buffer.byteLength(JSON.stringify(old)) > 1900000);
  fail = true;
  await assert.rejects(store.update(prev => prev.map(l => ({ ...l, pinned: true }))));
  await open().load();
  assert.deepEqual(latest, old);
  fail = false;
  await store.update(prev => prev.map(l => ({ ...l, pinned: true })));
  assert.deepEqual(JSON.parse(await loadRaw(storage, 'KODA_PREVIOUS_LIBRARY')), old);
  await open().load();
  assert.equal(latest[1].pinned, true);
  data.delete('user_playlists:b:0');
  await assert.rejects(open().load(), /Missing part/);
});
function catalog() {
  const ts = require('typescript');
  const fs = require('node:fs');
  const vm = require('node:vm');
  const src = fs.readFileSync(require.resolve('../src/services/MusicService.ts'), 'utf8');
  const js = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  vm.runInNewContext(js, {
    exports,
    require: key => key==='../utils/catalog'?require('../.test-build/utils/catalog'):(key === '../utils/search' ? require('../.test-build/utils/search') : {}),
  });
  return exports.MusicService;
}
test('artist search requests artist metadata even when the top match is an album', async () => {
  const service = catalog();
  const calls = [];
  service.fetchJSON = async url => {
    calls.push(url);
    if (url.includes('autocomplete.get'))
      return { topmatch: { data: [{ type: 'album' }] }, artists: { data: [{ id: 'a', title: 'Alice' }] } };
    if (url.includes('artist.getArtistPageDetails'))
      return {
        topSongs: {
          songs: [
            null,
            { id: 't', title: 'Sky', more_info: { artistMap: { primary_artists: [{ name: 'Alice' }] } } },
          ],
        },
      };
  };
  const rows = await service.search('Alice', 'Artists');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].artist, 'Alice');
  assert.equal(rows[0].title, 'Sky');
  assert.ok(calls.some(x=>x.includes('search.getArtistResults')));
  assert.ok(calls.some(x=>x.includes('artist.getArtistMoreSong')));
  assert.ok(calls.some(x=>x.includes('search.getResults')));
});
test('song search ignores unrelated album suggestions and encodes the query', async () => {
  const service = catalog();
  let query;
  service.fetchJSON = async url => {
    query = url;
    return { results: [{ id: 'track', title: 'A & B', primary_artists: 'Example' }] };
  };
  const rows = await service.search('A & B', 'Songs');
  assert.equal(rows[0].id, 'track');
  assert.match(query, /search.getResults.*A%20%26%20B/);
});
test('Spotify links and lookalike domains cannot initiate a web playlist request', async () => {
  const service = catalog();
  let calls = 0;
  service.fetchJSON = async () => {
    calls++;
    return {};
  };
  await service.importWebPlaylist('https://open.spotify.com/playlist/abc');
  await service.importWebPlaylist('https://fakejiosaavn.com/playlist/list/123');
  assert.equal(calls, 0);
});
