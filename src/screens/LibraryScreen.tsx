import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, Alert, Modal, FlatList, TextInput, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import type { Playlist, Song } from '../types';
import { usePrefs } from '../contexts/Preferences';
import { usePlayer } from '../contexts/PlayerContext';
import { allowed, cleanSong } from '../utils/discovery';
import { fold, searchable } from '../utils/search';
import { appendLists, moveRow } from '../utils/spotify';
import { MusicService } from '../services/MusicService';
import { libraryGroups, type Group } from '../utils/libraryGroups';
import { SwipeRow } from '../components/SwipeRow';
import { SpotifyImport } from '../components/SpotifyImport';
import { Chip, Cover, IconButton, Transition, ui } from '../components/MusicUI';

interface Props {
  playlists: Playlist[];
  viewingPlaylistId: string | null;
  setViewingPlaylistId: (id: string | null) => void;
  onPlayAll: (songs: Song[], shuffle: boolean) => void;
  onPlaySong: (song: Song, rows: Song[]) => void;
  onRemoveSong: (id: string, songId: string) => void;
  onLongPressSong: (song: Song) => void;
  accentColor: string;
  onCreatePlaylist: (name: string) => Promise<boolean>;
  onDeletePlaylist: (id: string) => void;
  save: (change: (list: Playlist[]) => Playlist[]) => Promise<boolean>;
}

function PlaylistCover({ list, accent, compact }: { list: Playlist; accent: string; compact: boolean }) {
  const images = list.songs
    .slice(0, 16)
    .filter(s => s.artwork)
    .slice(0, 4);
  const size = compact ? 46 : 62;
  if (images.length === 4) {
    return (
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          width: size,
          height: size,
          borderRadius: 13,
          overflow: 'hidden',
        }}
      >
        {images.map((song, i) => (
          <Cover key={i} size={size / 2} uri={song.artwork} accent={accent} />
        ))}
      </View>
    );
  }
  if (images[0]) return <Cover uri={images[0].artwork} size={size} accent={accent} />;
  return (
    <LinearGradient
      colors={[accent + 'aa', '#292342']}
      style={{
        width: size,
        height: size,
        borderRadius: 15,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: 'white', fontSize: 25, fontWeight: '900' }}>
        {Array.from(list.name)[0]?.toUpperCase()}
      </Text>
    </LinearGradient>
  );
}

