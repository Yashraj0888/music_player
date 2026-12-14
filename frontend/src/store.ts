import { create } from "zustand";
import {
  edit,
  initialCollection,
  initialQueue,
  type Change,
  type Track,
  type Stats,
  type Queue,
  type Collection,
} from "./model";
import { db, load, type Root } from "./storage";

type State = {
  ready: boolean;
  linked: boolean;
  root?: Root;
  tracks: Map<string, Track>;
  stats: Map<string, Stats>;
  queue: Queue;
  collection: Collection;
  liked: Set<string>;
  playing: boolean;
  loading: boolean;
  time: number;
  duration: number;
  volume: number;
  message: string;
  warning: string;
  scan?: { count: number; total: number; file: string };
};
export const usePlayer = create<State>(() => ({
  ready: false,
  linked: false,
  tracks: new Map(),
  stats: new Map(),
  queue: initialQueue,
  collection: initialCollection,
  liked: new Set(),
  playing: false,
  loading: false,
  time: 0,
  duration: 0,
  volume: 1,
  message: "",
  warning: "",
}));
export const get = usePlayer.getState,
  set = usePlayer.setState;
let timer: ReturnType<typeof setTimeout>;
export function notify(message: string) {
  clearTimeout(timer);
  set({ message });
  timer = setTimeout(() => set({ message: "" }), 4500);
}
export function storageError() {
  set({
    warning:
      "Couldn’t save on this device. Free up browser storage and export your playlists before closing.",
  });
}
export function saveQueue(queue: Queue) {
  set({ queue });
  db()
    .then((d) => d.put("state", queue, "queue"))
    .catch(storageError);
}
export function saveCollection(collection: Collection) {
  set({ collection, liked: new Set(collection.hearts) });
  db()
    .then((d) => d.put("state", collection, "collection"))
    .catch(storageError);
}
export function updateList(change: Change) {
  const { collection } = get();
  saveCollection({ ...collection, lists: edit(collection.lists, change) });
}
export function heart(id: string) {
  const { collection } = get(),
    ids = collection.hearts;
  saveCollection({
    ...collection,
    hearts: ids.includes(id) ? ids.filter((x) => x !== id) : [id, ...ids],
  });
}
export function countPlay(id: string) {
  const stats = new Map(get().stats);
  const entry = { last: Date.now(), plays: (stats.get(id)?.plays ?? 0) + 1 };
  stats.set(id, entry);
  set({ stats });
  db()
    .then((d) => d.put("stats", entry, id))
    .catch(storageError);
}
export function remember() {
  const { queue, time, volume } = get();
  try {
    localStorage.setItem(
      "np-position",
      JSON.stringify({ id: queue.ids[queue.index], time, volume }),
    );
  } catch {
    storageError();
  }
}
async function restore() {
  try {
    const {
      tracks,
      stats,
      root,
      queue = initialQueue,
      collection = initialCollection,
    } = await load();
    let time = 0,
      volume = 1;
    try {
      const saved = JSON.parse(localStorage.getItem("np-position") || "{}");
      if (saved.id === queue.ids[queue.index] && Number.isFinite(saved.time))
        time = Math.max(0, saved.time);
      if (typeof saved.volume === "number")
        volume = Math.min(1, Math.max(0, saved.volume));
    } catch {
      storageError();
    }
    set({
      tracks,
      stats,
      root,
      queue,
      collection,
      liked: new Set(collection.hearts),
      volume,
      time,
      ready: true,
    });
    if (root?.handle) {
      const linked =
        (await root.handle
          .queryPermission({ mode: "read" })
          .catch(() => "denied")) === "granted";
      if (get().root === root) set({ linked });
    }
  } catch {
    set({
      warning: "Can’t open the local index. Allow site storage and reload.",
      ready: true,
    });
  }
}
let pending: Promise<void> | undefined;
export const boot = () => (pending ??= restore());
