import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Alert, AppState, NativeModules, Pressable, Text, View, Vibration } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { defaults, policy, preferences, Output, Prefs } from '../utils/preferences';
import { Heard, record } from '../utils/discovery';
import type { Song } from '../types';

type Device = {
  online: boolean;
  battery: number;
  metered: boolean;
  route: Output;
  sound: string;
  favourites: boolean;
};
export const tools = NativeModules.KodaTools as
  | {
      shortcut(color: string): Promise<boolean>;
      state(): Promise<Device>;
      sound(bands: number[], level: boolean, fade: number, bitrate: number): void;
      loop(id: string, a: number, b: number): void;
      mode(shake: boolean, hide: boolean, secure: boolean): void;
      hum(): Promise<boolean>;
      releaseNotice(title: string, message: string): Promise<boolean>;
      listen(): Promise<string | null>;
      authenticate(): Promise<boolean>;
      exportLibrary(body: string): Promise<boolean>;
      pickSpotify(): Promise<{ name: string; body: string }[] | null>;
      importLibrary(): Promise<string | null>;
      cache(clear: boolean): Promise<number>;
    }
  | undefined;
const initial: Device = {
  online: true,
  battery: -1,
  metered: false,
  route: 'Speaker',
  sound: 'Start playback to check effects',
  favourites: false,
};
type Config = {
  p: Prefs;
  update: (patch: Partial<Prefs>) => void;
  device: Device;
  runtime: ReturnType<typeof policy>;
  heard: Heard[];
  remember: (song: Song) => void;
  forget: () => void;
  pulse: () => void;
  tile: number;
  timer: number;
  startTimer: (minutes: number) => void;
  active: boolean;
};
const Settings = createContext<Config | null>(null);
export function usePrefs() {
  const value = useContext(Settings);
  if (!value) throw Error('Preferences not loaded');
  return value;
}
const key = 'KODA_SETTINGS_V1',
  history = 'KODA_RECENT_V1';
