const test = require('node:test');
const assert = require('node:assert/strict');
const {
  discover,
  artistProfile,
  moreSongs,
  albumTracks,
  latestAlbums,
  tracks,
} = require('../.test-build/utils/catalog');
const { preferences } = require('../.test-build/utils/preferences');
const { releaseDelta } = require('../.test-build/utils/releases');
const { searchRows, voiceIntent, sameName, transliterate } = require('../.test-build/utils/search');
const falguni = { id: 'f', name: 'Falguni Pathak', image: '' };
const shruti = { id: 's', name: 'Shruti Pathak', image: '' };
const mock =
  (responses, log = []) =>
  async url => {
    const p = new URL(url).searchParams;
    log.push(p);
    const res = responses[p.get('__call')];
    return typeof res === 'function' ? res(p) : res;
  };
const song = (id, artist = falguni.name) => ({
  title: 'Fixture ' + id,
  id: String(id),
  primary_artists: artist,
});
const directory = {
  'autocomplete.get': {
    topmatch: { data: [{ type: 'artist', ...shruti }] },
    artists: { data: [shruti] },
    songs: { data: [song('s1', shruti.name)] },
  },
  'search.getArtistResults': { results: [shruti, falguni, shruti, { name: 'Unrelated', id: 'x' }] },
  'search.getResults': { results: [song(3), song(4)] },
  'artist.getArtistPageDetails': {
    topSongs: { songs: [song(1)] },
    topAlbums: { albums: [{ id: 'album', title: 'First' }] },
    similarArtists: [shruti],
  },
  'artist.getArtistMoreSong': { songs: [song(1), song(2)] },
};
for (const mode of ['All', 'Artists'])
  test(mode + ' keeps both surname matches despite a single autocomplete suggestion', async () => {
    const calls = [];
    const result = await discover(mock(directory, calls), 'Pathak', mode);
    assert.deepEqual(
      result.artists.map(a => a.name),
      [shruti.name, falguni.name]
    );
    assert.equal(
      calls.some(p => p.get('artistId')),
      false
    );
    assert.ok(result.songs.some(t => t.id === '3'));
  });
test('full name expands one top song using artist pages and direct results without duplicates', async () => {
  const calls = [];
  const r = await discover(mock(directory, calls), 'Falguni Pathak', 'Artists');
  assert.deepEqual(
    r.songs.map(s => s.id),
    ['1', '2', '3', '4']
  );
  assert.deepEqual(
    searchRows([], r.songs, falguni.name, 'Artists').map(s => s.id),
    ['1', '2', '3', '4']
  );
  assert.equal(r.artists[0].id, 'f');
  assert.equal(
    calls.filter(p => p.has('artistId')).every(p => p.get('artistId') === 'f'),
    true
  );
});
test('another surname works without a dedicated directory using featured artist credits', async () => {
  const r = await discover(
    mock({
      'search.getResults': {
        results: [
          {
            title: 'Demo',
            id: 'demo',
            more_info: {
              artistMap: {
                primary_artists: [{ name: 'A Kumar' }],
                featured_artists: [{ name: 'B Kumar' }],
              },
            },
          },
        ],
      },
    }),
    'Kumar',
    'Artists'
  );
  assert.deepEqual(
    r.artists.map(a => a.name),
    ['A Kumar', 'B Kumar']
  );
});
test('artist page remains usable when a secondary request fails', async () => {
  const r = await artistProfile(
    mock({
      ...directory,
      'artist.getArtistMoreSong': () => {
        throw Error('unreachable');
      },
    }),
    falguni
  );
  assert.deepEqual(
    r.songs.map(s => s.id),
    ['1', '3', '4']
  );
  assert.equal(r.albums[0].name, 'First');
  assert.equal(r.artists[0].name, shruti.name);
});
test('paged artist requests, album rows and latest releases read nested metadata', async () => {
  const calls = [];
  const request = mock(
    {
      'artist.getArtistMoreSong': { data: { songs: [song(11)] } },
      'content.getAlbumDetails': { list: [song(12)] },
      'artist.getArtistMoreAlbum': {
        albums: [{ id: 9, title: 'Release', more_info: { release_date: '2025-01-02' } }],
      },
    },
    calls
  );
  assert.equal((await moreSongs(request, falguni, 3))[0].id, '11');
  assert.equal(calls[0].get('page'), '3');
  assert.equal((await albumTracks(request, 'album'))[0].id, '12');
  assert.equal((await latestAlbums(request, falguni))[0].year, '2025');
});
test('movie and composer discovery read movie and music credits', async () => {
  const request = mock({
    'search.getAlbumResults': { results: [{ id: 1, title: 'Movie' }] },
    'content.getAlbumDetails': { list: [song('a')] },
    'search.getResults': {
      results: [{ ...song('b'), more_info: { music: 'Example Composer' } }, song('z')],
    },
  });
  assert.equal((await discover(request, 'Movie', 'Movies')).songs[0].album, 'Movie');
  assert.deepEqual(
    (await discover(request, 'Example', 'Composers')).songs.map(t => t.id),
    ['b']
  );
});
test('year filter uses release years and suppresses partial input and lyric queries', async () => {
  const calls = [];
  const request = mock(
    {
      'search.getResults': {
        results: [
          { ...song('a'), year: 1998 },
          { ...song('b'), year: 1999 },
        ],
      },
    },
    calls
  );
  await discover(request, '199', 'Year');
  await discover(request, 'fragment', 'Lyrics');
  assert.equal(calls.length, 0);
  assert.deepEqual(
    (await discover(request, '1998', 'Year')).songs.map(s => s.id),
    ['a']
  );
});
test('Devanagari queries also search transliterated names and English voice commands retain artist plus mood', async () => {
  const calls = [];
  const result = await discover(mock(directory, calls), 'फाल्गुनी पाठक', 'Artists');
  assert.equal(result.artists[0].id, 'f');
  assert.ok(calls.some(p => p.get('q') === 'falguni pathak'));
  assert.ok(sameName('फाल्गुनी पाठक', 'Falguni Pathak'));
  assert.equal(transliterate('मराठी'), 'marathi');
  assert.deepEqual(voiceIntent('Play romantic songs by Arijit Singh'), {
    query: 'Arijit Singh romantic',
    artist: 'Arijit Singh',
    searchOnly: false,
  });
  assert.equal(voiceIntent('Search for Pathak').searchOnly, true);
});
test('followed artists survive preferences, malformed or duplicate items do not', () => {
  const p = preferences({
    followed: [falguni, shruti, null, { id: 'bad/id', name: 'x' }, falguni],
    releaseAlerts: true,
  });
  assert.deepEqual(p.followed, [falguni, shruti]);
  assert.ok(p.releaseAlerts);
  assert.equal(preferences({}).releaseAlerts, false);
});
test('release check establishes a silent baseline, ignores old entries and only sends a new release once', () => {
  const now = Date.parse('2026-01-01T12:00:00Z');
  const old = { id: '1', date: '2025-12-10', year: '2025' };
  const latest = { id: '2', date: '2026-01-02', year: '2026' };
  const start = releaseDelta(undefined, [old], now);
  assert.deepEqual(start.fresh, []);
  const update = releaseDelta(start.next, [latest, old, { ...old, id: '3' }], now + 86400000);
  assert.deepEqual(update.fresh, [latest]);
  assert.deepEqual(releaseDelta(update.next, [latest, old], now + 172800000).fresh, []);
});
test('malformed rows, duplicate IDs and missing metadata do not cause phantom songs', () => {
  assert.deepEqual(
    tracks([null, {}, song(1), song(1)]).map(s => s.id),
    ['1']
  );
});
