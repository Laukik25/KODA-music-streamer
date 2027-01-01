import type { Song } from '../types';
import { fold, names, phonetic, sameName, transliterate, type SearchMode } from './search';

export type Artist = { id: string; name: string; image: string };
export type Album = { id: string; name: string; image: string; year: string; date: string };
export type Track = Song & { duration: number };
export type Results = { artists: Artist[]; songs: Track[] };
export type Profile = Results & { albums: Album[]; artist: Artist };
type Get = (url: string) => Promise<any>;

function endpoint(method: string, params: Record<string, string | number>) {
  return (
    'https://www.jiosaavn.com/api.php?__call=' +
    method +
    '&' +
    Object.entries(params)
      .map(([k, v]) => k + '=' + encodeURIComponent(v))
      .join('&') +
    '&_format=json&_marker=0&ctx=web6dot0&api_version=4'
  );
}
const get = async (request: Get, method: string, params: Record<string, string | number>) => {
  try {
    const body = await request(endpoint(method, params));
    return body?.data ?? body;
  } catch {
    return null;
  }
};
const array = (v: any): any[] => (Array.isArray(v) ? v : []);
const list = (v: any): any[] => array(v?.results ?? v?.data ?? v?.songs ?? v?.list ?? v?.albums ?? v);
const clean = (v: any): string =>
  typeof v === 'string' || typeof v === 'number'
    ? String(v)
        .replace(/&amp;/gi, '&')
        .replace(/&quot;/gi, '"')
        .replace(/&#0?39;|&apos;/gi, "'")
        .trim()
    : '';
const image = (v: any) => {
  const src = clean(Array.isArray(v) ? v.at(-1)?.url : v);
  return /^https:\/\//i.test(src) ? src.replace('150x150', '500x500') : '';
};
const credit = (v: any): string =>
  Array.isArray(v)
    ? v
        .map(a => clean(a?.name ?? a?.title ?? a))
        .filter(Boolean)
        .join(', ')
    : clean(v);
export function distinct<T extends { id: string }>(rows: T[]) {
  const seen = new Set<string>();
  return rows.filter(row => !!row.id && !seen.has(row.id) && !!seen.add(row.id));
}
export function tracks(raw: any, owner?: Artist): Track[] {
  return distinct(
    list(raw).flatMap((s: any) => {
      const id = clean(s?.id ?? s?.songid),
        title = clean(s?.song || s?.title || s?.name);
      if (!id || !title) return [];
      const info = s.more_info ?? {};
      const map = info.artistMap ?? s.artistMap ?? s.artists ?? {};
      const main =
        credit(map.primary_artists) ||
        credit(map.primary) ||
        credit(s.primary_artists) ||
        credit(info.primary_artists) ||
        credit(s.singers) ||
        credit(s.artist);
      const featured = credit(map.featured_artists ?? map.featured);
      const artist =
        [main, featured].filter(Boolean).join(', ') || owner?.name || clean(s.subtitle) || 'Unknown Artist';
      const duration = Number(s.duration || info.duration);
      const composer =
        credit(s.music) ||
        credit(info.music) ||
        credit(s.composers) ||
        credit(array(map.artists ?? map.all).filter(a => /composer|music/i.test(a?.role ?? '')));
      return [
        {
          id,
          title,
          artist,
          ...(owner ? { profileFor: owner.name } : {}),
          album: clean(s.album?.name ?? s.album ?? info.album),
          year: clean(s.year || info.year || s.release_date || info.release_date).slice(0, 4),
          composer,
          language: clean(s.language || info.language),
          artwork: image(s.image),
          explicit: /^(true|1)$/i.test(
            String(s.explicit_content ?? s.explicitContent ?? info.explicit_content ?? false)
          ),
          duration: Number.isFinite(duration) && duration > 0 ? duration : 0,
          url: '',
        },
      ];
    })
  );
}
function cards(raw: any): Artist[] {
  return list(raw).flatMap((r: any) => {
    const id = clean(r?.id ?? r?.artistId ?? r?.artistid),
      name = clean(r?.name || r?.title || r?.artistName);
    return id && name ? [{ id, name, image: image(r.image ?? r.artistImage) }] : [];
  });
}
function albums(raw: any): Album[] {
  return list(raw).flatMap(a => {
    const id = clean(a?.id ?? a?.albumid),
      name = clean(a?.title || a?.name || a?.album);
    const date = clean(a?.release_date || a?.releaseDate || a?.more_info?.release_date);
    return id && name
      ? [
          {
            id,
            name,
            image: image(a.image),
            date,
            year: clean(a.year || a.more_info?.year || date).slice(0, 4),
          },
        ]
      : [];
  });
}
export function mergeArtists(query: string, rows: Artist[]) {
  const term = fold(query),
    sound = phonetic(query);
  const seen = new Set<string>();
  return rows
    .filter(a => {
      const key = a.id || fold(a.name);
      const match =
        term.split(' ').every(t => fold(a.name).includes(t)) ||
        (sound.length >= 3 && phonetic(a.name).includes(sound));
      return !!key && match && !seen.has(key) && !!seen.add(key);
    })
    .sort((a, b) => Number(sameName(query, b.name)) - Number(sameName(query, a.name)));
}
export function artistsFromSongs(rows: Song[], known: Artist[] = []) {
  const seen = new Set(known.map(a => fold(a.name)));
  const all: Artist[] = [];
  for (const s of rows)
    for (const name of names(s.artist)) {
      const key = fold(name);
      if (!key || key === 'unknown artist' || seen.has(key)) continue;
      seen.add(key);
      all.push({ id: '', name, image: '' });
      if (all.length >= 60) return all;
    }
  return all;
}
export function artistSongs(rows: Song[], name: string) {
  return distinct(
    rows.filter(s => names(s.artist).some(a => sameName(a, name)) || sameName(s.artist, name))
  );
}
export function albumTracks(request: Get, id: string) {
  return get(request, 'content.getAlbumDetails', { albumid: id }).then(r =>
    tracks(r?.list ?? r?.songs ?? r)
  );
}
export function songSearch(request: Get, query: string, page = 1) {
  return get(request, 'search.getResults', { q: query, n: 50, p: page }).then(r => tracks(r));
}
export function moreSongs(request: Get, artist: Artist, page: number) {
  if (!artist.id) return songSearch(request, artist.name, page + 1);
  return get(request, 'artist.getArtistMoreSong', {
    artistId: artist.id,
    page,
    category: 'popular',
    sort: 'desc',
    n_song: 50,
  }).then(r => tracks(r?.topSongs ?? r?.songs ?? r, artist));
}
export async function artistProfile(request: Get, artist: Artist, includeSearch = true): Promise<Profile> {
  const params = {
    artistId: artist.id,
    n_song: 50,
    n_album: 50,
    page: 0,
    category: 'popular',
    sort: 'desc',
  };
  const [detail, other, direct] = await Promise.all([
    artist.id ? get(request, 'artist.getArtistPageDetails', params) : null,
    artist.id ? moreSongs(request, artist, 0) : [],
    includeSearch ? songSearch(request, artist.name) : [],
  ]);
  const primary = tracks(detail?.topSongs ?? detail?.songs, artist);
  const songs = distinct([...primary, ...other, ...(artistSongs(direct, artist.name) as Track[])]);
  const related = distinct([
    ...cards(detail?.similarArtists),
    ...cards(detail?.similar_artists),
    ...cards(detail?.relatedArtists),
  ]);
  const releases = distinct([
    ...albums(detail?.latestRelease),
    ...albums(detail?.latestReleases),
    ...albums(detail?.topAlbums),
    ...albums(detail?.albums),
  ]);
  return {
    artist: { ...artist, image: artist.image || image(detail?.image ?? detail?.artistImage) },
    songs,
    albums: releases,
    artists: related.filter(a => a.id !== artist.id),
  };
}
export async function latestAlbums(request: Get, artist: Artist) {
  if (!artist.id) return [];
  const response = await get(request, 'artist.getArtistMoreAlbum', {
    artistId: artist.id,
    page: 0,
    category: 'latest',
    sort: 'desc',
    n_album: 20,
  });
  const data = albums(response?.topAlbums ?? response?.albums ?? response);
  if (data.length) return data;
  const detail = await get(request, 'artist.getArtistPageDetails', {
    artistId: artist.id,
    n_album: 20,
    n_song: 1,
  });
  return albums(detail?.latestRelease ?? detail?.latestReleases ?? detail?.topAlbums);
}

export async function discover(request: Get, input: string, mode: SearchMode): Promise<Results> {
  const query = input.trim();
  if (!query || mode === 'Lyrics' || (mode === 'Year' && !/^\d{4}$/.test(query)))
    return { artists: [], songs: [] };
  const alt = transliterate(query).replace(/^ph/i, 'f');
  const variants = alt !== query ? [query, alt] : [query];
  if (mode === 'Songs' || mode === 'Year') {
    const found = await Promise.all(variants.map(q => songSearch(request, q)));
    if (mode === 'Year') {
      const results = found.flat().filter(s => s.year === query);
      if (results.length >= 10) return { artists: [], songs: distinct(results) };
      const albumsFound = await get(request, 'search.getAlbumResults', { q: query, n: 20, p: 1 });
      const dated = albums(albumsFound)
        .filter(a => a.year === query)
        .slice(0, 3);
      const extra = await Promise.all(
        dated.map(async a =>
          (await albumTracks(request, a.id)).map(s => ({ ...s, year: s.year || a.year }))
        )
      );
      return { artists: [], songs: distinct([...results, ...extra.flat().filter(s => s.year === query)]) };
    }
    return { artists: [], songs: distinct(found.flat()) };
  }
  const isArtist = mode === 'Artists' || mode === 'All';
  const [auto, directory, regular] = await Promise.all([
    get(request, 'autocomplete.get', { query }),
    isArtist
      ? Promise.all(variants.map(q => get(request, 'search.getArtistResults', { q, p: 1, n: 40 })))
      : [],
    mode !== 'Movies' ? Promise.all(variants.map(q => songSearch(request, q))) : [],
  ]);
  const top = list(auto?.topmatch)[0];
  const catalog = mergeArtists(query, [
    ...directory.flatMap(r => cards(r?.artists ?? r)),
    ...cards(auto?.artists),
    ...cards(top?.type === 'artist' ? [top] : []),
  ]);
  if (isArtist && !catalog.length && variants.length === 1 && query.includes(' ')) {
    const surname = query.split(/\s+/).at(-1)!;
    if (surname.length >= 3) {
      const backup = await get(request, 'search.getArtistResults', { q: surname, p: 1, n: 40 });
      catalog.push(...mergeArtists(query, cards(backup?.artists ?? backup)));
    }
  }
  const suggestions = tracks(auto?.songs);
  const core = distinct([...regular.flat(), ...suggestions]);
  const exact = catalog.find(a => variants.some(q => sameName(q, a.name)));
  const best = albums(auto?.albums).find(a => variants.some(q => sameName(a.name, q)));
  const playlist = list(auto?.playlists)[0];
  let extras: Track[] = [];
  if (mode === 'Movies' || (mode === 'All' && best && !exact && top?.type !== 'song')) {
    const found =
      mode === 'Movies' ? await get(request, 'search.getAlbumResults', { q: query, n: 15, p: 1 }) : null;
    const records = distinct([...(best ? [best] : []), ...albums(found)]).slice(0, 3);
    extras = (
      await Promise.all(
        records.map(async a =>
          (await albumTracks(request, a.id)).map(s => ({ ...s, album: s.album || a.name }))
        )
      )
    ).flat();
  } else if (mode === 'All' && playlist?.id && /\b(playlist|mix|mashup)\b/i.test(query)) {
    const body = await get(request, 'playlist.getDetails', { listid: playlist.id });
    extras = tracks(body?.list ?? body?.songs);
  }
  // Never select the first surname match as though it were an exact identity.
  const profile = exact ? await artistProfile(request, exact, false) : undefined;
  const all = distinct([...(profile?.songs ?? []), ...extras, ...core]);
  const artists = isArtist ? mergeArtists(query, [...catalog, ...artistsFromSongs(all, catalog)]) : [];
  const songs =
    mode === 'Movies'
      ? distinct(extras)
      : mode === 'Artists' && profile
        ? distinct([...profile.songs, ...all.filter(s => names(s.artist).some(a => sameName(a, query)))])
        : mode === 'Composers'
          ? all.filter(s => names(s.composer ?? '').some(n => fold(n).includes(fold(query))))
          : mode === 'Artists'
            ? all.filter(
                s =>
                  names(s.artist).some(a => fold(a).includes(fold(query)) || sameName(a, query)) ||
                  profile?.songs.some(t => t.id === s.id)
              )
            : all;
  return { artists, songs };
}
