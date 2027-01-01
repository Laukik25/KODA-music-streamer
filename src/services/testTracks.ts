import { Image } from 'react-native';
import { File, Paths } from 'expo-file-system';
import { silentWav, testClipIndex, testDurations } from '../utils/testClip';
import type { Song } from '../types';

export const practiceEnabled = __DEV__ && process.env.EXPO_PUBLIC_KODA_PRACTICE === '1';

export function testTracks(): Song[] {
  return testDurations.map((duration, index) => ({
    id: 'koda-test-' + index,
    title: 'Silent track ' + (index + 1),
    artist: 'KODA control test',
    artwork: Image.resolveAssetSource(require('../../assets/icon.png')).uri,
    duration,
    url: '',
  }));
}

export function resolveTestTrack(id: string) {
  const index = testClipIndex(id);
  if (index < 0) return null;
  const file = new File(Paths.cache, 'controls-' + index + '.wav');
  const duration = testDurations[index];
  if (!file.exists || file.size !== 44 + duration * 16000) {
    file.write(silentWav(duration));
  }
  return { ...testTracks()[index], url: file.uri };
}
