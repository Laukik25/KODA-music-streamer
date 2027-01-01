import React, { useMemo, useState } from 'react';
import { View, Text, FlatList, Pressable, Alert, TextInput } from 'react-native';
import { usePlayer } from '../contexts/PlayerContext';
import { usePrefs } from '../contexts/Preferences';
import { formatTime } from '../utils/timeFormat';
import { fold, searchable } from '../utils/search';
import { Cover, IconButton, ui } from './MusicUI';

type Props = { accent: string; shuffle: boolean; close: () => void; disableShuffle: () => void };
export const UpNext = React.memo(function UpNext({ accent, shuffle, close, disableShuffle }: Props) {
  const {
    activeSong,
    activePlaylist,
    waiting,
    skipped,
    removeUpcoming,
    retryQueue,
    reorderQueue,
    jumpTo,
    isPlaying,
    togglePlay,
  } = usePlayer();
  const { p } = usePrefs();
  const [editing, edit] = useState('');
  const [filter, search] = useState('');
  const upcoming = useMemo(() => {
    const current = activePlaylist.findIndex(s => s.id === activeSong?.id);
    const ready =
      current < 0
        ? []
        : shuffle
          ? activePlaylist.filter((_, index) => index !== current)
          : activePlaylist.slice(current + 1);
    const ids = new Set(ready.map(r => r.id));
    const rows = [...ready, ...waiting.filter(s => !ids.has(s.id) && s.id !== activeSong?.id)];
    return rows.map((song, index) => ({ song, index, ready: index < ready.length }));
  }, [activeSong?.id, activePlaylist, waiting, shuffle]);
  const data = useMemo(() => {
    const key = fold(filter.trim());
    return key ? upcoming.filter(({ song }) => searchable(song).both.includes(key)) : upcoming;
  }, [upcoming, filter]);

  const clear = () =>
    Alert.alert('Clear Up Next?', 'The current track keeps playing. Your playlists stay intact.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear',
        style: 'destructive',
        onPress: () => {
          removeUpcoming();
          edit('');
          search('');
        },
      },
    ]);
  if (!activeSong) return null;
  return (
    <View style={{ flex: 1 }}>
      <View style={[ui.row, ui.card, { backgroundColor: accent + '18' }]}>
        <Cover uri={activeSong.artwork} accent={accent} />
        <View style={ui.text}>
          <Text style={[ui.eyebrow, { color: accent }]}>{isPlaying ? 'NOW PLAYING' : 'PAUSED'}</Text>
          <Text style={[ui.title, { marginTop: 4 }]} numberOfLines={1}>
            {activeSong.title}
          </Text>
          <Text style={ui.caption} numberOfLines={1}>
            {activeSong.artist}
          </Text>
        </View>
        <IconButton
          icon={isPlaying ? 'pause' : 'play'}
          color={accent}
          label={isPlaying ? 'Pause' : 'Play'}
          press={togglePlay}
        />
      </View>
      {shuffle ? (
        <Pressable onPress={disableShuffle} style={{ paddingVertical: 14 }}>
          <Text style={{ color: accent }}>Shuffle is on · Tap for ordered playback and editing</Text>
        </Pressable>
      ) : null}
      {upcoming.length > 12 || filter ? (
        <View style={[ui.field, { marginTop: 10 }]}>
          <TextInput
            value={filter}
            onChangeText={search}
            style={ui.input}
            placeholder="Find a song or artist"
            placeholderTextColor="#aaaab7"
          />
          {!!filter && <IconButton icon="close" label="Clear search" press={() => search('')} />}
        </View>
      ) : null}
      <View style={[ui.row, { height: 44 }]}>
        <Text style={[ui.eyebrow, { flex: 1 }]}>
          {upcoming.length} {upcoming.length === 1 ? 'TRACK' : 'TRACKS'}
        </Text>
        {!!upcoming.length && !shuffle && (
          <Pressable hitSlop={8} onPress={clear}>
            <Text style={{ color: '#ccc' }}>Clear</Text>
          </Pressable>
        )}
      </View>
      {!!skipped && (
        <Pressable onPress={retryQueue} style={{ paddingBottom: 10 }}>
          <Text style={ui.caption}>
            {skipped} unavailable or filtered{waiting.length ? ' · Load more' : ''}
          </Text>
        </Pressable>
      )}
      <FlatList
        data={data}
        style={{ flex: 1 }}
        keyExtractor={r => r.song.id}
        initialNumToRender={9}
        maxToRenderPerBatch={8}
        windowSize={5}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingBottom: 60 }}
        ListEmptyComponent={
          <Text style={ui.caption}>
            {filter ? 'No matches in Up Next.' : 'Swipe right on a song to play it next.'}
          </Text>
        }
        renderItem={({ item: { song, index, ready } }) => (
          <View style={{ marginBottom: 8 }}>
            <View style={[ui.row, { minHeight: p.compact ? 48 : 58 }]}>
              <Pressable
                style={[ui.row, { flex: 1 }]}
                onPress={() => {
                  jumpTo(song.id);
                  close();
                }}
              >
                <Cover uri={song.artwork} accent={accent} size={p.compact ? 36 : 44} />
                <View style={ui.text}>
                  <Text numberOfLines={1} style={ui.title}>
                    {song.title}
                  </Text>
                  <Text numberOfLines={1} style={ui.caption}>
                    {shuffle ? '' : index + 1 + '  ·  '}
                    {song.artist}
                  </Text>
                </View>
              </Pressable>
              {!ready ? (
                <Text style={{ fontSize: 11, color: '#a2a2b3' }}>Pending</Text>
              ) : song.duration ? (
                <Text style={ui.caption}>{formatTime(song.duration)}</Text>
              ) : null}
              {!shuffle && (
                <IconButton
                  icon="ellipsis-horizontal"
                  label={'Edit ' + song.title}
                  color={editing === song.id ? accent : '#adadbd'}
                  press={() => edit(editing === song.id ? '' : song.id)}
                />
              )}
            </View>
            {!shuffle && editing === song.id && (
              <View
                style={[
                  ui.row,
                  { justifyContent: 'space-evenly', borderRadius: 14, backgroundColor: '#1e1e25' },
                ]}
              >
                <IconButton
                  icon="play-skip-forward"
                  label="Play next"
                  disabled={!index}
                  color={accent}
                  press={() => {
                    reorderQueue(song.id, 'top');
                    edit('');
                  }}
                />
                <IconButton
                  icon="arrow-up"
                  label="Move up"
                  disabled={!index}
                  press={() => reorderQueue(song.id, 'move', upcoming[index - 1]?.song.id)}
                />
                <IconButton
                  icon="arrow-down"
                  label="Move down"
                  disabled={index === upcoming.length - 1}
                  press={() => reorderQueue(song.id, 'move', upcoming[index + 1]?.song.id)}
                />
                <IconButton
                  icon="arrow-down-circle-outline"
                  label="Move to end"
                  disabled={index === upcoming.length - 1}
                  press={() => {
                    reorderQueue(song.id, 'bottom');
                    edit('');
                  }}
                />
                <IconButton
                  icon="remove-circle-outline"
                  label="Remove from queue"
                  color="#ff7486"
                  press={() => {
                    removeUpcoming(song.id);
                    edit('');
                  }}
                />
              </View>
            )}
          </View>
        )}
      />
    </View>
  );
});
