import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Alert, AppState, Pressable, Text } from 'react-native';
import TrackPlayer, { Event, PlaybackState, useIsPlaying, usePlaybackState } from '@rntp/player';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Song } from '../types';
import { MusicService } from '../services/MusicService';
import { practiceEnabled, resolveTestTrack } from '../services/testTracks';
import { setupPlayer } from '../services/TrackPlayerSetup';
import { createQueue, songFromItem } from '../services/PlayerService';

interface PlayerContextType {
  activeSong: Song | null;
  activePlaylist: Song[];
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
      <Pressable accessibilityRole="button" onPress={() => setStatus('waiting')}
        style={{ flex: 1, backgroundColor: '#050505', justifyContent: 'center', alignItems: 'center' }}>
        <Text style={{ color: 'white' }}>Audio unavailable. Tap to retry.</Text>
      </Pressable>
    );
  }
  return <ReadyPlayer>{children}</ReadyPlayer>;
}

function ReadyPlayer({ children }: Props) {
  const [activeSong, setActiveSong] = useState<Song | null>(null);
  const [activePlaylist, setActivePlaylist] = useState<Song[]>([]);
  const playing = useIsPlaying();
  const state = usePlaybackState();
  const [bufferingPlay, setBufferingPlay] = useState(false);
  const isPlaying = playing || (state === PlaybackState.Buffering && bufferingPlay);
  const queue = useMemo(() => createQueue(TrackPlayer, practiceEnabled ? {
    getSongDetails: async id => resolveTestTrack(id) ?? MusicService.getSongDetails(id),
    getRecommendations: id => MusicService.getRecommendations(id),
    search: query => MusicService.search(query),
  } : MusicService, reportError), []);

  useEffect(() => {
    let mounted = true;
    const sync = () => {
      const item = TrackPlayer.getActiveMediaItem();
      setActivePlaylist(TrackPlayer.getQueue().map(songFromItem));
      if (item) setActiveSong(songFromItem(item));
    };

    const transition = TrackPlayer.addEventListener(Event.MediaItemTransition, () => {
      sync();
      void queue.refill();
    });
    const changed = TrackPlayer.addEventListener(Event.QueueChanged, sync);
    const error = TrackPlayer.addEventListener(Event.PlaybackError, () => {
      setBufferingPlay(false);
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
    AsyncStorage.getItem('LAST_PLAYED_SONG').then(raw => {
      if (!mounted || !raw || TrackPlayer.getActiveMediaItem()) return;
      const song = JSON.parse(raw);
      if (song?.id && typeof song.title === 'string' && typeof song.artist === 'string') {
        setActiveSong(previous => previous ?? { ...song, id: String(song.id), url: '' });
      }
    }).catch(() => console.warn('KODA could not read the last track.'));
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
    if (!activeSong || !activePlaylist.length) return;
    // Re-resolve on play after a cold start. Stream URLs can expire.
    AsyncStorage.setItem('LAST_PLAYED_SONG', JSON.stringify({ ...activeSong, url: '' }))
      .catch(() => console.warn('KODA could not save the last track.'));
  }, [activeSong?.id, activeSong?.title]);

  const playSong = useCallback((song: Song, list: Song[], fromSearch = false) => {
    setBufferingPlay(true);
    return queue.select(song, list, fromSearch);
  }, [queue]);

  const togglePlay = useCallback(() => control(() => {
    if (!TrackPlayer.getActiveMediaItem()) {
      if (activeSong) void playSong(activeSong, [activeSong]);
      return;
    }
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
  }), [activeSong, bufferingPlay, playSong]);

  const skip = useCallback((direction: 'next' | 'prev') => control(() => {
    if (direction === 'next') TrackPlayer.skipToNext();
    else TrackPlayer.skipToPrevious();
  }), []);

  const jumpTo = useCallback((id: string) => control(() => {
    const index = TrackPlayer.getQueue().findIndex(item => item.mediaId === id);
    if (index < 0) return;
    TrackPlayer.skipToIndex(index);
    TrackPlayer.play();
  }), []);

  const value = useMemo<PlayerContextType>(() => ({
    activeSong, activePlaylist, isPlaying, playSong, togglePlay, skip, jumpTo,
    playNext: queue.playNext,
    reorderQueue: (id, action, targetId) => control(() => queue.reorder(id, action, targetId)),
  }), [activeSong, activePlaylist, isPlaying, playSong, togglePlay, skip, jumpTo, queue]);

  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>;
}

export function usePlayer() {
  const context = useContext(PlayerContext);
  if (!context) throw new Error('usePlayer must be used within a PlayerProvider');
  return context;
}
