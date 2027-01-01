import type { Playlist, Song } from '../types';

const key = 'user_playlists';

interface Storage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

function validSong(value: unknown): value is Song {
  if (!value || typeof value !== 'object') return false;
  const song = value as Partial<Song>;
  return (
    typeof song.id === 'string' &&
    !!song.id.trim() &&
    typeof song.title === 'string' &&
    typeof song.artist === 'string'
  );
}

export function readLibrary(raw: string | null): Playlist[] {
  const data = raw === null ? [] : JSON.parse(raw);
  const ids = new Set<string>();
  if (
    !Array.isArray(data) ||
    !data.every(item => {
      if (
        !item ||
        typeof item.id !== 'string' ||
        !item.id ||
        ids.has(item.id) ||
        typeof item.name !== 'string' ||
        !Array.isArray(item.songs) ||
        !item.songs.every(validSong)
      )
        return false;
      ids.add(item.id);
      return true;
    })
  )
    throw new Error('Invalid saved playlists');
  if (!ids.has('liked')) data.unshift({ id: 'liked', name: 'Liked Songs', songs: [] });
  return data;
}

export function toggleSong(list: Playlist[], playlistId: string, song: Song) {
  return list.map(playlist => {
    if (playlist.id !== playlistId) return playlist;
    const songs = playlist.songs.some(s => s.id === song.id)
      ? playlist.songs.filter(s => s.id !== song.id)
      : [{ ...song, url: '' }, ...playlist.songs];
    return { ...playlist, songs };
  });
}

export function createLibraryStore(
  storage: Storage,
  onChange: (list: Playlist[]) => void,
  autoBackup = () => false
) {
  let list: Playlist[] | undefined;
  let pending = Promise.resolve();

  async function load() {
    list = readLibrary(await storage.getItem(key));
    onChange(list);
  }

  // Serialize read-modify-write operations. A slow import or double tap must
  // never replace changes made since the screen that started it was rendered.
  function update(change: (previous: Playlist[]) => Playlist[]) {
    const write = pending.then(async () => {
      if (!list) throw new Error('Library not loaded');
      const next = change(list);
      const raw = JSON.stringify(next);
      readLibrary(raw);
      // The legacy Android store must be able to read the complete row back.
      if (encodeURIComponent(raw).replace(/%../g, 'x').length > 1900000)
        throw Error('Playlists exceed local storage limit');
      if (autoBackup() && list.some(p => p.songs.length || p.id !== 'liked')) {
        await storage.setItem('KODA_PREVIOUS_LIBRARY', JSON.stringify(list));
      }
      await storage.setItem(key, raw);
      list = next;
      onChange(next);
    });
    pending = write.catch(() => {});
    return write;
  }
  return { load, update };
}
