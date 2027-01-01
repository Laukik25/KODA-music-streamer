import React, { useState, useRef, useEffect, useMemo } from 'react';
import { 
  View, Text, Image, TouchableOpacity, StyleSheet, Modal, 
  Dimensions, Animated, PanResponder, ScrollView
} from 'react-native';
import Slider from '@react-native-community/slider';
import { Ionicons } from '@expo/vector-icons';
import TrackPlayer, { RepeatMode } from '@rntp/player';
import { Theme } from '../theme';
import { usePlayer } from '../contexts/PlayerContext';
import { MusicService, LyricLine } from '../services/MusicService';
import { practiceEnabled } from '../services/testTracks';
import { testClipIndex } from '../utils/testClip';
import { SleepTimer } from '../components/SleepTimer';
import { artworkGesture } from '../utils/playerGesture';
import { formatTime, seconds, seekPosition } from '../utils/timeFormat';
import { SpicyLyrics } from '../components/SpicyLyrics';

const { width, height } = Dimensions.get('window');
const ARTWORK_SIZE = Math.min(width - 48, height * 0.45);

interface Props {
  visible: boolean;
  onClose: () => void;
  accentColor: string;
  isLiked: boolean;
  onToggleLike: () => void;
}

export const FullScreenPlayer = ({ visible, onClose, accentColor, isLiked, onToggleLike }: Props) => {
  const { activeSong, activePlaylist, isPlaying, togglePlay, skip, jumpTo, reorderQueue } = usePlayer();
  
  const [repeatMode, setRepeatMode] = useState(RepeatMode.Off);
  const [isShuffle, setIsShuffle] = useState(false);
  const [showQueue, setShowQueue] = useState(false);
  
  const [showLyrics, setShowLyrics] = useState(false);
  const [lyrics, setLyrics] = useState<LyricLine[]>([]);
  const [lyricsLoading, setLyricsLoading] = useState(false);
  
  const [isEditing, setIsEditing] = useState(false);
  const [anchoredSongId, setAnchoredSongId] = useState<string | null>(null);

  const [position, setPosition] = useState(0);
  const [trackDuration, setTrackDuration] = useState(seconds(activeSong?.duration));
  const [isSeeking, setIsSeeking] = useState(false);
  const [seekVal, setSeekVal] = useState(0);
  const seekTrack = useRef<string | null>(null);

  useEffect(() => {
    setPosition(0);
    setIsSeeking(false);
    seekTrack.current = null;
    setTrackDuration(seconds(activeSong?.duration));
  }, [activeSong?.id]);

  useEffect(() => {
    if (!visible || !showLyrics || !activeSong) return;
    if (practiceEnabled && testClipIndex(activeSong.id) >= 0) {
      setLyrics([0, 5, 10].map(time => ({ time, text: 'Seek to ' + time + ' seconds' })));
      setLyricsLoading(false);
      return;
    }
    let current = true;
    setLyrics([]);
    setLyricsLoading(true);
    MusicService.getSyncedLyrics(activeSong.title, activeSong.artist, activeSong.id)
      .then(result => { if (current) setLyrics(result); })
      .catch(() => { if (current) setLyrics([]); })
      .finally(() => { if (current) setLyricsLoading(false); });
    return () => { current = false; };
  }, [activeSong?.id, visible, showLyrics]);

  useEffect(() => {
    if (!visible || isSeeking) return;
    const refresh = () => {
      const progress = TrackPlayer.getProgress();
      const duration = seconds(progress.duration) || seconds(activeSong?.duration);
      setTrackDuration(duration);
      setPosition(duration ? seekPosition(progress.position, duration) : seconds(progress.position));
    };
    refresh();
    const timer = setInterval(refresh, isPlaying ? 250 : 1000);
    return () => clearInterval(timer);
  }, [visible, isSeeking, isPlaying, activeSong?.id, activeSong?.duration]);

  useEffect(() => {
    if (!visible) return;
    setIsShuffle(TrackPlayer.isShuffleEnabled());
    setRepeatMode(TrackPlayer.getRepeatMode());
  }, [visible, activeSong?.id]);

  const seek = (value: number) => {
    if (!trackDuration || TrackPlayer.getActiveMediaItem()?.mediaId !== activeSong?.id) return;
    const next = seekPosition(value, trackDuration);
    TrackPlayer.seekTo(next);
    setPosition(next);
  };

  const translateY = useRef(new Animated.Value(height)).current;
  const translateX = useRef(new Animated.Value(0)).current;
  const queueTransition = useRef(new Animated.Value(0)).current;
  const queueDragY = useRef(new Animated.Value(0)).current;
  const artworkBounce = useRef(new Animated.Value(0.95)).current; 
  const heartScale = useRef(new Animated.Value(1)).current;


  useEffect(() => {
    Animated.spring(artworkBounce, { toValue: isPlaying ? 1 : 0.95, friction: 8, tension: 40, useNativeDriver: true }).start();
  }, [isPlaying]);

  useEffect(() => {
    if (visible) { 
      translateY.setValue(height); 
      translateX.setValue(0);
      Animated.spring(translateY, { toValue: 0, useNativeDriver: true, tension: 50, friction: 10 }).start(); 
    } else {
      setShowQueue(false);
      setIsEditing(false);
      setShowLyrics(false);
      queueDragY.setValue(0);
      setAnchoredSongId(null);
    }
  }, [visible]);

  useEffect(() => {
    Animated.timing(queueTransition, { 
      toValue: showQueue ? 1 : 0, 
      duration: 300, 
      useNativeDriver: true 
    }).start();
  }, [showQueue]);

  const handleClose = () => {
    Animated.timing(translateY, { toValue: height, duration: 200, useNativeDriver: true }).start(onClose);
  };

  const handleLikePress = () => {
    onToggleLike();
    Animated.sequence([
      Animated.timing(heartScale, { toValue: 0.7, duration: 50, useNativeDriver: true }),
      Animated.spring(heartScale, { toValue: 1.3, friction: 4, tension: 150, useNativeDriver: true }),
      Animated.spring(heartScale, { toValue: 1, friction: 6, tension: 80, useNativeDriver: true })
    ]).start();
  };

  const handleRepeatToggle = () => {
    const next = repeatMode === RepeatMode.Off ? RepeatMode.All
      : repeatMode === RepeatMode.All ? RepeatMode.One : RepeatMode.Off;
    TrackPlayer.setRepeatMode(next);
    setRepeatMode(next);
  };

  const handleShuffleToggle = () => {
    TrackPlayer.setShuffleEnabled(!isShuffle);
    setIsShuffle(!isShuffle);
  };

  const handleQueueAction = (songId: string, action: 'top' | 'bottom' | 'anchor' | 'drop') => {
    if (action === 'anchor') {
      setAnchoredSongId(anchoredSongId === songId ? null : songId);
    } else if (action === 'drop' && anchoredSongId) {
      reorderQueue(anchoredSongId, 'move', songId);
      setAnchoredSongId(null);
    } else if (action === 'top' || action === 'bottom') {
      reorderQueue(songId, action);
      setAnchoredSongId(null);
    }
  };

  const mainScale = queueTransition.interpolate({ inputRange: [0, 1], outputRange: [1, 0.88] });
  const mainOpacity = queueTransition.interpolate({ inputRange: [0, 1], outputRange: [1, 0.3] });
  const queueTranslateY = queueTransition.interpolate({ inputRange: [0, 1], outputRange: [height, 0] });

  const gesture = useRef(artworkGesture());
  const restore = () => {
    for (const value of [translateX, translateY]) {
      Animated.spring(value, { toValue: 0, useNativeDriver: true, bounciness: 5 }).start();
    }
  };

  // Limit the responder to the artwork. The slider, lyrics and queue own their touches.
  const panResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderGrant: event => {
      gesture.current = artworkGesture();
      gesture.current.sample(event.nativeEvent.touches);
    },
    onPanResponderStart: event => {
      gesture.current.sample(event.nativeEvent.touches);
      if (gesture.current.multi()) {
        translateX.setValue(0);
        translateY.setValue(0);
      }
    },
    onPanResponderMove: (event, { dx, dy }) => {
      gesture.current.sample(event.nativeEvent.touches);
      if (gesture.current.multi()) return;
      const sideways = Math.abs(dx) > Math.abs(dy);
      translateX.setValue(sideways ? dx : 0);
      translateY.setValue(sideways ? 0 : Math.max(0, dy));
    },
    onPanResponderEnd: () => gesture.current.lift(),
    onPanResponderTerminate: restore,
    onPanResponderRelease: (_, { dx, dy }) => {
      const action = gesture.current.finish(dx, dy);
      if (action === 'close') return handleClose();
      restore();
      if (action === 'toggle') togglePlay();
      else if (action === 'next' || action === 'prev') skip(action);
      else if (action === 'queue') setShowQueue(true);
    },
  }), [skip, togglePlay, onClose]);

  const queuePanResponder = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_, gestureState) => gestureState.dy > 10,
    onPanResponderMove: (_, gestureState) => { if (gestureState.dy > 0) queueDragY.setValue(gestureState.dy); },
    onPanResponderRelease: (_, gestureState) => {
      if (gestureState.dy > 120 || gestureState.vy > 0.6) {
        setShowQueue(false);
        setIsEditing(false);
        setAnchoredSongId(null);
        setTimeout(() => queueDragY.setValue(0), 300); 
      } else {
        Animated.spring(queueDragY, { toValue: 0, useNativeDriver: true }).start();
      }
    },
  })).current;

  if (!activeSong) return null;
  const currentIndex = activePlaylist.findIndex(s => String(s.id) === String(activeSong?.id));
  const upcomingSongs = isShuffle ? activePlaylist.filter((_, i) => i !== currentIndex)
    : currentIndex !== -1 ? activePlaylist.slice(currentIndex + 1) : [];

  return (
    <Modal visible={visible} transparent={true} animationType="none" statusBarTranslucent={true} onRequestClose={() => {
      if (showLyrics) setShowLyrics(false);
      else if (showQueue) { setShowQueue(false); setIsEditing(false); setAnchoredSongId(null); }
      else handleClose();
    }}>
      <View style={styles.modalOverlay}>
        <Animated.View style={[styles.container, { transform: [{ translateY }] }]}>
          
          <Animated.View style={{ flex: 1, transform: [{ scale: mainScale }, { translateX }], opacity: mainOpacity }}>
            <View style={styles.swipeHandle} />
            
            <View style={styles.header}>
              <TouchableOpacity onPress={handleClose} style={styles.headerIcon}>
                <Ionicons name="chevron-down" size={32} color={Theme.colors.textPrimary} />
              </TouchableOpacity>
              <View style={styles.headerRightActions}>
                <SleepTimer accentColor={accentColor} />
                <TouchableOpacity accessibilityLabel="Lyrics" onPress={() => setShowLyrics(true)} style={styles.actionBtn}>
                  <Ionicons name="text-outline" size={26} color={Theme.colors.textPrimary} />
                </TouchableOpacity>
                <TouchableOpacity accessibilityLabel="Up next" onPress={() => setShowQueue(!showQueue)} style={styles.actionBtn}>
                  <Ionicons name="reorder-three" size={28} color={showQueue ? accentColor : Theme.colors.textPrimary} />
                </TouchableOpacity>
              </View>
            </View>

            <View style={styles.centerStage} {...panResponder.panHandlers}>
              <Animated.View style={[styles.artworkContainer, { transform: [{ scale: artworkBounce }] }]}>
                <Image source={{ uri: activeSong.artwork }} style={styles.artwork} />
              </Animated.View>
            </View>

            <View style={styles.lowerPanel}>
              <View style={styles.infoRow}>
                <View style={styles.textColumn}>
                  <Text style={styles.title} numberOfLines={1}>{activeSong.title}</Text>
                  <Text style={styles.artist} numberOfLines={1}>{activeSong.artist}</Text>
                </View>
                <TouchableOpacity onPress={handleLikePress} activeOpacity={1} style={{ padding: 10 }} hitSlop={{ top: 20, bottom: 20, left: 20, right: 20 }}>
                  <Animated.View style={{ transform: [{ scale: heartScale }] }}>
                    <Ionicons name={isLiked ? "heart" : "heart-outline"} size={32} color={isLiked ? accentColor : Theme.colors.textSecondary} />
                  </Animated.View>
                </TouchableOpacity>
              </View>

              <View style={styles.sliderContainer}>
                <Slider 
                  style={styles.slider} minimumValue={0} maximumValue={trackDuration || 1} disabled={!trackDuration || currentIndex < 0}
                  value={isSeeking ? seekVal : position} 
                  onSlidingStart={(val) => { seekTrack.current = activeSong.id; setIsSeeking(true); setSeekVal(val); }}
                  onValueChange={setSeekVal}
                  onSlidingComplete={val => {
                    if (seekTrack.current === activeSong.id) seek(val);
                    setIsSeeking(false);
                  }}
                  minimumTrackTintColor={Theme.colors.textPrimary} maximumTrackTintColor={'rgba(255,255,255,0.15)'} thumbTintColor={Theme.colors.textPrimary} 
                />
                <View style={styles.timeRow}>
                  <Text style={styles.timeText}>{formatTime(isSeeking ? seekVal : position)}</Text>
                  <Text style={styles.timeText}>{trackDuration > 0 ? `-${formatTime(trackDuration - (isSeeking ? seekVal : position))}` : '0:00'}</Text>
                </View>
              </View>

              <View style={styles.controlsContainer}>
                <TouchableOpacity accessibilityLabel="Shuffle" accessibilityState={{ selected: isShuffle }} onPress={handleShuffleToggle} style={styles.controlIcon}>
                  <Ionicons name="shuffle" size={22} color={isShuffle ? accentColor : Theme.colors.textSecondary} />
                </TouchableOpacity>
                <TouchableOpacity onPress={() => skip('prev')} style={styles.controlIcon}>
                  <Ionicons name="play-skip-back" size={32} color={Theme.colors.textPrimary} />
                </TouchableOpacity>
                <TouchableOpacity accessibilityLabel={isPlaying ? "Pause" : "Play"} onPress={togglePlay} style={[styles.playBtn, { backgroundColor: accentColor }]}>
                  <Ionicons name={isPlaying ? "pause" : "play"} size={32} color={Theme.colors.background} style={{ marginLeft: isPlaying ? 0 : 3 }} />
                </TouchableOpacity>
                <TouchableOpacity onPress={() => skip('next')} style={styles.controlIcon}>
                  <Ionicons name="play-skip-forward" size={32} color={Theme.colors.textPrimary} />
                </TouchableOpacity>
                <TouchableOpacity accessibilityLabel={"Repeat " + repeatMode} onPress={handleRepeatToggle} style={[styles.controlIcon, styles.repeatBtn]}>
                  <Ionicons name="repeat" size={22} color={repeatMode !== RepeatMode.Off ? accentColor : Theme.colors.textSecondary} />
                  {repeatMode === RepeatMode.One && <View style={styles.repeatBadge}><Text style={[styles.repeatBadgeText, { color: accentColor }]}>1</Text></View>}
                </TouchableOpacity>
              </View>
            </View>
          </Animated.View>

          <Animated.View style={[styles.queueSheet, { transform: [{ translateY: Animated.add(queueTranslateY, queueDragY) }] }]} pointerEvents={showQueue ? 'auto' : 'none'}>
            <View {...queuePanResponder.panHandlers} style={styles.queueDragZone}>
              <View style={styles.queueSwipeHandle} />
              <View style={styles.queueHeaderRow}>
                <Text style={styles.queueHeaderTitle}>{isShuffle ? "Queue" : "Up Next"}</Text>
                
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  {!isShuffle && <TouchableOpacity onPress={() => { setIsEditing(!isEditing); setAnchoredSongId(null); }} style={[styles.editBtn, isEditing && { backgroundColor: accentColor }]}>
                    <Text style={[styles.editBtnText, isEditing && { color: Theme.colors.background }]}>{isEditing ? "Done" : "Edit"}</Text>
                  </TouchableOpacity>}
                  <TouchableOpacity onPress={() => { setShowQueue(false); setIsEditing(false); setAnchoredSongId(null); }} style={styles.closeQueueBtn}>
                    <Ionicons name="close-circle" size={32} color={Theme.colors.textSecondary} />
                  </TouchableOpacity>
                </View>
              </View>
            </View>
            
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 80 }}>
              {upcomingSongs.length > 0 ? upcomingSongs.map((song, idx) => {
                const isAnchored = anchoredSongId === String(song.id);
                const isTarget = isEditing && anchoredSongId && !isAnchored;

                return (
                  <View key={`${song.id}-${idx}`} style={styles.queueItemWrapper}>
                    <TouchableOpacity disabled={isEditing} onPress={() => { jumpTo(song.id); setShowQueue(false); }} style={[styles.queueItemRow, isAnchored && { opacity: 0.5 }]}>
                      <Image source={{ uri: song.artwork }} style={styles.queueArtwork} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.queueItemTitle} numberOfLines={1}>{song.title}</Text>
                        <Text style={styles.queueItemArtist} numberOfLines={1}>{song.artist}</Text>
                      </View>
                    </TouchableOpacity>

                    {isEditing && (
                      <View style={styles.editOverlay}>
                        {!anchoredSongId ? (
                          <>
                            <TouchableOpacity style={styles.actionIconButton} onPress={() => handleQueueAction(String(song.id), 'top')}>
                              <Ionicons name="push-outline" size={20} color={Theme.colors.textPrimary} />
                            </TouchableOpacity>
                            <TouchableOpacity style={styles.actionIconButton} onPress={() => handleQueueAction(String(song.id), 'bottom')}>
                              <Ionicons name="download-outline" size={20} color={Theme.colors.textPrimary} />
                            </TouchableOpacity>
                            <TouchableOpacity style={[styles.actionIconButton, { backgroundColor: accentColor }]} onPress={() => handleQueueAction(String(song.id), 'anchor')}>
                              <Ionicons name="move" size={20} color={Theme.colors.background} />
                            </TouchableOpacity>
                          </>
                        ) : isTarget ? (
                          <TouchableOpacity style={styles.dropZoneBtn} onPress={() => handleQueueAction(String(song.id), 'drop')}>
                            <Ionicons name="arrow-down" size={16} color={Theme.colors.background} />
                            <Text style={styles.dropZoneText}>Drop</Text>
                          </TouchableOpacity>
                        ) : (
                          <TouchableOpacity style={styles.cancelAnchorBtn} onPress={() => handleQueueAction(String(song.id), 'anchor')}>
                            <Text style={styles.cancelAnchorText}>Cancel</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    )}
                  </View>
                );
              }) : (
                 <View style={styles.emptyQueueContainer}>
                  <Text style={styles.queueEmptyText}>End of queue.</Text>
                </View>
              )}
            </ScrollView>
          </Animated.View>

          {showLyrics && (
            <View style={[StyleSheet.absoluteFill, { zIndex: 500, backgroundColor: '#000' }]}>
              <SpicyLyrics 
                activeSong={activeSong} 
                lyrics={lyrics} 
                lyricsLoading={lyricsLoading} 
                position={position}
                onSeek={seek}
                isPlaying={isPlaying} 
                accentColor={accentColor} 
                onClose={() => setShowLyrics(false)} 
                skip={skip} 
                togglePlay={togglePlay} 
              />
            </View>
          )}

        </Animated.View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#000000' },
  container: { flex: 1, backgroundColor: '#000000', paddingTop: 40 },
  swipeHandle: { width: 40, height: 5, backgroundColor: 'rgba(255,255,255,0.3)', borderRadius: 3, alignSelf: 'center', marginBottom: 15 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, marginBottom: 10 },
  headerIcon: { padding: 8 },
  headerRightActions: { flexDirection: 'row', gap: 15, alignItems: 'center' },
  actionBtn: { padding: 8, backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 12 },
  centerStage: { flex: 1, justifyContent: 'center', alignItems: 'center', width: '100%' },
  
  artworkContainer: { shadowColor: '#000', shadowOffset: { width: 0, height: 20 }, shadowOpacity: 0.6, shadowRadius: 40, elevation: 20 },
  artwork: { width: ARTWORK_SIZE, height: ARTWORK_SIZE, borderRadius: 12, backgroundColor: '#111' },
  lowerPanel: { paddingHorizontal: 24, paddingBottom: 50 },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, marginTop: 10 },
  textColumn: { flex: 1, paddingRight: 16 },
  title: { color: Theme.colors.textPrimary, fontSize: 26, fontWeight: '800', marginBottom: 6, letterSpacing: -0.5 },
  artist: { color: Theme.colors.textSecondary, fontSize: 18, fontWeight: '500' },
  sliderContainer: { marginBottom: 20 },
  slider: { width: '100%', height: 40, marginLeft: -10 },
  timeRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: -10, paddingHorizontal: 4 },
  timeText: { color: Theme.colors.textSecondary, fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'] },
  controlsContainer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 10 },
  controlIcon: { padding: 10 },
  playBtn: { width: 68, height: 68, borderRadius: 34, justifyContent: 'center', alignItems: 'center' },
  repeatBtn: { position: 'relative', justifyContent: 'center', alignItems: 'center' },
  repeatBadge: { position: 'absolute', top: 6, left: 24, backgroundColor: Theme.colors.background, borderRadius: 4, paddingHorizontal: 2 },
  repeatBadgeText: { fontSize: 8, fontWeight: 'bold' },

  queueSheet: { position: 'absolute', top: 60, left: 0, right: 0, bottom: 0, backgroundColor: '#0A0A0C', borderTopLeftRadius: 32, borderTopRightRadius: 32, paddingHorizontal: 24, zIndex: 1000, elevation: 24 },
  queueDragZone: { paddingTop: 15, paddingBottom: 10, backgroundColor: 'transparent' },
  queueSwipeHandle: { width: 45, height: 5, backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: 3, alignSelf: 'center', marginBottom: 20 },
  queueHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  queueHeaderTitle: { color: Theme.colors.textPrimary, fontSize: 28, fontWeight: '900', letterSpacing: -0.5 },
  editBtn: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.05)', marginRight: 15 },
  editBtnText: { color: Theme.colors.textPrimary, fontSize: 14, fontWeight: '700' },
  closeQueueBtn: { padding: 5, marginRight: -5 },
  queueItemWrapper: { marginBottom: 16, position: 'relative' },
  queueItemRow: { flexDirection: 'row', alignItems: 'center' },
  queueArtwork: { width: 50, height: 50, borderRadius: 8, marginRight: 15, backgroundColor: '#111' },
  queueItemTitle: { color: Theme.colors.textPrimary, fontSize: 16, fontWeight: '700' },
  queueItemArtist: { color: Theme.colors.textSecondary, fontSize: 14, marginTop: 4 },
  emptyQueueContainer: { alignItems: 'center', marginTop: 40 },
  queueEmptyText: { color: Theme.colors.textSecondary, fontSize: 15, fontWeight: '600', marginTop: 10 },
  
  editOverlay: { position: 'absolute', right: 0, top: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#0A0A0C', paddingLeft: 10 },
  actionIconButton: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.1)', justifyContent: 'center', alignItems: 'center' },
  dropZoneBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#34C759', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20, gap: 6 },
  dropZoneText: { color: '#000', fontSize: 13, fontWeight: '800' },
  cancelAnchorBtn: { paddingHorizontal: 16, paddingVertical: 10, backgroundColor: 'rgba(255,69,58,0.2)', borderRadius: 20 },
  cancelAnchorText: { color: '#FF453A', fontSize: 13, fontWeight: '700' }
});