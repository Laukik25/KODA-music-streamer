import React, { useState, useRef, useEffect } from 'react';
import { Alert, ActivityIndicator, FlatList, Modal, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { tools, usePrefs } from '../contexts/Preferences';
import { moveRow, spotifyImport } from '../utils/spotify';
import type { Playlist } from '../types';
import { Chip, IconButton, ui } from './MusicUI';

type Props = { accent: string; commit: (rows: Playlist[]) => Promise<boolean> };

export function SpotifyImport({ accent, commit }: Props) {
  const { runtime } = usePrefs();
  const [visible, show] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lists, setLists] = useState<Playlist[]>([]);
  const [omit, exclude] = useState(new Set<string>());
  const [skipped, setSkipped] = useState(0);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  function close() {
    if (!busy) {
      show(false);
      setLists([]);
      exclude(new Set());
    }
  }
  async function choose() {
    if (busy) return;
    setBusy(true);
    try {
      const files = await tools?.pickSpotify();
      if (!alive.current || files === null) return;
      if (!files) throw Error('Picker unavailable');
      const data = spotifyImport(files);
      setLists(data.lists);
      setSkipped(data.skipped);
      exclude(new Set());
    } catch {
      Alert.alert(
        'Could not open Spotify data',
        'Use the Account Data ZIP (up to 128 MB) or a Playlist or YourLibrary JSON file. Music metadata must fit in 16 MB. Larger exports can be imported one JSON file at a time.'
      );
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  const selected = lists.filter(row => !omit.has(row.id));
  const count = selected.reduce((n, row) => n + row.songs.length, 0);
  async function save() {
    if (busy || !selected.length) return;
    setBusy(true);
    try {
      if (await commit(selected)) {
        show(false);
        setLists([]);
        exclude(new Set());
        Alert.alert(
          'Saved to Library',
          selected.length +
            ' playlists · ' +
            count +
            ' tracks. Open a playlist and use Edit to choose a different match.'
        );
      }
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  return (
    <>
      <Chip color={accent} label="Spotify" press={() => show(true)} />
      <Modal
        visible={visible}
        transparent
        animationType={runtime.motion ? 'fade' : 'none'}
        onRequestClose={close}
      >
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#000a' }}>
          <View
            style={{
              backgroundColor: '#121216',
              borderTopLeftRadius: 28,
              borderTopRightRadius: 28,
              padding: 20,
              paddingBottom: 40,
              maxHeight: '92%',
              gap: 14,
            }}
          >
            <View style={ui.row}>
              <Text style={[ui.heading, { fontSize: 24, flex: 1 }]}>Import from Spotify</Text>
              <IconButton icon="close" label="Close importer" press={close} disabled={busy} />
            </View>
            {!lists.length ? (
              <View style={{ gap: 16 }}>
                <Text style={[ui.caption, { fontSize: 16, lineHeight: 23 }]}>
                  Choose your Spotify Account Data ZIP, Playlist JSON or YourLibrary JSON. Playlists and
                  Liked Songs are added as separate lists. Existing playlists stay intact.
                </Text>
                <Text style={[ui.caption, { lineHeight: 20 }]}>
                  Order and repeats are preserved. KODA reads the files on this phone and looks up titles
                  and artists online as tracks enter the queue. No Spotify sign-in needed.
                </Text>
                <View style={ui.row}>
                  <Chip label="Choose file" selected color={accent} press={choose} disabled={busy} />
                </View>
              </View>
            ) : (
              <>
                <Text style={ui.title}>
                  {selected.length} of {lists.length} playlists · {count} tracks
                </Text>
                <Text style={ui.caption}>
                  Tap to select. Use the arrows to set playlist order.
                  {skipped
                    ? ' Excluded ' + skipped + ' non-track or incomplete entries from the export.'
                    : ''}
                </Text>
                <View style={[ui.row, { gap: 8 }]}>
                  <Chip color={accent} label="All" disabled={busy} press={() => exclude(new Set())} />
                  <Chip
                    color={accent}
                    label="None"
                    disabled={busy}
                    press={() => exclude(new Set(lists.map(l => l.id)))}
                  />
                  <Chip color={accent} label="Change file" disabled={busy} press={choose} />
                </View>
                <FlatList
                  style={{ flexShrink: 1 }}
                  data={lists}
                  keyExtractor={l => l.id}
                  renderItem={({ item, index }) => (
                    <View style={[ui.row, { paddingVertical: 8 }]}>
                      <Pressable
                        style={[ui.row, { flex: 1 }]}
                        disabled={busy}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: !omit.has(item.id) }}
                        onPress={() => {
                          const next = new Set(omit);
                          if (next.has(item.id)) next.delete(item.id);
                          else next.add(item.id);
                          exclude(next);
                        }}
                      >
                        <Ionicons
                          name={omit.has(item.id) ? 'ellipse-outline' : 'checkmark-circle'}
                          size={24}
                          color={omit.has(item.id) ? '#888' : accent}
                        />
                        <View style={ui.text}>
                          <Text numberOfLines={1} style={ui.title}>
                            {item.name}
                          </Text>
                          <Text numberOfLines={1} style={ui.caption}>
                            {item.songs.length} tracks{item.songs[0] ? ' · ' + item.songs[0].title : ''}
                          </Text>
                        </View>
                      </Pressable>
                      <IconButton
                        label="Move playlist up"
                        disabled={busy || index === 0}
                        icon="arrow-up"
                        press={() => setLists(moveRow(lists, item.id, lists[index - 1].id))}
                      />
                      <IconButton
                        label="Move playlist down"
                        disabled={busy || index === lists.length - 1}
                        icon="arrow-down"
                        press={() => setLists(moveRow(lists, item.id, lists[index + 1].id))}
                      />
                    </View>
                  )}
                />
                <View style={ui.row}>
                  <Chip
                    label={'Import ' + count + ' tracks'}
                    selected
                    color={accent}
                    disabled={busy || !selected.length}
                    press={save}
                  />
                </View>
              </>
            )}
            {busy && <ActivityIndicator color={accent} />}
          </View>
        </View>
      </Modal>
    </>
  );
}
