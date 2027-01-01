import React, { useRef, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Modal,
  Animated,
  Dimensions,
} from 'react-native';
import { Cover } from './MusicUI';
import { usePrefs } from '../contexts/Preferences';
import { Ionicons } from '@expo/vector-icons';
import { Song } from '../types';
import { Theme } from '../theme';

const { height } = Dimensions.get('window');

interface Props {
  visible: boolean;
  song: Song | null;
  onClose: () => void;
  onSimilar: (song: Song) => void;
  onHide: (song: Song, artist: boolean) => void;
  onPlayNext: (song: Song) => void;
  onAddToPlaylist: (song: Song) => void;
  isLiked: boolean;
  onToggleLike: (song: Song) => void;
  accentColor: string;
  isLibraryView?: boolean;
  onRemoveFromPlaylist?: (song: Song) => void;
}

export const ContextMenu = ({
  visible,
  song,
  onClose,
  onSimilar,
  onHide,
  onPlayNext,
  onAddToPlaylist,
  isLiked,
  onToggleLike,
  accentColor,
  isLibraryView,
  onRemoveFromPlaylist,
}: Props) => {
  const { runtime } = usePrefs();
  const translateY = useRef(new Animated.Value(height)).current;

  useEffect(() => {
    if (!runtime.motion) {
      translateY.setValue(visible ? 0 : height);
      return;
    }
    if (visible) {
      Animated.spring(translateY, { toValue: 0, useNativeDriver: true, tension: 60, friction: 12 }).start();
    }
  }, [visible, runtime.motion]);

  const handleClose = () => {
    Animated.timing(translateY, {
      toValue: height,
      duration: runtime.motion ? 250 : 0,
      useNativeDriver: true,
    }).start(onClose);
  };

  if (!song) return null;

  return (
    <Modal visible={visible} transparent={true} animationType="none" onRequestClose={handleClose}>
      <View style={styles.overlay}>
        <TouchableOpacity style={styles.touchableBackdrop} activeOpacity={1} onPress={handleClose} />

        <Animated.View style={[styles.sheet, { transform: [{ translateY }] }]}>
          <ScrollView showsVerticalScrollIndicator={false}>
            <View style={styles.handle} />

            <View style={styles.header}>
              <Cover uri={song.artwork} size={50} accent={accentColor} />
              <View style={styles.headerText}>
                <Text style={styles.title} numberOfLines={1}>
                  {song.title}
                </Text>
                <Text style={styles.artist} numberOfLines={1}>
                  {song.artist}
                </Text>
              </View>
            </View>

            <View style={styles.divider} />

            <TouchableOpacity
              style={styles.actionRow}
              onPress={() => {
                onPlayNext(song);
                handleClose();
              }}
            >
              <Ionicons name="return-down-forward" size={24} color={Theme.colors.textPrimary} />
              <Text style={styles.actionText}>Play Next</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.actionRow}
              onPress={() => {
                onAddToPlaylist(song);
                handleClose();
              }}
            >
              <Ionicons name="list-circle" size={24} color={Theme.colors.textPrimary} />
              <Text style={styles.actionText}>Add to Playlist...</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.actionRow}
              onPress={() => {
                onToggleLike(song);
                handleClose();
              }}
            >
              <Ionicons
                name={isLiked ? 'heart' : 'heart-outline'}
                size={24}
                color={isLiked ? accentColor : Theme.colors.textPrimary}
              />
              <Text style={[styles.actionText, isLiked && { color: accentColor }]}>
                {isLiked ? 'Remove from Liked' : 'Like Song'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.actionRow} onPress={() => onSimilar(song)}>
              <Ionicons name="radio-outline" size={24} color={accentColor} />
              <Text style={styles.actionText}>Play similar songs</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.actionRow} onPress={() => onHide(song, false)}>
              <Ionicons name="eye-off-outline" size={24} color="#eee" />
              <Text style={styles.actionText}>Hide this track</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.actionRow} onPress={() => onHide(song, true)}>
              <Ionicons name="ban-outline" size={24} color="#eee" />
              <Text style={styles.actionText}>Block main artist</Text>
            </TouchableOpacity>
            {isLibraryView && onRemoveFromPlaylist && (
              <TouchableOpacity
                style={styles.actionRow}
                onPress={() => {
                  onRemoveFromPlaylist(song);
                  handleClose();
                }}
              >
                <Ionicons name="trash-outline" size={24} color="#FF453A" />
                <Text style={[styles.actionText, { color: '#FF453A' }]}>Remove from this Playlist</Text>
              </TouchableOpacity>
            )}
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.6)' },
  touchableBackdrop: { ...StyleSheet.absoluteFill },
  sheet: {
    maxHeight: '90%',
    backgroundColor: '#111111',
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    padding: 25,
    paddingBottom: 50,
  },
  handle: {
    width: 40,
    height: 5,
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: 5,
    alignSelf: 'center',
    marginBottom: 25,
  },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 20 },
  headerText: { flex: 1, marginLeft: 15 },
  title: { color: Theme.colors.textPrimary, fontSize: 18, fontWeight: 'bold' },
  artist: { color: Theme.colors.textSecondary, fontSize: 14 },
  divider: { height: 1, backgroundColor: 'rgba(255,255,255,0.1)', marginBottom: 15 },
  actionRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 15 },
  actionText: { color: Theme.colors.textPrimary, fontSize: 18, marginLeft: 20, fontWeight: '500' },
});
