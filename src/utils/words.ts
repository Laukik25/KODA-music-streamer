export type Line = { time: number; text: string };
export type Word = { time: number; text: string };
export function wordTiming(line: Line, end?: number) {
  const tags = [...line.text.matchAll(/<(\d{1,3}):(\d{2}(?:\.\d{1,3})?)>/g)];
  const words: Word[] = [];
  let last = line.time;
  for (let i = 0; i < tags.length; i++) {
    const tag = tags[i];
    const time = Number(tag[1]) * 60 + Number(tag[2]);
    if (time < last || Number(tag[2]) >= 60 || (end && time > end)) {
      words.length = 0;
      break;
    }
    const text = line.text.slice(tag.index! + tag[0].length, tags[i + 1]?.index);
    if (text) words.push({ text, time });
    last = time;
  }
  const text = line.text.replace(/<\d{1,3}:\d{2}(?:\.\d{1,3})?>/g, '');
  if (
    words.length &&
    words
      .map(w => w.text)
      .join('')
      .trim() === text.trim()
  )
    return { text, words, estimated: false };
  const parts = text.match(/\S+\s*/gu) ?? [];
  const weight = (word: string) => Math.max(2, Math.min(10, Array.from(word.trim()).length));
  const total = parts.reduce((sum, w) => sum + weight(w), 0);
  const span = Math.max(
    0,
    Math.min((end || line.time + parts.length * 0.52) - line.time, parts.length * 0.95)
  );
  let n = 0;
  const timed = parts.map(w => {
    const time = line.time + (span * n) / total;
    n += weight(w);
    return { time, text: w };
  });
  return { text, words: timed, estimated: true };
}

export function activeAt(items: readonly { time: number }[], time: number) {
  let left = 0,
    right = items.length;
  while (left < right) {
    const mid = (left + right) >>> 1;
    if (items[mid].time <= time) left = mid + 1;
    else right = mid;
  }
  return left - 1;
}
export function parseTimedLines(raw: string): Line[] {
  const result: Line[] = [];
  const offset = Number(/\[offset:([+-]?\d+)\]/i.exec(raw)?.[1] ?? 0) / 1000;
  const pattern = /\[(\d{1,3}):(\d{2}(?:\.\d{1,3})?)\]/g;
  for (const row of raw.split(/\r?\n/)) {
    const text = row.replace(pattern, '').trim();
    if (!text) continue;
    for (const tag of row.matchAll(pattern)) {
      if (Number(tag[2]) < 60)
        result.push({ time: Math.max(0, Number(tag[1]) * 60 + Number(tag[2]) + offset), text });
    }
  }
  return result.sort((a, b) => a.time - b.time).filter((l, i, a) => !i || l.time !== a[i - 1].time);
}
