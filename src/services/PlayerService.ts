import { matchTrack, moveRow } from '../utils/spotify';
import { names } from '../utils/search';
import type TrackPlayer from '@rntp/player';
import type { MediaItem } from '@rntp/player';
import type { Song } from '../types';

type NativeQueue = Pick<
  typeof TrackPlayer,
  | 'getQueue'
  | 'getActiveMediaItemIndex'
  | 'setMediaItems'
  | 'addMediaItems'
  | 'insertMediaItem'
  | 'moveMediaItem'
  | 'removeMediaItems'
  | 'removeMediaItem'
  | 'play'
>;

type Catalog = {
  getSongDetails(id: string): Promise<Song | null>;
  getRecommendations(id: string): Promise<Song[]>;
  searchTracks?(query: string): Promise<Song[]>;
  search(query: string): Promise<Song[]>;
};

export function mediaItem(song: Song): MediaItem {
  return {
    mediaId: String(song.id),
    url: song.url,
    title: song.title,
    artist: song.artist,
    ...(song.artwork ? { artworkUrl: song.artwork } : {}),
    ...(song.source || song.catalogId || song.language || song.explicit !== undefined
      ? {
          extras: {
            ...(song.source && { source: song.source }),
            ...(song.catalogId && { catalogId: song.catalogId }),
            ...(song.language && { language: song.language }),
            ...(typeof song.explicit === 'boolean' && { explicit: song.explicit }),
          },
        }
      : {}),
    ...(song.duration && Number.isFinite(song.duration) && song.duration > 0
      ? { duration: song.duration }
      : {}),
  };
}

export function songFromItem(item: MediaItem): Song {
  const uri = (value?: MediaItem['url']) => {
    const raw = typeof value === 'object' ? value.uri : value;
    return typeof raw === 'string' ? raw : '';
  };
  return {
    id: item.mediaId ?? uri(item.url),
    url: uri(item.url),
    title: item.title || 'Unknown',
    artist: item.artist || 'Unknown Artist',
    artwork: uri(item.artworkUrl),
    duration: item.duration,
    ...(item.extras?.source === 'spotify' && { source: 'spotify' as const }),
    ...(typeof item.extras?.catalogId === 'string' && { catalogId: item.extras.catalogId }),
    ...(typeof item.extras?.language === 'string' && { language: item.extras.language }),
    ...(typeof item.extras?.explicit === 'boolean' && { explicit: item.extras.explicit }),
  };
}

