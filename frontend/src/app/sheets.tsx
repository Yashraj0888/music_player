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
  RefreshCw,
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
  updateList,
  usePlayer,
} from "../store";
import type { Group } from "../catalogue";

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
  | { kind: "Delete songs"; ids: string[]; name: string }
  | { kind: "How it works" | "Settings" };

function backup() {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify({ version: 1, ...get().collection })], {
      type: "application/json",
    }),
  );
  a.download = "nightpress-playlists.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}
async function restore(file: File) {
  try {
    if (file.size > 32 * 1024 * 1024) throw Error();
    saveCollection(restoreBackup(await file.text(), get().collection));
    notify("Playlists and favourites imported.");
  } catch {
    notify("Choose a valid Nightpress JSON backup under 32 MB.");
  }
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
  const tracks = usePlayer((s) => s.tracks);
  const current = usePlayer(
    (s) => s.collection.lists.find((l) => l.id === list.id)?.ids ?? list.ids,
  );
  const owned = useMemo(() => new Set(current), [current]);
  const [query, search] = useState("");
  const [picked, pick] = useState(() => new Set<string>());
  const term = useDeferredValue(query);
  const sorted = useMemo(() => alphabetical(tracks), [tracks]);
  const results = useMemo(
    () => filter(sorted, term).map((t) => t.id),
    [sorted, term],
  );
  const toggle = (id: string) => {
    if (owned.has(id)) return;
    pick((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const selected = picked.size;
  return (
    <Dialog label={`Add songs · ${list.name}`} close={close} kind="picker">
      <header>
        <h2>Add songs</h2>
        <button className="icon" aria-label="Close" onClick={close}>
          <X />
        </button>
      </header>
      <p className="picker-note">
        Choose songs for “{list.name}”. Already added tracks stay checked.
      </p>
      <input
        type="search"
        className="text"
        autoFocus
        aria-label="Search songs"
        placeholder="Search songs"
        value={query}
        onChange={(e) => search(e.target.value)}
      />
      {results.length ? (
        <div className="pick-list">
          <Windowed
            key={term}
            count={results.length}
            render={(i) => {
              const id = results[i];
              const track = tracks.get(id);
              if (!track) return null;
              const saved = owned.has(id);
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
                        ? `${track.title} already in playlist`
                        : `Add ${track.title}`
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
        className="action"
        disabled={!selected}
        onClick={() => {
          updateList({ type: "add", id: list.id, ids: [...picked] });
          done(
            selected === 1
              ? "Song added to playlist"
              : `${selected.toLocaleString()} songs added`,
          );
        }}
      >
        {selected
          ? `Add ${selected.toLocaleString()} ${selected === 1 ? "song" : "songs"}`
          : "Add songs"}
      </button>
    </Dialog>
  );
}

export function Sheets({
  sheet,
  change,
}: {
  sheet: Sheet;
  change: (next?: Sheet) => void;
}) {
  const { lists, hearts } = usePlayer((s) => s.collection);
  const root = usePlayer((s) => s.root);
  const close = () => change();
  const done = (message: string) => {
    close();
    notify(message);
  };
  if (sheet.kind === "How it works" || sheet.kind === "Settings") {
    return (
      <Dialog label={sheet.kind} close={close}>
        {root && (
          <>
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
        <p>
          Choose a folder or select individual songs. Nightpress reads tags and
          artwork on this device. It never uploads your audio.
        </p>
        <p>
          Your browser may ask you to re-link after reopening. Choose the same
          folder to reconnect your playlists.
        </p>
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
        {root && (
          <>
            <hr />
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
        {song && (
          <button
            onClick={() =>
              change({
                kind: "Delete songs",
                ids: [song],
                name: track?.title ?? group.name,
              })
            }
          >
            <Trash2 />
            {canEraseDisk() ? "Delete forever" : "Remove from library"}
          </button>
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
    const title = disk ? "Delete forever" : "Remove from library";
    const body = disk
      ? count === 1
        ? `Permanently delete “${sheet.name}” from this device? This cannot be undone.`
        : `Permanently delete ${count.toLocaleString()} songs from this device? This cannot be undone.`
      : count === 1
        ? `Remove “${sheet.name}” from Nightpress? The file stays on disk because this library was opened as selected files — choose a folder to delete forever.`
        : `Remove ${count.toLocaleString()} songs from Nightpress? Files stay on disk because this library was opened as selected files — choose a folder to delete forever.`;
    return (
      <Dialog label={title} close={close}>
        <p>{body}</p>
        {disk && (
          <button
            className="action"
            onClick={() => {
              void destroySongs(sheet.ids)
                .then(({ erased }) =>
                  done(
                    erased === 1
                      ? "Song deleted from this device"
                      : `${erased.toLocaleString()} songs deleted`,
                  ),
                )
                .catch((error: unknown) => {
                  const code =
                    error instanceof DOMException ? error.name : "";
                  if (code === "NotAllowedError")
                    notify("Allow write access to delete files, or try again.");
                  else notify("Couldn’t delete the file. Check folder access.");
                  close();
                });
            }}
          >
            Delete forever
          </button>
        )}
        <button
          className={disk ? "secondary" : "action"}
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
          {disk ? "Remove from library only" : "Remove from library"}
        </button>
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
