import {
  get,
  set,
  usePlayer,
  remember,
  saveQueue,
  countPlay,
  notify,
} from "./store";
import { shuffle, step, type Queue, type Track } from "./model";
import { choose, localFile } from "./library";
import { lockArtwork } from "./vinyl";
import { readPrefs } from "./prefs";

let player: HTMLAudioElement | undefined;
let generation = 0,
  artwork = "",
  source = "",
  loaded: Track | undefined;
let pendingSeek: number | undefined,
  lastSave = 0,
  counted = false;
let preload: { track: Track; audio: HTMLAudioElement; url: string } | undefined;
let prefetchId = 0;
let wake: WakeLockSentinel | undefined;
const available = (id: string) => get().tracks.has(id);
export const current = () =>
  get().tracks.get(get().queue.ids[get().queue.index]);
function clearPreload() {
  ++prefetchId;
  if (preload) {
    preload.audio.removeAttribute("src");
    preload.audio.load();
    URL.revokeObjectURL(preload.url);
    preload = undefined;
  }
}
async function prefetch() {
  if (!readPrefs().preload) {
    clearPreload();
    return;
  }
  const { queue, linked } = get();
  const next = get().tracks.get(queue.ids[step(queue, 1, available, true)]);
  if (next && next === preload?.track) return;
  clearPreload();
  if (!linked || !next || next === loaded) return;
  const request = prefetchId;
  try {
    const file = await localFile(next.id);
    if (request !== prefetchId) return;
    const audio = new Audio(),
      url = URL.createObjectURL(file);
    audio.preload = "auto";
    audio.src = url;
    preload = { track: next, audio, url };
  } catch {
    /* Surface file errors only if this track is requested. */
  }
}
function sessionState() {
  const a = player;
  if (!navigator.mediaSession || !a) return;
  navigator.mediaSession.playbackState = a.paused ? "paused" : "playing";
  if (Number.isFinite(a.duration) && a.duration > 0)
    navigator.mediaSession.setPositionState?.({
      duration: a.duration,
      position: Math.min(a.currentTime, a.duration),
      playbackRate: a.playbackRate,
    });
}
async function describe(track: Track) {
  if (!navigator.mediaSession || typeof MediaMetadata === "undefined") return;
  const info = { title: track.title, artist: track.artist, album: track.album };
  navigator.mediaSession.metadata = new MediaMetadata({
    ...info,
    artwork: [{ src: "/icon-512.png", sizes: "512x512", type: "image/png" }],
  });
  const blob = await lockArtwork(track);
  if (loaded !== track || !blob) return;
  if (artwork) URL.revokeObjectURL(artwork);
  artwork = URL.createObjectURL(blob);
  navigator.mediaSession.metadata = new MediaMetadata({
    ...info,
    artwork: [{ src: artwork, type: blob.type, sizes: "512x512" }],
  });
}
function release() {
  loaded = undefined;
  player?.pause();
  if (navigator.mediaSession) navigator.mediaSession.metadata = null;
  player?.removeAttribute("src");
  player?.load();
  if (source) URL.revokeObjectURL(source);
  if (artwork) URL.revokeObjectURL(artwork);
  source = artwork = "";
  pendingSeek = undefined;
  set({ playing: false, loading: false });
}
function failure(error: unknown) {
  const code = error instanceof DOMException ? error.name : "";
  set({ loading: false, playing: false });
  if (
    code === "NotAllowedError" ||
    code === "NotReadableError" ||
    code === "SecurityError"
  ) {
    set({ linked: false });
    notify("Access expired. Re-link your music folder.");
  } else if (code !== "AbortError")
    notify("Can’t play this file. Check its format or rescan the folder.");
}
async function start(a: HTMLAudioElement, token: number) {
  try {
    await a.play();
  } catch (e) {
    if (token !== generation) return;
    if (e instanceof DOMException && e.name === "NotAllowedError") {
      set({ loading: false });
      notify("Tap play to continue.");
    } else failure(e);
  }
}
export async function playAt(queue: Queue, position = 0) {
  const track = get().tracks.get(queue.ids[queue.index]);
  if (!track) {
    notify("This song is unavailable. Rescan your folder.");
    return;
  }
  if (!get().linked) {
    void choose();
    return;
  }
  const a = player;
  if (!a) return;
  const token = ++generation;
  release();
  if (queue !== get().queue) saveQueue(queue);
  set({ time: position, duration: track.duration, loading: true });
  remember();
  try {
    if (track === preload?.track) {
      source = preload.url;
      preload.audio.removeAttribute("src");
      preload.audio.load();
      preload = undefined;
    } else {
      clearPreload();
      const file = await localFile(track.id);
      if (token !== generation) return;
      source = URL.createObjectURL(file);
    }
    loaded = track;
    counted = false;
    a.src = source;
    pendingSeek = pendingSeek ?? position;
    if (pendingSeek) a.currentTime = pendingSeek;
    void describe(track).catch(() => {});
    await start(a, token);
  } catch (error) {
    if (token === generation) failure(error);
  }
}
export function playList(
  ids: string[],
  index = 0,
  random = get().queue.shuffle,
) {
  const { queue } = get();
  const q = {
    ...queue,
    ids,
    index,
    original: undefined,
    shuffle: false,
    repeat: queue.ids.length ? queue.repeat : readPrefs().defaultRepeat,
  };
  void playAt(random ? shuffle(q, true) : q);
}
export function pause() {
  generation++;
  player?.pause();
  set({ playing: false, loading: false });
  remember();
  void wake?.release().catch(() => {});
  wake = undefined;
}
export function resume() {
  if (!get().linked) {
    void choose();
    return;
  }
  if (loaded && loaded === current() && player && !player.error)
    void start(player, ++generation);
  else void playAt(get().queue, get().time);
}
export function toggle() {
  if (get().playing || get().loading) pause();
  else resume();
}
export function skip(delta: 1 | -1, ended = false) {
  if (delta === -1 && get().time > 3) {
    seek(0);
    return;
  }
  const { queue } = get(),
    index = step(queue, delta, available, ended);
  if (index >= 0) void playAt({ ...queue, index });
  else if (ended) {
    pause();
    seek(0);
  } else if (delta < 0) seek(0);
  else notify("End of queue");
}
export function seek(seconds: number) {
  const target = Math.max(
    0,
    Math.min(seconds, get().duration || current()?.duration || 0),
  );
  if (player && loaded && player.readyState > 0) {
    player.currentTime = target;
    pendingSeek = undefined;
  } else pendingSeek = target;
  set({ time: target });
  remember();
  sessionState();
}
export function volume(value: number) {
  if (player) player.volume = value;
  set({ volume: value });
  remember();
}
function mediaControls() {
  if (!navigator.mediaSession) return;
  const actions: Partial<
    Record<MediaSessionAction, MediaSessionActionHandler>
  > = {
    play: resume,
    pause,
    stop: () => {
      pause();
      seek(0);
    },
    nexttrack: () => skip(1),
    previoustrack: () => skip(-1),
    seekto: (e) => seek(e.seekTime ?? 0),
    seekforward: (e) => seek(get().time + (e.seekOffset ?? 10)),
    seekbackward: (e) => seek(get().time - (e.seekOffset ?? 10)),
  };
  function register(enabled: boolean) {
    for (const [key, fn] of Object.entries(actions)) {
      try {
        navigator.mediaSession.setActionHandler(
          key as MediaSessionAction,
          enabled ? fn : null,
        );
      } catch {
        /* Platform does not implement this action. */
      }
    }
  }
  register(true);
  return () => register(false);
}
function visibility() {
  remember();
  if (document.visibilityState !== "visible") return;
  const { root, linked } = get();
  if (root?.handle && linked) {
    void root.handle
      .queryPermission({ mode: "read" })
      .then((status) => {
        if (status !== "granted" && get().root === root) {
          set({ linked: false });
          clearPreload();
        }
      })
      .catch(() => {
        if (get().root === root) set({ linked: false });
      });
  }
  sessionState();
}
export function attach() {
  const a = (player = new Audio());
  a.volume = get().volume;
  a.onloadedmetadata = () => {
    if (!loaded) return;
    if (Number.isFinite(a.duration)) set({ duration: a.duration });
    if (pendingSeek !== undefined && pendingSeek < a.duration)
      a.currentTime = pendingSeek;
    pendingSeek = undefined;
  };
  a.onplaying = () => {
    if (!loaded) return;
    set({ playing: true, loading: false });
    if (!counted) {
      countPlay(loaded.id);
      counted = true;
    }
    sessionState();
    void prefetch();
    if (readPrefs().wakeWhilePlaying)
      void navigator.wakeLock
        ?.request("screen")
        .then((lock) => {
          void wake?.release().catch(() => {});
          wake = lock;
        })
        .catch(() => {});
  };
  a.onpause = () => {
    if (!a.paused || !loaded) return;
    set({ playing: false, loading: false });
    sessionState();
    remember();
    void wake?.release().catch(() => {});
    wake = undefined;
  };
  a.onwaiting = () => {
    if (loaded && !a.paused) set({ loading: true });
  };
  a.onended = () => skip(1, true);
  a.onerror = () => {
    if (loaded && a.error) failure(a.error);
  };
  a.ontimeupdate = () => {
    if (!loaded || pendingSeek !== undefined || a.seeking) return;
    set({ time: a.currentTime });
    if (Date.now() - lastSave > 3000) {
      remember();
      sessionState();
      lastSave = Date.now();
    }
  };
  const detachMedia = mediaControls();
  const unsubscribe = usePlayer.subscribe((s, prev) => {
    if (s.tracks !== prev.tracks && loaded && loaded !== current()) {
      ++generation;
      release();
      clearPreload();
      set({ time: 0, duration: 0 });
    } else if (s.tracks !== prev.tracks && loaded) {
      clearPreload();
      void prefetch();
    } else if (s.queue !== prev.queue && loaded) void prefetch();
  });
  window.addEventListener("pagehide", remember);
  document.addEventListener("visibilitychange", visibility);
  return () => {
    detachMedia?.();
    unsubscribe();
    ++generation;
    release();
    clearPreload();
    player = undefined;
    window.removeEventListener("pagehide", remember);
    document.removeEventListener("visibilitychange", visibility);
  };
}
