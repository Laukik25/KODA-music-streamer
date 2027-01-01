import { suggest, vocabulary, voiceIntent, names } from '../utils/search';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Cover } from '../components/MusicUI';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import TrackPlayer from '@rntp/player';
import { tools, usePrefs } from '../contexts/Preferences';
import { usePlayer } from '../contexts/PlayerContext';
import { MusicService } from '../services/MusicService';
import { Chip, s } from '../components/Settings';
import { allowed, daily, dedupe, mood, shuffle } from '../utils/discovery';
import { formatTime } from '../utils/timeFormat';
import { SwipeRow } from '../components/SwipeRow';
import { modes } from '../utils/preferences';
import type { Playlist, Song } from '../types';

type Props = {
  lists: Playlist[];
  search: (term?: string) => void;
  open: (song: Song) => void;
  expand: () => void;
  settings: () => void;
  accent: string;
};
export function ListeningHome({ lists, search, open, expand, settings, accent }: Props) {
  const { p, device, heard, update, timer, startTimer, active } = usePrefs();
  const { playSong, skip, activeSong, isPlaying, togglePlay } = usePlayer();
  const [remaining, setRemaining] = useState(0);
  const [newSongs, setNewSongs] = useState<Song[]>([]);
  const [busy, setBusy] = useState(false);
  const [source, setSource] = useState('');
  const generation = useRef(0);
  const [notice, setNotice] = useState('');
  const [selectedMood, setMood] = useState('');
  const manual = useRef(false);
  const previousMode = useRef(p.mode);
  const automatic = useRef(0);
  const visible = useMemo(() => dedupe(newSongs).filter(song => allowed(song, p)), [newSongs, p]);
  const hour = new Date().getHours();
  const local = p.privateMode ? [] : heard;
  const library = useMemo(() => dedupe(lists.flatMap(l => l.songs)).filter(x => allowed(x, p)), [lists, p]);
  const liked = lists.find(l => l.id === 'liked')?.songs.filter(x => allowed(x, p)) ?? [];
  const now = Date.now();
  const last = new Map(local.map(r => [r.song.id, r.at]));
  const forgotten = liked.filter(s => (last.get(s.id) || 0) < now - 30 * 86400000);
  const hint =
    p.mode === 'Gym'
      ? 'workout'
      : p.mode === 'Study'
        ? 'instrumental'
        : p.mode === 'Sleep'
          ? 'calm'
          : p.mode === 'Party'
            ? 'dance'
            : mood(local, new Date());
  const mix = useMemo(
    () => daily([...library, ...local.map(r => r.song)], newSongs, p, local, Date.now()),
    [library, newSongs, p, heard]
  );
  const big = p.mode === 'Family' || p.mode === 'Driving';
  const start = (rows: Song[], randomize = false) => {
    const list = randomize ? shuffle(rows, p.smart) : rows;
    if (!list.length)
      return Alert.alert('No tracks yet', 'Search for music or change your discovery filters.');
    void playSong(list[0], list);
  };
  const find = async (term: string) => {
    manual.current = true;
    const token = ++generation.current;
    setBusy(true);
    setNotice('');
    setMood(term);
    try {
      const query = [p.languages[0], term, 'music'].filter(Boolean).join(' ');
      let rows = await MusicService.searchTracks(query);
      if (token !== generation.current) return;
      if (!rows.length) rows = await MusicService.search(term);
      if (token !== generation.current) return;
      if (rows.some(s => allowed(s, p))) {
        setNewSongs(rows);
        setSource(term[0].toUpperCase() + term.slice(1));
      } else setNotice('No new picks for ' + term + '. Try a different mood.');
    } catch {
      if (token === generation.current) setNotice('Could not refresh this mood. Tap to retry.');
    } finally {
      if (token === generation.current) setBusy(false);
    }
  };
  const candidate = liked[0] ?? local[0]?.song;
  const candidateId = candidate?.catalogId ?? (candidate?.source ? undefined : candidate?.id);
  useEffect(() => {
    if (!candidateId || p.dataSaver || p.lowMemory || !device.online || p.privateMode || manual.current)
      return;
    const token = ++automatic.current;
    const timer = setTimeout(() => {
      if (manual.current) return;
      void MusicService.getRecommendations(candidateId)
        .then(rows => {
          if (token !== automatic.current || manual.current || !rows.length) return;
          setNewSongs(rows);
          setSource('Similar to ' + candidate.title);
        })
        .catch(() => {});
    }, 250);
    return () => {
      clearTimeout(timer);
      automatic.current++;
    };
  }, [candidateId, p.privateMode, p.dataSaver, p.lowMemory, device.online]);
  useEffect(() => {
    if (p.privateMode) {
      setNewSongs([]);
      setSource('');
      setNotice('');
      setBusy(false);
      generation.current++;
      manual.current = false;
      automatic.current++;
    }
  }, [p.privateMode]);
  useEffect(() => {
    if (previousMode.current === p.mode) return;
    previousMode.current = p.mode;
    generation.current++;
    setBusy(false);
    setMood('');
    setNotice('');
  }, [p.mode]);
  useEffect(
    () => () => {
      generation.current++;
      automatic.current++;
    },
    []
  );
  useEffect(() => {
    if (!timer || !active) return;
    const tick = () => setRemaining(Math.max(0, Math.ceil((timer - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [timer, active]);

  async function voice() {
    try {
      const result = (await tools?.listen())?.toLowerCase().trim();
      if (!result) return;
      if (['next', 'skip', 'previous', 'back'].includes(result))
        return skip(result === 'next' || result === 'skip' ? 'next' : 'prev');
      if (['play', 'resume', 'pause', 'stop'].includes(result)) {
        if (isPlaying !== ['play', 'resume'].includes(result)) togglePlay();
        return;
      }
      const { query, artist, searchOnly } = voiceIntent(result);
      if (searchOnly) {
        search(query);
        return;
      }
      const fixed = suggest(
        query,
        vocabulary([...liked, ...(p.privateMode ? [] : heard.map(h => h.song))], 'All')
      );
      let rows = await MusicService.search(query);
      if (artist) {
        rows = rows.filter(s => names(s.artist).some(n => n.toLowerCase().includes(artist.toLowerCase())));
        if (!rows.length) {
          search(artist);
          return;
        }
      }
      if (!rows.length && fixed) rows = await MusicService.search(fixed);
      const choices = rows.filter(s => allowed(s, p));
      if (choices.length) start(choices);
      else search(query);
    } catch {
      Alert.alert('Voice search unavailable', 'Check the speech service on your device.');
    }
  }
  const render = (song: Song, rows: Song[]) => (
    <SwipeRow key={song.id} song={song}>
      <Pressable
        accessibilityRole="button"
        key={song.id}
        style={[s.row, { paddingVertical: p.compact ? 4 : 9 }]}
        onLongPress={() => open(song)}
        onPress={() => void playSong(song, rows)}
      >
        <Cover uri={song.artwork} size={p.compact ? 42 : 52} accent={accent} />
        <View style={{ flex: 1, marginHorizontal: 9 }}>
          <Text style={[s.label, { fontSize: big ? 19 : 16 }]} numberOfLines={1}>
            {song.title}
          </Text>
          <Text style={{ color: '#a7a7b3', marginTop: 4 }} numberOfLines={1}>
            {song.artist}
          </Text>
        </View>
        <Pressable accessibilityLabel="Song options" hitSlop={12} onPress={() => open(song)}>
          <Ionicons name="ellipsis-horizontal" color="#bbb" size={22} />
        </Pressable>
      </Pressable>
    </SwipeRow>
  );
  const quick = () =>
    start(lists.find(l => l.id === p.favourite)?.songs.filter(s => allowed(s, p)) ?? liked, true);
  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: 20 }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingVertical: 6 }}
        >
          {modes.map(mode => (
            <Chip
              key={mode}
              label={mode}
              selected={mode === p.mode}
              onPress={() => {
                if (mode !== p.mode) {
                  setNotice('');
                  update({ mode });
                }
              }}
            />
          ))}
        </ScrollView>
      </View>
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 125 }}
        showsVerticalScrollIndicator={false}
      >
        <View style={s.row}>
          <Text style={[s.title, { fontSize: 28, letterSpacing: -1 }]}>
            {hour < 5
              ? 'Late night'
              : hour < 12
                ? 'Good morning'
                : hour < 17
                  ? 'Good afternoon'
                  : 'Good evening'}
          </Text>
          <Pressable
            accessibilityLabel="Choose listening mode"
            onPress={settings}
            style={[s.chip, { paddingHorizontal: 12 }]}
          >
            <Text style={{ color: accent, fontWeight: '700' }}>{p.mode}</Text>
          </Pressable>
        </View>
        {!device.online && <Text style={s.detail}>Connect to the internet to stream.</Text>}
        <LinearGradient
          colors={p.mode === 'Sleep' ? ['#000', '#000'] : [accent + '42', '#17171C']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{ padding: 20, borderRadius: 26, marginVertical: 12 }}
        >
          <Text style={{ color: accent, fontSize: 11, fontWeight: '800', letterSpacing: 2 }}>
            {p.mode === 'Family' ? 'FAVOURITES' : p.mode === 'Driving' ? 'ON THE ROAD' : 'YOUR DAILY MIX'}
          </Text>
          <Pressable onPress={activeSong ? expand : () => search()}>
            <Text style={[s.title, { fontSize: 26, marginVertical: 10 }]} numberOfLines={2}>
              {activeSong?.title || (mix.length ? 'Discover today' : 'Find your first track')}
            </Text>
            <Text style={{ color: '#d3d3da', fontSize: 15 }} numberOfLines={1}>
              {activeSong?.artist ||
                (mix.length ? mix.length + ' picks for you' : 'Search, like a track and build a mix')}
            </Text>
          </Pressable>
          {activeSong && (
            <View style={[s.row, { marginTop: 14, justifyContent: 'space-evenly' }]}>
              {(['prev', 'toggle', 'next'] as const).map(action => (
                <Pressable
                  accessibilityLabel={action}
                  key={action}
                  style={{
                    padding: 14,
                    borderRadius: 48,
                    backgroundColor: action === 'toggle' ? accent : '#ffffff15',
                  }}
                  onPress={() => (action === 'toggle' ? togglePlay() : skip(action))}
                >
                  <Ionicons
                    size={big ? 38 : 26}
                    color={action === 'toggle' ? 'black' : 'white'}
                    name={
                      action === 'toggle'
                        ? isPlaying
                          ? 'pause'
                          : 'play'
                        : action === 'prev'
                          ? 'play-skip-back'
                          : 'play-skip-forward'
                    }
                  />
                </Pressable>
              ))}
            </View>
          )}
          <View style={[s.wrap, { marginBottom: 0 }]}>
            <Chip
              selected
              label={big ? 'Play favourites' : mix.length ? 'Play mix' : 'Search music'}
              onPress={() => (big ? quick() : mix.length ? start(mix) : search())}
            />
            <Chip label="Voice" onPress={voice} />
            {!big && !!liked.length && <Chip label="Shuffle likes" onPress={() => start(liked, true)} />}
          </View>
        </LinearGradient>
        {(p.mode === 'Study' || p.mode === 'Gym' || p.mode === 'Sleep' || !!timer) && (
          <View style={s.wrap}>
            {timer ? (
              <Chip label={formatTime(remaining) + ' · Cancel'} onPress={() => startTimer(0)} />
            ) : p.mode === 'Sleep' ? (
              <Chip
                label="Sleep in 30 min"
                onPress={() => {
                  if (!activeSong) return Alert.alert('Start playback first');
                  TrackPlayer.sleepAfterTime(1800, { fadeOutSeconds: p.sleepFade });
                  Alert.alert('Sleep timer set');
                }}
              />
            ) : (
              <Chip
                label={
                  p.mode === 'Study' ? 'Focus · ' + p.focus + ' min' : 'Workout · ' + p.workout + ' min'
                }
                onPress={() => startTimer(p.mode === 'Study' ? p.focus : p.workout)}
              />
            )}
          </View>
        )}
        {p.mode === 'Gym' && (
          <Chip label="Find workout music" onPress={() => find('high energy workout')} />
        )}
        {p.mode === 'Study' && (
          <Chip label="Find instrumentals" onPress={() => find('instrumental focus')} />
        )}
        {p.mode === 'Party' && (
          <Chip label="Shuffle party queue" onPress={() => start(mix.length ? mix : library, true)} />
        )}
        {!big && (
          <>
            <View style={s.row}>
              <Text style={s.section}>For this moment</Text>
              {busy && <Text style={s.detail}>Finding music…</Text>}
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8, paddingVertical: 6 }}
            >
              {[
                ...new Set([hint, 'workout', 'instrumental', 'chill', 'dance', 'acoustic', 'romantic']),
              ].map(m => (
                <Chip
                  key={m}
                  selected={(selectedMood || hint) === m}
                  label={m[0].toUpperCase() + m.slice(1)}
                  onPress={() => find(m)}
                />
              ))}
            </ScrollView>
            {!!notice && (
              <Pressable onPress={() => find(selectedMood)}>
                <Text style={s.detail}>{notice}</Text>
              </Pressable>
            )}
            {!!visible.length && (
              <>
                <Text style={s.section}>{source}</Text>
                {visible.slice(0, 4).map(x => render(x, visible))}
              </>
            )}
            {!!mix.length && (
              <>
                <Text style={s.section}>Discover today</Text>
                {mix.slice(0, 5).map(x => render(x, mix))}
              </>
            )}
          </>
        )}
        {big && liked.slice(0, 6).map(x => render(x, liked))}
        {!big && !!forgotten.length && (
          <>
            <Text style={s.section}>Rediscover your likes</Text>
            <Chip label="Play rediscovered tracks" onPress={() => start(forgotten, true)} />
            {forgotten.slice(0, 3).map(x => render(x, forgotten))}
          </>
        )}
        {!p.privateMode && !!local.length && (
          <>
            <Text style={s.section}>Recently played</Text>
            {local
              .filter(h => allowed(h.song, p))
              .slice(0, 5)
              .map(x => render(x.song, [x.song]))}
          </>
        )}
      </ScrollView>
    </View>
  );
}
