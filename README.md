# KODA-music-streamer
A full-stack React Native music streaming experiment featuring real-time encrypted audio decryption, multi-tier lyric synchronization, and paginated HTML scraping for cross-platform playlist imports. Built for educational and portfolio purposes only.


# 🎵 React Native Audio & Integration Sandbox

This project is a high-performance, cross-platform music streaming application built to demonstrate advanced full-stack systems integration, data scraping, cryptography, and native audio state management within a React Native environment. 

**⚠️ Disclaimer:** This project is an open-source experiment designed strictly for **Educational and Personal Portfolio Use Only**. It is not intended for commercial use or distribution. The application does not host, store, or distribute any copyrighted material. All data is retrieved dynamically via publicly accessible gateways to demonstrate API routing and web parsing techniques.

---

## 🧠 Full-Stack Architecture Highlights

While this is technically a client-side application, the data handling, security bypassing, and microservice-style routing built into the core logic mirror heavy backend systems engineering. 

### 1. Data Engineering & Security (The "Backend" Layer)
*   **Encrypted Stream Routing:** Utilizes `crypto-js` to decrypt DES-encrypted media URLs in real-time before passing them to the native audio player.
*   **Web Scraping & Firewall Bypassing:** Implements a headless extraction engine that disguises HTTP requests with Desktop user-agents. It parses raw HTML from Spotify's public web gateways to extract temporary access tokens and JSON state data, bypassing aggressive mobile API firewalls.
*   **Paginated Data Extraction:** Features a multi-page asynchronous loop algorithm to bypass API rate limits and 100-item hard caps, successfully scraping and resolving playlists of over 600+ items.
*   **Multi-Tier Fallback Engines:** The search and lyrics modules do not rely on a single point of failure. If the primary REST API fails or returns null, the engine dynamically waterfalls through 4 distinct fallback sources (e.g., LRCLIB, Saavn.dev) using fuzzy string matching and regex sanitization to guarantee a data return.

### 2. Native Audio & State Management (The "Frontend" Layer)
*   **Playback controls** use the native media session for Android transport commands. The UI refreshes the active item and queue on return to the foreground.
*   **Centralized Context Architecture:** Replaces scattered prop-drilling with a robust `PlayerContext` that manages the global queue, active song states, and background fetching logic.
*   **Local Persistence:** Implements a highly optimized CRUD interface over `AsyncStorage` for instantaneous library management (creating, appending, and deleting playlists) without requiring a cloud database.

---

## 🛠 Tech Stack

**Client & UI**
*   React Native / Expo
*   React Context API (Global State Management)
*   Animated API (Interactive UI / Full-Screen Transitions)

**Audio & Hardware**
*   `@rntp/player` (background audio, lock-screen controls, native queueing)

**Data, Networking & Security**
*   `axios` & `fetch` (HTTP interceptors, custom headers)
*   `crypto-js` (ECB mode decryption for media streams)
*   RegEx & HTML Parsing (Token extraction from embedded DOM scripts)

---

## 📦 App Components Breakdown

*   **`MusicService.ts`**: The core data engine. Handles complex auto-complete resolution (separating album queries from direct track queries), lyrics fetching, and media decryption.
*   **`PlayerContext.tsx`** connects the UI to the native player. **`PlayerService.ts`** manages queue operations, loading and cancellation.
*   **`App.tsx` (Main Controller)**: Houses the persistent Library state, the Spotify DOM-scraping importer algorithm, and the root navigation structure.
*   **`SearchScreen` / `LibraryScreen`**: The primary user interfaces featuring dynamic grid layouts, modal overlays, and memoized lists (`FlatList`) optimized for rendering hundreds of tracks without memory leaks.
*   **`MiniPlayer` / `FullScreenPlayer`**: Responsive playback components that scale seamlessly using native animations.

---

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
