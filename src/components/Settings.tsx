import React, { useEffect, useState } from 'react';
import { Alert, Linking, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Slider from '@react-native-community/slider';
import TrackPlayer from '@rntp/player';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { tools, usePrefs } from '../contexts/Preferences';
import {
  actions,
  accents,
  gestureLabels,
  Gesture,
  languages,
  modes,
  patterns,
  skins,
  Prefs,
  Profile,
} from '../utils/preferences';
import { backup, restore, sanitizeLibrary } from '../utils/backup';
import { loadRaw, readLibrary } from '../services/LibraryStore';
import type { Playlist } from '../types';

const pages = [
  'Modes',
  'Sound',
  'Display',
  'Gestures',
  'Discovery',
  'Performance',
  'Library & privacy',
  'Diagnostics',
] as const;
export type Page = (typeof pages)[number];
const icons = [
  'options',
  'headset',
  'color-palette',
  'hand-left',
  'compass',
  'speedometer',
  'shield-checkmark',
  'pulse',
] as const;
const formatMB = (n: number) => (n / 1048576).toFixed(1) + ' MB';

export function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected?: boolean;
  onPress: () => void;
}) {
  const { p } = usePrefs();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={[s.chip, selected && { backgroundColor: p.accent }]}
    >
      <Text style={{ color: selected ? '#08080b' : '#eee', fontWeight: '600', fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}

export function Range({
  label,
  min,
  max,
  step,
  value,
  change,
  suffix = '',
}: {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  change: (x: number) => void;
  suffix?: string;
}) {
  const { p } = usePrefs();
  const [n, set] = useState(value);
  useEffect(() => set(value), [value]);
  return (
    <View style={{ paddingVertical: 6 }}>
      <View style={s.row}>
        <Text style={s.label}>{label}</Text>
        <Text style={{ color: p.accent, fontVariant: ['tabular-nums'] }}>
          {Number(n.toFixed(2))}
          {suffix}
        </Text>
      </View>
      <Slider
        accessibilityLabel={label}
        style={{ height: 34, marginHorizontal: -12 }}
        value={value}
        minimumValue={min}
        maximumValue={max}
        step={step}
        onValueChange={set}
        minimumTrackTintColor={p.accent}
        maximumTrackTintColor="#4A4A51"
        thumbTintColor={p.accent}
        onSlidingComplete={v => change(Number(v.toFixed(2)))}
      />
    </View>
  );
}

export function SoundPanel() {
  const { p, device, update, runtime } = usePrefs();
  const profile = p.profiles[device.route];
  const save = (next: Partial<Profile>) =>
    update({ profiles: { ...p.profiles, [device.route]: { ...profile, ...next } } });
  return (
    <>
      <Text style={s.section}>
        {device.route} · {device.sound}
      </Text>
      <Text style={s.detail}>Profiles follow the connected output type. Adjust the ten bands in dB.</Text>
      <View style={s.wrap}>
        {Object.entries(patterns).map(([name, bands]) => (
          <Chip
            key={name}
            label={name}
            selected={profile.bands.join() === bands.join()}
            onPress={() => save({ bands: [...bands], bass: 0 })}
          />
        ))}
      </View>
      {['31 Hz', '62 Hz', '125 Hz', '250 Hz', '500 Hz', '1 kHz', '2 kHz', '4 kHz', '8 kHz', '16 kHz'].map(
        (name, i) => (
          <Range
            key={name}
            label={name}
            value={profile.bands[i]}
            min={-9}
            max={9}
            step={1}
            change={v => save({ bands: profile.bands.map((b, j) => (i === j ? v : b)) })}
          />
        )
      )}
      <Range
        label="Bass boost"
        min={0}
        max={6}
        step={1}
        value={profile.bass}
        change={bass => save({ bass })}
        suffix=" dB"
      />
      <View style={s.row}>
        <Text style={s.label}>Level loud passages</Text>
        <Switch value={profile.level} onValueChange={level => save({ level })} />
      </View>
      <Text style={s.section}>Playback</Text>
      <Range
        label="Playback speed"
        min={0.5}
        max={2}
        step={0.05}
        value={p.speed}
        change={speed => update({ speed })}
        suffix="×"
      />
      <Range
        label="Crossfade"
        min={0}
        max={8}
        step={1}
        value={p.fade}
        change={fade => update({ fade })}
        suffix=" s"
      />
      <Text style={s.detail}>
        {runtime.fade ? 'Overlap upcoming tracks when ready.' : 'Continuous queue, no overlap.'} Crossfade
        uses a second stream. Sleep and saver modes disable it.
      </Text>
      <Range
        label="Fade before timed sleep"
        min={0}
        max={60}
        step={5}
        value={p.sleepFade}
        change={sleepFade => update({ sleepFade })}
        suffix=" s"
      />
    </>
  );
}

type Props = {
  page: Page | 'Settings' | null;
  open: (x: Page | 'Settings' | null) => void;
  lists: Playlist[];
  replace: (rows: Playlist[]) => Promise<boolean>;
  repair: () => void;
};
export function Settings({ page, open, lists, replace, repair }: Props) {
  const { p, update, device, runtime, forget, heard } = usePrefs();
  const [cache, setCache] = useState<number | null>(null);
  const [target, setTarget] = useState<Gesture>('tapMiddle');
  const [showLists, setShowLists] = useState(false);
  const refresh = (clear = false) =>
    tools
      ?.cache(clear)
      .then(setCache)
      .catch(() => setCache(null));
  useEffect(() => {
    if (page === 'Performance' || page === 'Diagnostics') void refresh();
  }, [page]);
  const toggle = (key: keyof Prefs, label: string, note?: string) => (
    <View style={s.row}>
      <View style={{ flex: 1, paddingRight: 8 }}>
        <Text style={s.label}>{label}</Text>
        {note && <Text style={s.detail}>{note}</Text>}
      </View>
      <Switch
        accessibilityLabel={label}
        value={!!p[key]}
        trackColor={{ true: p.accent }}
        onValueChange={v => update({ [key]: v })}
      />
    </View>
  );
  const go = (label: string, action: () => void, value?: string) => (
    <Pressable style={s.row} accessibilityRole="button" onPress={action}>
      <Text style={[s.label, { flex: 1 }]}>{label}</Text>
      <Text numberOfLines={1} style={{ maxWidth: '45%', color: p.accent }}>
        {value}
      </Text>
      <Ionicons name="chevron-forward" size={17} color="#999" />
    </Pressable>
  );
  const confirm = (title: string, description: string, act: () => void) =>
    Alert.alert(title, description, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Continue', onPress: act },
    ]);
  async function restoreLibrary(body?: string) {
    try {
      if (body === undefined) {
        const raw = await loadRaw(AsyncStorage, 'KODA_PREVIOUS_LIBRARY');
        if (!raw) return Alert.alert('No previous library saved');
        body = backup(readLibrary(raw), p);
      }
      const parsed = restore(body, p);
      confirm(
        'Restore library?',
        'Replace the current library with ' + parsed.playlists.length + ' playlists and their settings?',
        async () => {
          if (await replace(parsed.playlists)) {
            update(parsed.settings);
            Alert.alert('Library restored');
          }
        }
      );
    } catch {
      Alert.alert('Invalid backup', 'No changes were made. Select a KODA JSON backup.');
    }
  }
  async function file(save: boolean) {
    try {
      if (!tools) throw Error();
      if (save) {
        if (await tools.exportLibrary(backup(lists, p))) Alert.alert('Backup saved');
      } else {
        const raw = await tools.importLibrary();
        if (raw) await restoreLibrary(raw);
      }
    } catch {
      Alert.alert('Backup unavailable', 'Check available space and select a file under 8 MB.');
    }
  }
  const duplicateCount = lists.reduce(
    (a, l) => a + l.songs.length - new Set(l.songs.map(s => s.id)).size,
    0
  );
  const back = () => open(page === 'Settings' ? null : 'Settings');
  return (
    <Modal visible={page !== null} animationType={runtime.motion ? 'slide' : 'none'} onRequestClose={back}>
      <View style={s.sheet}>
        <View style={s.row}>
          <Pressable accessibilityLabel="Back" hitSlop={15} onPress={back}>
            <Ionicons name="chevron-back" size={26} color={p.accent} />
          </Pressable>
          <Text style={s.title}>{page}</Text>
          <Pressable accessibilityLabel="Close settings" hitSlop={15} onPress={() => open(null)}>
            <Ionicons name="close" size={26} color="#ddd" />
          </Pressable>
        </View>
        <ScrollView
          key={page}
          contentContainerStyle={{ paddingBottom: 90 }}
          showsVerticalScrollIndicator={false}
        >
          {page === 'Settings' && (
            <>
              <Text style={s.section}>Make KODA yours</Text>
              {pages.map((name, i) => (
                <Pressable key={name} style={[s.row, s.card]} onPress={() => open(name)}>
                  <Ionicons name={icons[i]} color={p.accent} size={23} />
                  <Text style={[s.label, { flex: 1, marginLeft: 12 }]}>{name}</Text>
                  <Ionicons name="chevron-forward" size={20} color="#888" />
                </Pressable>
              ))}
            </>
          )}
          {page === 'Modes' && (
            <>
              <Text style={s.section}>Listening mode</Text>
              <View style={s.wrap}>
                {modes.map(mode => (
                  <Chip
                    key={mode}
                    label={mode}
                    selected={p.mode === mode}
                    onPress={() => {
                      if (mode !== p.mode) update({ mode });
                    }}
                  />
                ))}
              </View>
              <Text style={s.detail}>
                {
                  {
                    Normal: 'All playback controls.',
                    Driving: 'Large playback targets and voice commands on Home.',
                    Gym: 'Workout countdown and a touch lock in the player.',
                    Study: 'Focus intervals, break reminders and instrumental picks.',
                    Sleep: 'Black player with a gradual sleep timer.',
                    Party: 'Shuffled mix with crossfade and optional visual effects.',
                    Family: 'Large type, simpler controls and filtering where explicit tags exist.',
                  }[p.mode]
                }
              </Text>
              <Range
                label="Workout"
                value={p.workout}
                min={5}
                max={180}
                step={5}
                suffix=" min"
                change={workout => update({ workout })}
              />
              <Range
                label="Focus"
                value={p.focus}
                min={5}
                max={90}
                step={5}
                suffix=" min"
                change={focus => update({ focus })}
              />
              <Range
                label="Break"
                value={p.breaks}
                min={1}
                max={30}
                step={1}
                suffix=" min"
                change={breaks => update({ breaks })}
              />
              <Text style={s.section}>Automation</Text>
              {toggle(
                'offer',
                'Offer resume on connection',
                'When wired or Bluetooth audio connects while KODA is open.'
              )}
              {toggle('car', 'Use driving mode on Bluetooth', 'Applies to every Bluetooth audio device.')}
              {toggle('night', 'Suggest sleep after midnight')}
              {go(
                'Quick Settings favourite',
                () => setShowLists(!showLists),
                lists.find(l => l.id === p.favourite)?.name
              )}
              {showLists &&
                lists.map(l => (
                  <View key={l.id}>
                    {go(l.name, () => {
                      update({ favourite: l.id });
                      setShowLists(false);
                    })}
                  </View>
                ))}
              <Text style={s.detail}>
                Add KODA favourites from Android’s tile editor or KODA controls from the home screen widget
                picker.
              </Text>
            </>
          )}
          {page === 'Sound' && <SoundPanel />}
          {page === 'Display' && (
            <>
              <Text style={s.section}>Player</Text>
              <View style={s.wrap}>
                {skins.map(skin => (
                  <Chip
                    key={skin}
                    label={skin}
                    selected={skin === p.skin}
                    onPress={() => update({ skin })}
                  />
                ))}
              </View>
              <Text style={s.section}>Accent</Text>
              <View style={s.wrap}>
                {accents.map(accent => (
                  <Pressable
                    key={accent}
                    accessibilityLabel={'Accent ' + accent}
                    style={[s.swatch, { backgroundColor: accent }]}
                    onPress={() => update({ accent, dynamic: false })}
                  >
                    {p.accent === accent && <Ionicons name="checkmark" size={22} color="black" />}
                  </Pressable>
                ))}
              </View>
              {go('Pin a matching KODA shortcut', async () => {
                if (!(await tools?.shortcut(p.accent))) Alert.alert('This launcher cannot pin shortcuts.');
              })}
              {toggle('dynamic', 'Match artwork colours')}
              {toggle('visualizer', 'Animated playback bars', 'Decorative motion while playing.')}
              {toggle('compact', 'Compact library')}
              {toggle('reduce', 'Reduce motion')}
              <Range
                label="Artwork size"
                value={p.art}
                min={60}
                max={100}
                step={5}
                suffix="%"
                change={art => update({ art })}
              />
            </>
          )}
          {page === 'Gestures' && (
            <>
              <Text style={s.section}>Choose a gesture on the artwork</Text>
              <View style={s.wrap}>
                {(Object.keys(gestureLabels) as Gesture[]).map(k => (
                  <Chip
                    key={k}
                    label={gestureLabels[k]}
                    selected={target === k}
                    onPress={() => setTarget(k)}
                  />
                ))}
              </View>
              <Text style={s.section}>{gestureLabels[target]}</Text>
              <View style={s.wrap}>
                {actions.map(a => (
                  <Chip
                    key={a}
                    label={a}
                    selected={p.gestures[target] === a}
                    onPress={() => update({ gestures: { ...p.gestures, [target]: a } })}
                  />
                ))}
              </View>
              {toggle('edge', 'Slide right edge for player volume')}
              {toggle('swipeQueue', 'Swipe a song right to play next')}
              {toggle('haptic', 'Haptic feedback')}
              <Text style={s.detail}>
                Shake is active only while the player is open. OxygenOS controls gestures while the screen
                is off.
              </Text>
            </>
          )}
          {page === 'Discovery' && (
            <>
              {toggle('smart', 'Separate artists in shuffle')}
              {toggle(
                'avoid',
                'Avoid repeats for 24 hours',
                'Applies to Discover and automatic suggestions.'
              )}
              {toggle('familyFilter', 'Hide tagged explicit tracks', 'Untagged tracks can still appear.')}
              <Range
                label="Discovery mix"
                min={0}
                max={100}
                step={5}
                value={p.discovery}
                suffix="% new"
                change={discovery => update({ discovery })}
              />
              <Text style={s.section}>Preferred languages</Text>
              <View style={s.wrap}>
                {languages.map(name => (
                  <Chip
                    key={name}
                    label={name}
                    selected={p.languages.includes(name)}
                    onPress={() =>
                      update({
                        languages: p.languages.includes(name)
                          ? p.languages.filter(s => s !== name)
                          : [...p.languages, name],
                      })
                    }
                  />
                ))}
              </View>
              {go('Clear hidden songs', () => update({ blocked: [] }), String(p.blocked.length))}
              {p.artists.map(a => (
                <View key={a}>
                  {go(a, () => update({ artists: p.artists.filter(x => x !== a) }), 'Unblock')}
                </View>
              ))}
            </>
          )}
          {page === 'Performance' && (
            <>
              {toggle(
                'dataSaver',
                'Data saver',
                'Limit the queue and request up to 96 kbps on adaptive streams.'
              )}
              {toggle(
                'adaptive',
                'Adaptive quality',
                'Prefer up to 128 kbps on metered networks. Fixed streams keep their original bitrate.'
              )}
              <View style={s.wrap}>
                {[0, 96, 128, 192, 320].map(quality => (
                  <Chip
                    key={quality}
                    label={quality ? quality + ' kbps' : 'Auto'}
                    selected={quality === p.quality}
                    onPress={() => update({ quality })}
                  />
                ))}
              </View>
              {toggle('preload', 'Prepare upcoming tracks', runtime.ahead + ' upcoming tracks at a time.')}
              {toggle('recovery', 'Retry on network recovery')}
              {toggle('autoBattery', 'Save battery at 15%')}
              {toggle('batterySaver', 'Battery saver')}
              {toggle('lowMemory', 'Low memory', 'Smaller queue, fewer effects and less frequent updates.')}
              <Text style={s.section}>Artwork cache</Text>
              <Range
                label="Clear above"
                value={p.cacheMB}
                min={10}
                max={2040}
                step={10}
                suffix=" MB"
                change={cacheMB => update({ cacheMB })}
              />
              {go('Clear images', () => refresh(true), cache === null ? 'Unknown' : formatMB(cache))}
            </>
          )}
          {page === 'Library & privacy' && (
            <>
              {toggle('privateMode', 'Private listening', 'Pause new history and resume-point updates.')}
              {toggle('resume', 'Remember queue and position')}
              {toggle('protect', 'Confirm playlist deletion', 'Family mode always asks for confirmation.')}
              {go(
                'Device lock',
                async () => {
                  try {
                    if (await tools?.authenticate()) update({ lock: !p.lock });
                  } catch {
                    Alert.alert('Set a device passcode before enabling the lock.');
                  }
                },
                p.lock ? 'On' : 'Off'
              )}
              <Text style={s.detail}>
                Lock on launch or after 15 seconds away. Playback and system media controls remain
                available.
              </Text>
              {go(
                'Clear history',
                () => confirm('Clear listening history?', 'Your playlists will stay intact.', forget),
                String(heard.length)
              )}
              <Text style={s.section}>Library protection</Text>
              {toggle(
                'autoBackup',
                'Keep a previous copy',
                'Save the previous library before each change.'
              )}
              {go('Undo last library change', () => restoreLibrary())}
              {go('Export playlists and settings', () => file(true))}
              {go('Restore JSON backup', () => file(false))}
              {go(
                'Remove duplicates',
                () => {
                  if (duplicateCount)
                    confirm(
                      'Remove duplicates?',
                      'Keep one copy per track in each playlist.',
                      () => void replace(sanitizeLibrary(lists))
                    );
                },
                String(duplicateCount)
              )}
              {go('Check unavailable tracks', repair)}
            </>
          )}
          {page === 'Diagnostics' && (
            <>
              <Text style={s.section}>KODA · Android</Text>
              <Text style={s.detail}>
                {[
                  device.online ? 'Connected' : 'No validated internet',
                  device.metered ? 'Metered' : 'Unmetered',
                  device.route,
                  device.sound,
                  'Queue · ' + TrackPlayer.getQueue().length,
                  'Playback · ' + TrackPlayer.getPlaybackState(),
                  'Battery · ' + (device.battery < 0 ? 'Unknown' : device.battery + '%'),
                  'Image cache · ' + (cache === null ? 'Unknown' : formatMB(cache)),
                  'Library · ' + lists.length + ' playlists',
                  runtime.lean ? 'Reduced resource use' : 'Standard resource use',
                ].join('\n')}
              </Text>
              {go(
                'Check for updates on GitHub',
                () =>
                  void Linking.openURL('https://github.com/Laukik25/KODA-music-streamer/releases').catch(
                    () => Alert.alert('Unable to open browser')
                  )
              )}
            </>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}
export const s = StyleSheet.create({
  sheet: { flex: 1, paddingTop: 44, paddingHorizontal: 20, backgroundColor: '#070709' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 42,
    paddingVertical: 7,
    gap: 6,
  },
  chip: {
    backgroundColor: '#202027',
    borderRadius: 22,
    paddingVertical: 12,
    paddingHorizontal: 15,
    justifyContent: 'center',
  },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 12 },
  title: { color: 'white', fontWeight: '800', fontSize: 20, flexShrink: 1 },
  label: { color: '#f5f5fa', fontWeight: '600', fontSize: 16, flexShrink: 1 },
  detail: { color: '#aeafb9', fontSize: 14, lineHeight: 21, marginVertical: 7 },
  section: { fontSize: 18, color: 'white', fontWeight: '700', marginTop: 22, marginBottom: 10 },
  card: { backgroundColor: '#151518', borderRadius: 20, padding: 18, paddingVertical: 19, marginTop: 9 },
  swatch: { width: 39, height: 39, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
