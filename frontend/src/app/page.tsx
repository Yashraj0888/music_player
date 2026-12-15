"use client";

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Ellipsis,
  FolderSync,
  Heart,
  Library,
  ListMusic,
  ListVideo,
  Music2,
  Play,
  Plus,
  Search,
  Settings2,
  Shuffle,
  Trash2,
} from "lucide-react";
import { Brand, Notice, Scan, Welcome } from "./shared";
import { Mini, Now } from "./deck";
import { Sheets, type Sheet } from "./sheets";
import { Song, GroupRow, Windowed } from "./rows";
import {
  alphabetical,
  filter,
  groups,
  categories,
  type Category,
  type Group,
} from "../catalogue";
import { attach, playAt, playList, seek, skip, toggle } from "../audio";
import { boot, get, saveQueue, updateList, usePlayer } from "../store";
import { choose, picked } from "../library";
import { reorderQueue } from "../model";

const sections = { Library, Search, Playlists: ListMusic, Queue: ListVideo };
type Section = keyof typeof sections;
function Browser({ show }: { show: (sheet: Sheet) => void }) {
  const [tab, select] = useState<Section>("Library");
  const [category, browse] = useState<Category>("Songs");
  const [groupId, open] = useState("");
  const [query, search] = useState("");
  const [full, expand] = useState(false);
  const term = useDeferredValue(tab === "Search" ? query : "");
  const tracks = usePlayer((s) => s.tracks);
  const collection = usePlayer((s) => s.collection);
  const stats = usePlayer((s) => s.stats);
  const linked = usePlayer((s) => s.linked);
  const queue = usePlayer((s) => s.queue);
  const currentId = queue.ids[queue.index];
  const track = tracks.get(currentId);
  const sorted = useMemo(() => alphabetical(tracks), [tracks]);
  const results = useMemo(
    () => filter(sorted, term).map((t) => t.id),
    [sorted, term],
  );
  const buckets = useMemo<Group[]>(() => {
    if (tab === "Playlists")
      return [
        { id: "Favourites", name: "Favourites", ids: collection.hearts },
        ...collection.lists.map((l) => ({ ...l, list: true })),
      ];
    return tab === "Library" ? groups(sorted, category, stats, collection) : [];
  }, [tab, sorted, category, collection, stats]);
  const group = buckets.find((g) => g.id === groupId);
  const isQueue = tab === "Queue";
  const grouped =
    !group &&
    (tab === "Playlists" || (tab === "Library" && category !== "Songs"));
  const ids = group?.ids ?? (isQueue ? queue.ids : results);
  const count = grouped ? buckets.length : ids.length;
  const navigate = (next: Section) => {
    select(next);
    open("");
    expand(false);
  };
  const openQueue = () => navigate("Queue");
  const settings = () => show({ kind: "Settings" });
  const options = (id: string, i?: number) =>
    show({
      kind: "Options",
      group: { name: tracks.get(id)?.title ?? id, id, ids: [id] },
      song: id,
      listId: group?.list ? group.id : undefined,
      queueIndex: isQueue ? i : undefined,
    });
  const changeOrder = (from: number, to: number) => {
    if (isQueue) saveQueue(reorderQueue(queue, from, to));
    else if (group?.list) updateList({ type: "move", id: group.id, from, to });
  };
  const playAll = (shuffle: boolean) => {
    const songs = ids.filter((id) => tracks.has(id));
    if (songs.length)
      playList(
        songs,
        shuffle ? Math.floor(Math.random() * songs.length) : 0,
        shuffle,
      );
  };
  useEffect(() => {
    function keyboard(e: KeyboardEvent) {
      if (
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        document.querySelector("dialog[open]") ||
        (e.target as HTMLElement).closest("input,button,textarea")
      )
        return;
      if (e.key === "/") {
        e.preventDefault();
        select("Search");
        open("");
      }
      if (!get().queue.ids.length) return;
      if (e.key === " ") {
        e.preventDefault();
        toggle();
      }
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        const dir = e.key === "ArrowRight" ? 1 : -1;
        if (e.shiftKey) skip(dir);
        else seek(get().time + dir * 5);
      }
    }
    window.addEventListener("keydown", keyboard);
    return () => window.removeEventListener("keydown", keyboard);
  }, []);
  const nav = (
    <nav aria-label="Music">
      {(Object.keys(sections) as Section[]).map((name) => {
        const Icon = sections[name];
        return (
          <button
            key={name}
            aria-current={name === tab ? "page" : undefined}
            onClick={() => navigate(name)}
          >
            <Icon />
            {name}
          </button>
        );
      })}
    </nav>
  );
  return (
    <main className="shell">
      <aside>
        <Brand />
        {nav}
        <button className="settings" onClick={settings}>
          <Settings2 />
          Settings
        </button>
      </aside>
      <section className="catalogue" aria-label={tab}>
        <header className="mobile">
          <Brand />
          <button className="icon" aria-label="Settings" onClick={settings}>
            <Settings2 />
          </button>
        </header>
        {!linked && (
          <button className="relink" onClick={() => choose()}>
            <FolderSync />
            Re-link library
          </button>
        )}
        <Notice />
        <div className="headline">
          {group && (
            <button
              className="icon"
              aria-label="Go back"
              onClick={() => open("")}
            >
              <ArrowLeft />
            </button>
          )}
          <h1 className="truncate" title={group?.name ?? tab}>
            {group?.name ?? tab}
          </h1>
          {tab === "Playlists" && !group && (
            <button
              className="action"
              onClick={() => show({ kind: "New playlist", ids: [] })}
            >
              <Plus />
              New
            </button>
          )}
          {group && (
            <button
              className="icon"
              onClick={() => show({ kind: "Options", group })}
              aria-label="Collection options"
            >
              <Ellipsis />
            </button>
          )}
          {isQueue && !!count && (
            <button
              className="secondary"
              onClick={() =>
                saveQueue({
                  ...queue,
                  ids: track ? [currentId] : [],
                  index: 0,
                  original: undefined,
                })
              }
            >
              Clear queue
            </button>
          )}
        </div>
        {tab === "Library" && !group && (
          <div className="tabs">
            {categories.map((name) => (
              <button
                key={name}
                aria-pressed={name === category}
                onClick={() => {
                  browse(name);
                  open("");
                }}
              >
                {name}
              </button>
            ))}
          </div>
        )}
        {tab === "Search" && (
          <input
            type="search"
            className="text"
            autoFocus
            aria-label="Search music"
            placeholder="Song, artist or album"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        )}
        {!grouped && !isQueue && !!count && (
          <div className="tools">
            <span>
              {count.toLocaleString()} {count === 1 ? "song" : "songs"}
            </span>
            <button className="secondary" onClick={() => playAll(false)}>
              <Play fill="currentColor" />
              Play all
            </button>
            <button
              className="icon"
              onClick={() => playAll(true)}
              aria-label="Shuffle all"
            >
              <Shuffle />
            </button>
            <button
              className="icon"
              aria-label="Delete songs"
              onClick={() =>
                show({
                  kind: "Pick delete",
                  ids: group || tab === "Search" ? ids : undefined,
                })
              }
            >
              <Trash2 />
            </button>
            {group?.list && (
              <button
                className="secondary"
                onClick={() =>
                  show({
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
            )}
          </div>
        )}
        {count ? (
          <Windowed
            key={`${tab}:${category}:${groupId}:${term}`}
            count={count}
            render={(i) => {
              if (grouped) {
                const item = buckets[i];
                return (
                  <GroupRow
                    group={item}
                    folder={tab === "Library" && category === "Folders"}
                    open={() => open(item.id)}
                    more={() => show({ kind: "Options", group: item })}
                  />
                );
              }
              const id = ids[i];
              return (
                <Song
                  track={tracks.get(id)}
                  id={id}
                  query={term}
                  active={isQueue ? i === queue.index : currentId === id}
                  index={i}
                  total={count}
                  move={group?.list || isQueue ? changeOrder : undefined}
                  play={() =>
                    isQueue
                      ? void playAt({ ...queue, index: i })
                      : playList(ids, i)
                  }
                  more={() => options(id, i)}
                />
              );
            }}
          />
        ) : (
          <div className="empty">
            {group?.id === "Favourites" ? <Heart /> : <Music2 />}
            <h2>
              {isQueue
                ? "Your queue is empty"
                : tab === "Search"
                  ? "No matches"
                  : group
                    ? "No songs here yet"
                    : "No music found"}
            </h2>
            <p>
              {isQueue
                ? "Play a song or use its menu to queue it."
                : tab === "Search"
                  ? "Try another title, artist or album."
                  : group?.list
                    ? "Tap Add songs to pick from your library."
                    : group?.id === "Favourites"
                      ? "Tap a heart to save a song here."
                      : group
                        ? "This mix fills as you listen and add music."
                        : "Rescan or choose another folder in settings."}
            </p>
            {group?.list && (
              <button
                className="action"
                onClick={() =>
                  show({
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
            )}
          </div>
        )}
      </section>
      <div className="dock">
        {track && <Mini track={track} expand={expand} openQueue={openQueue} />}
        {nav}
      </div>
      {track && full && (
        <Now
          track={track}
          expand={expand}
          openQueue={openQueue}
          more={() => options(currentId)}
        />
      )}
    </main>
  );
}

export default function Page() {
  const [sheet, show] = useState<Sheet>();
  const root = usePlayer((s) => s.root);
  const message = usePlayer((s) => s.message);
  useEffect(() => {
    let cleanup: (() => void) | undefined,
      alive = true;
    void boot().then(() => {
      if (alive) cleanup = attach();
    });
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      const ready = navigator.serviceWorker;
      // Reload once when a newer build claims the page so Now Playing is not stuck on a cached shell.
      ready.addEventListener("controllerchange", () => {
        if (alive) location.reload();
      });
      void ready.register("/sw.js").then((reg) => reg.update()).catch(() => {});
    }
    return () => {
      alive = false;
      cleanup?.();
    };
  }, []);
  return (
    <>
      <input
        type="file"
        hidden
        multiple
        id="pick-folder"
        {...{ webkitdirectory: "" }}
        onChange={(e) => picked(e.currentTarget)}
      />
      <input
        type="file"
        hidden
        multiple
        id="pick-files"
        accept="audio/*,.flac,.opus,.m4a,.ogg,.wav,.aac"
        onChange={(e) => picked(e.currentTarget)}
      />
      {root ? (
        <Browser show={show} />
      ) : (
        <Welcome help={() => show({ kind: "How it works" })} />
      )}
      {sheet && <Sheets key={sheet.kind} sheet={sheet} change={show} />}
      <Scan />
      <div role="status" className="toast">
        {message}
      </div>
    </>
  );
}
