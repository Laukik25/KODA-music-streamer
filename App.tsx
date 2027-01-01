import React, { useContext, useState, useEffect, useRef, useMemo } from 'react';
import { View, StyleSheet, BackHandler, Animated, Alert, Text, Pressable } from 'react-native';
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
  const appScale = useRef(new Animated.Value(0)).current;

  const library = useMemo(
    () => createLibraryStore(AsyncStorage, setPlaylists, () => backupEnabled.current),
    []
  );
  const searchId = useRef(0);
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
    const rows = playlists.flatMap(list => list.songs);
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

  const changeQuery = (query: string) => {
    searchId.current++;
    setSearchQuery(query);
    setSongs([]);
    setSearched(false);
    setLoading(false);
  };

  const handleSearch = async () => {
    const query = searchQuery.trim();
    if (!query) return changeQuery('');
    const id = ++searchId.current;
    setLoading(true);
    setSearched(false);
    setSongs([]);
    try {
      const results = await MusicService.search(query);
      if (id === searchId.current) setSongs(results);
    } catch {
      if (id === searchId.current)
        Alert.alert('Search unavailable', 'Check your connection and try again.');
    } finally {
      if (id === searchId.current) {
        setLoading(false);
        setSearched(true);
      }
    }
  };

  const handlePlayRoutine = async (query: string) => {
    setLoading(true);
    try {
      const results = await MusicService.search(query);
      if (results.length > 0) {
        await playSong(results[0], results, true);
        setSongs(results);
        setSearchQuery(query);
        setCurrentTab('search');
      }
    } catch (e) {
    } finally {
      setLoading(false);
    }
  };

  // --- FULL 600+ TRACK SPOTIFY PAGINATION ENGINE ---
  const handleImportPlaylist = async (url: string) => {
    try {
      if (!url.includes('spotify.com') && !url.includes('jiosaavn.com')) {
        Alert.alert("Invalid Link", "Please paste a valid Spotify or JioSaavn playlist link.");
        return;
      }
      
      setLoading(true);

      let playlistName = "Imported Playlist";
      let trackQueries: string[] = [];

      if (url.includes('spotify.com')) {
        const playlistIdMatch = url.match(/playlist\/([a-zA-Z0-9]+)/);
        if (!playlistIdMatch) {
          Alert.alert("Invalid Link", "Could not read the playlist ID.");
          setLoading(false);
          return;
        }
        const playlistId = playlistIdMatch[1];

        // 1. Fetch Playlist Name
        try {
          const oembedRes = await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`);
          const oembedData = await oembedRes.json();
          if (oembedData?.title) playlistName = oembedData.title;
        } catch (e) {}

        // 2. Obtain an authenticated Web Player Token
        let token = "";
        try {
          const tokenRes = await fetch('https://open.spotify.com/get_access_token?reason=transport&productType=web_player', {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
              'Accept': 'application/json'
            }
          });
          const tokenText = await tokenRes.text();
          if (tokenText.startsWith('{')) {
            const tokenData = JSON.parse(tokenText);
            token = tokenData.accessToken || "";
          }
        } catch (e) {}

        // Fallback: Token scraping from page HTML if endpoint was guarded
        if (!token) {
          try {
            const pageRes = await fetch(`https://open.spotify.com/playlist/${playlistId}`, {
              headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36'
              }
            });
            const pageHtml = await pageRes.text();
            const tokenMatch = pageHtml.match(/"accessToken":"([^"]+)"/);
            if (tokenMatch) token = tokenMatch[1];
          } catch (e) {}
        }

        // 3. Paginate through the playlist using Spotify's official pagination cursor
        if (token) {
          let nextUrl: string | null = `https://api.spotify.com/v1/playlists/${playlistId}/tracks?limit=50&offset=0`;
          
          while (nextUrl) {
            try {
              const tracksRes: Response = await fetch(nextUrl, {
                headers: {
                  'Authorization': `Bearer ${token}`,
                  'Accept': 'application/json'
                }
              });
              const tracksText = await tracksRes.text();
              if (tracksText.startsWith('{')) {
                const tracksData = JSON.parse(tracksText);
                if (tracksData?.items && Array.isArray(tracksData.items)) {
                  for (const item of tracksData.items) {
                    if (item?.track) {
                      const trackTitle = item.track.name || '';
                      const artistName = item.track.artists?.[0]?.name || '';
                      if (trackTitle) {
                        trackQueries.push(`${trackTitle} ${artistName}`.trim());
                      }
                    }
                  }
                }
                nextUrl = tracksData?.next || null;
              } else {
                break;
              }
            } catch (e) {
              break;
            }
          }
        }

        // 4. Fallback to Embed data if API pagination couldn't run
        if (trackQueries.length === 0) {
          try {
            const embedRes = await fetch(`https://open.spotify.com/embed/playlist/${playlistId}`);
            const html = await embedRes.text();
            const nextDataMatch = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
            if (nextDataMatch) {
              const nextData = JSON.parse(nextDataMatch[1]);
              const entity = nextData?.props?.pageProps?.state?.data?.entity || nextData?.props?.pageProps?.entity;
              if (entity?.name) playlistName = entity.name;
              if (Array.isArray(entity?.trackList)) {
                trackQueries = entity.trackList.map((item: any) => `${item.title || item.name || ''} ${item.subtitle || ''}`.trim());
              }
            }
          } catch (e) {}
        }

        if (trackQueries.length === 0) {
          Alert.alert("Import Failed", "Could not retrieve tracks. Ensure the playlist is Public.");
          setLoading(false);
          return;
        }

        Alert.alert("Importing...", `Matching ${trackQueries.length} tracks for "${playlistName}". This may take a moment.`);

        // 5. Batch resolve all tracks against MusicService
        const importedSongs: Song[] = [];
        const chunkSize = 10;
        for (let i = 0; i < trackQueries.length; i += chunkSize) {
          const chunk = trackQueries.slice(i, i + chunkSize);
          const chunkResults = await Promise.all(
            chunk.map(async (query: string) => {
              try {
                const searchResults = await MusicService.search(query);
                if (searchResults && searchResults.length > 0) return searchResults[0];
              } catch (e) {}
              return null;
            })
          );
          chunkResults.forEach(song => { if (song) importedSongs.push(song); });
        }

        if (importedSongs.length === 0) {
          Alert.alert("Import Failed", "Could not match any tracks on the servers.");
          setLoading(false);
          return;
        }

        // 6. Save full playlist
        const newPlaylist: Playlist = {
          id: `imported-${Date.now()}`,
          name: playlistName,
          songs: importedSongs,
        };

        if (!await savePlaylists(current => [newPlaylist, ...current])) return;
        
        Alert.alert("Success!", `Successfully imported ${importedSongs.length} tracks to "${playlistName}". Check your Library!`);

      } else {
        // JioSaavn Playlist Handling
        const importedSongs = await MusicService.importWebPlaylist(url);
        if (!importedSongs || importedSongs.length === 0) {
          Alert.alert("Import Failed", "Could not import playlist.");
          setLoading(false);
          return;
        }
        const newPlaylist: Playlist = {
          id: `imported-${Date.now()}`,
          name: "JioSaavn Import",
          songs: importedSongs,
        };
        if (!await savePlaylists(current => [newPlaylist, ...current])) return;
        Alert.alert("Success!", `Imported ${importedSongs.length} tracks. Check your Library!`);
      }
      
    } catch (error) {
      Alert.alert("Import Error", "Failed to fetch playlist data. Check your connection or ensure the playlist is Public.");
    } finally {
      setLoading(false);
    }
  };

  const handleCreatePlaylistFromLibrary = async (name: string) => {
    if (!name.trim()) return;
    const newPlaylist: Playlist = { id: `local-${Date.now()}`, name, songs: [] };
    await savePlaylists(current => [newPlaylist, ...current]);
  };

  const handleDeletePlaylist = async (id: string) => {
    if (id !== 'liked') await savePlaylists(current => current.filter(p => p.id !== id));
  };

  useEffect(() => {
    if (!runtime.motion) {
      appScale.setValue(0);
      return;
    }
    Animated.spring(appScale, {
      toValue: isFullScreen ? 1 : 0,
      tension: 40,
      friction: 10,
      useNativeDriver: true,
    }).start();
  }, [isFullScreen, runtime.motion]);

  const scale = appScale.interpolate({ inputRange: [0, 1], outputRange: [1, 0.92] });
  const opacity = appScale.interpolate({ inputRange: [0, 1], outputRange: [1, 0.4] });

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
      if (viewingPlaylistId) {
        setViewingPlaylistId(null);
        return true;
      }
      if (currentTab === 'library') {
        setCurrentTab('home');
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
  }, [currentTab, viewingPlaylistId, isModalVisible, searchQuery, isFullScreen, contextSong]);

  return (
    <View style={styles.masterContainer}>
      <Animated.View style={[styles.appWrapper, { transform: [{ scale }], opacity }]}>
        <View
          style={{
            marginHorizontal: 20,
            marginBottom: 12,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <Pressable onPress={() => setCurrentTab('home')}>
            <Text style={{ color: 'white', fontWeight: '700', fontSize: 20, letterSpacing: 5 }}>
              KODA<Text style={{ color: uiLabAccent }}>.</Text>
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
              search={() => {
                changeQuery('');
                setCurrentTab('search');
              }}
            />
          ) : currentTab === 'search' ? (
            <SearchScreen
              searchQuery={searchQuery}
              setSearchQuery={changeQuery}
              recent={recent}
              searched={searched}
              onSearch={handleSearch}
              loading={loading}
              songs={songs.filter(s => allowed(s, p))}
              onPlaySong={(song, list) => playSong(song, list, false)}
              onOpenAddModal={song => {
                setSongToAdd(song);
                setIsModalVisible(true);
              }}
              onLongPressSong={setContextSong}
              accentColor={uiLabAccent}
              onImportPlaylist={handleImportPlaylist}
            />
          ) : (
            <LibraryScreen
              playlists={playlists.map(l => ({ ...l, songs: l.songs.filter(s => allowed(s, p)) }))}
              viewingPlaylistId={viewingPlaylistId}
              setViewingPlaylistId={setViewingPlaylistId}
              onPlayRoutine={handlePlayRoutine}
              isShuffleMode={false}
              onPlayAll={(playlistSongs, shuffleMode) => {
                if (playlistSongs.length === 0) return;
                const rows = shuffleMode ? shuffle(playlistSongs, p.smart) : playlistSongs;
                void playSong(rows[0], rows, false);
              }}
              onPlaySong={(song, list) => playSong(song, list, false)}
              onRemoveSong={removeSong}
              onLongPressSong={setContextSong}
              accentColor={uiLabAccent}
              onImportPlaylist={handleImportPlaylist}
              onCreatePlaylist={handleCreatePlaylistFromLibrary}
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

        <BottomNav
          currentTab={currentTab}
          onTabSelect={tab => {
            setCurrentTab(tab);
            setViewingPlaylistId(null);
          }}
          accentColor={uiLabAccent}
        />
      </Animated.View>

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
          else update({ blocked: [...p.blocked, song.id] });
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
  appWrapper: { flex: 1, backgroundColor: '#000', borderRadius: 0, overflow: 'hidden', paddingTop: 50 },
  contentArea: { flex: 1, paddingBottom: 100 },
  miniPlayerContainer: { position: 'absolute', bottom: 95, left: 15, right: 15, zIndex: 10 },
});
