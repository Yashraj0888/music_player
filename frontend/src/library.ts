import { fold, unchanged, withoutTracks, type Track } from "./model";
import {
  cleanCovers,
  commit,
  eraseTracks,
  stage,
  type Root,
} from "./storage";
import {
  get,
  notify,
  saveCollection,
  saveQueue,
  set,
  storageError,
} from "./store";
import { createScanner, isAudio } from "./scan";

let files = new Map<string, File>();
type Entry = { id: string; file: File | FileSystemFileHandle };
async function walk(
  dir: FileSystemDirectoryHandle,
  path: string,
  entries: Entry[],
) {
  for await (const child of dir.values()) {
    if (canceled) return;
    if (child.name.startsWith(".")) continue;
    const id = path + "/" + child.name;
    if (child.kind === "directory") await walk(child, id, entries);
    else entries.push({ id, file: child });
    if (entries.length % 100 === 0)
      set({
        scan: {
          count: 0,
          total: 0,
          file: `Found ${entries.length.toLocaleString()} files`,
        },
      });
  }
}
export async function localFile(id: string) {
  const { root, linked } = get();
  if (!linked) throw Error("Re-link your library to play.");
  if (!root?.handle) {
    const file = files.get(id);
    if (!file) throw Error("Re-link your library to play.");
    return file;
  }
  let dir = root.handle;
  const parts = id.split("/");
  for (const name of parts.slice(1, -1))
    dir = await dir.getDirectoryHandle(name);
  return (await dir.getFileHandle(parts.at(-1)!)).getFile();
}
export function dropFiles(ids: Iterable<string>) {
  for (const id of ids) files.delete(id);
}
export function canEraseDisk() {
  return Boolean(get().root?.handle);
}
async function grantWrite(handle: FileSystemDirectoryHandle) {
  const mode = { mode: "readwrite" as const };
  if ((await handle.queryPermission(mode)) === "granted") return true;
  return (await handle.requestPermission(mode)) === "granted";
}
async function eraseFromDisk(handle: FileSystemDirectoryHandle, id: string) {
  const parts = id.split("/");
  let dir = handle;
  for (const name of parts.slice(1, -1))
    dir = await dir.getDirectoryHandle(name);
  await dir.removeEntry(parts.at(-1)!);
}
export async function forgetSongs(ids: string[]) {
  const gone = new Set(ids.filter((id) => get().tracks.has(id)));
  if (!gone.size) return 0;
  const { tracks, stats, queue, collection } = get();
  const next = new Map(tracks);
  const nextStats = new Map(stats);
  for (const id of gone) {
    next.delete(id);
    nextStats.delete(id);
  }
  dropFiles(gone);
  set({ tracks: next, stats: nextStats });
  saveQueue(withoutTracks(queue, gone));
  saveCollection({
    hearts: collection.hearts.filter((id) => !gone.has(id)),
    lists: collection.lists.map((list) => ({
      ...list,
      ids: list.ids.filter((id) => !gone.has(id)),
    })),
  });
  try {
    await eraseTracks([...gone]);
    await cleanCovers(next);
  } catch {
    storageError();
  }
  return gone.size;
}
/** Remove songs from Nightpress and, when a folder handle allows, delete the files on disk. */
export async function destroySongs(ids: string[]) {
  const wanted = ids.filter((id) => get().tracks.has(id));
  if (!wanted.length) return { removed: 0, erased: 0 };
  const handle = get().root?.handle;
  if (!handle) {
    return { removed: await forgetSongs(wanted), erased: 0 };
  }
  if (!(await grantWrite(handle)))
    throw new DOMException(
      "Write access is required to delete files.",
      "NotAllowedError",
    );
  const erased: string[] = [];
  for (const id of wanted) {
    try {
      await eraseFromDisk(handle, id);
      erased.push(id);
    } catch {
      /* Keep the track indexed if the file could not be removed. */
    }
  }
  if (!erased.length)
    throw new DOMException(
      "Couldn’t delete the file on this device.",
      "NotReadableError",
    );
  return { removed: await forgetSongs(erased), erased: erased.length };
}

function accessError(error: unknown) {
  const code = error instanceof DOMException ? error.name : "";
  if (code === "AbortError") return;
  if (code === "QuotaExceededError") {
    storageError();
    return;
  }
  set({
    linked: false,
    warning:
      "Couldn’t read the folder. Grant read access, choose another folder or select audio files.",
  });
}

