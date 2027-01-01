export function seconds(value: number | undefined) {
  return value && Number.isFinite(value) && value > 0 ? value : 0;
}

export function seekPosition(value: number, duration: number) {
  return Math.min(seconds(value), seconds(duration));
}

export function formatTime(value: number) {
  const total = Math.floor(seconds(value));
  return Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0');
}
