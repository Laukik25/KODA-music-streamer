import { SwipeRow } from '../components/SwipeRow';
import React from 'react';
import {
  View,
  Text,
  TextInput,
  FlatList,
  Image,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Keyboard,
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Song } from '../types';
import { practiceEnabled, testTracks } from '../services/testTracks';
import { Theme } from '../theme';

function showScreenOffHelp() {
  Alert.alert(
    'Control music while locked',
    'Start playback in KODA. On the lit lock screen, use the media card.\n\n' +
      'On OnePlus, search Settings for “Screen-off gestures” and enable “Music control” if available. ' +
      'With the display off, draw || with two fingers to pause or resume, < for previous or > for next.\n\n' +
      'If the option is missing, use your headset controls.',
    [
      { text: 'Close', style: 'cancel' },
      {
        text: 'Open settings',
        onPress: () => {
          Linking.sendIntent('android.settings.SETTINGS').catch(() => {
            Alert.alert('Open Settings', 'Search for Screen-off gestures in the Settings app.');
          });
        },
      },
    ]
  );
}

interface Props {
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  onSearch: () => void;
  loading: boolean;
  songs: Song[];
  recent: Song[];
  searched: boolean;
  onPlaySong: (song: Song, context: Song[]) => void;
  onOpenAddModal: (song: Song) => void;
  accentColor: string;
  onLongPressSong: (song: Song) => void;
  onImportPlaylist?: (url: string) => void; // Link to the importer logic
}

