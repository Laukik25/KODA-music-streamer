import type { Gesture } from './preferences';
export function zone(x: number, width: number): Gesture {
  if (x < width / 3) return 'tapLeft';
  if (x > (width * 2) / 3) return 'tapRight';
  return 'tapMiddle';
}
export function doubleTap(
  first: { time: number; x: number; y: number } | null,
  next: { time: number; x: number; y: number }
) {
  if (!first) return false;
  const ms = next.time - first.time;
  return ms >= 40 && ms <= 320 && Math.hypot(next.x - first.x, next.y - first.y) <= 44;
}
export function volumeAt(start: number, dy: number, height: number) {
  return Math.max(0, Math.min(1, start - dy / Math.max(100, height)));
}
