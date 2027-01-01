import type { Playlist } from '../types';

export const groups = ['Pinned', 'My playlists', 'Imported'] as const;
export type Group = (typeof groups)[number];
type LibraryRow =
  | { kind: 'section'; id: string; name: Group; count: number }
  | { kind: 'playlist'; id: string; playlist: Playlist };

// Group only the view. Never sort the saved arrays or split an imported playlist.
export function libraryGroups(playlists: Playlist[], collapsed: Group[], searching = false) {
  const buckets: Record<Group, Playlist[]> = { Pinned: [], 'My playlists': [], Imported: [] };
  for (const list of playlists) {
    if (list.id === 'liked') continue;
    const category = list.pinned
      ? 'Pinned'
      : /^(sp-|web-|imported-)/.test(list.id)
        ? 'Imported'
        : 'My playlists';
    buckets[category].push(list);
  }
  const rows: LibraryRow[] = [];
  for (const name of groups) {
    const members = buckets[name];
    if (!members.length) continue;
    rows.push({ kind: 'section', name, id: 'header-' + name, count: members.length });
    if (searching || !collapsed.includes(name))
      for (const playlist of members) rows.push({ kind: 'playlist', id: 'list-' + playlist.id, playlist });
  }
  return rows;
}
