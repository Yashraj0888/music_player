import { useDeferredValue, useMemo, useState } from "react";
import {
  Copy,
  Download,
  FileMusic,
  FolderOpen,
  Heart,
  ListEnd,
  ListPlus,
  ListStart,
  MinusCircle,
  Pencil,
  Plus,
  History,
  ListX,
  Moon,
  RefreshCw,
  Sun,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { Cover, Dialog } from "./shared";
import { Windowed } from "./rows";
import { canEraseDisk, choose, destroySongs, forgetSongs } from "../library";
import { alphabetical, filter } from "../catalogue";
import { enqueue, restoreBackup, type Playlist } from "../model";
import {
  get,
  heart,
  notify,
  saveCollection,
  saveQueue,
  set,
  updateList,
  usePlayer,
} from "../store";
import { clearStats } from "../storage";
import type { Group } from "../catalogue";
import type { Theme } from "../theme";
import type { Prefs } from "../prefs";

export type Sheet =
  | {
      kind: "Options";
      group: Group;
      song?: string;
      listId?: string;
      queueIndex?: number;
    }
  | { kind: "Add to playlist" | "New playlist"; ids: string[] }
  | { kind: "Rename playlist" | "Delete playlist"; list: Playlist }
  | { kind: "Pick songs"; list: Playlist }
  | { kind: "Pick delete"; ids?: string[] }
  | { kind: "Delete songs"; ids: string[]; name: string }
  | { kind: "How it works" | "Settings" };

function backup() {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify({ version: 1, ...get().collection })], {
      type: "application/json",
    }),
  );
  a.download = "Let's Play-playlists.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}
async function restore(file: File) {
  try {
    if (file.size > 32 * 1024 * 1024) throw Error();
    saveCollection(restoreBackup(await file.text(), get().collection));
    notify("Playlists and favourites imported.");
  } catch {
    notify("Choose a valid Let's Play JSON backup under 32 MB.");
  }
}

