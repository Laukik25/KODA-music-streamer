const test = require('node:test');
const assert = require('node:assert/strict');
const { discover, moreSongs } = require('../.test-build/utils/catalog');
const { libraryGroups } = require('../.test-build/utils/libraryGroups');
const { searchRows } = require('../.test-build/utils/search');

function catalog(entries) {
  return async url => {
    const params = new URL(url).searchParams;
    const value = entries[params.get('__call')];
    return typeof value === 'function' ? value(params) : (value ?? null);
  };
}

test('Enigma artist card survives an unrelated top match and a title-only autocomplete hit', async () => {
  const directory = [];
  const tracks = await discover(
    catalog({
      'autocomplete.get': { topmatch: { data: [{ type: 'song', id: 'other', title: 'Enigma' }] } },
      'search.getArtistResults': {
        data: { results: { items: [{ artist_id: 'group', artist_name: 'Enigma' }] } },
      },
      'artist.getArtistPageDetails': { top_songs: { data: [{ id: '1', title: 'Fixture A' }] } },
      'artist.getArtistMoreSong': { songs: [{ id: '2', title: 'Fixture B' }] },
    }),
    'enigma',
    'Artists',
    matches => directory.push(...matches)
  );
  assert.equal(directory[0].id, 'group');
  assert.deepEqual(
    tracks.artists.map(a => a.name),
    ['Enigma']
  );
  assert.deepEqual(
    searchRows([], tracks.songs, 'Enigma', 'Artists').map(s => s.id),
    ['1', '2']
  );
});
test('a single-word artist with a missing directory result is recovered from album credits', async () => {
  const data = await discover(
    catalog({
      'autocomplete.get': {
        albums: {
          data: [
            {
              id: '9',
              title: 'Test album',
              more_info: { artist_map: { primary_artists: [{ id: 'e', name: 'Enigma' }] } },
            },
          ],
        },
      },
      'artist.getArtistPageDetails': { topAlbums: [{ id: '9', title: 'Test album' }] },
      'content.getAlbumDetails': {
        list: [
          { id: 20, title: 'Matching', artist: 'Enigma' },
          { id: 21, title: 'Other artist', artist: 'Other' },
        ],
      },
    }),
    'Enigma',
    'All'
  );
  assert.equal(data.artists[0].id, 'e');
  assert.deepEqual(
    data.songs.map(s => s.id),
    ['20']
  );
});
test('an empty namesake profile cannot suppress the other artist with the same name', async () => {
  const response = await discover(
    catalog({
      'search.getArtistResults': {
        results: [
          { id: 'empty', name: 'Enigma' },
          { id: 'full', name: 'Enigma' },
        ],
      },
      'artist.getArtistPageDetails': p =>
        p.get('artistId') === 'full' ? { songs: [{ id: 'song', title: 'Fixture' }] } : {},
    }),
    'Enigma',
    'Artists'
  );
  assert.equal(response.artists.length, 2);
  assert.equal(response.songs.length, 1);
});
test('old directory fallback preserves actual metadata instead of inventing an artist', async () => {
  const request = catalog({
    'search.getArtistResults': p =>
      p.has('api_version') ? null : { results: [{ id: 112, name: 'Enigma' }] },
  });
  assert.equal((await discover(request, 'Enigma', 'Artists')).artists[0].id, '112');
  assert.deepEqual((await discover(request, 'Missing name', 'Artists')).artists, []);
});
test('artist cards are available before a slow profile resolves', async () => {
  const slow = Promise.withResolvers();
  const early = Promise.withResolvers();
  const rows = discover(
    catalog({
      'search.getArtistResults': { results: [{ id: 'a', name: 'Enigma' }] },
      'artist.getArtistPageDetails': () => slow.promise,
    }),
    'Enigma',
    'Artists',
    early.resolve
  );
  assert.equal((await early.promise)[0].id, 'a');
  slow.resolve(null);
  assert.equal((await rows).artists.length, 1);
});
test('artist pagination without an ID never returns unrelated title hits', async () => {
  const request = catalog({
    'search.getResults': {
      results: [
        { id: 'wrong', title: 'Enigma', artist: 'Other' },
        { id: 'right', title: 'Fixture', artist: 'Enigma' },
      ],
    },
  });
  const rows = await moreSongs(request, { name: 'Enigma', id: '' }, 2);
  assert.deepEqual(
    rows.map(s => s.id),
    ['right']
  );
});
test('library grouping separates imported and pinned playlists without mutating saved order', () => {
  const lists = ['liked', 'local-a', 'sp-1', 'local-b', 'sp-2', 'web-1'].map(id => ({
    id,
    pinned: id === 'sp-1',
    songs: [],
  }));
  const before = JSON.stringify(lists);
  const groups = libraryGroups(lists, [], false);
  assert.deepEqual(
    groups.filter(row => row.kind === 'section').map(s => [s.name, s.count]),
    [
      ['Pinned', 1],
      ['My playlists', 2],
      ['Imported', 2],
    ]
  );
  assert.deepEqual(
    groups.filter(row => row.playlist).map(row => row.playlist.id),
    ['sp-1', 'local-a', 'local-b', 'sp-2', 'web-1']
  );
  assert.equal(JSON.stringify(lists), before);
});
test('library search shows matches in collapsed groups and empty categories stay hidden', () => {
  const lists = [{ id: 'sp-1', name: 'Mix', songs: [] }];
  assert.equal(libraryGroups(lists, ['Imported'], false).length, 1);
  assert.equal(libraryGroups(lists, ['Imported'], true).length, 2);
  assert.deepEqual(libraryGroups([], [], false), []);
});