export function uniqueSongs(list: Song[], existing: MediaItem[]): Song[] {
  const seen = new Set(existing.map(item => item.mediaId));
  return list.filter(song => {
    const id = String(song?.id ?? '').trim();
    if (!id || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

// Native queue order is authoritative. Never publish placeholders as playable rows.
export function createQueue(
  player: NativeQueue,
  catalog: Catalog,
  onError: (message: string) => void,
  options: {
    changed?: (waiting: Song[], skipped: number) => void;
    ahead?: () => number;
    allow?: (song: Song) => boolean;
    radio?: (songs: Song[]) => Song[];
    start?: (song: Song, position: number) => void;
  } = {}
) {
  let generation = 0;
  let pending: Song[] = [];
  let loading = false;
  let skipped = 0;
  let edits = Promise.resolve();
  const notify = () => options.changed?.(pending, skipped);
  // Native rows crossing back into pending keep their prepared data only for this session.
  const prepared = new WeakMap<Song, Song>();
  const matches = new Map<string, Promise<string | undefined>>();

  async function lookup(song: Song) {
    if (song.catalogId) return song.catalogId;
    if (song.source !== 'spotify') return song.id;
    const key = JSON.stringify([song.title, song.artist]);
    const cached = matches.get(key);
    if (cached) return cached;
    const find = async () => {
      const query = song.title + ' ' + names(song.artist)[0];
      const rows = catalog.searchTracks ? await catalog.searchTracks(query) : await catalog.search(query);
      return matchTrack(song, rows)?.id;
    };
    if (matches.size >= 200) matches.delete(matches.keys().next().value!);
    const match = find().catch(() => undefined);
    matches.set(key, match);
    const id = await match;
    if (!id) matches.delete(key);
    return id;
  }

  async function resolve(song: Song) {
    try {
      const cached = prepared.get(song);
      if (cached && (!options.allow || options.allow(cached))) return cached;
      const id = song.source || song.catalogId ? await lookup(song) : song.id;
      if (!id) return null;
      const details = await catalog.getSongDetails(String(id));
      if (!details?.url?.trim()) return null;
      const complete: Song = {
        ...details,
        id: String(song.id),
        ...(song.source && { source: song.source }),
        ...(song.source || song.catalogId ? { catalogId: id } : {}),
        language: details.language || song.language,
        explicit: !!(song.explicit || details.explicit),
      };
      if (!options.allow || options.allow(complete)) return complete;
    } catch {
      // Individual unavailable tracks must not reject an entire batch.
    }
    return null;
  }

  async function radio(song: Song, token: number) {
    if (song.url.startsWith('file://')) return [];
    const recommendations = (id: string) => catalog.getRecommendations(id).catch(() => []);
    let list = await recommendations(song.catalogId ?? song.id);
    if (list.length || token !== generation) return list;
    const query = [song.title, song.artist === 'Unknown Artist' ? '' : song.artist].join(' ').trim();
    const results = await catalog.search(query).catch(() => []);
    for (const match of results.slice(0, 3)) {
      if (token !== generation) return [];
      list = await recommendations(match.id);
      if (list.length) return list;
    }
    return results;
  }

  // Refill as playback advances without resolving an entire large library up front.
  async function refill() {
    if (loading || !pending.length) return;
    const token = generation;
    loading = true;
    let misses = 0;
    try {
      while (pending.length && token === generation) {
        const ahead = player.getQueue().length - (player.getActiveMediaItemIndex() ?? 0) - 1;
        const limit = options.ahead?.() ?? 25;
        if (ahead >= limit) return;
        const batch = pending.slice(0, Math.min(5, limit - ahead));
        const results = await Promise.all(batch.map(resolve));
        if (token !== generation) return;

        const valid = uniqueSongs(
          results.filter((s): s is Song => s !== null && (options.allow?.(s) ?? true)),
          player.getQueue()
        );
        if (valid.length) player.addMediaItems(valid.map(mediaItem));
        // Commit the buffer only after native insertion succeeds. Play Next may already
        // have removed one of these rows while the catalog was resolving.
        if (batch.every((row, i) => pending[i] === row)) pending = pending.slice(batch.length);
        else {
          const complete = new Set(batch.map(s => s.id));
          pending = pending.filter(s => !complete.has(s.id));
        }
        skipped += results.filter(s => !s).length;
        notify();
        // Bound failed requests on a long playlist when connectivity drops.
        misses = results.some(Boolean) ? 0 : misses + batch.length;
        if (misses >= 5) return;
      }
    } catch {
      if (token === generation) onError('Could not load more tracks.');
    } finally {
      if (token === generation) loading = false;
    }
  }

  function cancel() {
    generation++;
    pending = [];
    loading = false;
    edits = Promise.resolve();
    skipped = 0;
    notify();
  }

  async function select(song: Song, list: Song[], fromSearch = false, position = 0, continueRadio = true) {
    if (!song?.id) return;
    const token = ++generation;
    loading = true;
    edits = Promise.resolve();
    const first = await resolve(song);
    if (token !== generation) return;
    loading = false;
    if (!first) {
      onError(
        song.source === 'spotify'
          ? 'No playable match. Check your connection or choose a match in Library → Edit.'
          : 'This track is unavailable. Check your connection or try another track.'
      );
      void refill();
      return;
    }
    try {
      skipped = 0;
      pending = [];
      notify();
      player.setMediaItems([mediaItem(first)]);
      options.start?.(first, position);
      player.play();
      const index = list.findIndex(item => String(item.id) === String(song.id));
      const rest = !fromSearch && index >= 0 ? list.slice(index + 1) : [];
      const candidates =
        rest.length || !continueRadio
          ? rest
          : await radio(first, token).then(rows => options.radio?.(rows) ?? rows);
      if (token !== generation) return;
      pending = uniqueSongs(candidates, player.getQueue());
      notify();
      void refill();
    } catch {
      if (token === generation) onError('Could not start playback. Try again.');
    }
  }

  function replacePending(songs: Song[]) {
    generation++;
    edits = Promise.resolve();
    loading = false;
    pending = songs;
    notify();
    void refill();
  }

  function upcoming() {
    const current = player.getActiveMediaItemIndex();
    if (current === null) return [];
    return [
      ...player
        .getQueue()
        .slice(current + 1)
        .map(songFromItem),
      ...pending,
    ];
  }

  function reorder(id: string, action: 'top' | 'bottom' | 'move', targetId?: string) {
    const current = player.getActiveMediaItemIndex();
    if (current === null) return;
    const rows = upcoming();
    const target = action === 'top' ? rows[0]?.id : action === 'bottom' ? rows.at(-1)?.id : targetId;
    if (!target) return;
    const from = rows.findIndex(s => s.id === id),
      to = rows.findIndex(s => s.id === target);
    if (from < 0 || to < 0 || from === to) return;
    const loaded = rows.length - pending.length;
    if (Math.max(from, to) < loaded) {
      player.moveMediaItem(current + 1 + from, current + 1 + to);
      return;
    }
    const changed = moveRow(rows, id, target);
    if (from < loaded && to >= loaded) {
      player.removeMediaItem(current + 1 + from);
      prepared.set(rows[from], rows[from]);
      replacePending(changed.slice(loaded - 1));
      return;
    }
    for (let i = to; i < loaded; i++) prepared.set(rows[i], rows[i]);
    // Crossing the prepared window invalidates only the affected suffix.
    const keep = Math.min(loaded, from, to);
    if (keep < loaded) player.removeMediaItems(current + 1 + keep, current + 1 + loaded);
    replacePending(changed.slice(keep));
  }

  function remove(id?: string) {
    const current = player.getActiveMediaItemIndex();
    if (current === null) return;
    const queue = player.getQueue();
    if (!id) {
      cancel();
      if (queue.length > current + 1) player.removeMediaItems(current + 1, queue.length);
      return;
    }
    const index = queue.findIndex(s => s.mediaId === id);
    if (index > current) player.removeMediaItem(index);
    else if (pending.some(s => s.id === id)) return replacePending(pending.filter(s => s.id !== id));
    else return;
    void refill();
  }

  async function insertNext(song: Song, token: number) {
    if (!song?.id || token !== generation) return;
    try {
      const id = String(song.id);
      const existing = player.getQueue().some(item => item.mediaId === id);
      const resolved = existing ? null : await resolve(song);
      if (token !== generation) return;
      const current = player.getActiveMediaItemIndex();
      const queue = player.getQueue();
      const index = queue.findIndex(item => item.mediaId === id);
      if (index >= 0 && current !== null) {
        // Removing an earlier item moves the playing index back by one.
        if (index !== current && index !== current + 1) {
          player.moveMediaItem(index, index < current ? current : current + 1);
        }
      } else if (resolved) {
        if (current === null) player.setMediaItems([mediaItem(resolved)]);
        else player.insertMediaItem(current + 1, mediaItem(resolved));
        pending = pending.filter(s => s.id !== id);
        notify();
      } else {
        onError('Could not add this track. Check your connection.');
      }
    } catch {
      onError('Could not update the queue.');
    }
  }

  return {
    select,
    playNext: (song: Song) => {
      const token = generation;
      edits = edits.then(() => insertNext(song, token));
      return edits;
    },
    upcoming,
    remove,
    reorder,
    refill,
    cancel,
    remaining: (limit?: number) => pending.slice(0, limit),
    prune: () => {
      const filtered = pending.filter(s => options.allow?.(s) ?? true);
      if (filtered.length !== pending.length) replacePending(filtered);
    },
  };
}
