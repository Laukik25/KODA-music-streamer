import React, { useEffect, useState } from 'react';
import { Alert, AppState, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import TrackPlayer, { Event } from '@rntp/player';
import { usePrefs } from '../contexts/Preferences';
import { Theme } from '../theme';
import { formatTime } from '../utils/timeFormat';

export function SleepTimer({ accentColor }: { accentColor: string }) {
  const { p } = usePrefs();
  const [open, setOpen] = useState(false);
  const [timer, setTimer] = useState(() => TrackPlayer.getSleepTimer());

  useEffect(() => {
    const refresh = () => setTimer(TrackPlayer.getSleepTimer());
    refresh();
    const timerId = open ? setInterval(refresh, 1000) : undefined;
    const expired = TrackPlayer.addEventListener(Event.SleepTimerTriggered, () => setTimer(null));
    const resume = AppState.addEventListener('change', state => {
      if (state === 'active') refresh();
    });
    return () => {
      clearInterval(timerId);
      expired.remove();
      resume.remove();
    };
  }, [open]);

  function choose(minutes: number | 'track' | 'off') {
    try {
      if (minutes === 'off') {
        TrackPlayer.cancelSleepTimer();
        setTimer(null);
      } else {
        const index = TrackPlayer.getActiveMediaItemIndex();
        if (index === null) {
          Alert.alert('Sleep timer', 'Start a track first.');
          return;
        }
        if (minutes === 'track') {
          TrackPlayer.sleepAfterMediaItemAtIndex(index);
          setTimer({ type: 'mediaItem', index });
        } else {
          TrackPlayer.sleepAfterTime(minutes * 60, { fadeOutSeconds: p.sleepFade });
          setTimer({ type: 'time', remainingSeconds: minutes * 60, fadeOutSeconds: p.sleepFade });
        }
      }
      setOpen(false);
    } catch {
      Alert.alert('Sleep timer', 'Unable to change the timer. Try again.');
    }
  }

  const status =
    timer?.type === 'time'
      ? formatTime(timer.remainingSeconds) + ' remaining'
      : timer
        ? 'Ends after track ' + (timer.index + 1)
        : 'Off';
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={timer ? 'Sleep timer on' : 'Sleep timer'}
        hitSlop={6}
        style={styles.button}
        onPress={() => setOpen(true)}
      >
        <Ionicons name="time-outline" size={24} color={timer ? accentColor : Theme.colors.textPrimary} />
      </Pressable>
      <Modal transparent visible={open} animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.overlay}>
          <Pressable
            accessibilityLabel="Close timer"
            style={StyleSheet.absoluteFill}
            onPress={() => setOpen(false)}
          />
          <View style={styles.sheet}>
            <Text style={styles.heading}>Sleep timer</Text>
            <Text style={styles.status}>{status}</Text>
            {[15, 30, 60].map(minutes => (
              <Pressable accessibilityRole="button" key={minutes} onPress={() => choose(minutes)}>
                <Text style={styles.option}>{minutes} minutes</Text>
              </Pressable>
            ))}
            <Pressable accessibilityRole="button" onPress={() => choose('track')}>
              <Text style={styles.option}>End of this track</Text>
            </Pressable>
            {timer && (
              <Pressable accessibilityRole="button" onPress={() => choose('off')}>
                <Text style={[styles.option, { color: accentColor }]}>Cancel timer</Text>
              </Pressable>
            )}
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  button: { padding: 9, backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 12 },
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: {
    backgroundColor: Theme.colors.cardBackground,
    padding: 24,
    paddingBottom: 40,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
  heading: { fontSize: 23, fontWeight: '700', color: '#fff' },
  status: { fontSize: 15, color: Theme.colors.textSecondary, marginVertical: 12 },
  option: { paddingVertical: 15, color: '#fff', fontSize: 17 },
});