export const SearchScreen = ({
  searchQuery,
  setSearchQuery,
  onSearch,
  loading,
  songs,
  recent,
  searched,
  onPlaySong,
  accentColor,
  onLongPressSong,
  onImportPlaylist,
}: Props) => {
  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour >= 0 && hour < 5) return 'Good Night';
    if (hour >= 5 && hour < 12) return 'Good Morning';
    if (hour >= 12 && hour < 17) return 'Good Afternoon';
    if (hour >= 17 && hour < 22) return 'Good Evening';
    return 'Good Night';
  };

  const isUrl = searchQuery.trim().startsWith('http');

  // Triggers the URL import process directly from the search bar
  const handleRipAction = () => {
    Keyboard.dismiss();
    if (isUrl && onImportPlaylist) {
      onImportPlaylist(searchQuery.trim());
    }
    setSearchQuery('');
  };

  const renderTrack = ({ item }: { item: Song }) => (
    <SwipeRow song={item}>
      <TouchableOpacity
        style={styles.songRow}
        onPress={() => onPlaySong(item, searchQuery ? songs : recent)}
        onLongPress={() => onLongPressSong(item)}
        delayLongPress={300}
      >
        <Image source={{ uri: item.artwork, cache: 'force-cache' }} style={styles.artwork} />
        <View style={styles.songInfo}>
          <Text style={styles.songTitle} numberOfLines={1}>
            {item.title}
          </Text>
          <Text style={styles.songArtist} numberOfLines={1}>
            {item.artist}
          </Text>
        </View>
        <TouchableOpacity onPress={() => onLongPressSong(item)} style={{ padding: 10 }}>
          <Ionicons name="ellipsis-horizontal" size={20} color={Theme.colors.textSecondary} />
        </TouchableOpacity>
      </TouchableOpacity>
    </SwipeRow>
  );

  return (
    <View style={styles.container}>
      <View
        style={[
          styles.searchContainer,
          isUrl && { borderColor: accentColor, backgroundColor: 'rgba(255, 255, 255, 0.05)' },
        ]}
      >
        <TouchableOpacity onPress={isUrl ? handleRipAction : onSearch} style={styles.searchIconBtn}>
          <Ionicons
            name={isUrl ? 'download-outline' : 'search'}
            size={20}
            color={isUrl ? accentColor : Theme.colors.textSecondary}
          />
        </TouchableOpacity>
        <TextInput
          style={styles.searchInput}
          placeholder="Search for songs, movies, lyrics..."
          placeholderTextColor="rgba(255,255,255,0.3)"
          value={searchQuery}
          onChangeText={setSearchQuery}
          onSubmitEditing={isUrl ? handleRipAction : onSearch}
        />
      </View>

      {searchQuery.length === 0 ? (
        <ScrollView style={styles.dashboard} showsVerticalScrollIndicator={false}>
          <Text style={styles.greetingHeader}>{getGreeting()}</Text>
          {practiceEnabled && (
            <TouchableOpacity
              style={styles.testCard}
              accessibilityRole="button"
              onPress={() => {
                const tracks = testTracks();
                onPlaySong(tracks[0], tracks);
              }}
            >
              <Ionicons name="hand-left-outline" color={accentColor} size={24} />
              <View style={styles.songInfo}>
                <Text style={styles.songTitle}>Test playback controls</Text>
                <Text style={styles.songArtist}>3 silent tracks · Watch the timer</Text>
              </View>
              <Ionicons name="play" size={22} color={accentColor} />
            </TouchableOpacity>
          )}
          {Platform.OS === 'android' && (
            <TouchableOpacity
              accessibilityRole="button"
              style={styles.remoteHelp}
              onPress={showScreenOffHelp}
            >
              <Ionicons name="phone-portrait-outline" size={20} color={Theme.colors.textSecondary} />
              <Text style={styles.remoteText}>Screen-off controls</Text>
              <Ionicons name="chevron-forward" size={16} color={Theme.colors.textSecondary} />
            </TouchableOpacity>
          )}
          <Text style={styles.sectionHeader}>RECENTLY PLAYED</Text>
          <View style={{ paddingHorizontal: 20, paddingBottom: 100 }}>
            {recent.map((song, i) => (
              <View key={`recent-${song.id}-${i}`}>{renderTrack({ item: song })}</View>
            ))}
          </View>
        </ScrollView>
      ) : (
        <FlatList
          data={songs}
          keyExtractor={(item, index) => `${item.id}-${index}`}
          renderItem={renderTrack}
          contentContainerStyle={styles.listContainer}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            loading ? (
              <ActivityIndicator color={accentColor} />
            ) : searched ? (
              <Text style={styles.songArtist}>
                No results. Check your connection or try another search.
              </Text>
            ) : null
          }
          keyboardDismissMode="on-drag"
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  remoteHelp: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 20,
    paddingVertical: 12,
    marginBottom: 18,
  },
  remoteText: {
    flex: 1,
    color: Theme.colors.textSecondary,
    fontSize: 15,
    fontWeight: '500',
    marginHorizontal: 10,
  },
  testCard: {
    marginHorizontal: 20,
    marginBottom: 30,
    padding: 16,
    borderRadius: 16,
    backgroundColor: Theme.colors.cardBackground,
    flexDirection: 'row',
    alignItems: 'center',
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#111111',
    marginHorizontal: 20,
    marginTop: 10,
    marginBottom: 30,
    borderRadius: 12,
    paddingHorizontal: 16,
    height: 50,
    borderWidth: 1,
    borderColor: '#222222',
  },
  searchIconBtn: { marginRight: 12, padding: 4 },
  searchInput: { flex: 1, color: Theme.colors.textPrimary, fontSize: 16, fontWeight: '500' },
  listContainer: { paddingHorizontal: 20, paddingBottom: 100 },
  songRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 16, backgroundColor: 'transparent' },
  artwork: { width: 50, height: 50, borderRadius: 8, backgroundColor: '#111' },
  songInfo: { flex: 1, marginLeft: 16 },
  songTitle: { color: Theme.colors.textPrimary, fontSize: 16, fontWeight: '700' },
  songArtist: { color: Theme.colors.textSecondary, fontSize: 14, marginTop: 4 },
  dashboard: { flex: 1 },
  greetingHeader: {
    color: Theme.colors.textPrimary,
    fontSize: 42,
    fontWeight: '900',
    letterSpacing: -2,
    marginHorizontal: 20,
    marginTop: 10,
    marginBottom: 50,
  },
  sectionHeader: {
    color: Theme.colors.textSecondary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 2,
    marginHorizontal: 20,
    marginBottom: 20,
  },
});
