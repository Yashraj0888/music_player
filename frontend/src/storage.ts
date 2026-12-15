import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import {
  difference,
  type Track,
  type Stats,
  type Queue,
  type Collection,
} from "./model";

export type Root = {
  name: string;
  handle?: FileSystemDirectoryHandle;
  filesOnly?: boolean;
};
interface LibraryDB extends DBSchema {
  tracks: { key: string; value: Track };
  covers: { key: string; value: Blob };
  stats: { key: string; value: Stats };
  state: {
    key: "root" | "collection" | "queue";
    value: Root | Collection | Queue;
  };
}
export function openLibrary(name = "nightpress") {
  return openDB<LibraryDB>(name, 2, {
    upgrade(db, version) {
      if (version < 1) {
        db.createObjectStore("tracks", { keyPath: "id" });
        db.createObjectStore("state");
      }
      if (version < 2) {
        db.createObjectStore("covers");
        db.createObjectStore("stats");
      }
    },
  });
}
let connection: Promise<IDBPDatabase<LibraryDB>> | undefined;
export const db = () => (connection ??= openLibrary());
export async function load() {
  const library = await db();
  const tx = library.transaction(["tracks", "stats", "state"]);
  const state = tx.objectStore("state"),
    stats = tx.objectStore("stats");
  const [tracks, keys, values, root, collection, queue] = await Promise.all([
    tx.objectStore("tracks").getAll(),
    stats.getAllKeys(),
    stats.getAll(),
    state.get("root"),
    state.get("collection"),
    state.get("queue"),
  ]);
  return {
    tracks: new Map(tracks.map((t) => [t.id, t])),
    stats: new Map(keys.map((key, i) => [key, values[i]])),
    root: root as Root | undefined,
    collection: collection as Collection | undefined,
    queue: queue as Queue | undefined,
  };
}

// Covers are staged in small batches. Only a complete scan replaces the visible index.
export async function stage(covers: Map<string, Blob>) {
  if (!covers.size) return;
  const tx = (await db()).transaction("covers", "readwrite");
  await Promise.all([
    tx.done,
    ...Array.from(covers, ([key, blob]) => tx.store.put(blob, key)),
  ]);
}
export async function commit(
  before: Map<string, Track>,
  after: Map<string, Track>,
  root: Root,
) {
  const { remove, put } = difference(before, after);
  const tx = (await db()).transaction(["tracks", "state"], "readwrite");
  const tracks = tx.objectStore("tracks");
  // Keep a single transaction, but bound synchronous structured clones per task.
  const done = tx.done;
  void done.catch(() => {});
  try {
    await tx.objectStore("state").put(root, "root");
    for (let i = 0; i < remove.length; i += 256)
      await Promise.all(
        remove.slice(i, i + 256).map((t) => tracks.delete(t.id)),
      );
    for (let i = 0; i < put.length; i += 256)
      await Promise.all(put.slice(i, i + 256).map((t) => tracks.put(t)));
    await done;
  } catch (error) {
    try {
      tx.abort();
    } catch {
      /* Already aborted by the failing request. */
    }
    await done.catch(() => {});
    throw error;
  }
}
export async function cleanCovers(tracks: Map<string, Track>) {
  const used = new Set(Array.from(tracks.values(), (t) => t.art));
  const tx = (await db()).transaction("covers", "readwrite");
  const keys = await tx.store.getAllKeys();
  await Promise.all([
    tx.done,
    ...keys.filter((k) => !used.has(k)).map((k) => tx.store.delete(k)),
  ]);
}
export async function eraseTracks(ids: string[]) {
  if (!ids.length) return;
  const tx = (await db()).transaction(["tracks", "stats"], "readwrite");
  const tracks = tx.objectStore("tracks"),
    stats = tx.objectStore("stats");
  await Promise.all([
    tx.done,
    ...ids.flatMap((id) => [tracks.delete(id), stats.delete(id)]),
  ]);
}
export async function clearStats() {
  const tx = (await db()).transaction("stats", "readwrite");
  await Promise.all([tx.done, tx.store.clear()]);
}
