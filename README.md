# Vinyl

<p align="center">
  <img src="docs/screenshots/icon.png" alt="Vinyl icon" width="72" height="72" />
</p>

**Your music, right here.** A local-first music PWA — open it on the device that holds the files. Nothing is uploaded. No accounts, sync, or cloud library.

<p align="center">
  <img src="docs/screenshots/welcome.png" alt="Vinyl welcome screen with sleeve and record" width="920" />
</p>

Vinyl indexes a folder on this device, plays through the browser, and keeps playlists and favourites in IndexedDB. The optional Java service is only a health probe — the player never needs it.

---

## Screens

### Library

Browse Songs, Artists, Albums, Genres, Folders, and Mixes. Search, playlists, and queue sit one tap away. Hearts, playlists, and the `…` menu handle favourites, enqueue, and delete-from-library.

<p align="center">
  <img src="docs/screenshots/library-desktop.png" alt="Desktop library with sidebar and mini player" width="920" />
</p>

<p align="center">
  <img src="docs/screenshots/library-phone.png" alt="Phone library with bottom navigation" width="320" />
</p>

### Now Playing — vinyl deck

Tap the mini player for a spinning record with album art on the centre label and a tonearm that tracks progress. Swipe the Let's Play to skip, swipe down to close, or scrub the waveform under the orange needle. The same vinyl still goes to Media Session / lock screen artwork.

<p align="center">
  <img src="docs/screenshots/vinyl.png" alt="Now Playing vinyl with embedded album art on the label" width="360" />
  &nbsp;
  <img src="docs/screenshots/now-playing-phone.png" alt="Now Playing vinyl with generated label art" width="360" />
</p>

<p align="center">
  <img src="docs/screenshots/now-playing-desktop.png" alt="Desktop Now Playing vinyl deck" width="920" />
</p>

### Playlists

Create a playlist, then **Add songs** to open a searchable checklist of your library. Tick tracks and confirm — or start from any song’s `…` → Add to playlist. Empty playlists open the picker right after you name them.

---

## Quick start

Node **22.21+** (supported LTS) and npm. From the repo root:

```powershell
cd frontend
npm ci
npm run build
npm start
```

Open [http://localhost:3000](http://localhost:3000) → **Choose folder** (or pick files from How it works / Settings).

| Mode | Command | Notes |
| --- | --- | --- |
| Production preview | `npm start` | Builds `public/sw.js` for offline shell |
| Development | `npm run dev -- -p 3001` | No service worker; use a different port than prod |

### Install as an app

Serve the production build at the **root of a trusted HTTPS origin** (a plain LAN `http://192.168…` URL is not a secure context). On Android Chrome: Install app / Add to Home screen. On iPhone: Safari → Share → Add to Home Screen. Prefer opening the installed icon when choosing a folder so storage stays with the PWA.

USB Android tip: `adb reverse tcp:3000 tcp:3000`, then open `http://localhost:3000` on the phone.

---

## Using the player

- **Library** — Songs / Artists / Albums / Genres / Folders / Mixes (Favourites, recently added & played, most played, decades, and more).
- **Song menus** — Play next, queue, add to playlist, remove from playlist/queue, or delete one song forever.
- **Settings** — theme, compact list, album line, reduce motion, default repeat, preload, keep-awake while playing, delete songs, clear history/queue, export/import playlists.
- **Multi-delete** — Settings → Delete songs… opens a checkbox list; confirm to erase selected files when the folder has write access.
- **Playlists** — New → name → pick songs with checkboxes. **Add songs** on an open playlist does the same.
- **Queue** — Drag or ↑/↓ on the grip to reorder. Clear queue keeps the current track.
- **Now Playing** — Vinyl + tonearm; sideways swipe skips; down swipe minimises; waveform seeks.
- **Keys** (outside fields/dialogs) — `/` search, Space play/pause, ←/→ ±5s, Shift+←/→ skip, Esc closes sheets.
- **Settings** — Rescan, change folder, export/import playlist JSON (paths & order only — not audio).

---

## Optional Java health service

JDK **25** LTS and Maven **3.9.x**. Independent of playback — the frontend never calls it.

```powershell
cd backend
mvn clean verify
java -jar target/music-player-backend.jar
```

`curl.exe http://127.0.0.1:8080/api/health` → `{"status":"UP"}`. Optional env: `PORT`, `SERVER_ADDRESS`, `CORS_ALLOWED_ORIGINS`. Docker:

```powershell
docker build -t vinyl-health ./backend
docker run --rm -p 127.0.0.1:8080:8080 vinyl-health
```

---

## Stack (short)

| Layer | Choice |
| --- | --- |
| UI | Next.js 16 App Router, React 19, plain CSS (Cormorant Garamond + Quicksand), light/dark themes |
| State | Zustand — timeline updates without re-rendering the catalogue |
| Library | File System Access / folder input → workers + `music-metadata` |
| Storage | IndexedDB via `idb` (tracks, covers, stats, playlists) |
| Playback | One `<audio>`, next-track preload, Media Session + vinyl lock art |
| Offline | Generated `sw.js` pins the versioned shell |

Visual language: charcoal panel, ivory type, orange cue — sleeve + groove. Missing artwork becomes a local geometric print seeded from artist/title. Optional asset regeneration: `python scripts/press.py` from `frontend/` (Pillow + NumPy).

---

## Limits worth knowing

- Directory handles need Chromium (desktop / some Android). Expired access → **Re-link library**. Safari uses folder/file pickers without a persistent handle.
- IndexedDB is not a backup — export playlists before clearing site data.
- Codec support is whatever the browser decodes; unsupported files are skipped with a note.
- Resume restores track + position **paused**; press Play. Background and Bluetooth behaviour are OS-controlled.

---

## Verify

```powershell
cd frontend
npx playwright install chromium webkit
npm run typecheck
npm run lint
npm test
npm run build
npm run e2e
```

E2E covers phone → desktop viewports in Chromium (and key WebKit flows), axe checks, vinyl gestures, and a 50k-metadata stress path. Screenshots land under `frontend/test-results/` (gitignored); the README images live in [`docs/screenshots/`](docs/screenshots/).
