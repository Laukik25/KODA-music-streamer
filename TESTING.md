# KODA Android test guide

Use KODA Dev for these checks. The standard app and its saved library stay separate. Use an internet connection and tracks you have permission to play. Automated tests use simulated data.

## Version 1.2.1 Dev checks

Check for **v1.2.1** beside the KODA logo before testing. Run these checks on a phone with the Android keyboard open and closed.

| Case | Action | Expected |
|---|---|---|
| B1 | Swipe up and down in Search with an empty field, a partial query and a long result list | The search bar and bottom tabs remain available. A vertical drag never queues a song |
| B2 | Type a query and tap the cross immediately. Repeat while results are loading and after they appear | The empty Search page returns. Older requests cannot repopulate it |
| B3 | Search for Enigma in both All and Artists, then open an artist | Artist cards appear when the catalog returns matching identities or credits. Catalog failures offer a retry |
| B4 | Switch among Search, Home, Library and the full player during a lookup | No transparent page or modal blocks navigation. Home shows no automatic recommendation alert |
| B5 | Select Moods, Recent and For you. Change mode from the button beside the greeting | Mood searches keep the player mode. The sleep timer has a clock icon |
| B6 | Collapse a playlist group, search for a hidden list and clear the filter | Matching lists are visible while searching. Clearing restores the collapsed groups |

## Version 1.2 checks

| Case | Action | Expected |
|---|---|---|
| D1 | Search Pathak in All and Artists, then scroll the artist cards | Multiple names can appear independently of the top track. Check whether the live directory returns both Falguni and Shruti |
| D2 | Search Falguni Pathak, open her card and load another page | Merged results use unique IDs. Additional pages add items when supplied by the catalog |
| D3 | Open an album and a collaboration, follow the artist and restart | The profile remains accessible from Following. The album opens a playable track list when available |
| D4 | Open Home repeatedly and switch Normal, Driving, Gym, Normal | No recommendation alert or blank fade. The mode selector stays in place |
| D5 | Choose two mood chips quickly with a slow connection | A late response cannot overwrite the latest selection. Empty results keep prior picks |
| D6 | Search a Devanagari artist name, movie, composer and year | Compare the Latin suggestion and results against catalog credits |
| D7 | Try voice, Hum with Google and a lyric phrase | Voice search works where a recognizer exists. Google handles the latter two. Unsupported humming shows instructions |
| D8 | Enable and deny release alerts in turn | Declining leaves alerts off. The first successful scan establishes a baseline without a notification |

## Version 1.1 checks

Use a small test export, or create a JSON file with the following fictional entries. No music is required for the import checks.

```json
{"playlists":[{"name":"Demo","items":[{"track":{"trackName":"First","artistName":"Example"}},{"episode":{}},{"track":{"trackName":"Second","artistName":"Example"}},{"track":{"trackName":"First","artistName":"Example"}}]},{"name":"Empty","items":[]}]}
```

| Case | Action | Expected |
|---|---|---|
| I1 | Select the file through Library → Spotify, reorder lists and cancel | Three tracks and one skipped entry are reported. Nothing is saved |
| I2 | Import twice, inspect both lists and restart | The order is First, Second, First. Duplicate list names get suffixes. Existing likes remain intact |
| I3 | Import invalid JSON and an unrelated ZIP | Both fail without saving a partial batch |
| I4 | Open Edit, choose a manual match for the second occurrence, pin, rename and export | Other occurrences stay independent. Pin and chosen match survive restore |
| I5 | Choose an Account Data ZIP with multiple Playlist JSON files and YourLibrary | Preview orders files numerically. Saved tracks have their own list. Compare order with the files |
| F1 | Type starbiy, accept the suggestion, then switch between Songs and Artists while typing | Starboy is suggested. Only the latest search can supply results |
| F2 | Search Example in Artists, then search a title in Library | Artist matches show their tracks. Library filtering leaves saved order intact |
| F3 | Test a long title with large Android text and reduced motion | Menus stay accessible. Tab transitions and artwork fades turn off |

