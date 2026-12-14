# Nightpress

A personal, local-file music player. Open it **on the device that has the files**. The web server only delivers the application. The Java service is an independent liveness probe, not a music server. There is no account, cloud sync, remote database, analytics SDK or upload endpoint.

## Run it

Use Node 22.21 or a newer supported LTS with npm. From the repository root in PowerShell:

```powershell
cd frontend
npm ci
npm run build
npm start
```

Open [localhost:3000](http://localhost:3000). The production build generates `public/sw.js` from the actual versioned Next chunks, including the metadata worker. For development use `npm run dev -- -p 3001` instead, without an offline worker. Using separate ports avoids a production worker serving old assets during development. Each origin has independent storage.

### Install on a phone

Serve the production frontend at the **root of a trusted HTTPS origin** and visit it once while online. A plain LAN URL like `http://192.168.1.5:3000` is not a secure context. On Android, a USB-connected development phone with Android Debug Bridge can alternatively use `adb reverse tcp:3000 tcp:3000` and open `http://localhost:3000` on the phone.

- Android Chrome: browser menu → Install app or Add to Home screen.
- iPhone: Safari → Share → Add to Home Screen → Open as Web App if offered.
- Open the installed app and choose the folder there. A home-screen app can have a different storage container from the browser tab. The app shell works offline after service-worker installation; files in a cloud provider's Files folder must also be downloaded locally.

### Java service (optional for listening)

Requires JDK 25 LTS and Maven 3.9.x. In a second terminal from the repository root:

```powershell
cd backend
mvn clean verify
java -jar target/music-player-backend.jar
```

`curl.exe http://127.0.0.1:8080/api/health` returns `{"status":"UP"}` with no caching. For development use `mvn spring-boot:run`. Optional environment variables: `PORT` (8080), `SERVER_ADDRESS` (127.0.0.1), `CORS_ALLOWED_ORIGINS` (comma-separated exact HTTP(S) origins without paths; default `http://localhost:3000`). Example: `$env:CORS_ALLOWED_ORIGINS="https://music.example.org,http://localhost:3000"`.

With Docker, from the root:

```powershell
docker build -t nightpress-health ./backend
docker run --rm -p 127.0.0.1:8080:8080 nightpress-health
```

The container runs as a non-root user and listens on all container interfaces. The controller rejects request bodies and query strings; the service has no repository layer or file access. Spring handles standard HTTP errors and CORS. An enrichment or lyrics proxy would disclose listening metadata, introduce licensing constraints and add an online dependency. Neither is needed to play local music. The frontend never contacts this service.

## Using the player

- **Choose folder** uses a read-only directory handle where supported. The help icon also offers a basic folder input and an individual audio-file picker. Settings → Rescan library checks the current source. Change folder replaces the active index; it doesn't merge multiple roots or change files.
- Songs, Artists, Albums, Genres and Folders are under Library. **Mixes** has Favourites, Recently added, Recently played, Most played, Quick spins, Long cuts, Unplayed and decades when years are available. The three ranked histories show up to 100 songs. A play counts the first time a selected track actually starts playing, not each time it unpauses.
- Use the `…` on any song or group to play next, enqueue or add to a playlist. The same menu manages playlists. Drag a grip to reorder the queue or a playlist, or focus it and use ↑/↓. Clear queue retains the current song. Use the heart to add or remove a favourite.
- Tap the mini player for Now Playing. Swipe the artwork sideways to skip, swipe down to minimise, tap a point to seek or pull the bars sideways beneath the orange needle. The ruler is a deterministic visual pattern, not measured audio amplitudes. The time values are from playback. Previous restarts after three seconds; a right swipe always requests the previous track.
- Tab through controls and use Enter/Space. Outside text fields, buttons and dialogs: `/` opens search, Space toggles playback, ←/→ seek five seconds and Shift+←/→ skip. Escape closes a sheet.
- **Settings → Export playlists** saves names, relative file references, ordering and favourites in JSON. Import appends new lists and merges favourites, never replacing existing lists. Backups contain paths, not music, artwork or history. Keep them private. An import needs the same directory names and structure to match tracks.

## Design and architecture

**Night Press** borrows its contrast from ink on an ivory sleeve. A procedural landscape, a grooved record and a single orange cue mark establish the visual language. Artist and title seed local geometric prints when artwork is missing. Otherwise embedded art supplies the atmosphere. The desk layout puts navigation beside the library; phones put navigation and transport under the thumb.

Design references: [RCA Records](https://www.awwwards.com/sites/rca-records) for expressive typography, [Sound Ethics](https://www.awwwards.com/sites/sound-ethics) for physical record interactions, [Marvis Pro](https://apps.apple.com/us/app/marvis-pro/id1447768809) for queue and library ergonomics, and [Side B](https://nathannortondesign.com/work/sideb-music-app) for iterative AI-assisted product design. The artwork is original. The rendered assets are included; optional regeneration from `frontend/` uses Python, Pillow and NumPy: `python scripts/press.py`.

- **Next.js 16 App Router + strict TypeScript** prerenders the first screen; all personal data is read client-side. Webpack bundles the worker and its codec-specific imports.
- **Plain CSS** handles fluid sizing, safe areas, local DM Sans and IBM Plex Mono fonts, artwork colours and responsive layouts without a CSS runtime.
- **CSS transforms and Pointer Events** provide direct manipulation without an animation dependency; reduced-motion settings turn off transitions and animations.
- **Zustand** lets playback time update the timeline without rerendering the catalogue. The song list renders at most 45 rows at a time.
- `src/library.ts` and `src/scan/` enumerate nested paths and parse up to three files concurrently in workers with `music-metadata`. No whole-library audio buffer is created. Thumbnails are bounded, staged in batches and deduplicated by SHA-256 where available. A file's relative path, byte size and modification time determine whether it needs parsing again.
- `src/storage.ts` uses `idb` over browser IndexedDB. Schema v2 adds covers and play history to v1 without dropping playlists. Track changes commit atomically. Missing playlist references remain visible as unavailable. Add future changes through version-gated upgrades and test upgrades from previous schemas. Only the current ID, position and volume go in localStorage.
- `src/audio.ts` owns one player, one next-track preload and revocable object URLs. It publishes Media Session metadata, transport and seek actions. A screen wake lock is requested during scanning only. Background audio never depends on a wake lock.

## Limits and workarounds

- [Directory handles](https://caniuse.com/mdn-api_window_showdirectorypicker) are available in desktop Chromium and some current Android Chromium builds, subject to permissions and file-provider support. When saved permission expires, tap **Re-link library**. An OS picker can refuse restricted locations; try a dedicated music subfolder.
- [Directory input](https://caniuse.com/input-file-directory) is supported in recent Android Chrome (132+) and iOS Safari (18.4+). Safari does not offer a persistent directory handle. Re-select the same folder after reopening. On older browsers choose individual files; select the complete set each time. File-only selection does not expose parent paths, so identical names may be ambiguous. Re-linking reuses unchanged metadata.
- IndexedDB is browser-local, not a backup. Site-data clearing, private browsing and OS eviction can remove it. Storage persistence is requested, not guaranteed. Export before clearing data. Use one editing tab at a time; simultaneous edits are not merged.
- Playback depends on the browser's container and codec support. MP3, M4A/AAC, FLAC, WAV, Ogg/Vorbis/Opus and other common containers are checked locally. Unsupported or damaged files are reported; a valid header is not proof every frame will decode. Very large or broken pictures fall back to generated covers. Renaming files changes their identity; files rewritten with the exact same size and modification time can escape incremental detection.
- Media Session actions, volume, browser autoplay policy, interruptions and background execution are OS-controlled. Reopening restores the track and position **paused**; press Play to resume. iOS may require a user gesture, hardware volume controls or a re-link. Preloading reduces transition latency but cannot guarantee sample-accurate gapless playback or continuous playback after the OS suspends the app.

## Verification

From `frontend/` after `npm ci`:

```powershell
npx playwright install chromium webkit
npm run typecheck
npm run lint
npm test
npm run build
npm run e2e
```

Playwright starts the production server on `localhost:3191`. Tests use generated audio and disposable browser profiles, not personal music. They cover 360×800, 390×844, 430×932, 820×1180, 1440×900 and 1920×1080 in Chromium, plus selected WebKit flows. Representative mobile and desktop screens run axe accessibility checks. Screenshots are in `frontend/test-results/`. The large-library browser test seeds 50,000 metadata records; it does **not** decode 50,000 physical recordings. The persistent handle test uses an origin-private directory, not an OS permission dialog. Windows Playwright WebKit rejected standalone WAV/MP3 blobs in testing, so its Windows test checks graceful playback failure and navigation. Chromium tests actual playback. Java tests run with `mvn clean verify` in `backend/`.

QA fixes included a mini-player accessible-name mismatch, an opaque progress overlay, clipped phone category tabs, duplicate-name filtering, redundant artwork storage and unbounded index write batches. Browser automation cannot prove a sustained frame rate, absence of all leaks, or physical phone behaviour. Check a real phone with a locked screen, Bluetooth controls, a call, revoked folder access and storage pressure before relying on it for uninterrupted listening.

## Next

1. Physical-device regression runs with a large mixed-codec collection, including long background sessions.
2. Local fingerprint-assisted relinking for moved tracks, with user confirmation for ambiguous matches.
3. Optional measured waveform peaks computed in an idle worker with a strict memory budget.
