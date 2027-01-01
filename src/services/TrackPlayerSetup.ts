import TrackPlayer, { PlayerCommand } from '@rntp/player';

let initialized = false;

export function setupPlayer() {
  if (!initialized) {
    TrackPlayer.setupPlayer({
      contentType: 'music',
      handleAudioBecomingNoisy: true,
      audioMixing: 'exclusive',
      android: { wakeMode: 'network', taskRemovedBehavior: 'continue' },
    });
    initialized = true;
  }

  TrackPlayer.setCommands({
    handling: 'native',
    capabilities: [
      PlayerCommand.PlayPause, PlayerCommand.Previous, PlayerCommand.Next,
      PlayerCommand.Seek, PlayerCommand.Stop,
    ],
  });
}
