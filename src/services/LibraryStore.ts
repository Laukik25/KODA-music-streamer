import type { Playlist, Song } from '../types';

const key = 'user_playlists';

interface Storage {
  getItem(key: string): Promise<string | null>;
  removeItem?(key: string): Promise<void>;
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

// Keep small libraries compatible. For larger ones, alternate chunk sets and publish
// the pointer last so an interrupted write cannot replace the last readable version.
const chunkSize = 400000;
const prefix = 'KODA_PARTS_1:';
const maxParts = 64;
function parts(raw: string | null) {
  if (!raw?.startsWith(prefix)) return null;
  const [bank, count] = raw.slice(prefix.length).split(':');
  const size = Number(count);
  if (!['a', 'b'].includes(bank) || !Number.isInteger(size) || size < 1 || size > maxParts)
    throw Error('Bad library pointer');
  return { bank, size };
}
export async function loadRaw(storage: Storage, name: string) {
  const value = await storage.getItem(name),
    meta = parts(value);
  if (!meta) return value;
  const pieces: string[] = [];
  for (let i = 0; i < meta.size; i++) {
    const text = await storage.getItem(name + ':' + meta.bank + ':' + i);
    if (!text) throw Error('Missing part');
    pieces.push(text);
  }
  return pieces.join('');
}
async function persist(storage: Storage, name: string, raw: string) {
  const previous = parts(await storage.getItem(name));
  if (raw.length <= chunkSize) await storage.setItem(name, raw);
  else {
    if (raw.length > chunkSize * (maxParts - 1)) throw Error('Library too large');
    const bank = previous?.bank === 'a' ? 'b' : 'a';
    let count = 0;
    for (let start = 0; start < raw.length; ) {
      let end = Math.min(raw.length, start + chunkSize);
      // A split surrogate pair is corrupted by the native storage bridge.
      if (/[\uD800-\uDBFF]/.test(raw[end - 1])) end--;
      await storage.setItem(name + ':' + bank + ':' + count++, raw.slice(start, end));
      start = end;
    }
    await storage.setItem(name, prefix + bank + ':' + count);
  }
  if (previous && storage.removeItem) {
    for (let i = 0; i < previous.size; i++)
      await storage.removeItem(name + ':' + previous.bank + ':' + i).catch(() => {});
  }
}

export function createLibraryStore(
  storage: Storage,
  onChange: (list: Playlist[]) => void,
  autoBackup = () => false
) {
  let list: Playlist[] | undefined;
  let pending = Promise.resolve();

  async function load() {
    list = readLibrary(await loadRaw(storage, key));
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
      if (autoBackup() && list.some(p => p.songs.length || p.id !== 'liked')) {
        await persist(storage, 'KODA_PREVIOUS_LIBRARY', JSON.stringify(list));
      }
      await persist(storage, key, raw);
      list = next;
      onChange(next);
    });
    pending = write.catch(() => {});
    return write;
  }
  return { load, update };
}
