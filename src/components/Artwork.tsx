import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Image, View, Text } from 'react-native';
import { usePrefs } from '../contexts/Preferences';

function Bars({ color }: { color: string }) {
  const wave = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(wave, { toValue: 1, duration: 1650, useNativeDriver: true, easing: Easing.linear })
    );
    loop.start();
    return () => loop.stop();
  }, []);
  return (
    <View
      pointerEvents="none"
      style={{ height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 }}
    >
      {Array.from({ length: 23 }, (_, i) => (
        <Animated.View
          key={i}
          style={{
            height: 28,
            width: 4,
            borderRadius: 3,
            backgroundColor: color,
            transform: [
              {
                scaleY: wave.interpolate({
                  inputRange: [0, 0.25, 0.5, 0.75, 1],
                  outputRange: [0, 1, 2, 3, 0].map(j => 0.15 + Math.abs(Math.sin(i * 35 + j * 1.4)) * 0.85),
                }),
              },
            ],
          }}
        />
      ))}
    </View>
  );
}
export function Artwork({
  size,
  uri,
  playing,
  color,
}: {
  size: number;
  uri: string;
  playing: boolean;
  color: string;
}) {
  const { p, runtime, active } = usePrefs();
  const spin = useRef(new Animated.Value(0)).current;
  const rotating = p.skin === 'Vinyl' && playing && runtime.motion && active;
  useEffect(() => {
    if (!rotating) return;
    const loop = Animated.loop(
      Animated.timing(spin, { toValue: 1, duration: 16000, useNativeDriver: true, easing: Easing.linear })
    );
    loop.start();
    return () => loop.stop();
  }, [rotating]);
  const d = Math.max(16, (size * p.art) / 100);
  const cover = (width: number, radius: number) => (
    <Image
      source={{ uri }}
      resizeMode="cover"
      style={{ width, height: width, borderRadius: radius, backgroundColor: '#19191f' }}
    />
  );
  return (
    <View pointerEvents="none" style={{ alignItems: 'center' }}>
      {p.mode === 'Sleep' ? (
        <Text style={{ color: '#666', fontSize: 13, letterSpacing: 4 }}>S L E E P</Text>
      ) : p.skin === 'Vinyl' ? (
        <Animated.View
          style={{
            height: d,
            width: d,
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: d / 2,
            backgroundColor: '#151519',
            borderWidth: 2,
            borderColor: '#444448',
            transform: [
              { rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) },
            ],
          }}
        >
          {[0.92, 0.86, 0.8, 0.74, 0.68, 0.62, 0.56].map(scale => (
            <View
              key={scale}
              style={{
                position: 'absolute',
                height: d * scale,
                width: d * scale,
                borderRadius: d,
                borderWidth: 1,
                borderColor: '#2e2e32',
              }}
            />
          ))}
          {cover(d * 0.5, d)}
          <View
            style={{
              position: 'absolute',
              backgroundColor: '#08080a',
              width: 12,
              height: 12,
              borderRadius: 6,
            }}
          />
        </Animated.View>
      ) : p.skin === 'Retro' ? (
        <View
          style={{
            width: d,
            height: d * 0.68,
            backgroundColor: '#DECEB0',
            borderRadius: 14,
            padding: 14,
            justifyContent: 'space-between',
          }}
        >
          <Text style={{ fontWeight: '900', color: '#352d2b', letterSpacing: 3 }}>KODA / A</Text>
          <View
            style={{
              backgroundColor: '#232124',
              borderRadius: 12,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-around',
              paddingVertical: 8,
            }}
          >
            {cover(d * 0.22, d)}
            <View style={{ backgroundColor: color, width: d * 0.18, height: 4 }} />
            {cover(d * 0.22, d)}
          </View>
          <View style={{ height: 9, backgroundColor: '#d85832' }} />
        </View>
      ) : (
        cover(p.skin === 'Minimal' ? d * 0.66 : d, p.skin === 'Aurora' ? 32 : 12)
      )}
      {(p.visualizer || p.mode === 'Party') && playing && active && runtime.motion && (
        <Bars color={color} />
      )}
    </View>
  );
}
