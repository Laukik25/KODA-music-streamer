import { readLibrary } from '../services/LibraryStore';
import { cleanSong, dedupe } from './discovery';
import { preferences, type Prefs } from './preferences';
import type { Playlist, Song } from '../types';

export function sanitizeLibrary(list: Playlist[]): Playlist[] {
  return list.map(p => ({
    id: p.id,
    name: p.name,
    ...(p.pinned === true && { pinned: true }),
    songs: dedupe(p.songs).map(cleanSong),
  }));
}

export function backup(list: Playlist[], prefs: Prefs) {
  const { lock, privateMode, ...settings } = prefs;
  const body = JSON.stringify({ koda: 1, playlists: sanitizeLibrary(list), settings });
  if (encodeURIComponent(body).replace(/%../g, 'x').length > 8 * 1024 * 1024)
    throw Error('Backup too large');
  return body;
}

export function restore(body: string, current: Prefs) {
  const doc = JSON.parse(body);
  if (
    doc?.koda !== 1 ||
    !Array.isArray(doc.playlists) ||
    !doc.settings ||
    typeof doc.settings !== 'object'
  ) {
    throw Error('Unsupported backup');
  }
  const playlists = readLibrary(JSON.stringify(doc.playlists));
  for (const p of playlists) {
    if (
      p.id.length > 160 ||
      p.name.length > 500 ||
      !p.name.trim() ||
      p.songs.some(
        s =>
          !/^[\w.-]{1,128}$/.test(s.id) ||
          s.id.startsWith('koda-test-') ||
          s.title.length > 1000 ||
          s.artist.length > 1000 ||
          (s.artwork &&
            (typeof s.artwork !== 'string' || s.artwork.length > 4096 || !/^https:\/\//i.test(s.artwork)))
      )
    ) {
      throw Error('Invalid playlist entry');
    }
  }
  return {
    playlists: sanitizeLibrary(playlists),
    settings: { ...preferences(doc.settings), lock: current.lock, privateMode: current.privateMode },
  };
}

export type Snapshot = { song: Song; queue: Song[]; position: number };
export function snapshot(rows: Song[], id: string, seconds: number): Snapshot | null {
  const index = rows.findIndex(s => s.id === id);
  if (index < 0 || id.startsWith('koda-test-')) return null;
  const queue = dedupe(rows.slice(index)).slice(0, 250).map(cleanSong);
  const duration = queue[0].duration;
  const position =
    Number.isFinite(seconds) && seconds > 0 && (!duration || seconds < duration - 1) ? seconds : 0;
  return { song: queue[0], queue, position };
}
