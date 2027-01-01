import type { Album, Artist } from './catalog';
export type Seen = { at: number; ids: string[] };
export function releaseDelta(previous: Seen | undefined, rows: Album[], now: number) {
  const known = new Set(previous?.ids ?? []);
  const fresh = previous
    ? rows.filter(row => {
        if (known.has(row.id)) return false;
        const date = Date.parse(row.date);
        if (Number.isFinite(date)) return date >= previous.at - 86400000 && date <= now + 86400000;
        return row.year === String(new Date(now).getFullYear()) && rows[0]?.id === row.id;
      })
    : [];
  return { fresh, next: { at: now, ids: [...new Set([...rows.map(r => r.id), ...known])].slice(0, 150) } };
}
export function follows(a: Artist, b: Artist) {
  if (a.id && b.id) return a.id === b.id;
  return a.name.trim().toLowerCase() === b.name.trim().toLowerCase();
}
