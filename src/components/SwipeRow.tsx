import React, { useMemo, useRef } from 'react';
import { Animated, PanResponder, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { usePrefs } from '../contexts/Preferences';
import { usePlayer } from '../contexts/PlayerContext';
import type { Song } from '../types';

export function SwipeRow({ song, children }: { song: Song; children: React.ReactNode }) {
  const { p, pulse } = usePrefs();
  const { playNext } = usePlayer();
  const x = useRef(new Animated.Value(0)).current;
  const reset = () => Animated.spring(x, { toValue: 0, useNativeDriver: true, bounciness: 0 }).start();
  const handlers = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, g) =>
          p.swipeQueue && g.numberActiveTouches === 1 && g.dx > 22 && g.dx > 2 * Math.abs(g.dy),
        onPanResponderMove: (_, g) => x.setValue(Math.max(0, Math.min(g.dx, 92))),
        onPanResponderRelease: (_, g) => {
          if (g.dx >= 76 && g.dx > 2 * Math.abs(g.dy)) {
            pulse();
            void playNext(song);
          }
          reset();
        },
        onPanResponderTerminate: reset,
      }),
    [p.swipeQueue, p.haptic, song, playNext]
  );
  return (
    <View {...handlers.panHandlers}>
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: 12,
          top: 12,
          opacity: x.interpolate({ inputRange: [0, 55], outputRange: [0, 1], extrapolate: 'clamp' }),
        }}
      >
        <Ionicons name="return-down-forward" color={p.accent} size={24} />
      </Animated.View>
      <Animated.View style={{ transform: [{ translateX: x }] }}>{children}</Animated.View>
    </View>
  );
}
