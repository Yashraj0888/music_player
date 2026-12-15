export type Prefs = {
  reduceMotion: boolean;
  compactList: boolean;
  showAlbum: boolean;
  preload: boolean;
  wakeWhilePlaying: boolean;
  defaultRepeat: "off" | "all" | "one";
};

const key = "np-prefs";
export const defaultPrefs: Prefs = {
  reduceMotion: false,
  compactList: true,
  showAlbum: false,
  preload: true,
  wakeWhilePlaying: false,
  defaultRepeat: "off",
};

export function readPrefs(): Prefs {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || "{}");
    return {
      reduceMotion: Boolean(raw.reduceMotion),
      compactList: raw.compactList !== false,
      showAlbum: Boolean(raw.showAlbum),
      preload: raw.preload !== false,
      wakeWhilePlaying: Boolean(raw.wakeWhilePlaying),
      defaultRepeat:
        raw.defaultRepeat === "all" || raw.defaultRepeat === "one"
          ? raw.defaultRepeat
          : "off",
    };
  } catch {
    return { ...defaultPrefs };
  }
}

export function writePrefs(prefs: Prefs) {
  try {
    localStorage.setItem(key, JSON.stringify(prefs));
  } catch {
    /* private mode */
  }
  applyPrefs(prefs);
}

export function applyPrefs(prefs: Prefs) {
  const root = document.documentElement;
  root.classList.toggle("reduce-motion", prefs.reduceMotion);
  root.classList.toggle("compact-list", prefs.compactList);
}
