import React, { useEffect, useRef } from 'react';
import { Animated, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { usePrefs } from '../contexts/Preferences';

export function Transition({ children, scene }: { children: React.ReactNode; scene: string }) {
  const { runtime } = usePrefs();
  const value = useRef(new Animated.Value(runtime.motion ? 0 : 1)).current;
  const last = useRef<string | null>(null);
  useEffect(() => {
    const changed = last.current !== scene;
    last.current = scene;
    if (!runtime.motion || !changed) {
      value.setValue(1);
      return;
    }
    value.setValue(0);
    const fade = Animated.timing(value, { toValue: 1, duration: 175, useNativeDriver: true });
    fade.start();
    return () => fade.stop();
  }, [scene, runtime.motion]);
  return (
    <Animated.View
      style={{
        flex: 1,
        opacity: value,
        transform: [{ translateY: value.interpolate({ inputRange: [0, 1], outputRange: [7, 0] }) }],
      }}
    >
      {children}
    </Animated.View>
  );
}

export function Cover({ uri, accent, size = 48 }: { uri?: string; accent: string; size?: number }) {
  const { runtime } = usePrefs();
  const style = { width: size, height: size, borderRadius: size * 0.21 };
  return uri ? (
    <Image
      source={{ uri }}
      fadeDuration={runtime.motion ? 180 : 0}
      style={[style, { backgroundColor: '#202126' }]}
    />
  ) : (
    <View
      style={[style, { backgroundColor: accent + '22', alignItems: 'center', justifyContent: 'center' }]}
    >
      <Ionicons name="musical-notes" color={accent} size={size * 0.46} />
    </View>
  );
}

export function IconButton({
  icon,
  label,
  press,
  color = '#c6c6d1',
  disabled = false,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  press: () => void;
  color?: string;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={press}
      style={({ pressed }) => ({
        width: 42,
        height: 44,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.2 : pressed ? 0.55 : 1,
      })}
    >
      <Ionicons name={icon} size={21} color={color} />
    </Pressable>
  );
}

export function Chip({
  label,
  press,
  color,
  selected = false,
  disabled = false,
}: {
  label: string;
  press: () => void;
  color: string;
  selected?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={press}
      style={({ pressed }) => ({
        paddingHorizontal: 15,
        paddingVertical: 10,
        borderRadius: 24,
        backgroundColor: selected ? color : '#212126',
        opacity: disabled ? 0.35 : pressed ? 0.68 : 1,
      })}
    >
      <Text style={{ color: selected ? '#08080a' : '#eeeef2', fontWeight: '700', fontSize: 14 }}>
        {label}
      </Text>
    </Pressable>
  );
}

export const ui = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  title: { fontSize: 16, color: '#fafafa', fontWeight: '700' },
  caption: { fontSize: 13, color: '#acacb9', marginTop: 3 },
  eyebrow: { fontSize: 11, fontWeight: '800', letterSpacing: 1.8, color: '#adadbd' },
  heading: { fontSize: 30, fontWeight: '900', letterSpacing: -1, color: '#fff' },
  input: {
    flex: 1,
    color: '#fff',
    fontSize: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 46,
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#19191e',
    borderRadius: 16,
    paddingHorizontal: 6,
  },
  text: { flex: 1, marginLeft: 12 },
  card: { backgroundColor: '#17171c', borderRadius: 18, padding: 14 },
});
