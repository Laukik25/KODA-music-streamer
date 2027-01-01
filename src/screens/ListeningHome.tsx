import { suggest, vocabulary, voiceIntent, names } from '../utils/search';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Cover, IconButton, ui } from '../components/MusicUI';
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
type Shelf = 'For you' | 'Moods' | 'Recent';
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
  const [shelf, selectShelf] = useState<Shelf>('For you');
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
    if (!list.length) return search();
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
  const favourite = lists.find(l => l.id === p.favourite)?.songs.filter(s => allowed(s, p)) ?? [];
  const picks = big && favourite.length ? favourite : mix.length ? mix : liked.length ? liked : library;
  const recents = local
    .map(row => row.song)
    .filter(s => allowed(s, p))
    .slice(0, 20);
  const primary = activeSong ?? picks[0];
  const greeting =
    hour < 5 ? 'Late night' : hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const categories: Shelf[] = big ? ['For you', 'Recent'] : ['For you', 'Moods', 'Recent'];
  const section = categories.includes(shelf) ? shelf : 'For you';
  const head = (title: string, action?: string, press?: () => void) => (
    <View style={[s.row, { marginTop: 8 }]}>
      <Text style={[s.title, { fontSize: 19 }]} numberOfLines={1}>
        {title}
      </Text>
      {action && (
        <Pressable onPress={press} hitSlop={8}>
          <Text style={{ color: accent, fontWeight: '700' }}>{action}</Text>
        </Pressable>
      )}
    </View>
  );
  return (
    <View style={{ flex: 1 }}>
      <View style={[s.row, { paddingHorizontal: 20, marginBottom: 4 }]}>
        <Text style={[ui.heading, { fontSize: 26 }]} numberOfLines={1}>
          {greeting}
        </Text>
        <Pressable
          accessibilityLabel="Choose listening mode"
          onPress={settings}
          style={[
            ui.row,
            {
              backgroundColor: '#1d1d24',
              paddingVertical: 10,
              paddingHorizontal: 13,
              borderRadius: 22,
              gap: 6,
            },
          ]}
        >
          <Ionicons name="options-outline" color={accent} size={16} />
          <Text style={{ color: 'white', fontWeight: '600' }}>{p.mode}</Text>
          <Ionicons name="chevron-down" size={13} color="#aaa" />
        </Pressable>
      </View>
      <View
        style={{
          flexDirection: 'row',
          gap: 18,
          paddingHorizontal: 20,
          borderBottomWidth: 1,
          borderColor: '#26262f',
        }}
      >
        {categories.map(tag => (
          <Pressable
            key={tag}
            accessibilityRole="tab"
            accessibilityState={{ selected: section === tag }}
            onPress={() => selectShelf(tag)}
            style={{
              paddingVertical: 12,
              borderBottomWidth: 2,
              borderColor: section === tag ? accent : 'transparent',
            }}
          >
            <Text style={[ui.title, { fontSize: 15, color: section === tag ? '#fff' : '#9c9cab' }]}>
              {tag}
            </Text>
          </Pressable>
        ))}
      </View>
      <ScrollView
        key={section}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 110, paddingTop: 12 }}
        showsVerticalScrollIndicator={false}
      >
        {!device.online && <Text style={s.detail}>Connect to the internet to stream.</Text>}
        {section === 'For you' ? (
          <>
            <LinearGradient
              colors={p.mode === 'Sleep' ? ['#161620', '#121219'] : [accent + '42', '#201d2a', '#15151e']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={{ padding: 17, borderRadius: 24, gap: 12 }}
            >
              <View style={ui.row}>
                <Text style={[ui.eyebrow, { flex: 1, color: '#f3eef6' }]}>
                  {activeSong
                    ? isPlaying
                      ? 'NOW PLAYING'
                      : 'CONTINUE LISTENING'
                    : picks.length
                      ? 'YOUR MIX'
                      : 'GET STARTED'}
                </Text>
                <IconButton icon="mic-outline" label="Voice commands" color="#fff" press={voice} />
              </View>
              <Pressable
                style={ui.row}
                onPress={() => (activeSong ? expand() : picks.length ? start(picks) : search())}
              >
                <Cover accent={accent} size={p.compact ? 60 : 78} uri={primary?.artwork} />
                <View style={ui.text}>
                  <Text style={[ui.title, { fontSize: 21, lineHeight: 26 }]} numberOfLines={2}>
                    {primary?.title || 'Find your first song'}
                  </Text>
                  <Text style={[ui.caption, { fontSize: 14 }]} numberOfLines={1}>
                    {primary?.artist || 'Search by title or artist'}
                  </Text>
                </View>
              </Pressable>
              {activeSong ? (
                <View style={[ui.row, { justifyContent: 'center', gap: 26, marginTop: 4 }]}>
                  <IconButton label="Previous song" icon="play-skip-back" press={() => skip('prev')} />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={isPlaying ? 'Pause' : 'Play'}
                    onPress={togglePlay}
                    style={{ padding: 14, borderRadius: 36, backgroundColor: accent }}
                  >
                    <Ionicons name={isPlaying ? 'pause' : 'play'} color="#08080c" size={big ? 34 : 24} />
                  </Pressable>
                  <IconButton label="Next song" icon="play-skip-forward" press={() => skip('next')} />
                </View>
              ) : (
                <Chip
                  selected
                  label={picks.length ? 'Play mix' : 'Search music'}
                  onPress={() => (picks.length ? start(picks) : search())}
                />
              )}
            </LinearGradient>
            {(timer > 0 || ['Study', 'Gym', 'Sleep', 'Party'].includes(p.mode)) && (
              <View style={s.wrap}>
                {timer > 0 ? (
                  <Chip label={formatTime(remaining) + ' · Cancel timer'} onPress={() => startTimer(0)} />
                ) : p.mode === 'Sleep' ? (
                  <Chip
                    label="Sleep in 30 min"
                    onPress={() => {
                      if (!activeSong) return Alert.alert('Start playback first');
                      TrackPlayer.sleepAfterTime(1800, { fadeOutSeconds: p.sleepFade });
                      Alert.alert('Sleep timer set');
                    }}
                  />
                ) : p.mode === 'Party' ? (
                  <Chip label="Shuffle party queue" onPress={() => start(picks, true)} />
                ) : (
                  <Chip
                    label={(p.mode === 'Study' ? 'Focus · ' + p.focus : 'Workout · ' + p.workout) + ' min'}
                    onPress={() => startTimer(p.mode === 'Study' ? p.focus : p.workout)}
                  />
                )}
                {['Gym', 'Study'].includes(p.mode) && (
                  <Chip
                    label={p.mode === 'Gym' ? 'Workout music' : 'Instrumentals'}
                    onPress={() => {
                      selectShelf('Moods');
                      void find(p.mode === 'Gym' ? 'workout' : 'instrumental');
                    }}
                  />
                )}
              </View>
            )}
            {!!picks.length && (
              <>
                {head(
                  big && favourite.length ? 'Favourites' : mix.length ? 'Daily mix' : 'Your library',
                  'Shuffle',
                  () => start(picks, true)
                )}
                {picks.slice(0, 5).map(song => render(song, picks))}
              </>
            )}
            {!big && !!visible.length && !selectedMood && (
              <>
                {head(source, 'Play all', () => start(visible))}
                {visible.slice(0, 4).map(song => render(song, visible))}
              </>
            )}
            {!!liked.length && !big && (
              <Pressable
                onPress={() => start(liked, true)}
                style={[ui.row, ui.card, { gap: 12, marginTop: 12 }]}
              >
                <Ionicons name="heart" color={accent} size={21} />
                <Text style={[ui.title, { flex: 1 }]}>Shuffle liked songs</Text>
                <Ionicons name="shuffle" color={accent} size={20} />
              </Pressable>
            )}
          </>
        ) : section === 'Moods' ? (
          <>
            {head('Choose a mood')}
            <Text style={[ui.caption, { marginBottom: 15 }]}>
              Find music for the moment. Your listening mode stays the same.
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {[
                ...new Set([
                  hint,
                  'workout',
                  'instrumental',
                  'chill',
                  'dance',
                  'acoustic',
                  'romantic',
                  'focus',
                ]),
              ].map((m, i) => (
                <Pressable
                  key={m}
                  accessibilityRole="button"
                  accessibilityState={{ selected: selectedMood === m }}
                  onPress={() => find(m)}
                  style={{
                    width: '48%',
                    minHeight: 64,
                    justifyContent: 'center',
                    borderRadius: 17,
                    padding: 15,
                    backgroundColor: ['#292646', '#402733', '#173534', '#24324c'][i % 4],
                    borderWidth: 1,
                    borderColor: selectedMood === m ? accent : 'transparent',
                  }}
                >
                  <Text style={ui.title}>{m[0].toUpperCase() + m.slice(1)}</Text>
                </Pressable>
              ))}
            </View>
            {busy && <Text style={s.detail}>Finding music…</Text>}
            {!!notice && (
              <Pressable onPress={() => find(selectedMood)}>
                <Text style={s.detail}>{notice} Tap to retry.</Text>
              </Pressable>
            )}
            {!!visible.length && (
              <>
                {head(source, 'Play all', () => start(visible))}
                {visible.slice(0, 10).map(song => render(song, visible))}
              </>
            )}
          </>
        ) : (
          <>
            {head('Recently played', recents.length ? 'Play all' : undefined, () => start(recents))}
            {recents.length ? (
              recents.map(song => render(song, recents))
            ) : (
              <Text style={s.detail}>
                {p.privateMode
                  ? 'History is hidden in private mode.'
                  : 'Your recent tracks will appear here.'}
              </Text>
            )}
            {!big && !!forgotten.length && (
              <>
                {head('Rediscover your likes', 'Shuffle', () => start(forgotten, true))}
                {forgotten.slice(0, 5).map(song => render(song, forgotten))}
              </>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}
