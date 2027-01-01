# KODA for Android

KODA is a personal React Native and Expo music player. Playback requires an internet connection. The app keeps playlists, settings and optional listening history on the device.

## Search, library and Up Next

- **All** and **Artists** combine catalog names and song credits. Type a surname, scroll through the artist cards and tap a name for popular songs, collaborations, albums and related artists. Use **Load more songs** to request another page. Availability depends on the catalog.
- **Follow** saves the artist under Search. The bell on a catalog artist profile controls alerts for all followed artists. The first successful check sets a baseline. With permission, KODA checks again when opened after at least six hours. Checks pause in private mode and data saver.
- Use **Songs**, **Movies**, **Composers** and **Year** to narrow a search. Devanagari input gets a phonetic Latin alternative. Transliteration and word suggestions are approximate. Home voice commands understand phrases like “Play romantic songs by Arijit Singh”.
- **Hum with Google** hands off to the Google app when supported. The **Lyrics** search sends your phrase to Google only when submitted. Return to KODA and search for the title you find.
- Home groups listening controls and mixes in **For you**, discovery in **Moods**, and playback history in **Recent**. Use the mode button beside the greeting to change the player layout. A mood only changes discovery suggestions.
- Library groups playlists into **Pinned**, **My playlists** and **Imported**. Tap a group to collapse it. Search includes collapsed groups and leaves the saved order intact. The clock in the full player opens the sleep timer.
- In **Library**, filter by playlist, song or artist. Pin favourite lists, switch between saved order, A–Z and size, and open **Edit** to rename or move songs. Long-press a playlist to shuffle it.
- Swipe up on the player artwork to open **Up Next**. Tap a song to jump, or use its menu to put it next, move it or remove it. The search box appears for queues with more than 12 upcoming tracks. Clear affects only upcoming tracks. Turn native shuffle off for manual ordering.
- Pending tracks still need an online lookup. Only a limited window is prepared ahead of playback. Android can suspend background loading. Queue recovery on a cold start is limited to 250 tracks.

## Spotify import

1. Request **Account data** from [Spotify account privacy](https://www.spotify.com/account/privacy/). Keep the ZIP private. It can contain personal information unrelated to music.
2. In **Library → Spotify → Choose file**, select the ZIP or an individual Playlist or YourLibrary JSON file. A shared playlist URL cannot provide this import.
3. Choose the lists, arrange them with the arrows and confirm the import. **Saved** order shows the new playlists after existing ones, with pinned lists first. Saved tracks go to a separate **Spotify · Liked Songs** list. Duplicate playlist names receive a number.
4. Play a list in order. Imported items keep the order supplied in the file, including repeated songs. Non-track and incomplete entries are counted and skipped. Spotify folder structure and account syncing are outside this import.
5. KODA reads playlist and saved-track metadata locally. It sends track titles and artist names to the online catalog as playback queues them. No Spotify account credentials or audio files are imported. Availability varies by provider. To fix an unavailable or incorrect match, open **Edit → Choose match**, search and tap the preferred result. The replacement keeps its position.

An import accepts up to 128 MB of compressed data and 16 MB of selected metadata, with at most 2,000 playlists and 40,000 tracks per batch. For larger exports, select extracted JSON files individually. The maximum portable KODA backup is 8 MB. The new multipart library format is for large local libraries. Export a backup before downgrading.

## Implementation

- `PlayerContext.tsx` connects the UI to the native Android media session. `PlayerService.ts` manages pending tracks, catalog matching, queue edits and cancellation.
- `LibraryStore.ts` serializes edits and writes large libraries in chunks. `SpotifyFiles.kt` reads selected ZIP entries on a background thread. `spotify.ts` preserves the supplied order and assigns distinct IDs to repeated tracks.
- `MusicService.ts` handles online catalog requests. `search.ts` ranks results and generates spelling suggestions.

## Android development

The native media session uses `@rntp/player` 5.6. Build an ARM64 test APK with Node 22.13+ or 24, JDK 17 and Android SDK 36. Connect one authorized phone for the final command.

```sh
git clone https://github.com/Laukik25/KODA-music-streamer.git
cd KODA-music-streamer
npm ci
npm run typecheck
npm test
npm run phone:build
npm run phone
```

**KODA Dev** installs alongside KODA. The APK contains its own app bundle and needs an internet connection for playback. It has no download library. Do not replace or clear an existing KODA installation.

### Using the Android player

- **Home** offers a daily mix, recent and forgotten favourites, mood search, voice commands and listening modes. Search for a track and like it to seed the mix. Swipe right on a row to play it next.
- **Player** supports double taps on either side for ten-second jumps, a double tap in the centre for likes, and a vertical two-finger gesture for play and pause. Hold the artwork for A–B looping, speed, volume and touch lock. Remap gestures in Settings.
- **Lyrics** use supplied word timestamps or estimate word positions between timed lines. The timing badge distinguishes them. Adjust the per-song delay and font size in the lyrics panel. Plain text remains readable without invented timings.
- **Settings** includes sound profiles for Bluetooth, wired audio and speakers. Dynamics processing depends on Android's effects support. Crossfade is optional and uses a second stream near a transition. Adaptive bitrate applies only when the stream offers multiple qualities.
- **Library & privacy** exports JSON using the Android file picker. Backups contain playlist and preference data, so store them privately. They exclude audio, playback URLs, recent listening and device lock state. The previous library copy provides one-step undo.
- Add **KODA controls** from the Android widget picker or **KODA favourites** from the Quick Settings editor. OxygenOS handles screen-off gestures separately.

Run `npm run phone:watch` to observe the KODA Dev media session over USB. For live editing use `npm run android`. The debug APK is for development. Review dependency and content permissions and use a private release signing key before distributing builds.

See [TESTING.md](TESTING.md) for the device checklist and the native integration details.