let canceled = false;
let active: ReturnType<typeof createScanner>[] = [];
export const cancelScan = () => {
  canceled = true;
  active.forEach((s) => s.close());
};
async function artworkId(art: Blob) {
  // Hash only a bounded thumbnail; identical album artwork occupies one record.
  const digest = await crypto.subtle.digest("SHA-256", await art.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
export async function scan(root: Root, input?: File[]) {
  if (get().scan) return;
  canceled = false;
  set({
    scan: { count: 0, total: 0, file: "Looking for music…" },
    warning: "",
  });
  const before = get().tracks,
    after = new Map<string, Track>(),
    selected = new Map<string, File>();
  const entries: Entry[] = [],
    scanners: ReturnType<typeof createScanner>[] = [];
  active = scanners;
  const knownArt = new Set(Array.from(before.values(), (t) => t.art));
  let wake: WakeLockSentinel | undefined;
  try {
    wake = await navigator.wakeLock?.request("screen").catch(() => undefined);
    if (root.handle) await walk(root.handle, root.name, entries);
    for (const file of input ?? []) {
      let id = file.webkitRelativePath || file.name;
      if (selected.has(id)) {
        const base = id;
        let n = 2;
        do {
          id = `${base} [${file.size}-${file.lastModified}-${n++}]`;
        } while (selected.has(id));
      }
      selected.set(id, file);
      entries.push({ id, file });
    }
    const candidates = entries.filter((e) => isAudio(e.file.name));
    set({
      scan: { count: 0, total: candidates.length, file: "Reading tags…" },
    });
    let count = 0,
      skipped = entries.length - candidates.length,
      problem = "";
    for (let i = 0; i < Math.min(3, candidates.length); i++)
      scanners.push(createScanner());
    for (let start = 0; start < candidates.length && !canceled; start += 48) {
      const batch = candidates.slice(start, start + 48),
        covers = new Map<string, Blob>();
      let cursor = 0;
      await Promise.all(
        scanners.map(async (worker) => {
          while (cursor < batch.length && !canceled) {
            const { id, file: source } = batch[cursor++];
            const file =
              source instanceof File ? source : await source.getFile();
            const prev = before.get(id);
            if (prev && unchanged(prev, file)) after.set(id, prev);
            else {
              try {
                const { tags, art } = await worker.read(file);
                const key = art
                  ? crypto.subtle
                    ? await artworkId(art)
                    : `${id}:${file.lastModified}:${file.size}`
                  : undefined;
                if (art && key && !knownArt.has(key)) {
                  covers.set(key, art);
                  knownArt.add(key);
                }
                after.set(id, {
                  ...tags,
                  id,
                  art: key,
                  size: file.size,
                  modified: file.lastModified,
                  added: prev?.added ?? Date.now(),
                  key: fold(
                    `${tags.title} ${tags.artist} ${tags.album} ${tags.albumArtist}`,
                  ),
                });
              } catch (error) {
                if (
                  error instanceof DOMException &&
                  ["NotAllowedError", "NotReadableError"].includes(error.name)
                )
                  throw error;
                skipped++;
                problem = file.name;
              }
            }
            count++;
            if (count % 8 === 0 || candidates.length < 50)
              set({
                scan: { count, total: candidates.length, file: file.name },
              });
          }
        }),
      );
      await stage(covers);
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    if (canceled) return;
    if (!after.size && !get().root) {
      set({
        warning: skipped
          ? "No playable music found. Check the file formats or try another folder."
          : "This folder is empty. Choose a folder with music.",
      });
      return;
    }
    if (!after.size && before.size && root.name !== get().root?.name) {
      set({ warning: "No music found. Your previous library is unchanged." });
      return;
    }
    try {
      await commit(before, after, root);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "DataCloneError"))
        throw error;
      await commit(before, after, { name: root.name });
    }
    for (const id of selected.keys()) if (!after.has(id)) selected.delete(id);
    files = selected;
    set({
      tracks: after,
      root,
      linked: true,
      warning: skipped
        ? `Skipped ${skipped.toLocaleString()} non-audio, unsupported or unreadable files.${problem ? " Example: " + problem : ""}`
        : "",
    });
    notify(
      `${after.size.toLocaleString()} ${after.size === 1 ? "song" : "songs"} indexed`,
    );
    void navigator.storage?.persist?.().catch(() => false);
  } catch (error) {
    accessError(error);
  } finally {
    scanners.forEach((s) => s.close());
    active = [];
    void wake?.release().catch(() => {});
    set({ scan: undefined });
    cleanCovers(get().tracks).catch(storageError);
  }
}

export function picked(input: HTMLInputElement) {
  const chosen = Array.from(input.files ?? []);
  input.value = "";
  if (!chosen.length) return;
  const name = chosen[0].webkitRelativePath.split("/")[0];
  void scan({ name: name || "Selected files", filesOnly: !name }, chosen);
}
export async function choose(
  mode: "link" | "rescan" | "new" | "files" | "folder" = "link",
) {
  if (get().scan) return;
  const { root } = get();
  try {
    const reconnect = mode === "link" || mode === "rescan";
    if (reconnect && root?.handle) {
      if ((await root.handle.requestPermission({ mode: "read" })) !== "granted")
        throw new DOMException("Access denied", "NotAllowedError");
      if (mode === "link") {
        set({ linked: true, warning: "" });
        notify("Library linked");
        return;
      }
      await scan(root);
      return;
    }
    const individual = mode === "files" || (reconnect && root?.filesOnly);
    if (
      !individual &&
      mode !== "folder" &&
      typeof window.showDirectoryPicker === "function" &&
      window.self === window.top
    ) {
      const handle = await window.showDirectoryPicker({
        // readwrite so Delete forever can erase files without a second picker.
        mode: "readwrite",
        id: "nightpress",
      });
      await scan({ name: handle.name, handle });
      return;
    }
    const folder =
      !individual && "webkitdirectory" in HTMLInputElement.prototype;
    document.getElementById(folder ? "pick-folder" : "pick-files")?.click();
  } catch (error) {
    accessError(error);
  }
}
