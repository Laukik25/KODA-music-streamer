import { Cover, Chip, IconButton, ui, Transition } from '../components/MusicUI';
import { mergeArtists, artistsFromSongs, type Artist } from '../utils/catalog';
import { tools, usePrefs } from '../contexts/Preferences';
import { searchRows, suggest, vocabulary, transliterate, type SearchMode } from '../utils/search';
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
  directory: Artist[];
  openArtist: (a: Artist) => void;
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
  directory = [],
  openArtist,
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
  const { p } = usePrefs();
  const lyrics = mode === 'Lyrics';
  const alternate = transliterate(searchQuery).replace(/^ph/i, 'f');
  const hum = async () => {
    try {
      if (await tools?.hum()) return;
    } catch {}
    Alert.alert(
      'Hum a song',
      'In the Google app, tap the microphone and choose Search a song. Hum the tune, then search the title in KODA.'
    );
  };
  const listen = async () => {
    try {
      const term = await tools?.listen();
      if (term) setSearchQuery(term.trim(), mode);
    } catch {
      Alert.alert('Speech recognition unavailable');
    }
  };
  const submit = () => {
    Keyboard.dismiss();
    if (lyrics) {
      if (searchQuery.trim())
        void Linking.openURL(
          'https://www.google.com/search?q=' +
            encodeURIComponent('"' + searchQuery.trim() + '" song lyrics')
        ).catch(() => Alert.alert('Browser unavailable'));
      return;
    }
    onSearch();
  };
  const words = React.useMemo(() => vocabulary([...local, ...songs], mode), [local, songs, mode]);
  const suggestion = link || lyrics || mode === 'Year' ? '' : suggest(searchQuery, words);
  const rows = React.useMemo(
    () => (link || lyrics ? [] : searchRows(local, songs, searchQuery, mode)),
    [link, local, songs, searchQuery, mode]
  );
  const artists = React.useMemo(() => {
    if (!searchQuery.trim() || !['All', 'Artists'].includes(mode) || link) return [];
    const followed = p.followed.filter(a => !directory.some(row => row.id && row.id === a.id));
    const candidates = [...directory, ...followed];
    return mergeArtists(searchQuery, [...candidates, ...artistsFromSongs(rows, candidates)]).filter(
      a => !p.artists.includes(a.name.toLowerCase())
    );
  }, [mode, rows, directory, searchQuery, p]);
  const artistButtons = (entries: Artist[]) => (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ gap: 9 }}
    >
      {entries.map(a => (
        <TouchableOpacity
          key={a.id || a.name}
          accessibilityLabel={'Open artist ' + a.name}
          onPress={() => {
            Keyboard.dismiss();
            openArtist(a);
          }}
          style={[
            ui.row,
            { gap: 8, borderRadius: 16, padding: 8, paddingRight: 14, backgroundColor: accentColor + '18' },
          ]}
        >
          <Cover uri={a.image} accent={accentColor} size={38} />
          <View>
            <Text style={ui.eyebrow}>ARTIST</Text>
            <Text style={ui.title}>{a.name}</Text>
          </View>
        </TouchableOpacity>
      ))}
    </ScrollView>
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
            press={submit}
          />
          <TextInput
            style={[ui.input, { paddingHorizontal: 0 }]}
            placeholder={
              lyrics
                ? 'Enter a lyric fragment'
                : mode === 'Artists'
                  ? 'Name or surname'
                  : mode === 'Movies'
                    ? 'Movie or album'
                    : mode === 'Composers'
                      ? 'Composer name'
                      : mode === 'Year'
                        ? 'Release year'
                        : 'Songs, artists and albums'
            }
            placeholderTextColor="#9999a8"
            value={searchQuery}
            maxLength={350}
            returnKeyType="search"
            autoCorrect={false}
            autoCapitalize="none"
            onChangeText={v => setSearchQuery(v)}
            onSubmitEditing={submit}
          />
          <IconButton label="Voice search" icon="mic-outline" press={listen} />
          {!!searchQuery && (
            <IconButton icon="close-circle" label="Clear search" press={() => setSearchQuery('')} />
          )}
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[ui.row, { gap: 8 }]}
        >
          {(['All', 'Songs', 'Artists', 'Movies', 'Composers', 'Year', 'Lyrics'] as const).map(tag => (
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
        </ScrollView>
        {loading && <ActivityIndicator color={accentColor} />}
        {lyrics && (
          <TouchableOpacity onPress={submit}>
            <Text style={[ui.caption, { color: accentColor }]}>Find a song by lyrics in Google ↗</Text>
          </TouchableOpacity>
        )}
        {!lyrics && alternate !== searchQuery && (
          <TouchableOpacity onPress={() => setSearchQuery(alternate)}>
            <Text style={[ui.title, { color: accentColor }]}>Search for {alternate}</Text>
          </TouchableOpacity>
        )}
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
        {!!artists.length && artistButtons(artists)}
      </View>

      {!searchQuery.trim() ? (
        <ScrollView style={styles.dashboard} showsVerticalScrollIndicator={false}>
          <Text style={styles.greetingHeader}>{getGreeting()}</Text>
          <View style={{ marginHorizontal: 20, marginBottom: 20, gap: 14 }}>
            <View style={[ui.row, { gap: 8 }]}>
              <Chip label="Hum with Google" color={accentColor} press={hum} />
              <Chip label="Lyrics" color={accentColor} press={() => setSearchQuery('', 'Lyrics')} />
            </View>
            {!!p.followed.length && (
              <>
                <Text style={ui.eyebrow}>FOLLOWING</Text>
                {artistButtons(p.followed)}
              </>
            )}
          </View>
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
        <Transition scene={mode}>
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
                  {artists.length
                    ? 'Choose an artist above to see their songs.'
                    : mode === 'Year'
                      ? 'Enter a four-digit year or try another year.'
                      : 'No matching results. Try a different search.'}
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
