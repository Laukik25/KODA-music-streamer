// Three deterministic, silent PCM fixtures for device tests. No network or microphone.
export const testDurations = [60, 30, 15] as const;

export function testClipIndex(id: string) {
  return testDurations.findIndex((_, i) => id === 'koda-test-' + i);
}

export function silentWav(seconds: number) {
  const sampleRate = 8000;
  const dataBytes = seconds * sampleRate * 2;
  const bytes = new Uint8Array(44 + dataBytes);
  const view = new DataView(bytes.buffer);
  function tag(offset: number, value: string) {
    for (let i = 0; i < value.length; i++) bytes[offset + i] = value.charCodeAt(i);
  }
  tag(0, 'RIFF');
  view.setUint32(4, dataBytes + 36, true);
  tag(8, 'WAVE');
  tag(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, 'data');
  view.setUint32(40, dataBytes, true);
  return bytes;
}
