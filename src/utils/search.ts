import type { Song } from '../types';

export type SearchMode = 'All' | 'Songs' | 'Artists';

export function fold(text: string) {
  return text
    .normalize('NFD')
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
    .trim();
}
// Song objects are immutable across library edits. Weak keys release removed songs.
const normalized = new WeakMap<Song, { title: string; artist: string; both: string }>();
export function searchable(song: Song) {
  let fields = normalized.get(song);
  if (!fields) {
    const title = fold(song.title),
      artist = fold(song.artist);
    fields = { title, artist, both: title + ' ' + artist };
    normalized.set(song, fields);
  }
  return fields;
}
export const names = (artist: string) =>
  artist
    .split(/\s*(?:[,;]|\s+&\s+|\s+feat\.?\s+)\s*/i)
    .map(s => s.trim())
    .filter(Boolean);

// One insertion, deletion, substitution or adjacent transposition. Never rewrite input automatically.
export function closeWord(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1 || a === b) return false;
  if (a.length > b.length) return closeWord(b, a);
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length < b.length) return a.slice(i) === b.slice(i + 1);
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
  );
}

const titles =
  'Starboy Blinding Lights Kesariya Tum Agar Aashiqui Channa Mereya Peaches Believer Despacito Perfect Shape Flowers Lover Cruel Summer';
const performers =
  'Weeknd Arijit Singh Shreya Ghoshal Rahman Pritam Diljit Dosanjh Atif Aslam Taylor Swift Ed Sheeran Coldplay Justin Bieber Dua Lipa Drake Rihanna Eminem';

export function vocabulary(rows: Song[], mode: SearchMode) {
  const words = new Map<string, string>();
  function add(text: string) {
    for (const part of text.match(/[\p{L}\p{M}\p{N}’']+/gu) ?? []) {
      if (part.length < 3 || part.length > 40) continue;
      const key = fold(part);
      if (key && !words.has(key)) words.set(key, part);
    }
  }
  if (mode !== 'Artists') add(titles);
  if (mode !== 'Songs') add(performers);
  for (const s of rows) {
    if (words.size >= 6000) break;
    if (mode !== 'Artists') add(s.title);
    if (mode !== 'Songs') add(s.artist);
  }
  return words;
}
export function suggest(query: string, words: Map<string, string>) {
  const text = query.trim();
  if (!text || text.length > 100) return '';
  const result = text.replace(/[\p{L}\p{M}\p{N}’']+/gu, (word, offset) => {
    const key = fold(word);
    if (key.length < 4 || key.length > 40 || words.has(key) || /^\d+$/.test(key)) return word;
    let completion = '',
      fix = '';
    for (const [k, label] of words) {
      if (
        offset + word.length === text.length &&
        k.startsWith(key) &&
        (!completion || k.length < completion.length)
      )
        completion = label;
      if (!fix && closeWord(key, k)) fix = label;
    }
    return completion || fix || word;
  });
  return result === text ? '' : result;
}

export function searchRows(local: Song[], online: Song[], q: string, mode: SearchMode) {
  const key = fold(q);
  if (!key) return [];
  const tokens = key.split(' ');
  const ids = new Set<string>();
  const ranked: { s: Song; rank: number }[] = [];
  function collect(s: Song, remote: boolean) {
    if (!s.id || ids.has(s.id)) return;
    const { title, artist, both } = searchable(s);
    const field = mode === 'Artists' ? artist : mode === 'Songs' ? title : both;
    const hit = tokens.every(t => field.includes(t));
    if (!hit && (!remote || mode !== 'All')) return;
    const rank =
      (mode !== 'Artists' && title === key) || (mode !== 'Songs' && artist === key)
        ? 0
        : (mode !== 'Artists' && title.startsWith(key)) || (mode !== 'Songs' && artist.startsWith(key))
          ? 1
          : hit
            ? 2
            : 3;
    ids.add(s.id);
    ranked.push({ s, rank });
  }
  online.forEach(s => collect(s, true));
  local.forEach(s => collect(s, false));
  return ranked.sort((a, b) => a.rank - b.rank).map(r => r.s);
}

export function artistSuggestions(rows: Song[], query: string) {
  const key = fold(query);
  const seen = new Map<string, string>();
  if (key)
    for (const row of rows.slice(0, 100))
      for (const name of names(row.artist)) {
        const k = fold(name);
        if (k.includes(key) && !seen.has(k)) seen.set(k, name);
        if (seen.size === 6) return [...seen.values()];
      }
  return [...seen.values()];
}