The optional JVM test `tests/SpotifyFilesTest.java` runs against the compiled Android Kotlin classes. After building, run `java -Dfile.encoding=UTF-8 -cp "android/app/build/tmp/kotlin-classes/debug;kotlin-stdlib.jar" tests/SpotifyFilesTest.java` on Windows, replacing the JAR name with the full path to the installed Kotlin standard library. It uses only synthetic ZIPs and files.

## Launch on a USB-connected phone

The Android test APK runs by itself. You only need the laptop for installation and the optional playback monitor.

1. From a fresh checkout, use Node 22.13+ or 24, JDK 17, Android SDK 36 with platform-tools on PATH and ANDROID_HOME set. Run `npm ci`, `npm run typecheck`, `npm test`, then `npm run phone:build`. The build generates an ARM64 APK at `android/app/build/outputs/apk/phone/KODA-Dev.apk`. Skip this step if that APK is already built for the current code.
2. Connect just the test phone, unlock it and approve USB debugging for your own laptop. Close any older Expo terminal with Ctrl+C. Run `npm run phone` from the project root. Approve the KODA Dev update on the phone if requested. The script checks the package name, main activity, embedded JS bundle and playback service before it installs with `adb install -r`. It then opens KODA Dev directly.
3. You can unplug after launch. If you see an Expo server picker or an error about `127.0.0.1:8097`, you opened the old dev client. Make sure the update succeeded and open **KODA Dev**. Do not uninstall the standard app. If the signature is incompatible, stop and check which signing key was used for the existing development install.

For a live screen-off check, use `npm run phone -- --watch` during installation, or `npm run phone:watch` to watch the already-installed app. Keep the USB cable attached for this optional check. The monitor prints changes in KODA Dev's Android media-session state for up to two minutes. It reads no audio, sends no playback commands and saves no logs. Stop it with Ctrl+C. Manufacturers may format the diagnostic output differently.

The first time you start playback, look for **PLAYING**. Turn the screen off and try the two-finger gesture twice with a few seconds between swipes. Watch for **PAUSED** and then **PLAYING** on the laptop without waking or unlocking the phone. If it stays on **WAITING FOR KODA DEV**, make sure you used the test app and check the media card as described below.

### Developer workflow

- Run `npm run phone -- --check` to inspect an already-built phone APK without contacting a device.
- Run `npm run phone:build` again when you change the app. The phone build disables practice tracks and embeds the JS bundle. It uses the same development package and debug key as a local dev client. The normal production build keeps the original application ID and does not display test tracks.
- For live editing, `npm run android` installs the regular Metro client in place of the standalone test build. This mode needs the laptop and Expo. Run `npm run phone` to restore the standalone test APK.
- If a generated Android folder targets another package, use a fresh checkout for KODA Dev. The build script refuses to prebuild over a different application ID. Expo Go cannot load the native player.

## First five minutes

1. Open **KODA Dev**, then **Search**. Choose a playable track with at least two more results below it. Tap the mini player. Check that the progress display moves.
2. Swipe vertically on the artwork with two fingers together. Time should stop. Repeat in the other direction to resume. Try a pinch, a diagonal, a short two-finger drag and a third finger. None should skip, dismiss or toggle.
3. Swipe left to advance and right within the first three seconds to go back. Later, Previous may restart the current track. Swipe up for the queue. Tap a track to jump. Swipe down on the artwork to minimize, then swipe up on the mini player.
4. Open lyrics for a track with timestamps. Tap a word, change its delay by 0.5 seconds, then close and reopen the panel. The saved delay should match and seeking should follow the displayed timing.
5. Tap the moon and choose **End of this track**. Seek near the end with repeat off. Playback should pause at the boundary. Start another track for the remaining checks.

## Screen off and lock screen

Start KODA Dev last so Android selects its media session. Pause any other media app first.

