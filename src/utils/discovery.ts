import type { Song } from '../types';
import type { Prefs } from './preferences';

export type Heard = { song: Song; at: number };
export function cleanSong(song: Song): Song {
  return {
    id: song.id,
    ...(song.source === 'spotify' && { source: 'spotify' as const }),
    ...(typeof song.catalogId === 'string' &&
      /^[\w.-]{1,128}$/.test(song.catalogId) && { catalogId: song.catalogId }),
    title: song.title,
    ...(typeof song.album === 'string' && { album: song.album.slice(0, 500) }),
    ...(typeof song.composer === 'string' && { composer: song.composer.slice(0, 500) }),
    ...(typeof song.year === 'string' && /^\d{4}$/.test(song.year) && { year: song.year }),
    artist: song.artist,
    artwork: /^https:\/\//i.test(song.artwork) ? song.artwork : '',
    url: '',
    duration: Number.isFinite(song.duration) ? song.duration : undefined,
    ...(typeof song.language === 'string' && { language: song.language }),
    ...(typeof song.explicit === 'boolean' && { explicit: song.explicit }),
  };
}
export function record(history: Heard[], song: Song, at: number) {
  return [{ song: cleanSong(song), at }, ...history.filter(row => row.song.id !== song.id)].slice(0, 300);
}
export function artists(song: Song) {
  return song.artist
    .toLowerCase()
    .split(/,|;|\s+feat\.?\s+|\s+&\s+/)
    .map(name => name.trim())
    .filter(Boolean);
}
export function allowed(song: Song, p: Prefs) {
  return (
    !!song.id &&
    !p.blocked.includes(song.id) &&
    (!song.catalogId || !p.blocked.includes(song.catalogId)) &&
    !artists(song).some(a => p.artists.includes(a)) &&
    !((p.mode === 'Family' || p.familyFilter) && (song.explicit || /\bexplicit\b/i.test(song.title)))
  );
}
export function dedupe(list: Song[]) {
  const ids = new Set<string>();
  return list.filter(s => !!s.id && !ids.has(s.id) && !!ids.add(s.id));
}
export function shuffle(list: Song[], smart: boolean, random = Math.random) {
  const items = dedupe(list);
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  if (smart) {
    for (let i = 1; i < items.length; i++) {
      const prev = artists(items[i - 1])[0];
      if (prev !== artists(items[i])[0]) continue;
      // Bound work on albums with thousands of tracks from one performer.
      for (let j = i + 1; j < Math.min(i + 40, items.length); j++) {
        if (artists(items[j])[0] !== prev) {
          [items[i], items[j]] = [items[j], items[i]];
          break;
        }
      }
    }
  }
  return items;
}
export function eligible(list: Song[], p: Prefs, heard: Heard[], now: number) {
  const recent = new Set(p.avoid ? heard.filter(r => now - r.at < 86400000).map(r => r.song.id) : []);
  return dedupe(list).filter(
    s =>
      allowed(s, p) &&
      !recent.has(s.id) &&
      (!p.languages.length ||
        !s.language ||
        p.languages.some(l => l.toLowerCase() === s.language?.toLowerCase()))
  );
}
export function daily(library: Song[], outside: Song[], p: Prefs, heard: Heard[], now: number) {
  let seed = Math.floor((now - new Date(now).getTimezoneOffset() * 60000) / 86400000);
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const familiar = shuffle(eligible(library, p, heard, now), false, random);
  const known = new Set(library.map(s => s.id));
  const fresh = shuffle(
    eligible(outside, p, heard, now).filter(s => !known.has(s.id)),
    false,
    random
  );
  const n = Math.min(30, familiar.length + fresh.length);
  const amount = Math.min(fresh.length, Math.max(n - familiar.length, Math.round((n * p.discovery) / 100)));
  return shuffle([...familiar.slice(0, n - amount), ...fresh.slice(0, amount)], p.smart, random);
}
export function mood(heard: Heard[], now: Date) {
  const hour = now.getHours();
  const matches = heard.filter(h => Math.abs(new Date(h.at).getHours() - hour) <= 2).slice(0, 12);
  const tags = ['workout', 'dance', 'acoustic', 'lofi', 'rock', 'chill', 'instrumental', 'romantic'];
  const scores = tags.map(tag => ({
    tag,
    n: matches.filter(h => h.song.title.toLowerCase().includes(tag)).length,
  }));
  const best = scores.sort((a, b) => b.n - a.n)[0];
  return best.n >= 2
    ? best.tag
    : hour < 6 || hour >= 22
      ? 'chill'
      : hour < 11
        ? 'acoustic'
        : hour < 17
          ? 'focus'
          : 'dance';
}
