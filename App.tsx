import React, { useContext, useState, useEffect, useRef, useMemo } from 'react';
import { View, StyleSheet, BackHandler, Keyboard, Alert, Text, Pressable } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { createLibraryStore, toggleSong } from './src/services/LibraryStore';
import { PlayerProvider, usePlayer } from './src/contexts/PlayerContext';
import { Song, Playlist } from './src/types';
import { MusicService } from './src/services/MusicService';
import { Theme } from './src/theme';

import { Ionicons } from '@expo/vector-icons';
import { getColors } from 'react-native-image-colors';
import { LockContext, Preferences, usePrefs } from './src/contexts/Preferences';
import { Settings, Page } from './src/components/Settings';
import { ListeningHome } from './src/screens/ListeningHome';
import { Tab } from './src/components/BottomNav';
import { allowed, artists, shuffle, cleanSong } from './src/utils/discovery';
import TrackPlayer from '@rntp/player';
import { BottomNav } from './src/components/BottomNav';
import { MiniPlayer } from './src/components/MiniPlayer';
import { PlaylistModal } from './src/components/PlaylistModal';
import { ContextMenu } from './src/components/ContextMenu';
import { SearchBoundary } from './src/components/SearchBoundary';
import appInfo from './app.json';
import { appendLists } from './src/utils/spotify';
import { type SearchMode } from './src/utils/search';
import { ArtistProfile } from './src/screens/ArtistProfile';
import { ReleaseAlerts } from './src/contexts/ReleaseAlerts';
import type { Artist } from './src/utils/catalog';
import { SearchScreen } from './src/screens/SearchScreen';
import { LibraryScreen } from './src/screens/LibraryScreen';
import { FullScreenPlayer } from './src/screens/FullScreenPlayer';

