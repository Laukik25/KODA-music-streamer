import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, Pressable, Text } from 'react-native';
import TrackPlayer, { Event, PlaybackState, useIsPlaying, usePlaybackState } from '@rntp/player';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Song } from '../types';
import { MusicService } from '../services/MusicService';
import { practiceEnabled, resolveTestTrack } from '../services/testTracks';
import { setupPlayer } from '../services/TrackPlayerSetup';
import { usePrefs } from './Preferences';
import { allowed, cleanSong, eligible, shuffle } from '../utils/discovery';
import { snapshot, Snapshot } from '../utils/backup';
import { createQueue, songFromItem } from '../services/PlayerService';

interface PlayerContextType {
  activeSong: Song | null;
  activePlaylist: Song[];
  waiting: Song[];
  skipped: number;
  removeUpcoming: (id?: string) => void;
  retryQueue: () => void;
  isPlaying: boolean;
  playSong: (song: Song, contextList: Song[], fromSearch?: boolean) => Promise<void>;
  togglePlay: () => void;
  skip: (direction: 'next' | 'prev') => void;
  playNext: (song: Song) => Promise<void>;
  reorderQueue: (id: string, action: 'top' | 'bottom' | 'move', targetId?: string) => void;
  jumpTo: (id: string) => void;
}

type Props = { children: React.ReactNode };
const PlayerContext = createContext<PlayerContextType | undefined>(undefined);
const reportError = (message: string) => Alert.alert('KODA', message);

function control(action: () => void) {
  try {
    action();
  } catch {
    reportError('Could not control playback. Try again.');
  }
}

// RNTP hooks read native state on their first render. Mount them only after setup.
export function PlayerProvider({ children }: Props) {
  const [status, setStatus] = useState<'waiting' | 'ready' | 'failed'>('waiting');
  useEffect(() => {
    if (status !== 'waiting') return;
    const start = () => {
      try {
        setupPlayer();
        setStatus('ready');
      } catch {
        setStatus('failed');
      }
    };
    if (AppState.currentState === 'active') return start();
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') start();
    });
    return () => sub.remove();
  }, [status]);

  if (status === 'waiting') return null;
  if (status === 'failed') {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={() => setStatus('waiting')}
        style={{ flex: 1, backgroundColor: '#050505', justifyContent: 'center', alignItems: 'center' }}
      >
        <Text style={{ color: 'white' }}>Audio unavailable. Tap to retry.</Text>
      </Pressable>
    );
  }
  return <ReadyPlayer>{children}</ReadyPlayer>;
}

