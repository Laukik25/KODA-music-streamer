import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Pressable,
  Text,
  StyleSheet,
  FlatList,
  Animated,
  Dimensions,
  TouchableOpacity,
  ScrollView,
  Image,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Song } from '../types';
import { LyricLine } from '../services/MusicService';
import { usePrefs } from '../contexts/Preferences';
import { activeAt, wordTiming } from '../utils/words';
import { Chip, Range } from './Settings';
import { Theme } from '../theme';

const { height, width } = Dimensions.get('window');

interface Props {
  activeSong: Song | null;
  lyrics: LyricLine[];
  lyricsLoading: boolean;
  position: number;
  onSeek: (time: number) => void;
  isPlaying: boolean;
  accentColor: string;
  onClose: () => void;
  skip: (dir: 'next' | 'prev') => void;
  togglePlay: () => void;
}

export const SpicyLyrics = ({
  activeSong,
  lyrics,
  lyricsLoading,
  position,
  onSeek,
  isPlaying,
  accentColor,
  onClose,
  skip,
  togglePlay,
}: Props) => {
  const { p, update, runtime } = usePrefs();
  const [tuning, setTuning] = useState(false);
  const backToLive = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const shift =
    activeSong && Object.hasOwn(p.offsets, activeSong.id) ? p.offsets[activeSong.id] : p.lyricShift;
  const timed = useMemo(
    () =>
      lyrics.map((line, i) => ({
        ...line,
        ...wordTiming(line, lyrics[i + 1]?.time ?? activeSong?.duration),
      })),
    [lyrics, activeSong?.duration]
  );
  const flatListRef = useRef<FlatList<(typeof timed)[number]>>(null);
  const backgroundPulse = useRef(new Animated.Value(1)).current;
  const [manualScroll, setManualScroll] = useState(false);

  useEffect(() => {
    if (!runtime.motion) return;
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(backgroundPulse, { toValue: 1.15, duration: 15000, useNativeDriver: true }),
        Animated.timing(backgroundPulse, { toValue: 1.0, duration: 15000, useNativeDriver: true }),
      ])
    );
    animation.start();
    return () => animation.stop();
  }, [runtime.motion]);

  const backgroundScale = backgroundPulse.interpolate({
    inputRange: [1, 1.15],
    outputRange: [2.0, 2.3],
  });

  const adjustedPosition = position - shift;
  const activeLyricIndex = activeAt(timed, adjustedPosition);
  const current = timed[activeLyricIndex];
  const word = current ? activeAt(current.words, adjustedPosition) : -1;
  const resumeFollow = () => {
    clearTimeout(backToLive.current);
    backToLive.current = setTimeout(() => setManualScroll(false), 3000);
  };
  useEffect(() => () => clearTimeout(backToLive.current), []);
  useEffect(() => {
    setManualScroll(false);
    setTuning(false);
  }, [activeSong?.id]);
  useEffect(() => {
    if (manualScroll || activeLyricIndex < 0 || lyrics[0]?.time < 0) return;
    flatListRef.current?.scrollToIndex({
      index: activeLyricIndex,
      animated: runtime.motion,
      viewPosition: 0.34,
    });
  }, [activeLyricIndex, manualScroll, tuning, runtime.motion]);

  if (!activeSong) return null;

  return (
    <View style={styles.container}>
      {!runtime.lean && p.mode !== 'Sleep' && !!activeSong.artwork && (
        <Animated.Image
          source={{ uri: activeSong.artwork }}
          style={[StyleSheet.absoluteFill, { opacity: 0.7, transform: [{ scale: backgroundScale }] }]}
          blurRadius={36}
        />
      )}

      {/* Deep overlay to make the lyrics pop elegantly */}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.7)' }]} />

      <View style={styles.lyricsHeader}>
        <TouchableOpacity onPress={onClose} style={styles.iconBtn}>
          <Ionicons name="chevron-down" size={36} color="#FFF" />
        </TouchableOpacity>
        <Pressable
          accessibilityLabel="Adjust lyrics"
          onPress={() => setTuning(v => !v)}
          style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 8,
            padding: 9,
          }}
        >
          <Text style={{ fontSize: 13, color: '#ccc' }}>
            {lyrics[0]?.time === -1
              ? 'Plain lyrics'
              : !p.words
                ? 'Line timing'
                : current?.estimated
                  ? 'Estimated words'
                  : 'Word timing'}
          </Text>
          <Ionicons name="options" color={accentColor} size={23} />
        </Pressable>
      </View>
      {tuning && (
        <View style={{ paddingHorizontal: 22, backgroundColor: '#111116' }}>
          <Range
            label="Text size"
            min={18}
            max={44}
            step={1}
            value={p.lyricSize}
            change={lyricSize => update({ lyricSize })}
          />
          {lyrics[0]?.time !== -1 && (
            <Range
              label="Delay for this track"
              min={-10}
              max={10}
              step={0.1}
              value={shift}
              suffix=" s"
              change={v => update({ offsets: { ...p.offsets, [activeSong.id]: v } })}
            />
          )}
          <View style={{ flexDirection: 'row', gap: 8, marginVertical: 8 }}>
            <Chip
              label={p.words ? 'Word by word' : 'By line'}
              selected={p.words}
              onPress={() => update({ words: !p.words })}
            />
            <Chip
              label="Reset timing"
              onPress={() => update({ offsets: { ...p.offsets, [activeSong.id]: 0 } })}
            />
          </View>
        </View>
      )}
      <View style={styles.lyricsStage}>
        {lyricsLoading ? (
          <View style={styles.centerBox}>
            <Ionicons name="musical-notes-outline" size={40} color="rgba(255,255,255,0.3)" />
            <Text style={styles.lyricsEmptyText}>Loading Lyrics...</Text>
          </View>
        ) : lyrics?.length > 0 ? (
          lyrics[0]?.time === -1 ? (
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollPadding}>
              <Text
                style={[styles.staticLyricText, { fontSize: p.lyricSize, lineHeight: p.lyricSize * 1.4 }]}
              >
                {lyrics.map(l => l.text).join('\n')}
              </Text>
            </ScrollView>
          ) : (
            <FlatList<(typeof timed)[number]>
              ref={flatListRef}
              data={timed}
              extraData={[activeLyricIndex, word, p.lyricSize, p.words]}
              keyExtractor={(item, index) => `${index}-${item.time}`}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.scrollPadding}
              onScrollBeginDrag={() => {
                clearTimeout(backToLive.current);
                setManualScroll(true);
              }}
              onScrollEndDrag={resumeFollow}
              onMomentumScrollEnd={resumeFollow}
              onScrollToIndexFailed={info => {
                flatListRef.current?.scrollToOffset({
                  offset: info.averageItemLength * info.index,
                  animated: false,
                });
              }}
              renderItem={({ item, index }) => {
                const isActive = index === activeLyricIndex;

                return (
                  <TouchableOpacity
                    style={styles.lyricLineBase}
                    onPress={() => {
                      setManualScroll(false);
                      onSeek(Math.max(0, item.time + shift));
                    }}
                  >
                    <Text
                      style={[
                        isActive ? styles.lyricActive : styles.lyricInactive,
                        {
                          fontSize: p.lyricSize,
                          lineHeight: p.lyricSize * 1.35,
                          textShadowColor: 'transparent',
                        },
                      ]}
                    >
                      {isActive && p.words
                        ? item.words.map((w, j) => (
                            <Text
                              key={j}
                              onPress={() => onSeek(Math.max(0, w.time + shift))}
                              style={{
                                color: j === word ? accentColor : j < word ? 'white' : '#9a9aa4',
                                textDecorationLine: j === word ? 'underline' : 'none',
                              }}
                            >
                              {w.text}
                            </Text>
                          ))
                        : item.text}
                    </Text>
                  </TouchableOpacity>
                );
              }}
            />
          )
        ) : (
          <View style={styles.centerBox}>
            <Ionicons name="search-outline" size={40} color="rgba(255,255,255,0.3)" />
            <Text style={styles.lyricsEmptyText}>No lyrics available for this track.</Text>
          </View>
        )}
      </View>

      <View style={styles.floatingControls}>
        <TouchableOpacity activeOpacity={0.95} onPress={onClose} style={styles.lyricsMiniControls}>
          <Image source={{ uri: activeSong.artwork }} style={styles.miniArtwork} />
          <View style={{ flex: 1, paddingRight: 10 }}>
            <Text numberOfLines={1} style={styles.lyricsMiniTitle}>
              {activeSong.title}
            </Text>
            <Text numberOfLines={1} style={styles.lyricsMiniArtist}>
              {activeSong.artist}
            </Text>
          </View>
          <View style={styles.controlActions}>
            <TouchableOpacity
              onPress={() => skip('prev')}
              hitSlop={{ top: 15, bottom: 15, left: 15, right: 15 }}
            >
              <Ionicons name="play-skip-back" size={22} color="#FFF" />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={togglePlay}
              style={[styles.lyricsMiniPlayBtn, { backgroundColor: accentColor }]}
            >
              <Ionicons
                name={isPlaying ? 'pause' : 'play'}
                size={20}
                color={Theme.colors.background}
                style={{ marginLeft: isPlaying ? 0 : 2 }}
              />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => skip('next')}
              hitSlop={{ top: 15, bottom: 15, left: 15, right: 15 }}
            >
              <Ionicons name="play-skip-forward" size={22} color="#FFF" />
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, width: '100%', backgroundColor: '#000' },
  lyricsStage: { flex: 1 },
  lyricsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 10,
  },
  iconBtn: { padding: 8, marginLeft: -8 },
  centerBox: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scrollPadding: { paddingVertical: height * 0.35, paddingHorizontal: 24 },

  lyricLineBase: { marginBottom: 25, width: '100%' },
  lyricActive: {
    color: '#FFFFFF',
    fontSize: 34,
    fontWeight: '900',
    letterSpacing: -0.5,
    lineHeight: 42,
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 15,
    textAlign: 'left',
  },
  lyricInactive: {
    color: 'rgba(255,255,255,0.4)',
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: -0.5,
    lineHeight: 36,
    textAlign: 'left',
  },

  staticLyricText: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '700',
    lineHeight: 38,
    textAlign: 'left',
    opacity: 0.9,
  },
  lyricsEmptyText: {
    color: 'rgba(255,255,255,0.6)',
    fontSize: 16,
    textAlign: 'center',
    marginTop: 15,
    fontWeight: '600',
  },

  floatingControls: { position: 'absolute', bottom: 35, left: 15, right: 15 },
  lyricsMiniControls: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(20, 20, 25, 0.65)',
    padding: 10,
    paddingHorizontal: 12,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  miniArtwork: { width: 44, height: 44, borderRadius: 16, marginRight: 12 },
  lyricsMiniTitle: { color: '#FFF', fontSize: 15, fontWeight: '800', marginBottom: 2 },
  lyricsMiniArtist: { color: 'rgba(255,255,255,0.6)', fontSize: 13, fontWeight: '600' },
  controlActions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  lyricsMiniPlayBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