function MainApp() {
  const { activeSong, isPlaying, playSong, togglePlay, skip, playNext } = usePlayer();

  const { p, update, heard, runtime, device, tile, timer, startTimer, active } = usePrefs();
  const [page, open] = useState<Page | 'Settings' | null>(null);
  const [artAccent, setArtAccent] = useState('');
  const [loaded, setLoaded] = useState(false);
  const backupEnabled = useRef(p.autoBackup);
  backupEnabled.current = p.autoBackup;
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [artistsFound, setArtistsFound] = useState<Artist[]>([]);
  const [stack, setStack] = useState<Artist[]>([]);
  const selected = stack.at(-1);
  const openArtist = (artist: Artist) => setStack(rows => [...rows.slice(-10), artist]);
  const backArtist = () => setStack(rows => rows.slice(0, -1));
  const [songs, setSongs] = useState<Song[]>([]);
  const [currentTab, setCurrentTab] = useState<Tab>('home');

  const [playlists, setPlaylists] = useState<Playlist[]>([{ id: 'liked', name: 'Liked Songs', songs: [] }]);
  const [viewingPlaylistId, setViewingPlaylistId] = useState<string | null>(null);

  const [isModalVisible, setIsModalVisible] = useState(false);
  const [songToAdd, setSongToAdd] = useState<Song | null>(null);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [contextSong, setContextSong] = useState<Song | null>(null);
  const [isFullScreen, setIsFullScreen] = useState(false);

  const uiLabAccent = (p.dynamic && !runtime.lean && artAccent) || p.accent;
  useEffect(() => {
    let alive = true;
    setArtAccent('');
    if (p.dynamic && !runtime.lean && activeSong?.artwork?.startsWith('https://')) {
      void getColors(activeSong.artwork, { cache: false })
        .then(c => {
          if (!alive || c.platform !== 'android') return;
          const hex = c.vibrant || c.dominant;
          if (!/^#[0-9a-f]{6}$/i.test(hex)) return;
          const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
          if (rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114 > 132) setArtAccent(hex);
        })
        .catch(() => {});
    }
    return () => {
      alive = false;
    };
  }, [activeSong?.artwork, p.dynamic, runtime.lean]);

  const library = useMemo(
    () => createLibraryStore(AsyncStorage, setPlaylists, () => backupEnabled.current),
    []
  );
  const visibleLists = useMemo(
    () => playlists.map(l => ({ ...l, songs: l.songs.filter(s => allowed(s, p)) })),
    [playlists, p]
  );
  const searchable = useMemo(
    () => [
      ...(p.privateMode ? [] : heard.map(h => h.song).filter(s => allowed(s, p))),
      ...visibleLists.flatMap(l => l.songs),
    ],
    [p, heard, visibleLists]
  );
  const results = useMemo(() => songs.filter(s => allowed(s, p)), [songs, p]);
  const [mode, setMode] = useState<SearchMode>('All');
  const searchId = useRef(0);
  const request = useRef<AbortController | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(
    () => () => {
      request.current?.abort();
      searchId.current++;
    },
    []
  );
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [searched, setSearched] = useState(false);
  const recent = p.privateMode
    ? []
    : heard
        .map(h => h.song)
        .filter(song => allowed(song, p))
        .slice(0, 6);

  useEffect(() => {
    library
      .load()
      .then(() => setLoaded(true))
      .catch(() => {
        Alert.alert(
          'Library unavailable',
          'Your saved data has been left untouched. Restart KODA to retry.'
        );
      });
  }, [library]);

  const lastTile = useRef(0);
  const lastRoute = useRef<string | null>(null);
  const suggested = useRef(false);
  useEffect(() => {
    if (!loaded || !tile || lastTile.current === tile) return;
    lastTile.current = tile;
    const fav = playlists.find(l => l.id === p.favourite);
    const list = shuffle(fav?.songs.filter(s => allowed(s, p)) ?? [], p.smart);
    if (list.length) void playSong(list[0], list);
    else Alert.alert('No favourites yet', 'Choose a playlist under Settings → Modes.');
  }, [loaded, tile, playlists, p, playSong]);
  useEffect(() => {
    if (!device.sound || device.battery < 0) return;
    const previous = lastRoute.current;
    lastRoute.current = device.route;
    if (previous === device.route) return;
    if (device.route === 'Bluetooth' && p.car) {
      update({ mode: 'Driving' });
      setCurrentTab('home');
    }
    if (previous === 'Bluetooth' && device.route !== 'Bluetooth' && p.car && p.mode === 'Driving')
      update({ mode: 'Normal' });
    if (p.offer && previous && device.route !== 'Speaker' && activeSong && !isPlaying) {
      Alert.alert('Resume listening?', activeSong.title, [
        { text: 'Later' },
        {
          text: 'Play',
          onPress: () => {
            if (!TrackPlayer.isPlaying()) togglePlay();
          },
        },
      ]);
    }
  }, [device.route, device.battery, p.car]);
  useEffect(() => {
    if (!active || !timer) return;
    const done = setTimeout(
      () => {
        startTimer(0);
        if (p.mode === 'Study') {
          TrackPlayer.pause();
          Alert.alert('Focus complete', 'Take a ' + p.breaks + ' minute break.', [
            { text: 'Done' },
            {
              text: 'Start break',
              onPress: () => {
                update({ mode: 'Normal' });
                startTimer(p.breaks);
              },
            },
          ]);
        } else Alert.alert(p.mode === 'Gym' ? 'Workout complete' : 'Timer complete');
      },
      Math.max(0, timer - Date.now())
    );
    return () => clearTimeout(done);
  }, [timer, p.mode, active, p.breaks]);
  useEffect(() => {
    if (p.night && isPlaying && new Date().getHours() < 5 && !suggested.current) {
      suggested.current = true;
      Alert.alert('Wind down?', 'Switch to Sleep and fade out in 30 minutes.', [
        { text: 'Skip' },
        {
          text: 'Start',
          onPress: () => {
            update({ mode: 'Sleep' });
            TrackPlayer.sleepAfterTime(1800, { fadeOutSeconds: p.sleepFade });
          },
        },
      ]);
    }
  }, [p.night, isPlaying]);

  const savePlaylists = async (change: (current: Playlist[]) => Playlist[]) => {
    try {
      await library.update(change);
      return true;
    } catch {
      Alert.alert(
        'Library unchanged',
        'Could not save playlists. Check free space and restart KODA if needed.'
      );
      return false;
    }
  };

  const replace = async (list: Playlist[]) => {
    const saved = await savePlaylists(() => list);
    if (saved) setViewingPlaylistId(null);
    return saved;
  };

  async function repair() {
    const rows = playlists.flatMap(list => list.songs).filter(s => !s.source);
    const unique = [...new Map(rows.map(s => [s.id, s])).values()].slice(0, 30);
    if (!unique.length) return Alert.alert('No saved tracks');
    if (!device.online) return Alert.alert('Connect to the internet first');
    Alert.alert(
      'Check saved tracks?',
      'Check up to 30 entries and suggest matching replacements. Nothing changes without approval.',
      [
        { text: 'Cancel' },
        {
          text: 'Check',
          onPress: async () => {
            const fixes = new Map<string, Song>();
            let unavailable = 0;
            for (const song of unique) {
              try {
                const matches = await MusicService.search(song.title + ' ' + song.artist.split(',')[0]);
                if (!matches.length || matches.some(x => x.id === song.id)) continue;
                const replacement = matches.find(
                  x =>
                    x.title.toLowerCase() === song.title.toLowerCase() && artists(x)[0] === artists(song)[0]
                );
                unavailable++;
                if (replacement) fixes.set(song.id, cleanSong(replacement));
              } catch {
                break;
              }
            }
            if (!fixes.size)
              return Alert.alert(
                'Check complete',
                'No matching replacements found. ' + unavailable + ' entries need review.'
              );
            Alert.alert(
              'Replace ' + fixes.size + ' matches?',
              Array.from(fixes.values())
                .map(x => x.title)
                .join('\n'),
              [
                { text: 'Keep originals' },
                {
                  text: 'Replace',
                  onPress: () =>
                    void savePlaylists(current =>
                      current.map(l => ({ ...l, songs: l.songs.map(song => fixes.get(song.id) ?? song) }))
                    ),
                },
              ]
            );
          },
        },
      ]
    );
  }

  const createNewPlaylist = async () => {
    if (!newPlaylistName.trim()) return;
    const newPlaylist = { id: String(Date.now()), name: newPlaylistName.trim(), songs: [] };
    if (await savePlaylists(current => [...current, newPlaylist])) setNewPlaylistName('');
  };

  const togglePlaylistInclusion = async (playlistId: string) => {
    if (songToAdd) await savePlaylists(current => toggleSong(current, playlistId, songToAdd));
  };

  const handleToggleLike = async (song: Song) => {
    await savePlaylists(current => toggleSong(current, 'liked', song));
  };

  const removeSong = (playlistId: string, songId: string) => {
    void savePlaylists(current =>
      current.map(playlist =>
        playlist.id !== playlistId
          ? playlist
          : { ...playlist, songs: playlist.songs.filter(song => song.id !== songId) }
      )
    );
  };

  const changeQuery = (query: string, next: SearchMode = mode) => {
    clearTimeout(timerRef.current);
    searchId.current++;
    request.current?.abort();
    setUnavailable(false);
    setStack([]);
    setArtistsFound([]);
    setSearchQuery(query);
    setMode(next);
    setSongs(previous => (previous.length ? [] : previous));
    setSearched(false);
    setLoading(false);
  };

  const handleSearch = async () => {
    clearTimeout(timerRef.current);
    const query = searchQuery.trim();
    if (!query) return changeQuery('');
    const id = ++searchId.current;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setUnavailable(false);
    setLoading(true);
    setSearched(false);
    try {
      if (/^https?:/i.test(query)) {
        if (!/^https:\/\/(?:www\.)?jiosaavn\.com\//i.test(query)) {
          Alert.alert(
            'Import from Spotify',
            'Open Library → Spotify and choose your Account Data ZIP or playlist JSON.'
          );
          return;
        }
        const list = await MusicService.importWebPlaylist(query);
        if (id !== searchId.current) return;
        if (!list.length) return Alert.alert('No playlist found');
        if (
          await savePlaylists(current =>
            appendLists(current, [
              { id: 'web-' + Date.now(), name: 'JioSaavn Import', songs: list.map(cleanSong) },
            ])
          )
        ) {
          changeQuery('');
          setCurrentTab('library');
          setViewingPlaylistId(null);
        }
        return;
      }
      const result = await MusicService.lookup(query, mode, controller.signal, rows => {
        if (id === searchId.current) setArtistsFound(rows);
      });
      if (id === searchId.current) {
        setUnavailable(result.unavailable);
        setSongs(result.songs);
        setArtistsFound(result.artists);
      }
    } catch {
      if (id === searchId.current) {
        setSongs([]);
        setUnavailable(true);
      }
    } finally {
      if (id === searchId.current) {
        setLoading(false);
        setSearched(true);
      }
    }
  };

  useEffect(() => {
    if (
      currentTab !== 'search' ||
      mode === 'Lyrics' ||
      searchQuery.trim().length < 2 ||
      /^https?:/i.test(searchQuery.trim()) ||
      searched ||
      loading
    )
      return;
    timerRef.current = setTimeout(() => void handleSearch(), 380);
    return () => clearTimeout(timerRef.current);
  }, [currentTab, searchQuery, mode, searched, loading]);

  const createPlaylist = async (name: string) => {
    if (!name.trim()) return false;
    return savePlaylists(current =>
      appendLists(current, [{ id: 'local-' + Date.now(), name: name.trim(), songs: [] }])
    );
  };

  const handleDeletePlaylist = async (id: string) => {
    if (id !== 'liked' && (await savePlaylists(current => current.filter(p => p.id !== id))))
      setViewingPlaylistId(null);
  };

  const goToTab = (tab: Tab) => {
    Keyboard.dismiss();
    if (tab !== 'search') {
      clearTimeout(timerRef.current);
      searchId.current++;
      request.current?.abort();
      setLoading(false);
    }
    if (tab === 'search' && currentTab === 'search') changeQuery('', 'All');
    setStack([]);
    setCurrentTab(tab);
    setViewingPlaylistId(null);
  };

  useEffect(() => {
    const backAction = () => {
      if (isFullScreen) {
        setIsFullScreen(false);
        return true;
      }
      if (contextSong) {
        setContextSong(null);
        return true;
      }
      if (isModalVisible) {
        setIsModalVisible(false);
        return true;
      }
      if (currentTab === 'library' && viewingPlaylistId) {
        setViewingPlaylistId(null);
        return true;
      }
      if (currentTab === 'library') {
        setCurrentTab('home');
        return true;
      }
      if (currentTab === 'search' && selected) {
        backArtist();
        return true;
      }
      if (currentTab === 'search' && searchQuery.length > 0) {
        changeQuery('');
        return true;
      }
      if (currentTab !== 'home') {
        setCurrentTab('home');
        return true;
      }
      return false;
    };
    const backHandler = BackHandler.addEventListener('hardwareBackPress', backAction);
    return () => backHandler.remove();
  }, [currentTab, viewingPlaylistId, isModalVisible, searchQuery, isFullScreen, contextSong, selected]);

  return (
    <View style={styles.masterContainer}>
      <ReleaseAlerts />
      <View style={styles.appWrapper}>
        <View
          style={{
            marginHorizontal: 20,
            marginBottom: 12,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <Pressable
            onPress={() => goToTab('home')}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
          >
            <Text style={{ color: 'white', fontWeight: '700', fontSize: 20, letterSpacing: 5 }}>
              KODA<Text style={{ color: uiLabAccent }}>.</Text>
            </Text>
            <Text style={{ color: '#acaeba', fontWeight: '600', fontSize: 12 }}>
              v{appInfo.expo.version}
            </Text>
          </Pressable>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
            {p.privateMode && <Ionicons name="eye-off-outline" color={uiLabAccent} size={19} />}
            <Pressable accessibilityLabel="Sound" hitSlop={9} onPress={() => open('Sound')}>
              <Ionicons name="options-outline" size={23} color="#ddd" />
            </Pressable>
            <Pressable accessibilityLabel="Settings" hitSlop={9} onPress={() => open('Settings')}>
              <Ionicons name="settings-outline" size={23} color="#ddd" />
            </Pressable>
          </View>
        </View>
        {page && <Settings page={page} open={open} lists={playlists} replace={replace} repair={repair} />}

        <View style={styles.contentArea}>
          {currentTab === 'home' ? (
            <ListeningHome
              lists={playlists}
              accent={uiLabAccent}
              open={setContextSong}
              expand={() => setIsFullScreen(true)}
              settings={() => open('Modes')}
              search={(term = '') => {
                changeQuery(term, 'All');
                setCurrentTab('search');
              }}
            />
          ) : currentTab === 'search' ? (
            <SearchBoundary reset={() => changeQuery('', 'All')}>
              {selected ? (
                <ArtistProfile
                  key={selected.id || selected.name}
                  artist={selected}
                  seed={[...results, ...searchable]}
                  accent={uiLabAccent}
                  back={backArtist}
                  open={openArtist}
                  play={(song, list) => void playSong(song, list, false)}
                  menu={setContextSong}
                />
              ) : (
                <SearchScreen
                  unavailable={unavailable}
                  directory={artistsFound}
                  openArtist={openArtist}
                  searchQuery={searchQuery}
                  setSearchQuery={changeQuery}
                  recent={recent}
                  searched={searched}
                  onSearch={handleSearch}
                  loading={loading}
                  songs={results}
                  local={searchable}
                  mode={mode}
                  onPlaySong={(song, list) => playSong(song, list, false)}
                  onLongPressSong={setContextSong}
                  accentColor={uiLabAccent}
                />
              )}
            </SearchBoundary>
          ) : (
            <LibraryScreen
              playlists={visibleLists}
              viewingPlaylistId={viewingPlaylistId}
              setViewingPlaylistId={setViewingPlaylistId}
              save={savePlaylists}
              onPlayAll={(playlistSongs, shuffleMode) => {
                if (playlistSongs.length === 0) return;
                TrackPlayer.setShuffleEnabled(false);
                const rows = shuffleMode ? shuffle(playlistSongs, p.smart) : playlistSongs;
                void playSong(rows[0], rows, false);
              }}
              onPlaySong={(song, list) => {
                TrackPlayer.setShuffleEnabled(false);
                void playSong(song, list, false);
              }}
              onRemoveSong={removeSong}
              onLongPressSong={setContextSong}
              accentColor={uiLabAccent}
              onCreatePlaylist={createPlaylist}
              onDeletePlaylist={handleDeletePlaylist}
            />
          )}
        </View>

        {activeSong && (
          <View style={styles.miniPlayerContainer}>
            <MiniPlayer
              activeSong={activeSong}
              isPlaying={isPlaying}
              onTogglePlay={togglePlay}
              onSkip={skip}
              accentColor={uiLabAccent}
              onPress={() => setIsFullScreen(true)}
            />
          </View>
        )}

        <BottomNav currentTab={currentTab} onTabSelect={goToTab} accentColor={uiLabAccent} />
      </View>

      {isModalVisible && (
        <PlaylistModal
          visible={isModalVisible}
          songToAdd={songToAdd}
          playlists={playlists}
          newPlaylistName={newPlaylistName}
          setNewPlaylistName={setNewPlaylistName}
          onClose={() => {
            setIsModalVisible(false);
            setSongToAdd(null);
          }}
          onCreatePlaylist={createNewPlaylist}
          onTogglePlaylist={togglePlaylistInclusion}
        />
      )}

      <ContextMenu
        visible={!!contextSong}
        song={contextSong}
        onClose={() => setContextSong(null)}
        onSimilar={song => {
          setContextSong(null);
          void playSong(song, [song], true);
        }}
        onHide={(song, artist) => {
          setContextSong(null);
          if (artist) update({ artists: [...p.artists, artists(song)[0]] });
          else update({ blocked: [...p.blocked, song.id, ...(song.catalogId ? [song.catalogId] : [])] });
        }}
        onPlayNext={song => {
          playNext(song);
          setContextSong(null);
        }}
        onAddToPlaylist={song => {
          setContextSong(null);
          setSongToAdd(song);
          setIsModalVisible(true);
        }}
        isLiked={
          contextSong
            ? playlists.find(p => p.id === 'liked')?.songs.some(s => s.id === contextSong.id) || false
            : false
        }
        onToggleLike={handleToggleLike}
        accentColor={uiLabAccent}
        isLibraryView={currentTab === 'library' && viewingPlaylistId !== null}
        onRemoveFromPlaylist={song => {
          if (viewingPlaylistId) removeSong(viewingPlaylistId, song.id);
        }}
      />

      {activeSong && (
        <FullScreenPlayer
          visible={isFullScreen}
          onClose={() => setIsFullScreen(false)}
          accentColor={uiLabAccent}
          isLiked={playlists.find(p => p.id === 'liked')?.songs.some(s => s.id === activeSong.id) || false}
          onToggleLike={() => handleToggleLike(activeSong)}
        />
      )}
    </View>
  );
}

function PrivateScreens() {
  return useContext(LockContext) ? null : <MainApp />;
}
export default function App() {
  return (
    <Preferences>
      <PlayerProvider>
        <PrivateScreens />
      </PlayerProvider>
    </Preferences>
  );
}

const styles = StyleSheet.create({
  masterContainer: { flex: 1, backgroundColor: '#000' },
  appWrapper: { flex: 1, backgroundColor: '#09090d', paddingTop: 46 },
  contentArea: { flex: 1, paddingBottom: 100 },
  miniPlayerContainer: { position: 'absolute', bottom: 95, left: 15, right: 15, zIndex: 10 },
});