function ReadyPlayer({ children }: Props) {
  const [activeSong, setActiveSong] = useState<Song | null>(null);
  const [activePlaylist, setActivePlaylist] = useState<Song[]>([]);
  const [waiting, setWaiting] = useState<Song[]>([]);
  const [skipped, setSkipped] = useState(0);
  const playing = useIsPlaying();
  const state = usePlaybackState();
  const [bufferingPlay, setBufferingPlay] = useState(false);
  const isPlaying = playing || (state === PlaybackState.Buffering && bufferingPlay);
  const { p, runtime, device, remember, heard } = usePrefs();
  const live = useRef({ p, runtime, heard });
  live.current = { p, runtime, heard };
  const resume = useRef<Snapshot | null>(null);
  const retry = useRef(false);
  const errors = useRef(0);
  const queue = useMemo(
    () =>
      createQueue(
        TrackPlayer,
        practiceEnabled
          ? {
              getSongDetails: async id => resolveTestTrack(id) ?? MusicService.getSongDetails(id),
              getRecommendations: id => MusicService.getRecommendations(id),
              search: query => MusicService.search(query),
            }
          : MusicService,
        reportError,
        {
          changed: (rows, count) => {
            setWaiting(rows);
            setSkipped(count);
          },
          ahead: () => live.current.runtime.ahead,
          allow: song => allowed(song, live.current.p),
          radio: rows => {
            const { p, heard } = live.current;
            return shuffle(eligible(rows, p, heard, Date.now()), p.smart);
          },
          start: (_, position) => {
            resume.current = null;
            retry.current = false;
            errors.current = 0;
            if (position > 0) TrackPlayer.seekTo(position);
          },
        }
      ),
    []
  );

  useEffect(() => {
    control(() => TrackPlayer.setPlaybackSpeed(p.speed));
  }, [p.speed, activeSong?.id]);
  useEffect(() => {
    if (!device.online || !retry.current || !p.recovery) return;
    retry.current = false;
    if (TrackPlayer.getPlaybackState() === PlaybackState.Error && TrackPlayer.getActiveMediaItem()) {
      control(() => {
        TrackPlayer.retry();
        TrackPlayer.play();
      });
    }
  }, [device.online, p.recovery]);
  useEffect(() => {
    if (p.privateMode || !playing || !activeSong || !activePlaylist.length) return;
    remember(activeSong);
  }, [playing, activeSong?.id, p.privateMode, !!activePlaylist.length]);
  useEffect(() => {
    const rows = TrackPlayer.getQueue().map(songFromItem);
    const current = TrackPlayer.getActiveMediaItemIndex();
    queue.prune();
    if (current === null) return;
    for (let i = rows.length - 1; i >= 0; i--) {
      if (i !== current && !allowed(rows[i], p)) TrackPlayer.removeMediaItem(i);
    }
    if (rows[current] && !allowed(rows[current], p)) {
      TrackPlayer.pause();
      const index = TrackPlayer.getActiveMediaItemIndex();
      if (index !== null) TrackPlayer.removeMediaItem(index);
      setActiveSong(null);
    }
    void queue.refill();
  }, [p.blocked.join('|'), p.artists.join('|'), p.mode, p.familyFilter, runtime.ahead]);
  useEffect(() => {
    if (!p.resume || p.privateMode) {
      resume.current = null;
      if (!p.resume)
        void Promise.all(
          ['KODA_QUEUE_V1', 'LAST_PLAYED_SONG'].map(key => AsyncStorage.removeItem(key))
        ).catch(() => {});
      return;
    }
    const save = () => {
      if (live.current.p.privateMode || !live.current.p.resume) return;
      const item = TrackPlayer.getActiveMediaItem();
      if (!item?.mediaId) return;
      const index = TrackPlayer.getActiveMediaItemIndex() ?? 0;
      const queueItems = [
        ...TrackPlayer.getQueue()
          .slice(index, index + 250)
          .map(songFromItem),
        ...queue.remaining(250),
      ];
      const data = snapshot(queueItems, item.mediaId, TrackPlayer.getProgress().position);
      if (data) void AsyncStorage.setItem('KODA_QUEUE_V1', JSON.stringify(data)).catch(() => {});
    };
    const sub = AppState.addEventListener('change', state => {
      if (state !== 'active') save();
    });
    const id = playing ? setInterval(save, 15000) : undefined;
    save();
    return () => {
      clearInterval(id);
      sub.remove();
    };
  }, [queue, p.resume, p.privateMode, playing, activeSong?.id, activePlaylist, waiting]);

  useEffect(() => {
    let mounted = true;
    const sync = () => {
      const item = TrackPlayer.getActiveMediaItem();
      setActivePlaylist(TrackPlayer.getQueue().map(songFromItem));
      if (item) setActiveSong(songFromItem(item));
      else if (!TrackPlayer.getQueue().length)
        setActiveSong(prev => (prev && allowed(prev, live.current.p) ? prev : null));
    };

    const transition = TrackPlayer.addEventListener(Event.MediaItemTransition, () => {
      sync();
      void queue.refill();
    });
    const changed = TrackPlayer.addEventListener(Event.QueueChanged, sync);
    const error = TrackPlayer.addEventListener(Event.PlaybackError, () => {
      setBufferingPlay(false);
      retry.current =
        live.current.p.recovery && ++errors.current <= 2 && !!TrackPlayer.getActiveMediaItem();
      reportError('Playback interrupted. Check your connection and press play to retry.');
    });
    const foreground = AppState.addEventListener('change', next => {
      if (next === 'active') {
        sync();
        setBufferingPlay(TrackPlayer.isPlaying());
        void queue.refill();
      }
    });
    sync();
    // The Android MediaController connects asynchronously on a warm service restart.
    const refresh = setTimeout(sync, 500);
    Promise.all([AsyncStorage.getItem('LAST_PLAYED_SONG'), AsyncStorage.getItem('KODA_QUEUE_V1')])
      .then(entries => {
        if (
          !mounted ||
          live.current.p.privateMode ||
          !live.current.p.resume ||
          TrackPlayer.getActiveMediaItem()
        )
          return;
        const raw = entries[0];
        if (entries[1]) {
          try {
            const saved = JSON.parse(entries[1]);
            if (
              Array.isArray(saved.queue) &&
              typeof saved.song?.id === 'string' &&
              saved.queue.length <= 250
            ) {
              const rows: Song[] = saved.queue.filter(
                (s: Song) =>
                  typeof s?.id === 'string' &&
                  typeof s.title === 'string' &&
                  typeof s.artist === 'string' &&
                  allowed(s, live.current.p)
              );
              const data = snapshot(rows, saved.song.id, saved.position);
              if (data) {
                resume.current = data;
                setActiveSong(data.song);
                return;
              }
            }
          } catch {
            /* Fall back to the existing last-track key. */
          }
        }
        if (!mounted || !raw || TrackPlayer.getActiveMediaItem()) return;
        const song = JSON.parse(raw);
        if (song?.id && typeof song.title === 'string' && typeof song.artist === 'string') {
          if (allowed(song, live.current.p) && !String(song.id).startsWith('koda-test-'))
            setActiveSong(previous => previous ?? cleanSong(song));
        }
      })
      .catch(() => console.warn('KODA could not read the last track.'));
    return () => {
      mounted = false;
      clearTimeout(refresh);
      transition.remove();
      changed.remove();
      error.remove();
      foreground.remove();
      queue.cancel();
    };
  }, [queue]);

  useEffect(() => {
    if (playing) setBufferingPlay(true);
    else if (state !== PlaybackState.Buffering) setBufferingPlay(false);
  }, [playing, state]);

  useEffect(() => {
    if (!activeSong || !activePlaylist.length || p.privateMode || !p.resume) return;
    // Re-resolve on play after a cold start. Stream URLs can expire.
    AsyncStorage.setItem('LAST_PLAYED_SONG', JSON.stringify({ ...activeSong, url: '' })).catch(() =>
      console.warn('KODA could not save the last track.')
    );
  }, [activeSong?.id, activeSong?.title]);

  const playSong = useCallback(
    (song: Song, list: Song[], fromSearch = false) => {
      setBufferingPlay(true);
      if (!allowed(song, live.current.p)) {
        reportError('This song is hidden by your settings.');
        return Promise.resolve();
      }
      return queue.select(
        song,
        list.filter(s => allowed(s, live.current.p)),
        fromSearch
      );
    },
    [queue]
  );

  const togglePlay = useCallback(
    () =>
      control(() => {
        if (!TrackPlayer.getActiveMediaItem()) {
          if (activeSong && resume.current?.song.id === activeSong.id) {
            const saved = resume.current;
            void queue.select(activeSong, saved.queue, false, saved.position, false);
          } else if (activeSong) void playSong(activeSong, [activeSong]);
          return;
        }
        retry.current = false;
        const current = TrackPlayer.getPlaybackState();
        if (TrackPlayer.isPlaying() || (current === PlaybackState.Buffering && bufferingPlay)) {
          setBufferingPlay(false);
          TrackPlayer.pause();
        } else {
          if (current === PlaybackState.Ended) TrackPlayer.seekTo(0);
          if (current === PlaybackState.Error || current === PlaybackState.Idle) TrackPlayer.retry();
          setBufferingPlay(true);
          TrackPlayer.play();
        }
      }),
    [activeSong, bufferingPlay, playSong]
  );

  const skip = useCallback(
    (direction: 'next' | 'prev') =>
      control(() => {
        if (direction === 'next') TrackPlayer.skipToNext();
        else TrackPlayer.skipToPrevious();
      }),
    []
  );

  const jumpTo = useCallback(
    (id: string) =>
      control(() => {
        const index = TrackPlayer.getQueue().findIndex(item => item.mediaId === id);
        if (index < 0) {
          const rows = queue.remaining();
          const song = rows.find(row => row.id === id);
          if (song) void queue.select(song, rows, false, 0, false);
          return;
        }
        TrackPlayer.skipToIndex(index);
        TrackPlayer.play();
      }),
    [queue]
  );

  const value = useMemo<PlayerContextType>(
    () => ({
      activeSong,
      activePlaylist,
      waiting,
      skipped,
      retryQueue: () => void queue.refill(),
      removeUpcoming: id => control(() => queue.remove(id)),
      isPlaying,
      playSong,
      togglePlay,
      skip,
      jumpTo,
      playNext: song => (allowed(song, live.current.p) ? queue.playNext(song) : Promise.resolve()),
      reorderQueue: (id, action, targetId) => control(() => queue.reorder(id, action, targetId)),
    }),
    [activeSong, activePlaylist, waiting, skipped, isPlaying, playSong, togglePlay, skip, jumpTo, queue]
  );

  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>;
}

export function usePlayer() {
  const context = useContext(PlayerContext);
  if (!context) throw new Error('usePlayer must be used within a PlayerProvider');
  return context;
}