function SongChecklist({
  title,
  note,
  pool,
  locked,
  actionLabel,
  idleLabel,
  danger,
  onConfirm,
  close,
}: {
  title: string;
  note: string;
  pool: string[];
  locked?: Set<string>;
  actionLabel: (n: number) => string;
  idleLabel: string;
  danger?: boolean;
  onConfirm: (ids: string[]) => void;
  close: () => void;
}) {
  const tracks = usePlayer((s) => s.tracks);
  const [query, search] = useState("");
  const [picked, pick] = useState(() => new Set<string>());
  const term = useDeferredValue(query);
  const catalog = useMemo(() => {
    const list = pool.length
      ? pool.flatMap((id) => {
          const track = tracks.get(id);
          return track ? [track] : [];
        })
      : alphabetical(tracks);
    return filter(list, term).map((t) => t.id);
  }, [pool, tracks, term]);
  const toggle = (id: string) => {
    if (locked?.has(id)) return;
    pick((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const selected = picked.size;
  return (
    <Dialog label={title} close={close} kind="picker">
      <header>
        <h2>{title}</h2>
        <button className="icon" aria-label="Close" onClick={close}>
          <X />
        </button>
      </header>
      <p className="picker-note">{note}</p>
      <input
        type="search"
        className="text"
        autoFocus
        aria-label="Search songs"
        placeholder="Search songs"
        value={query}
        onChange={(e) => search(e.target.value)}
      />
      {catalog.length ? (
        <div className="pick-list">
          <Windowed
            key={term}
            count={catalog.length}
            render={(i) => {
              const id = catalog[i];
              const track = tracks.get(id);
              if (!track) return null;
              const saved = locked?.has(id) ?? false;
              const on = saved || picked.has(id);
              return (
                <label className="pick-row">
                  <input
                    type="checkbox"
                    checked={on}
                    disabled={saved}
                    onChange={() => toggle(id)}
                    aria-label={
                      saved
                        ? `${track.title} already selected`
                        : `Select ${track.title}`
                    }
                  />
                  <Cover track={track} />
                  <span className="labels">
                    <strong>{track.title}</strong>
                    <span>
                      {track.artist} · {track.album}
                    </span>
                  </span>
                </label>
              );
            }}
          />
        </div>
      ) : (
        <p className="picker-empty">
          {tracks.size ? "No matches." : "No songs in your library yet."}
        </p>
      )}
      <button
        className={danger ? "action danger" : "action"}
        disabled={!selected}
        onClick={() => onConfirm([...picked])}
      >
        {selected ? actionLabel(selected) : idleLabel}
      </button>
    </Dialog>
  );
}

function PickSongs({
  list,
  close,
  done,
}: {
  list: Playlist;
  close: () => void;
  done: (message: string) => void;
}) {
  const current = usePlayer(
    (s) => s.collection.lists.find((l) => l.id === list.id)?.ids ?? list.ids,
  );
  const owned = useMemo(() => new Set(current), [current]);
  return (
    <SongChecklist
      title="Add songs"
      note={`Choose songs for “${list.name}”. Already added tracks stay checked.`}
      pool={[]}
      locked={owned}
      idleLabel="Add songs"
      actionLabel={(n) =>
        `Add ${n.toLocaleString()} ${n === 1 ? "song" : "songs"}`
      }
      close={close}
      onConfirm={(ids) => {
        updateList({ type: "add", id: list.id, ids });
        done(
          ids.length === 1
            ? "Song added to playlist"
            : `${ids.length.toLocaleString()} songs added`,
        );
      }}
    />
  );
}

function PickDelete({
  ids,
  close,
  change,
}: {
  ids?: string[];
  close: () => void;
  change: (next?: Sheet) => void;
}) {
  const disk = canEraseDisk();
  return (
    <SongChecklist
      title="Delete forever"
      note={
        disk
          ? "Check the songs to erase from this device. You’ll confirm before anything is deleted."
          : "Check songs to delete from Let's Play. Without a linked music folder, files stay on disk and are only removed from the app."
      }
      pool={ids ?? []}
      idleLabel="Delete forever"
      danger
      actionLabel={(n) => `Delete ${n.toLocaleString()} forever`}
      close={close}
      onConfirm={(picked) =>
        change({
          kind: "Delete songs",
          ids: picked,
          name:
            picked.length === 1
              ? (get().tracks.get(picked[0])?.title ?? "Song")
              : `${picked.length} songs`,
        })
      }
    />
  );
}

function Toggle({
  on,
  label,
  detail,
  change,
}: {
  on: boolean;
  label: string;
  detail: string;
  change: () => void;
}) {
  return (
    <button
      type="button"
      className="pref"
      aria-pressed={on}
      onClick={change}
    >
      <span>
        <strong>{label}</strong>
        <small>{detail}</small>
      </span>
      <span className="switch" aria-hidden="true" />
    </button>
  );
}

export function Sheets({
  sheet,
  change,
  theme = "dark",
  flipTheme,
  prefs,
  savePrefs,
}: {
  sheet: Sheet;
  change: (next?: Sheet) => void;
  theme?: Theme;
  flipTheme?: () => void;
  prefs?: Prefs;
  savePrefs?: (next: Prefs) => void;
}) {
  const { lists, hearts } = usePlayer((s) => s.collection);
  const root = usePlayer((s) => s.root);
  const close = () => change();
  const done = (message: string) => {
    close();
    notify(message);
  };
  if (sheet.kind === "How it works" || sheet.kind === "Settings") {
    const patch = (bit: Partial<Prefs>) => {
      if (prefs && savePrefs) savePrefs({ ...prefs, ...bit });
    };
    return (
      <Dialog label={sheet.kind} close={close}>
        {sheet.kind === "Settings" && (
          <>
            {flipTheme && (
              <button onClick={flipTheme}>
                {theme === "light" ? <Moon /> : <Sun />}
                {theme === "light"
                  ? "Switch to dark mode"
                  : "Switch to light mode"}
              </button>
            )}
            {prefs && savePrefs && (
              <>
                <p className="settings-label">Playback</p>
                <label className="pref select">
                  <span>
                    <strong>Default repeat</strong>
                    <small>Used when you start a fresh queue</small>
                  </span>
                  <select
                    value={prefs.defaultRepeat}
                    aria-label="Default repeat"
                    onChange={(e) =>
                      patch({
                        defaultRepeat: e.target.value as Prefs["defaultRepeat"],
                      })
                    }
                  >
                    <option value="off">Off</option>
                    <option value="all">All</option>
                    <option value="one">One</option>
                  </select>
                </label>
                <Toggle
                  on={prefs.preload}
                  label="Preload next song"
                  detail="Faster skips; uses a little more memory"
                  change={() => patch({ preload: !prefs.preload })}
                />
                <Toggle
                  on={prefs.wakeWhilePlaying}
                  label="Keep screen awake"
                  detail="While audio is playing (where supported)"
                  change={() =>
                    patch({ wakeWhilePlaying: !prefs.wakeWhilePlaying })
                  }
                />
                <p className="settings-label">Look</p>
                <Toggle
                  on={prefs.compactList}
                  label="Compact song list"
                  detail="Tighter rows for denser browsing"
                  change={() => patch({ compactList: !prefs.compactList })}
                />
                <Toggle
                  on={prefs.showAlbum}
                  label="Show album in list"
                  detail="Adds album next to the artist line"
                  change={() => patch({ showAlbum: !prefs.showAlbum })}
                />
                <Toggle
                  on={prefs.reduceMotion}
                  label="Reduce motion"
                  detail="Turns down spins and transitions"
                  change={() => patch({ reduceMotion: !prefs.reduceMotion })}
                />
              </>
            )}
          </>
        )}
        {root && (
          <>
            <p className="settings-label">Library</p>
            <p className="truncate">Music source · {root.name}</p>
            <button
              onClick={() => {
                close();
                void choose("rescan");
              }}
            >
              <RefreshCw />
              Rescan library
            </button>
          </>
        )}
        {sheet.kind === "How it works" && (
          <>
            <p>
              Choose a folder or select individual songs. Let&apos;s Play reads
              tags and artwork on this device. It never uploads your audio.
            </p>
            <p>
              Your browser may ask you to re-link after reopening. Choose the
              same folder to reconnect your playlists.
            </p>
          </>
        )}
        <button
          onClick={() => {
            close();
            void choose("new");
          }}
        >
          <FolderOpen />
          {root ? "Change folder" : "Choose folder"}
        </button>
        <button
          onClick={() => {
            close();
            void choose("folder");
          }}
        >
          <FolderOpen />
          Use basic folder picker
        </button>
        <button
          onClick={() => {
            close();
            void choose("files");
          }}
        >
          <FileMusic />
          Select audio files
        </button>
        {root && sheet.kind === "Settings" && (
          <>
            <hr />
            <p className="settings-label">Data</p>
            <button
              className="danger-row"
              onClick={() => change({ kind: "Pick delete" })}
            >
              <Trash2 />
              Delete forever…
            </button>
            <button
              onClick={() => {
                void clearStats().then(() => {
                  set({ stats: new Map() });
                  done("Listening history cleared");
                });
              }}
            >
              <History />
              Clear listening history
            </button>
            <button
              onClick={() => {
                saveQueue({
                  ...get().queue,
                  ids: [],
                  index: 0,
                  original: undefined,
                });
                done("Queue cleared");
              }}
            >
              <ListX />
              Clear queue
            </button>
            <p>
              Back up playlists and favourites before clearing site data.
              Imports add new playlists.
            </p>
            <button onClick={backup}>
              <Download />
              Export playlists
            </button>
            <button onClick={() => document.getElementById("restore")?.click()}>
              <Upload />
              Import playlists
            </button>
            <input
              hidden
              type="file"
              accept=".json"
              id="restore"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  close();
                  void restore(file);
                }
              }}
            />
          </>
        )}
      </Dialog>
    );
  }
  if (sheet.kind === "Options") {
    const { group, song, listId, queueIndex } = sheet;
    const { ids } = group;
    const track = song ? get().tracks.get(song) : null;
    const enqueueSongs = (next: boolean) => {
      const playable = ids.filter((id) => get().tracks.has(id));
      if (!playable.length) {
        done("No available songs.");
        return;
      }
      saveQueue(enqueue(get().queue, playable, next));
      done(next ? "Playing next" : "Added to queue");
    };
    return (
      <Dialog label={group.name} close={close}>
        {track && (
          <p>
            {[track.artist, track.album, track.year || "", track.genre]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}
        {song && (
          <button
            onClick={() => {
              heart(song);
              close();
            }}
          >
            <Heart />
            {hearts.includes(song)
              ? "Remove from favourites"
              : "Add to favourites"}
          </button>
        )}
        {!!ids.length && (
          <>
            <button onClick={() => enqueueSongs(true)}>
              <ListStart />
              Play next
            </button>
            <button onClick={() => enqueueSongs(false)}>
              <ListEnd />
              Add to queue
            </button>
            <button onClick={() => change({ kind: "Add to playlist", ids })}>
              <ListPlus />
              Add to playlist
            </button>
            {song ? (
              <button
                className="danger-row"
                onClick={() =>
                  change({
                    kind: "Delete songs",
                    ids: [song],
                    name: track?.title ?? group.name,
                  })
                }
              >
                <Trash2 />
                Delete forever
              </button>
            ) : (
              ids.length > 0 && (
                <button
                  className="danger-row"
                  onClick={() => change({ kind: "Pick delete", ids })}
                >
                  <Trash2 />
                  Delete songs…
                </button>
              )
            )}
          </>
        )}
        {listId && (
          <button
            onClick={() => {
              updateList({ type: "remove", id: listId, ids });
              close();
            }}
          >
            <MinusCircle />
            Remove from playlist
          </button>
        )}
        {queueIndex !== undefined && queueIndex !== get().queue.index && (
          <button
            onClick={() => {
              const q = get().queue;
              saveQueue({
                ...q,
                original: undefined,
                ids: q.ids.filter((_, i) => i !== queueIndex),
                index: q.index - Number(queueIndex < q.index),
              });
              close();
            }}
          >
            <MinusCircle />
            Remove from queue
          </button>
        )}
        {group.list && (
          <>
            <button
              onClick={() =>
                change({
                  kind: "Pick songs",
                  list: {
                    id: group.id,
                    name: group.name,
                    ids: group.ids,
                  },
                })
              }
            >
              <Plus />
              Add songs
            </button>
            <button
              onClick={() => change({ kind: "Rename playlist", list: group })}
            >
              <Pencil />
              Rename
            </button>
            <button
              onClick={() => {
                updateList({ type: "duplicate", id: group.id });
                done("Playlist duplicated");
              }}
            >
              <Copy />
              Duplicate
            </button>
            <button
              onClick={() => change({ kind: "Delete playlist", list: group })}
            >
              <Trash2 />
              Delete playlist
            </button>
          </>
        )}
      </Dialog>
    );
  }
  if (sheet.kind === "Add to playlist")
    return (
      <Dialog label={sheet.kind} close={close}>
        <button
          onClick={() => change({ kind: "New playlist", ids: sheet.ids })}
        >
          <Plus />
          New playlist
        </button>
        {lists.map((list) => (
          <button
            key={list.id}
            onClick={() => {
              updateList({ type: "add", id: list.id, ids: sheet.ids });
              done(`Saved to ${list.name}`);
            }}
          >
            <ListPlus />
            {list.name}
          </button>
        ))}
      </Dialog>
    );
  if (sheet.kind === "Pick songs")
    return <PickSongs list={sheet.list} close={close} done={done} />;
  if (sheet.kind === "Pick delete")
    return (
      <PickDelete ids={sheet.ids} close={close} change={change} />
    );
  if (sheet.kind === "Delete playlist")
    return (
      <Dialog label={sheet.kind} close={close}>
        <p>Delete “{sheet.list.name}”? Your music files stay on this device.</p>
        <button
          className="action"
          onClick={() => {
            updateList({ type: "delete", id: sheet.list.id });
            done("Playlist deleted");
          }}
        >
          Delete
        </button>
      </Dialog>
    );
  if (sheet.kind === "Delete songs") {
    const count = sheet.ids.length;
    const disk = canEraseDisk();
    const body = disk
      ? count === 1
        ? `Permanently delete “${sheet.name}” from this device? This cannot be undone.`
        : `Permanently delete ${count.toLocaleString()} songs from this device? This cannot be undone.`
      : count === 1
        ? `Delete “${sheet.name}” from Let's Play forever? On this device we can only remove it from the app library.`
        : `Delete ${count.toLocaleString()} songs from Let's Play forever? On this device we can only remove them from the app library.`;
    return (
      <Dialog label="Delete forever" close={close}>
        <p>{body}</p>
        <button
          className="action danger"
          onClick={() => {
            void destroySongs(sheet.ids)
              .then(({ removed, erased }) => {
                if (!removed) {
                  notify("Song was already gone.");
                  close();
                  return;
                }
                if (disk && erased < removed) {
                  done(
                    erased === 0
                      ? removed === 1
                        ? "Removed from library. File may still be on disk."
                        : `Removed ${removed.toLocaleString()} from library. Some files may remain on disk.`
                      : `Deleted ${erased.toLocaleString()} file${erased === 1 ? "" : "s"}; removed ${removed.toLocaleString()} from library.`,
                  );
                  return;
                }
                done(
                  removed === 1
                    ? "Song deleted forever"
                    : `${removed.toLocaleString()} songs deleted forever`,
                );
              })
              .catch((error: unknown) => {
                const code = error instanceof DOMException ? error.name : "";
                if (code === "NotAllowedError") {
                  void forgetSongs(sheet.ids).then((n) =>
                    done(
                      n === 1
                        ? "Removed from library (no disk permission)"
                        : `Removed ${n.toLocaleString()} from library (no disk permission)`,
                    ),
                  );
                  return;
                }
                notify("Couldn’t delete. Check folder access and try again.");
                close();
              });
          }}
        >
          Delete forever
        </button>
        {disk && (
          <button
            className="secondary"
            onClick={() => {
              void forgetSongs(sheet.ids).then((n) =>
                done(
                  n === 1
                    ? "Song removed from library"
                    : `${n.toLocaleString()} songs removed`,
                ),
              );
            }}
          >
            Remove from library only
          </button>
        )}
      </Dialog>
    );
  }
  const rename = sheet.kind === "Rename playlist" ? sheet.list : undefined;
  const draft = sheet.kind === "New playlist" ? sheet.ids : [];
  return (
    <Dialog label={sheet.kind} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const name = String(new FormData(e.currentTarget).get("name")).trim();
          if (!name) return;
          if (rename) {
            updateList({ type: "rename", id: rename.id, name });
            done("Playlist renamed");
            return;
          }
          const before = new Set(get().collection.lists.map((l) => l.id));
          updateList({ type: "create", ids: draft, name });
          const created = get().collection.lists.find((l) => !before.has(l.id));
          if (created && !draft.length)
            change({ kind: "Pick songs", list: created });
          else done("Playlist created");
        }}
      >
        <input
          className="text"
          autoFocus
          required
          pattern=".*\S.*"
          name="name"
          maxLength={120}
          aria-label="Playlist name"
          placeholder="Playlist name"
          defaultValue={rename?.name}
        />
        <button type="submit" className="action">
          {rename ? "Save" : "Create playlist"}
        </button>
      </form>
    </Dialog>
  );
}
