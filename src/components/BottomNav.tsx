import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
export type Tab = 'home' | 'search' | 'library';
type Props = { currentTab: Tab; onTabSelect: (tab: Tab) => void; accentColor: string };
export function BottomNav({ currentTab, onTabSelect, accentColor }: Props) {
  return (
    <View
      style={{
        position: 'absolute',
        bottom: 24,
        left: 24,
        right: 24,
        backgroundColor: '#18181c',
        borderRadius: 32,
        height: 62,
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      {(['home', 'search', 'library'] as const).map(tab => {
        const active = currentTab === tab;
        const color = active ? accentColor : '#b6b7c1';
        return (
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            key={tab}
            onPress={() => onTabSelect(tab)}
            style={{ flex: 1, alignItems: 'center', justifyContent: 'center', height: 60 }}
          >
            <Ionicons
              name={tab === 'home' ? 'home-outline' : tab === 'search' ? 'search' : 'albums-outline'}
              size={23}
              color={color}
            />
            <Text style={{ color, fontWeight: '600', marginTop: 3, fontSize: 12 }}>
              {tab[0].toUpperCase() + tab.slice(1)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
