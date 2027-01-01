import { Cover, Chip, IconButton, ui, Transition } from '../components/MusicUI';
import { searchRows, suggest, vocabulary, artistSuggestions, type SearchMode } from '../utils/search';
import { SwipeRow } from '../components/SwipeRow';
import React from 'react';
import {
  View,
  Text,
  TextInput,
  FlatList,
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
  setSearchQuery: (query: string, mode?: SearchMode) => void;
  mode: SearchMode;
  onSearch: () => void;
  loading: boolean;
  songs: Song[];
  local: Song[];
  recent: Song[];
  searched: boolean;
  onPlaySong: (song: Song, list: Song[]) => void;
  accentColor: string;
  onLongPressSong: (song: Song) => void;
}
export const SearchScreen = ({
  searchQuery,
  setSearchQuery,
  mode = 'All',
  onSearch,
  loading,
  songs,
  local = [],
  recent,
  searched,
  onPlaySong,
  accentColor,
  onLongPressSong,
}: Props) => {
  const link = /^https?:/i.test(searchQuery.trim());
  const words = React.useMemo(() => vocabulary([...local, ...songs], mode), [local, songs, mode]);
  const suggestion = link ? '' : suggest(searchQuery, words);
  const rows = React.useMemo(
    () => (link ? [] : searchRows(local, songs, searchQuery, mode)),
    [link, local, songs, searchQuery, mode]
  );
  const artists = React.useMemo(
    () => (mode === 'Songs' ? [] : artistSuggestions(rows, searchQuery)),
    [mode, rows, searchQuery]
  );
  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour >= 0 && hour < 5) return 'Good Night';
    if (hour >= 5 && hour < 12) return 'Good Morning';
    if (hour >= 12 && hour < 17) return 'Good Afternoon';
    if (hour >= 17 && hour < 22) return 'Good Evening';
    return 'Good Night';
  };

  const renderTrack = ({ item }: { item: Song }) => (
    <SwipeRow song={item}>
      <TouchableOpacity
        style={styles.songRow}
        onPress={() => onPlaySong(item, searchQuery.trim() ? rows : recent)}
        onLongPress={() => onLongPressSong(item)}
        delayLongPress={300}
      >
        <Cover uri={item.artwork} accent={accentColor} />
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
      <View style={{ marginHorizontal: 20, marginVertical: 12, gap: 12 }}>
        <View style={ui.field}>
          <IconButton
            icon={link ? 'download-outline' : 'search'}
            color={accentColor}
            label="Search"
            press={() => {
              Keyboard.dismiss();
              onSearch();
            }}
          />
          <TextInput
            style={[ui.input, { paddingHorizontal: 0 }]}
            placeholder={mode === 'Artists' ? 'Artist name' : 'Songs, artists and albums'}
            placeholderTextColor="#9999a8"
            value={searchQuery}
            maxLength={350}
            returnKeyType="search"
            autoCorrect={false}
            autoCapitalize="none"
            onChangeText={v => setSearchQuery(v)}
            onSubmitEditing={() => onSearch()}
          />
          {!!searchQuery && (
            <IconButton icon="close-circle" label="Clear search" press={() => setSearchQuery('')} />
          )}
        </View>
        <View style={[ui.row, { gap: 8 }]}>
          {(['All', 'Songs', 'Artists'] as const).map(tag => (
            <Chip
              key={tag}
              color={accentColor}
              selected={mode === tag}
              label={tag}
              press={() => {
                if (mode !== tag) setSearchQuery(searchQuery, tag);
              }}
            />
          ))}
          {loading && <ActivityIndicator color={accentColor} />}
        </View>
        {!!suggestion && (
          <TouchableOpacity
            style={[ui.row, { paddingVertical: 4, gap: 8 }]}
            onPress={() => setSearchQuery(suggestion)}
          >
            <Ionicons name="sparkles-outline" size={17} color={accentColor} />
            <Text style={ui.caption}>Did you mean</Text>
            <Text style={[ui.title, { flex: 1, color: accentColor }]} numberOfLines={1}>
              {suggestion}?
            </Text>
          </TouchableOpacity>
        )}
        {artists.length > 0 && (
          <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false}>
            {artists.map(name => (
              <TouchableOpacity
                key={name}
                onPress={() => setSearchQuery(name, 'Artists')}
                style={[
                  ui.row,
                  {
                    marginRight: 10,
                    borderRadius: 24,
                    backgroundColor: accentColor + '1c',
                    gap: 8,
                    paddingVertical: 10,
                    paddingHorizontal: 14,
                  },
                ]}
              >
                <Ionicons name="person" color={accentColor} size={16} />
                <Text style={ui.title}>{name}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}
      </View>

      {!searchQuery.trim() ? (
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
        <Transition scene={mode + (searched ? 'done' : 'typing')}>
          <FlatList
            data={rows}
            keyboardShouldPersistTaps="handled"
            keyExtractor={(item, index) => `${item.id}-${index}`}
            renderItem={renderTrack}
            contentContainerStyle={styles.listContainer}
            showsVerticalScrollIndicator={false}
            ListEmptyComponent={
              link ? (
                <Text style={ui.caption}>
                  For Spotify exports, open Library → Spotify. Submit a JioSaavn playlist link to import it
                  here.
                </Text>
              ) : searched && !loading ? (
                <Text style={styles.songArtist}>
                  No results. Check your connection or try another search.
                </Text>
              ) : null
            }
            keyboardDismissMode="on-drag"
          />
        </Transition>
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
  listContainer: { paddingHorizontal: 20, paddingBottom: 100 },
  songRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 16, backgroundColor: 'transparent' },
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
    marginBottom: 26,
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
