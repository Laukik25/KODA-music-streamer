import { useEffect } from 'react';
import { Alert, PermissionsAndroid, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { usePrefs, tools } from './Preferences';
import { MusicService } from '../services/MusicService';
import { releaseDelta, type Seen } from '../utils/releases';

export async function turnOnAlerts() {
  if (Platform.OS !== 'android' || !tools) return false;
  try {
    if (
      Number(Platform.Version) < 33 ||
      (await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS)) ===
        PermissionsAndroid.RESULTS.GRANTED
    )
      return true;
  } catch {}
  Alert.alert('Release alerts', 'Allow notifications in Android settings to get release alerts.');
  return false;
}

// A foreground check needs no background worker or server. The first visit establishes a baseline.
export function ReleaseAlerts() {
  const { active, p, device } = usePrefs();
  const ids = p.followed.map(a => a.id).join(',');
  useEffect(() => {
    if (!active || !p.releaseAlerts || p.privateMode || !device.online || p.dataSaver || !ids) return;
    let stopped = false;
    async function check() {
      const notices: string[] = [];
      for (const artist of p.followed) {
        if (stopped) return;
        if (!artist.id) continue;
        try {
          const key = 'KODA_RELEASES_V1_' + artist.id;
          const raw = await AsyncStorage.getItem(key);
          const old = raw ? (JSON.parse(raw) as Seen) : undefined;
          if (old && Date.now() - old.at < 6 * 3600000) continue;
          if (stopped) return;
          const albums = await MusicService.releases(artist);
          if (stopped || !albums.length) continue;
          const { fresh, next } = releaseDelta(old, albums, Date.now());
          await AsyncStorage.setItem(key, JSON.stringify(next));
          if (fresh.length) notices.push(artist.name + ' · ' + fresh[0].name);
        } catch {
          /* A missing response must leave the previous release list intact. */
        }
      }
      if (!stopped && notices.length)
        await tools
          ?.releaseNotice('New from artists you follow', notices.slice(0, 5).join('\n'))
          .catch(() => false);
    }
    const delay = setTimeout(() => void check(), 1500);
    return () => {
      stopped = true;
      clearTimeout(delay);
    };
  }, [active, p.releaseAlerts, p.privateMode, device.online, p.dataSaver, ids]);
  return null;
}