type Sort = 'Saved' | 'A-Z' | 'Size';
export function LibraryScreen({
  playlists,
  viewingPlaylistId,
  setViewingPlaylistId: open,
  onPlayAll,
  onPlaySong,
  onRemoveSong,
  onLongPressSong,
  accentColor: accent,
  onCreatePlaylist,
  onDeletePlaylist,
  save,
}: Props) {
  const { p, runtime } = usePrefs();
  const { activeSong } = usePlayer();
  const [collapsed, collapse] = useState<Group[]>([]);
  const [sort, order] = useState<Sort>('Saved');
  const [query, search] = useState('');
  const [editing, edit] = useState(false);
  const [naming, rename] = useState(false);
  const [name, setName] = useState('');
  const [fix, pick] = useState<Song | null>(null);
  const [term, changeTerm] = useState('');
  const [loading, wait] = useState(false);
  const [matches, show] = useState<Song[]>([]);
  const [saving, busy] = useState(false);
  const request = useRef(0);

  const liked = playlists.find(l => l.id === 'liked');
  const current = playlists.find(l => l.id === viewingPlaylistId);
  useEffect(() => {
    if (viewingPlaylistId && !current) open(null);
    edit(false);
    search('');
    rename(false);
    pick(null);
    request.current++;
  }, [viewingPlaylistId, !!current]);

  const key = fold(query);
  const filtered = useMemo(() => {
    if (current) return [];
    const lists = playlists.filter(
      l =>
        l.id !== 'liked' &&
        (!key || fold(l.name).includes(key) || l.songs.some(s => searchable(s).both.includes(key)))
    );
    return lists.sort(
      (a, b) =>
        Number(!!b.pinned) - Number(!!a.pinned) ||
        (sort === 'A-Z'
          ? a.name.localeCompare(b.name)
          : sort === 'Size'
            ? b.songs.length - a.songs.length
            : 0)
    );
  }, [playlists, sort, key, current]);
  const grouped = useMemo(() => libraryGroups(filtered, collapsed, !!key), [filtered, collapsed, key]);
  const songs = useMemo(() => {
    const entries = current?.songs ?? [];
    return key ? entries.filter(s => searchable(s).both.includes(key)) : entries;
  }, [current, key]);
  const count = useMemo(() => playlists.reduce((sum, l) => sum + l.songs.length, 0), [playlists]);
  const modify = (id: string, change: (p: Playlist) => Playlist) =>
    save(rows => rows.map(row => (row.id === id ? change(row) : row)));
  const pin = (list: Playlist) => {
    collapse(old =>
      old.filter(
        group =>
          group !==
          (list.pinned ? (/^(sp-|web-|imported-)/.test(list.id) ? 'Imported' : 'My playlists') : 'Pinned')
      )
    );
    void modify(list.id, row => ({ ...row, pinned: !row.pinned }));
  };
  const move = (song: Song, other: Song) =>
    current && void modify(current.id, l => ({ ...l, songs: moveRow(l.songs, song.id, other.id) }));
  const trash = (list: Playlist) =>
    Alert.alert(
      'Delete ' + list.name + '?',
      list.songs.length + ' entries will be removed from this playlist only.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => onDeletePlaylist(list.id) },
      ]
    );
  const saveName = async () => {
    if (!name.trim() || saving) return;
    busy(true);
    try {
      const ok = current
        ? await modify(current.id, l => ({ ...l, name: name.trim() }))
        : await onCreatePlaylist(name.trim());
      if (ok) {
        collapse([]);
        rename(false);
        search('');
      }
    } finally {
      busy(false);
    }
  };
  async function find(text: string) {
    if (!text.trim()) return;
    const token = ++request.current;
    wait(true);
    show([]);
    try {
      const rows = await MusicService.searchTracks(text.trim());
      if (token === request.current) show(rows);
    } catch {
      if (token === request.current) show([]);
    } finally {
      if (token === request.current) wait(false);
    }
  }
  function choose(song: Song) {
    const text = song.title + ' ' + song.artist;
    changeTerm(text);
    pick(song);
    void find(text);
  }
  async function link(song: Song) {
    if (!current || !fix || saving) return;
    busy(true);
    try {
      if (
        await modify(current.id, l => ({
          ...l,
          songs: l.songs.map(old =>
            old.id === fix.id
              ? { ...cleanSong(song), id: old.id, source: 'spotify', catalogId: song.id }
              : old
          ),
        }))
      )
        pick(null);
    } finally {
      busy(false);
    }
  }
  const field = (
    <View style={[ui.field, { marginVertical: 12 }]}>
      <Ionicons name="search" size={18} color="#acacb9" style={{ marginLeft: 8 }} />
      <TextInput
        value={query}
        maxLength={150}
        autoCorrect={false}
        onChangeText={search}
        style={ui.input}
        placeholder={current ? 'Find a song or artist' : 'Playlists, songs or artists'}
        placeholderTextColor="#9898a7"
      />
      {!!query && <IconButton label="Clear filter" icon="close-circle" press={() => search('')} />}
    </View>
  );

  return (
    <View style={{ flex: 1, paddingHorizontal: 18 }}>
      {current ? (
        <View style={{ flex: 1 }}>
          <View style={ui.row}>
            <IconButton icon="chevron-back" label="Back to library" press={() => open(null)} />
            <View style={{ flex: 1 }}>
              <Text style={ui.eyebrow}>{current.songs.length} TRACKS</Text>
              <Text style={[ui.heading, { fontSize: 24 }]} numberOfLines={2}>
                {current.name}
              </Text>
            </View>
            <Chip
              label={editing ? 'Done' : 'Edit'}
              selected={editing}
              color={accent}
              press={() => edit(!editing)}
            />
          </View>
          {field}
          <View style={[ui.row, { gap: 8, marginBottom: 12, flexWrap: 'wrap' }]}>
            {editing && current.id !== 'liked' ? (
              <>
                <Chip
                  label="Rename"
                  press={() => {
                    setName(current.name);
                    rename(true);
                  }}
                  color={accent}
                />
                <Chip label={current.pinned ? 'Unpin' : 'Pin'} press={() => pin(current)} color={accent} />
                <IconButton
                  icon="trash-outline"
                  color="#ff728d"
                  label="Delete playlist"
                  press={() => trash(current)}
                />
              </>
            ) : (
              <>
                <Chip
                  color={accent}
                  selected
                  disabled={!songs.length}
                  label={key ? 'Play results' : 'Play in order'}
                  press={() => onPlayAll(songs, false)}
                />
                <Chip
                  color={accent}
                  label="Shuffle"
                  disabled={!songs.length}
                  press={() => onPlayAll(songs, true)}
                />
              </>
            )}
          </View>
          <Transition scene={editing ? 'reorder' : 'tracks'}>
            <FlatList
              data={songs}
              keyExtractor={s => s.id}
              initialNumToRender={10}
              windowSize={7}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingBottom: 90 }}
              ListEmptyComponent={
                <Text style={ui.caption}>
                  {key ? 'No matches here.' : 'Find a song and use its menu to add it here.'}
                </Text>
              }
              renderItem={({ item, index }) => {
                const track = (
                  <View style={[ui.row, { paddingVertical: p.compact ? 5 : 9 }]}>
                    {!editing && <Cover accent={accent} size={p.compact ? 38 : 49} uri={item.artwork} />}
                    <Pressable
                      style={[ui.text, { marginLeft: editing ? 0 : 12 }]}
                      onLongPress={() => onLongPressSong(item)}
                      onPress={() => (editing && item.source ? choose(item) : onPlaySong(item, songs))}
                    >
                      <Text
                        numberOfLines={1}
                        style={[ui.title, activeSong?.id === item.id && { color: accent }]}
                      >
                        {item.title}
                      </Text>
                      <Text numberOfLines={1} style={ui.caption}>
                        {index + 1} · {item.artist}
                      </Text>
                      {editing && item.source && (
                        <Text style={[ui.caption, { color: accent }]}>
                          {item.catalogId ? 'Change match' : 'Choose match'}
                        </Text>
                      )}
                    </Pressable>
                    {editing ? (
                      <>
                        <IconButton
                          label="Move up"
                          icon="arrow-up"
                          disabled={index === 0}
                          press={() => move(item, songs[index - 1])}
                        />
                        <IconButton
                          label="Move down"
                          icon="arrow-down"
                          disabled={index === songs.length - 1}
                          press={() => move(item, songs[index + 1])}
                        />
                        <IconButton
                          label="Remove song"
                          icon="remove-circle-outline"
                          color="#ff728d"
                          press={() =>
                            Alert.alert('Remove ' + item.title + '?', current.name, [
                              { text: 'Cancel' },
                              { text: 'Remove', onPress: () => onRemoveSong(current.id, item.id) },
                            ])
                          }
                        />
                      </>
                    ) : (
                      <IconButton
                        label={'More options for ' + item.title}
                        icon="ellipsis-horizontal"
                        press={() => onLongPressSong(item)}
                      />
                    )}
                  </View>
                );
                return editing ? track : <SwipeRow song={item}>{track}</SwipeRow>;
              }}
            />
          </Transition>
        </View>
      ) : (
        <>
          <View style={[ui.row, { gap: 8, flexWrap: 'wrap' }]}>
            <View style={{ flex: 1, minWidth: 110 }}>
              <Text style={ui.heading}>Library</Text>
              <Text style={ui.caption}>
                {playlists.length} lists · {count} tracks
              </Text>
            </View>
            <SpotifyImport
              accent={accent}
              commit={lists =>
                save(rows => appendLists(rows, lists)).then(ok => {
                  if (ok) {
                    search('');
                    order('Saved');
                    collapse([]);
                  }
                  return ok;
                })
              }
            />
            <Chip
              label="+ New"
              color={accent}
              selected
              press={() => {
                setName('');
                rename(true);
              }}
            />
          </View>
          {field}
          <FlatList
            data={grouped}
            removeClippedSubviews={false}
            keyExtractor={l => l.id}
            keyboardShouldPersistTaps="handled"
            windowSize={7}
            contentContainerStyle={{ paddingBottom: 90 }}
            ListHeaderComponent={
              <View>
                {liked &&
                  (!key ||
                    fold(liked.name).includes(key) ||
                    liked.songs.some(s => searchable(s).both.includes(key))) && (
                    <Pressable
                      onPress={() => open('liked')}
                      onLongPress={() => onPlayAll(liked.songs, true)}
                    >
                      <LinearGradient
                        colors={[accent + '64', '#241e35', '#16151f']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={[ui.row, { borderRadius: 22, padding: p.compact ? 15 : 23 }]}
                      >
                        <Ionicons name="heart" size={33} color="white" />
                        <View style={ui.text}>
                          <Text style={[ui.title, { fontSize: 21 }]}>Liked Songs</Text>
                          <Text style={[ui.caption, { color: '#ddd' }]}>{liked.songs.length} tracks</Text>
                        </View>
                        <Ionicons name="chevron-forward" size={21} color="white" />
                      </LinearGradient>
                    </Pressable>
                  )}
                {!!filtered.length && (
                  <View style={[ui.row, { justifyContent: 'space-between', marginTop: 16 }]}>
                    <Text style={ui.eyebrow}>{key ? 'SEARCH RESULTS' : 'PLAYLISTS'}</Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Sort playlists"
                      onPress={() =>
                        Alert.alert('Sort playlists', undefined, [
                          { text: 'Saved order', onPress: () => order('Saved') },
                          { text: 'A to Z', onPress: () => order('A-Z') },
                          { text: 'Most tracks', onPress: () => order('Size') },
                        ])
                      }
                      style={[ui.row, { gap: 6, paddingVertical: 8 }]}
                    >
                      <Ionicons name="swap-vertical" size={16} color={accent} />
                      <Text style={{ color: accent, fontWeight: '600' }}>
                        {sort === 'Size' ? 'Most tracks' : sort === 'Saved' ? 'Saved order' : 'A-Z'}
                      </Text>
                    </Pressable>
                  </View>
                )}
              </View>
            }
            ListEmptyComponent={
              <Text style={ui.caption}>
                {key
                  ? 'No other playlists match.'
                  : 'Create a playlist or bring your lists over from Spotify.'}
              </Text>
            }
            renderItem={({ item: row }) => {
              if (row.kind === 'section') {
                const closed = collapsed.includes(row.name) && !key;
                return (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ expanded: !closed }}
                    disabled={!!key}
                    onPress={() =>
                      collapse(old =>
                        old.includes(row.name) ? old.filter(name => name !== row.name) : [...old, row.name]
                      )
                    }
                    style={[ui.row, { gap: 9, paddingVertical: 14 }]}
                  >
                    <Ionicons
                      name={
                        row.name === 'Pinned'
                          ? 'pin'
                          : row.name === 'Imported'
                            ? 'cloud-done-outline'
                            : 'albums-outline'
                      }
                      color={accent}
                      size={19}
                    />
                    <Text style={[ui.title, { fontSize: 18, flex: 1 }]}>{row.name}</Text>
                    <Text style={ui.caption}>{row.count}</Text>
                    {!key && (
                      <Ionicons
                        name={closed ? 'chevron-forward' : 'chevron-down'}
                        size={17}
                        color="#aaaabb"
                      />
                    )}
                  </Pressable>
                );
              }
              const item = row.playlist;
              return (
                <View
                  style={[
                    ui.row,
                    {
                      backgroundColor: '#17171d',
                      padding: 10,
                      borderRadius: 18,
                      marginBottom: p.compact ? 6 : 9,
                    },
                  ]}
                >
                  <Pressable
                    style={[ui.row, { flex: 1 }]}
                    onPress={() => open(item.id)}
                    onLongPress={() => onPlayAll(item.songs, true)}
                  >
                    <PlaylistCover list={item} accent={accent} compact={p.compact} />
                    <View style={ui.text}>
                      <Text numberOfLines={1} style={ui.title}>
                        {item.name}
                      </Text>
                      <Text numberOfLines={1} style={ui.caption}>
                        {item.songs.length} tracks{item.id.startsWith('sp-') ? ' · Spotify' : ''}
                      </Text>
                    </View>
                  </Pressable>
                  <IconButton
                    label={(item.pinned ? 'Unpin ' : 'Pin ') + item.name}
                    icon={item.pinned ? 'pin' : 'pin-outline'}
                    color={item.pinned ? accent : '#9999aa'}
                    press={() => pin(item)}
                  />
                  <IconButton
                    icon="play-circle-outline"
                    label={'Play ' + item.name}
                    disabled={!item.songs.length}
                    press={() => onPlayAll(item.songs, false)}
                  />
                </View>
              );
            }}
          />
        </>
      )}
      <Modal
        visible={naming || !!fix}
        transparent
        animationType={runtime.motion ? 'fade' : 'none'}
        onRequestClose={() => {
          if (!saving) {
            rename(false);
            pick(null);
            request.current++;
          }
        }}
      >
        <View style={{ flex: 1, backgroundColor: '#000b', justifyContent: 'center', padding: 16 }}>
          <View style={[ui.card, { gap: 15, maxHeight: '90%' }]}>
            {fix ? (
              <>
                <Text style={ui.title}>Choose a match for {fix.title}</Text>
                <View style={ui.field}>
                  <TextInput
                    style={ui.input}
                    value={term}
                    onChangeText={v => {
                      changeTerm(v);
                      show([]);
                      request.current++;
                      wait(false);
                    }}
                    returnKeyType="search"
                    onSubmitEditing={() => find(term)}
                  />
                  <IconButton icon="search" label="Find match" press={() => find(term)} />
                </View>
                {loading ? (
                  <ActivityIndicator color={accent} />
                ) : (
                  <FlatList
                    style={{ flexShrink: 1 }}
                    keyboardShouldPersistTaps="handled"
                    data={matches.filter(s => s.id && allowed(s, p))}
                    ListEmptyComponent={<Text style={ui.caption}>Try a different title or artist.</Text>}
                    keyExtractor={(s, i) => s.id + i}
                    renderItem={({ item }) => (
                      <Pressable
                        disabled={saving}
                        onPress={() => link(item)}
                        style={[ui.row, { marginBottom: 12 }]}
                      >
                        <Cover uri={item.artwork} accent={accent} />
                        <View style={ui.text}>
                          <Text style={ui.title}>{item.title}</Text>
                          <Text style={ui.caption}>{item.artist}</Text>
                        </View>
                      </Pressable>
                    )}
                  />
                )}
              </>
            ) : (
              <>
                <Text style={ui.title}>{current ? 'Rename playlist' : 'New playlist'}</Text>
                <View style={ui.field}>
                  <TextInput
                    value={name}
                    autoFocus={naming}
                    style={ui.input}
                    placeholder="Playlist name"
                    placeholderTextColor="#aaa"
                    maxLength={180}
                    onChangeText={setName}
                    onSubmitEditing={saveName}
                  />
                </View>
              </>
            )}
            <View style={[ui.row, { justifyContent: 'flex-end', gap: 10 }]}>
              <Chip
                label="Cancel"
                color={accent}
                disabled={saving}
                press={() => {
                  rename(false);
                  pick(null);
                  request.current++;
                }}
              />
              {!fix && (
                <Chip
                  label="Save"
                  color={accent}
                  selected
                  disabled={!name.trim() || saving}
                  press={saveName}
                />
              )}
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
