import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { usePrefs } from '../contexts/Preferences';
import { turnOnAlerts } from '../contexts/ReleaseAlerts';
import { Chip, Cover, IconButton, ui } from '../components/MusicUI';
import { SwipeRow } from '../components/SwipeRow';
import { MusicService } from '../services/MusicService';
import {
  artistSongs,
  artistsFromSongs,
  distinct,
  type Artist,
  type Profile,
  type Album,
} from '../utils/catalog';
import { names, sameName } from '../utils/search';
import { follows } from '../utils/releases';
import { allowed } from '../utils/discovery';
import type { Song } from '../types';

interface Props {
  artist: Artist;
  accent: string;
  seed: Song[];
  back: () => void;
  open: (artist: Artist) => void;
  play: (song: Song, list: Song[]) => void;
  menu: (song: Song) => void;
}
export function ArtistProfile({ artist, seed, accent, back, open, play, menu }: Props) {
  const { p, update } = usePrefs();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [page, setPage] = useState(1);
  const [busy, wait] = useState(true);
  const [status, report] = useState('');
  const [tab, switchTab] = useState<'Popular' | 'Albums' | 'Collaborations'>('Popular');
  const [album, choose] = useState<Album | null>(null);
  const [albumSongs, setAlbumSongs] = useState<Song[]>([]);
  const [retry, reload] = useState(0);
  const [end, setEnd] = useState(false);
  const token = useRef(0);
  useEffect(() => {
    const id = ++token.current;
    wait(true);
    report('');
    setPage(1);
    setEnd(false);
    async function refresh() {
      let resolved = artist;
      if (!artist.id) {
        const result = await MusicService.lookup(artist.name, 'Artists');
        resolved = result.artists.find(a => a.id && sameName(a.name, artist.name)) ?? artist;
      }
      if (id !== token.current) return;
      const data = await MusicService.profile(resolved);
      if (id !== token.current) return;
      setProfile(data);
      if (!data.songs.length) report('No more tracks returned. Try again.');
    }
    void refresh()
      .catch(() => {
        if (id === token.current) report('Could not refresh this artist. Tap to retry.');
      })
      .finally(() => {
        if (id === token.current) wait(false);
      });
    return () => {
      token.current++;
    };
  }, [artist.id, artist.name, retry]);

  const person = profile?.artist ?? artist;
  const following = p.followed.some(a => follows(a, person));
  const all = useMemo(
    () =>
      distinct([...(profile?.songs ?? []), ...artistSongs(seed, artist.name)]).filter(s => allowed(s, p)),
    [profile, seed, p, artist.name]
  );
  const collaborations = useMemo(() => all.filter(s => names(s.artist).length > 1), [all]);
  const related = profile?.artists.length
    ? profile.artists
    : artistsFromSongs(collaborations, [person]).slice(0, 10);
  const rows = album
    ? albumSongs.filter(s => allowed(s, p))
    : tab === 'Albums'
      ? []
      : tab === 'Collaborations'
        ? collaborations
        : all;

  const loadMore = async () => {
    if (!profile || busy) return;
    const id = ++token.current;
    wait(true);
    report('');
    try {
      let more = await MusicService.artistPage(person, page);
      if (token.current !== id) return;
      if (
        page === 1 &&
        person.id &&
        distinct([...profile.songs, ...more]).length === profile.songs.length
      ) {
        more = await MusicService.artistPage(person, page + 1);
        if (token.current !== id) return;
        setPage(page + 2);
      } else setPage(page + 1);
      const songs = distinct([...profile.songs, ...more]);
      if (songs.length === profile.songs.length) {
        if (!more.length) report('No additional tracks returned. Tap to retry.');
        else setEnd(true);
      } else {
        setProfile({ ...profile, songs });
      }
    } finally {
      if (id === token.current) wait(false);
    }
  };
  async function openAlbum(row: Album) {
    const id = ++token.current;
    choose(row);
    wait(true);
    setAlbumSongs([]);
    report('');
    try {
      const tracks = await MusicService.album(row.id);
      if (id === token.current) {
        setAlbumSongs(tracks);
        if (!tracks.length) report('Album unavailable. Tap to retry.');
      }
    } finally {
      if (id === token.current) wait(false);
    }
  }
  function selectTab(next: typeof tab) {
    if (album) {
      token.current++;
      wait(false);
      choose(null);
      report('');
    }
    switchTab(next);
  }
  const toggle = () =>
    update({ followed: following ? p.followed.filter(a => !follows(a, person)) : [person, ...p.followed] });
  const header = (
    <View style={{ gap: 12, marginBottom: 16 }}>
      <LinearGradient
        colors={[accent + '46', '#17171d']}
        style={{ padding: 16, borderRadius: 24, gap: 16 }}
      >
        <View style={ui.row}>
          <Cover accent={accent} size={80} uri={album?.image || person.image} />
          <View style={ui.text}>
            <Text style={[ui.eyebrow, { color: accent }]}>{album ? 'ALBUM' : 'ARTIST'}</Text>
            <Text style={[ui.heading, { fontSize: 24 }]} numberOfLines={2}>
              {album?.name || person.name}
            </Text>
            <Text style={ui.caption}>{album ? person.name : all.length + ' tracks loaded'}</Text>
          </View>
        </View>
        <View style={[ui.row, { gap: 8, flexWrap: 'wrap' }]}>
          {!!rows.length && (
            <Chip label="Play all" color={accent} selected press={() => play(rows[0], rows)} />
          )}
          <Chip label={following ? 'Following' : 'Follow'} color={accent} press={toggle} />
          {following && !!person.id && (
            <IconButton
              icon={p.releaseAlerts ? 'notifications' : 'notifications-outline'}
              color={accent}
              label="Release alerts for all followed artists"
              press={async () => {
                if (p.releaseAlerts) update({ releaseAlerts: false });
                else if (await turnOnAlerts()) update({ releaseAlerts: true });
              }}
            />
          )}
        </View>
        {following && !!person.id && (
          <Text style={ui.caption}>
            Alerts for followed artists{' '}
            {p.releaseAlerts ? 'on · checked when KODA opens' : 'off · tap the bell to enable'}
          </Text>
        )}
      </LinearGradient>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7 }}>
        {(['Popular', 'Albums', 'Collaborations'] as const).map(tag => (
          <Chip key={tag} label={tag} color={accent} selected={tag === tab} press={() => selectTab(tag)} />
        ))}
      </ScrollView>
      {tab === 'Albums' &&
        !album &&
        profile?.albums.map(row => (
          <Pressable key={row.id} onPress={() => openAlbum(row)} style={ui.row}>
            <Cover uri={row.image} accent={accent} />
            <View style={ui.text}>
              <Text style={ui.title}>{row.name}</Text>
              <Text style={ui.caption}>{row.year || 'Album'}</Text>
            </View>
          </Pressable>
        ))}
      {tab === 'Popular' && !!related.length && (
        <>
          <Text style={ui.eyebrow}>
            {profile?.artists.length ? 'SIMILAR ARTISTS' : 'ALSO ON THESE TRACKS'}
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {related.map(a => (
              <Chip key={a.id || a.name} label={a.name} color={accent} press={() => open(a)} />
            ))}
          </ScrollView>
        </>
      )}
      {!!status && (
        <Pressable
          onPress={() => {
            if (album) void openAlbum(album);
            else reload(retry + 1);
          }}
        >
          <Text style={ui.caption}>{status}</Text>
        </Pressable>
      )}
      {!rows.length && !busy && !status && !(tab === 'Albums' && profile?.albums.length) && (
        <Text style={ui.caption}>No entries available here.</Text>
      )}
    </View>
  );
  return (
    <View style={{ flex: 1, paddingHorizontal: 18 }}>
      <View style={ui.row}>
        <IconButton label="Back" icon="chevron-back" press={() => (album ? selectTab('Albums') : back())} />
        <Text style={ui.title} numberOfLines={1}>
          {person.name}
        </Text>
      </View>
      <FlatList
        key={tab + (album?.id ?? '')}
        data={rows}
        keyExtractor={s => s.id}
        contentContainerStyle={{ paddingBottom: 100 }}
        ListHeaderComponent={header}
        renderItem={({ item }) => (
          <SwipeRow song={item}>
            <View style={[ui.row, { paddingVertical: 7 }]}>
              <Pressable
                style={[ui.row, { flex: 1 }]}
                onPress={() => play(item, rows)}
                onLongPress={() => menu(item)}
              >
                <Cover uri={item.artwork} accent={accent} />
                <View style={ui.text}>
                  <Text style={ui.title} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <Text style={ui.caption} numberOfLines={1}>
                    {item.artist}
                  </Text>
                </View>
              </Pressable>
              <IconButton
                label={'Options for ' + item.title}
                icon="ellipsis-horizontal"
                press={() => menu(item)}
              />
            </View>
          </SwipeRow>
        )}
        ListFooterComponent={
          busy ? (
            <ActivityIndicator color={accent} />
          ) : tab !== 'Albums' && !end && profile ? (
            <Chip color={accent} label="Load more songs" press={loadMore} />
          ) : null
        }
      />
    </View>
  );
}
