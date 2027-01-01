import React from 'react';
import { View, Text, Pressable } from 'react-native';

// Keep navigation and playback available if one piece of catalog data fails to render.
export class SearchBoundary extends React.Component<
  {
    reset: () => void;
    children: React.ReactNode;
  },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <View style={{ padding: 26, gap: 14 }}>
        <Text style={{ fontWeight: '700', fontSize: 20, color: 'white' }}>
          Search couldn't display these results.
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            this.props.reset();
            this.setState({ failed: false });
          }}
          style={{ borderRadius: 16, backgroundColor: '#26262e', padding: 16 }}
        >
          <Text style={{ fontWeight: '700', color: 'white' }}>Clear search and try again</Text>
        </Pressable>
      </View>
    );
  }
}
