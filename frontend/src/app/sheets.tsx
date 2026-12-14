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
} from "lucide-react";
import { Dialog } from "./shared";
import { choose } from "../library";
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
  const rename = sheet.kind === "Rename playlist" ? sheet.list : undefined;
  return (
    <Dialog label={sheet.kind} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const name = String(new FormData(e.currentTarget).get("name")).trim();
          if (!name) return;
          updateList(
            rename
              ? { type: "rename", id: rename.id, name }
              : { type: "create", ids: "ids" in sheet ? sheet.ids : [], name },
          );
          done(rename ? "Playlist renamed" : "Playlist created");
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
