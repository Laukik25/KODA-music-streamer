import type { Playlist, Song } from '../types';
import { fold, names } from './search';

type FileData = { name: string; body: string };
type Row = Record<string, unknown>;
function object(val: unknown): Row {
  return val && typeof val === 'object' && !Array.isArray(val) ? (val as Row) : {};
}
function field(val: unknown) {
  return typeof val === 'string' ? val.trim() : '';
}

export function spotifyImport(files: FileData[], batch = Date.now().toString(36)) {
  const lists: Playlist[] = [];
  let skipped = 0,
    total = 0;
  function append(label: string, items: unknown[], saved: boolean) {
    if (lists.length >= 2000) throw Error('Too many playlists');
    const id = 'sp-' + batch + '-' + lists.length;
    const songs: Song[] = [];
    for (const item of items) {
      const row = object(item);
      const track = saved ? row : object(row.track);
      const title = field(saved ? track.track : track.trackName);
      const artist = field(saved ? track.artist : track.artistName);
      if (!title || !artist || title.length > 1000 || artist.length > 1000) {
        skipped++;
        continue;
      }
      if (++total > 40000) throw Error('Too many tracks');
      // The occurrence, not the Spotify URI, identifies a queue row. Preserve intentional repeats.
      songs.push({ id: id + '-' + songs.length, source: 'spotify', title, artist, artwork: '', url: '' });
    }
    if (!saved || songs.length) lists.push({ id, name: label.slice(0, 500) || 'Untitled playlist', songs });
  }
  const part = (file: FileData) =>
    /^your/i.test(file.name) ? Infinity : Number(file.name.match(/\d+/)?.[0] ?? 0);
  for (const file of [...files].sort((a, b) => part(a) - part(b))) {
    const doc = JSON.parse(file.body.replace(/^\uFEFF/, ''));
    const playlists = Array.isArray(doc) ? doc : doc?.playlists;
    if (Array.isArray(playlists)) {
      for (const list of playlists) {
        if (!Array.isArray(list?.items)) throw Error('Invalid playlist');
        append(field(list.name), list.items, false);
      }
    } else if (Array.isArray(doc?.tracks)) append('Spotify · Liked Songs', doc.tracks, true);
    else throw Error('Unsupported export');
  }
  if (!lists.length) throw Error('No playlists or saved songs found');
  return { lists, skipped, total };
}

export function appendLists(current: Playlist[], additions: Playlist[]) {
  const labels = new Set(current.map(p => p.name.toLowerCase()));
  return current.concat(
    additions.map(p => {
      let name = p.name,
        n = 2;
      while (labels.has(name.toLowerCase())) name = p.name.slice(0, 480) + ' (' + n++ + ')';
      labels.add(name.toLowerCase());
      return name === p.name ? p : { ...p, name };
    })
  );
}

export function moveRow<T extends { id: string }>(rows: T[], id: string, toId: string) {
  const from = rows.findIndex(s => s.id === id),
    to = rows.findIndex(s => s.id === toId);
  if (from < 0 || to < 0 || from === to) return rows;
  const next = rows.slice();
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

// Keep versions distinct. Never guess based on a title alone or accept the first fuzzy result.
export function matchTrack(song: Song, rows: Song[]) {
  const title = fold(song.title),
    artist = fold(names(song.artist)[0] || '');
  if (!title || !artist || artist === 'unknown artist') return undefined;
  return rows.find(
    row => row.id && fold(row.title) === title && names(row.artist).some(a => fold(a) === artist)
  );
}