let writes = Promise.resolve();
function persist(key: string, data: unknown) {
  writes = writes
    .then(() => AsyncStorage.setItem(key, JSON.stringify(data)))
    .catch(() => {
      Alert.alert('Settings', 'Could not save changes. Check device storage.');
    });
}
export function Preferences({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [locked, setLocked] = useState(false);
  const [active, setActive] = useState(AppState.currentState === 'active');
  const [p, setPrefs] = useState(defaults);
  const [device, setDevice] = useState(initial);
  const [heard, setHeard] = useState<Heard[]>([]);
  const [timer, setTimer] = useState(0);
  const [tile, setTile] = useState(0);
  const past = useRef<Heard[]>([]);
  const prefs = useRef(defaults);
  const lastActive = useRef(0);
  const authenticating = useRef(false);
  const runtime = policy(p, device.battery, device.metered);

  function update(patch: Partial<Prefs>) {
    const next = preferences({ ...prefs.current, ...patch });
    setPrefs(next);
    prefs.current = next;
    persist(key, next);
  }
  function remember(song: Song) {
    if (prefs.current.privateMode || song.id.startsWith('koda-test-')) return;
    const next = record(past.current, song, Date.now());
    past.current = next;
    setHeard(next);
    persist(history, next);
  }
  function forget() {
    past.current = [];
    setHeard([]);
    persist(history, []);
  }
  async function unlock() {
    if (authenticating.current) return;
    authenticating.current = true;
    try {
      if (await tools?.authenticate()) setLocked(false);
    } catch {
      Alert.alert('Unlock KODA', 'Check your device lock and try again.');
    } finally {
      authenticating.current = false;
    }
  }
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    Promise.all([AsyncStorage.getItem(key), AsyncStorage.getItem(history)])
      .then(([raw, recent]) => {
        if (!alive) return;
        const settings = preferences(raw ? JSON.parse(raw) : {});
        try {
          const rows = JSON.parse(recent || '[]');
          if (Array.isArray(rows))
            past.current = rows
              .filter(
                r =>
                  typeof r?.song?.id === 'string' &&
                  typeof r.song.artist === 'string' &&
                  typeof r.song.title === 'string' &&
                  Number.isFinite(r.at)
              )
              .slice(0, 300);
        } catch {
          past.current = [];
        }
        setHeard(past.current);
        setPrefs(settings);
        prefs.current = settings;
        setLocked(settings.lock);
        setReady(true);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    const sub = AppState.addEventListener('change', state => {
      setActive(state === 'active');
      if (state === 'background') lastActive.current = Date.now();
      if (
        state === 'active' &&
        prefs.current.lock &&
        !authenticating.current &&
        lastActive.current &&
        Date.now() - lastActive.current > 15000
      )
        setLocked(true);
    });
    return () => {
      alive = false;
      sub.remove();
    };
  }, [attempt]);

  useEffect(() => {
    if (!ready || !active || !tools) return;
    let alive = true;
    const refresh = () =>
      tools
        .state()
        .then(v => {
          if (!alive) return;
          setDevice(old => (JSON.stringify(old) === JSON.stringify(v) ? old : v));
          if (v.favourites && !locked) setTile(Date.now());
        })
        .catch(() => {});
    refresh();
    const poll = setInterval(refresh, 5000);
    return () => {
      alive = false;
      clearInterval(poll);
    };
  }, [ready, active, locked]);

  useEffect(() => {
    if (!ready) return;
    tools?.mode(!locked && p.gestures.shake !== 'Off', p.privateMode, p.lock);
  }, [ready, p.privateMode, p.lock, p.gestures.shake, locked]);

  const profile = p.profiles[device.route];
  const gains = profile.bands.map((v, i) => v + (i < 3 ? profile.bass : 0));
  const signature = gains.join(',');
  useEffect(() => {
    if (!ready) return;
    tools?.sound(gains, profile.level, Math.round(runtime.fade), Math.round(runtime.bitrate));
  }, [ready, signature, profile.level, runtime.fade, runtime.bitrate, device.route]);

  useEffect(() => {
    if (!ready || !tools || !active) return;
    const check = () =>
      tools
        .cache(false)
        .then(bytes => {
          if (bytes > p.cacheMB * 1048576) return tools.cache(true);
        })
        .catch(() => {});
    check();
    const id = setInterval(check, 120000);
    return () => clearInterval(id);
  }, [ready, active, p.cacheMB]);

  if (!ready)
    return (
      <View style={{ flex: 1, backgroundColor: '#000', justifyContent: 'center', alignItems: 'center' }}>
        <Text
          style={{ color: 'white' }}
          onPress={() => {
            if (failed) {
              setFailed(false);
              setAttempt(a => a + 1);
            }
          }}
        >
          {failed ? 'Storage unavailable. Tap to retry.' : 'K O D A'}
        </Text>
      </View>
    );
  // Keep playback mounted when the app relocks. MainApp owns all of the private screens.
  return (
    <Settings.Provider
      value={{
        p,
        update,
        device,
        runtime,
        heard,
        remember,
        forget,
        tile,
        timer,
        startTimer: min => setTimer(min ? Date.now() + min * 60000 : 0),
        active,
        pulse: () => {
          if (p.haptic) Vibration.vibrate(12);
        },
      }}
    >
      <LockContext.Provider value={locked}>
        {children}
        {locked && (
          <Pressable
            accessibilityRole="button"
            onPress={unlock}
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: 0,
              right: 0,
              backgroundColor: '#050505',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ color: p.accent, fontSize: 22, fontWeight: '700' }}>Unlock KODA</Text>
            <Text style={{ color: '#aaa', marginTop: 12 }}>Tap to use your device lock</Text>
          </Pressable>
        )}
      </LockContext.Provider>
    </Settings.Provider>
  );
}
export const LockContext = createContext(false);
