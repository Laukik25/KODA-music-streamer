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
  | 'play'
>;

type Catalog = {
  getSongDetails(id: string): Promise<Song | null>;
  getRecommendations(id: string): Promise<Song[]>;
  search(query: string): Promise<Song[]>;
};

export function mediaItem(song: Song): MediaItem {
  return {
    mediaId: String(song.id),
    url: song.url,
    title: song.title,
    artist: song.artist,
    ...(song.artwork ? { artworkUrl: song.artwork } : {}),
    ...(song.language || song.explicit !== undefined
      ? {
          extras: {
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
    ahead?: () => number;
    allow?: (song: Song) => boolean;
    radio?: (songs: Song[]) => Song[];
    start?: (song: Song, position: number) => void;
  } = {}
) {
  let generation = 0;
  let pending: Song[] = [];
  let loading = false;
  let inFlight: Song[] = [];

  async function resolve(song: Song) {
    try {
      const details = await catalog.getSongDetails(String(song.id));
      if (!details?.url?.trim()) return null;
      const complete: Song = {
        ...details,
        id: String(song.id),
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
    let list = await recommendations(song.id);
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
    try {
      while (pending.length && token === generation) {
        const ahead = player.getQueue().length - (player.getActiveMediaItemIndex() ?? 0) - 1;
        const limit = options.ahead?.() ?? 25;
        if (ahead >= limit) return;
        const batch = pending.splice(0, Math.min(5, limit - ahead));
        inFlight = batch;
        const results = await Promise.all(batch.map(resolve));
        if (token !== generation) return;
        inFlight = [];
        const valid = uniqueSongs(
          results.filter((s): s is Song => s !== null && (options.allow?.(s) ?? true)),
          player.getQueue()
        );
        if (valid.length) player.addMediaItems(valid.map(mediaItem));
        // Bound failed requests on a long playlist when connectivity drops.
        if (batch.length === 5 && !results.some(Boolean)) return;
      }
    } catch {
      if (token === generation) onError('Could not load more tracks.');
    } finally {
      if (token === generation) loading = false;
    }
  }

  function cancel() {
    generation++;
    inFlight = [];
    pending = [];
    loading = false;
  }

  async function select(song: Song, list: Song[], fromSearch = false, position = 0, continueRadio = true) {
    if (!song?.id) return;
    cancel();
    const token = generation;
    const first = await resolve(song);
    if (token !== generation) return;
    if (!first) {
      onError('This track is unavailable. Check your connection or try another track.');
      return;
    }
    try {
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
      pending = uniqueSongs(candidates, [mediaItem(first)]);
      void refill();
    } catch {
      if (token === generation) onError('Could not start playback. Try again.');
    }
  }

  function reorder(id: string, action: 'top' | 'bottom' | 'move', targetId?: string) {
    const current = player.getActiveMediaItemIndex();
    if (current === null) return;
    const queue = player.getQueue();
    const from = queue.findIndex(track => track.mediaId === id);
    const to =
      action === 'top'
        ? current + 1
        : action === 'bottom'
          ? queue.length - 1
          : queue.findIndex(track => track.mediaId === targetId);
    if (from <= current || to <= current || from === to) return;
    player.moveMediaItem(from, to);
  }

  async function playNext(song: Song) {
    if (!song?.id) return;
    const token = generation;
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
      } else {
        onError('Could not add this track. Check your connection.');
      }
    } catch {
      onError('Could not update the queue.');
    }
  }

  return {
    select,
    playNext,
    reorder,
    refill,
    cancel,
    remaining: () => [...inFlight, ...pending],
    prune: () => {
      pending = pending.filter(s => options.allow?.(s) ?? true);
    },
  };
}