- With the lock screen lit, use the Android media card. Try pause, play, next and previous where available. Unlock. Title, timer and the play icon should match.
- In OxygenOS Settings search for **Screen-off gestures** and enable **Music control** if available. With the display fully off, draw two parallel vertical strokes with two fingers. Wake the phone and verify pause. Turn the screen off again and repeat to resume. Try drawing < and > for previous and next. This option depends on the installed OxygenOS build.
- Android owns lock-screen input. KODA uses the native media session. It does not capture global touches or require accessibility or overlay access. A gesture while the lit lock screen is showing is separate from the screen-off gesture.
- If the media card works but the gesture does nothing, report the OxygenOS version and whether Music control appears. Check the phone's background battery settings for KODA Dev if playback stops when the display turns off.

## Edge-case checklist

Use test playlists in KODA Dev. For listening checks choose audio you have permission to play. Mark the case pass, fail or unavailable. A short report such as **Q2 failed, track 3 played before 2, shuffle off** is enough. Include the Android and OxygenOS versions, what you did, what you expected and what you observed. Omit serial numbers, account details, signed URLs and full device logs.

| ID | Action | Expected result |
| --- | --- | --- |
| G1 | Pause from headphones, then use the two-finger gesture in KODA | The first gesture resumes and the icon agrees |
| G2 | Start a swipe, then interrupt it by going home or locking the screen | Artwork returns to its normal location |
| G3 | Drag the seek slider horizontally, scroll lyrics, edit the queue | The underlying player stays in place |
| G4 | Open timer, lyrics, queue, playlist and create dialogs, press Back once for each | Only the top layer closes |
| Q1 | Tap three tracks rapidly and wait for loading to finish | The final selection wins and no earlier results arrive in its queue |
| Q2 | With shuffle off, move an upcoming track to top, bottom and another position | The playing item stays put and Next follows the order shown |
| Q3 | Long press a recently played track, use Play Next twice | A single entry appears after the current one |
| Q4 | Try Next at the final track with repeat off, then press play after it ends | No invented track or crash. Play can restart the last item |
| Q5 | Cycle repeat through all, one, off and seek to the end each time | All wraps at queue end, one repeats the same item, off stops at queue end |
| Q6 | Turn shuffle on, skip several times, reopen the player, then turn it off | Native shuffle is retained. Manual queue editing returns when off |
| Q8 | Put a track beyond the preloaded window first, move it down, remove a pending track and clear during loading | Prepared tracks keep their order, the active song continues and late lookups do not repopulate the queue |
| Q9 | Search a long queue, jump to a pending result and return to Up Next | The selected item plays on a successful lookup. Subsequent tracks stay in sequence |
| Q7 | If available, play a playlist longer than 26 different tracks | In the foreground, later tracks load as the queue advances. Check background behavior separately |
| T1 | Set 15 minutes, replace with 30, reopen the timer and cancel | Only one countdown exists. Cancel removes the active indicator |
| T2 | Use a timed sleep with repeat enabled, lock the phone and wait | Playback pauses when the timer expires. The clock runs during pauses too |
| L1 | Open an empty playlist, press Play and Shuffle | Nothing plays and the app remains responsive |
| L2 | Try a blank name, a long name, Marathi text and emoji | Blank names are rejected. Other names remain legible or truncate without breaking layout |
| L3 | Like twice quickly, then like once. Create a list, add two tracks, reopen KODA Dev | One like remains. The list and both entries persist. Nothing autoplays after a cold start |
| L4 | Cancel a deletion, then delete only a disposable playlist | Cancel preserves it. Delete removes only that list. Liked Songs remains |
| S1 | Submit spaces, a nonsense search, and two different searches rapidly | No empty request. A clear empty state appears. Old results never replace a newer query |
| S2 | Switch tracks while lyrics load. Try untimed or unavailable lyrics | No lines from the old song remain. Missing lyrics leave playback usable |
| S3 | Disable data and Wi-Fi during a remote lookup, then restore them and retry | No false playing state or phantom queue entries. No offline playback mode appears |
| H1 | Disconnect Bluetooth or wired headphones during playback | Check for pause before audio moves to the speaker |
| H2 | Take a call or let a navigation prompt interrupt playback, then return | No simultaneous streams. Play/pause reflects actual audio focus |
| H3 | Leave the app playing in the background and reopen it after a track change | Title, controls and progress reflect the native queue |
| H4 | Use larger system text, dark mode and a long title | Core controls and the final list row stay reachable |

## Additional Android checks

| ID | Action | Expected result |
| --- | --- | --- |
| A1 | Add the widget, play a track and use its three controls | Only KODA responds. Private listening hides the title on the widget |
| A2 | Choose a playlist in Modes, add KODA favourites in the tile editor, tap twice several seconds apart | Each tap opens KODA and starts a mix from that list |
| A3 | Try the ten bands and bass on a supported Android 9+ phone, then connect Bluetooth and switch back | The sound page reports support. Different output profiles persist |
| A4 | Set crossfade to 3 seconds and play two long tracks. Then seek back, skip, unplug and pause during the overlap | No second stream continues after pause or a track change. Saver modes disable overlap |
| A5 | Hold the artwork, set A then B at least 0.5 seconds later | The section loops until cleared or the track changes |
| A6 | Enable touch lock, try a swipe, then hold to unlock | The swipe has no effect. System media controls stay available |
| A7 | Check precise, estimated, plain and missing lyrics. Try small and large text | Timing labels reflect the data. Plain text has no animated highlight |
| A8 | Export, add a disposable playlist, import the saved backup and try a malformed JSON file | Only confirmed, valid backups replace the library. Device lock remains unchanged |
| A9 | Enable private listening and change tracks. Disable it after testing | No private history or saved playback position is written while enabled |
| A10 | Enable device lock, background for 20 seconds and return | A device authentication action protects the screens. System media controls remain usable |
| A11 | Enable low memory or data saver, disable motion, navigate among all skins | The queue fills in smaller batches and decorative motion stops |
| A12 | Start focus, workout and sleep timers separately. Test the final fade with headphones at low volume | Focus and workout reminders appear when the app is active. Timed sleep uses the native timer |
| A13 | Play for 20 seconds, go Home, close KODA and reopen | A resume item appears without autoplay. Pressing play resolves fresh URLs and resumes |
| A14 | Block a track or artist from its menu, then clear the block | Blocked results stay out of the player. Clearing the block makes them eligible again |
| A15 | Start voice search or cancel the speech prompt | Supported devices search or perform that command. Cancellation leaves playback unchanged |
| A16 | Disable and re-enable network access during playback | Check recovery after a network failure. A manual retry may be needed for an expired URL |

## Native integration

Use Expo prebuild after installing dependencies. The KODA config plugin copies the Android integration into the generated app, registers the widget and tile, and adds a small player lifecycle callback to the local RNTP 5.6 Android source during prebuild. Reinstalling dependencies resets that callback. The plugin checks both insertion anchors and safely handles repeat prebuilds.

The home screen, player and settings tests use lightweight host mocks. They do not exercise Android audio output, OEM power management, device credentials or interactive system dialogs.

## Build and storage notes

| Build | Android application ID |
| --- | --- |
| Standard, preview or production | `com.yourname.kodaplayer` |
| Development | `com.yourname.kodaplayer.dev` |

Keep the original ID and signing identity for an in-place update and use a compatible version code. Do not uninstall or clear the original app to solve an install error. A dev install does not migrate the original data.

The current native build pins AsyncStorage 3.1.1 in the manifest and lockfile. Expo SDK 56 recommends 2.2.0, so `npx expo install --check` can warn. The app intentionally uses the legacy default store and the existing keys `user_playlists` and `LAST_PLAYED_SONG`. Test an upgrade with disposable data and a matching signing key before changing storage versions. An isolated dev install alone does not prove an in-place upgrade preserves data.

The automated tests use a simulated player and storage. Physical gestures, calls, Bluetooth, background restrictions and real provider availability require a device. The native queue is filled in batches with up to 25 upcoming items. When JavaScript is suspended, only items already loaded are available until the app resumes.
