"use client";

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Ellipsis,
  FolderSync,
  Heart,
  Library,
  ListMusic,
  ListEnd,
  Music2,
  Play,
  Plus,
  Search,
  Shuffle,
  Trash2,
} from "lucide-react";
import { AppHeader, Notice, Scan, Welcome } from "./shared";
import {
  BrowseBy,
  LibraryFilters,
  LibraryHero,
  RecentlyPlayed,
  RoomStage,
  SearchBar,
  type Filter,
} from "./library-view";
import { Mini, Now } from "./deck";
import { Sheets, type Sheet } from "./sheets";
import { Song, GroupRow, Windowed } from "./rows";
import {
  alphabetical,
  filter,
  groups,
  recentlyPlayed,
  type Group,
} from "../catalogue";
import { attach, playAt, playList, seek, skip, toggle } from "../audio";
import { boot, get, saveQueue, updateList, usePlayer } from "../store";
import { choose, picked } from "../library";
import { reorderQueue } from "../model";
import { bootTheme, toggleTheme, type Theme } from "../theme";
import { applyPrefs, readPrefs, writePrefs, type Prefs } from "../prefs";

const sections = { Library, Search, Playlists: ListMusic, Queue: ListEnd };
type Section = keyof typeof sections;
function Browser({
  show,
  theme,
  flipTheme,
  prefs,
}: {
  show: (sheet: Sheet) => void;
  theme: Theme;
  flipTheme: () => void;
  prefs: Prefs;
}) {
  const [tab, select] = useState<Section>("Library");
  const [category, browse] = useState<Filter>("All");
  const [groupId, open] = useState("");
  const [query, search] = useState("");
  const [libraryQuery, searchLibrary] = useState("");
  const [full, expand] = useState(false);
  const term = useDeferredValue(
    tab === "Search" ? query : tab === "Library" ? libraryQuery : "",
  );
  const tracks = usePlayer((s) => s.tracks);
  const collection = usePlayer((s) => s.collection);
  const stats = usePlayer((s) => s.stats);
  const linked = usePlayer((s) => s.linked);
  const queue = usePlayer((s) => s.queue);
  const currentId = queue.ids[queue.index];
  const track = tracks.get(currentId);
  const sorted = useMemo(() => alphabetical(tracks), [tracks]);
  const filtered = useMemo(() => filter(sorted, term), [sorted, term]);
  const results = useMemo(() => filtered.map((t) => t.id), [filtered]);
  const recent = useMemo(() => recentlyPlayed(stats, tracks), [stats, tracks]);
  const buckets = useMemo<Group[]>(() => {
    if (tab === "Playlists")
      return [
        { id: "Favourites", name: "Favourites", ids: collection.hearts },
        ...collection.lists.map((l) => ({ ...l, list: true })),
      ];
    if (tab !== "Library" || category === "All") return [];
    const list = groups(filtered, category, stats, collection);
    if (category !== "Mixes" || !term.trim()) return list;
    const matches = new Set(results);
    return list
      .map((item) => ({
        ...item,
        ids: item.ids.filter((id) => matches.has(id)),
      }))
      .filter((item) => item.ids.length);
  }, [tab, filtered, category, collection, stats, results, term]);
  const group: Group | undefined =
    tab === "Library" && category === "All" && groupId === "recent"
      ? { id: "recent", name: "Recently Played", ids: recent }
      : buckets.find((g) => g.id === groupId);
  const home = tab === "Library" && !group;
  const isQueue = tab === "Queue";
  const grouped =
    !group &&
    (tab === "Playlists" ||
      (home && category !== "Songs" && category !== "All"));
  const ids = group?.ids ?? (isQueue ? queue.ids : results);
  const count = grouped ? buckets.length : ids.length;
  const navigate = (next: Section) => {
    if (next === "Library" && tab === "Library") {
      browse("All");
      searchLibrary("");
      document.querySelector(".catalogue .window")?.scrollTo(0, 0);
    }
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
      if (document.querySelector("dialog[open]")) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        const field =
          document.querySelector<HTMLInputElement>(".search-bar input");
        if (field) {
          field.focus();
          field.select();
        } else {
          select("Search");
          open("");
        }
        return;
      }
      if (
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        (e.target as HTMLElement).closest("input,button,textarea,select")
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
  const header = { theme, flipTheme, settings };
  const notices = (
    <>
      {!linked && (
        <button className="relink" onClick={() => choose()}>
          <FolderSync />
          Re-link library
        </button>
      )}
      <Notice />
    </>
  );
  const toolbar = (
    <div className="tools">
      {home && <BrowseBy value={category} change={browse} />}
      <span>
        {count.toLocaleString()} {!grouped && (count === 1 ? "song" : "songs")}
      </span>
      {!grouped && !!count && (
        <>
          <button
            className="icon"
            onClick={() => playAll(false)}
            aria-label="Play all"
            title="Play all"
          >
            <Play fill="currentColor" />
          </button>
          <button
            className="icon"
            onClick={() => playAll(true)}
            aria-label="Shuffle all"
            title="Shuffle all"
          >
            <Shuffle />
          </button>
          {!isQueue && (
            <button
              className="icon"
              onClick={() =>
                show({
                  kind: "Pick delete",
                  ids: ids.filter((id) => tracks.has(id)),
                })
              }
              aria-label="Delete songs"
              title="Delete songs"
            >
              <Trash2 />
            </button>
          )}
        </>
      )}
      {group?.list && (
        <button
          className="secondary"
          onClick={() => show({ kind: "Pick songs", list: group })}
        >
          <Plus /> Add songs
        </button>
      )}
    </div>
  );
  const libraryTop = home && (
    <>
      <div className="room-column">
        <LibraryHero>
          <AppHeader {...header} />
        </LibraryHero>
        <RoomStage
          track={track}
          songCount={tracks.size}
          expand={() => expand(true)}
        />
        {category === "All" && !term.trim() && (
          <RecentlyPlayed ids={recent} open={() => open("recent")} />
        )}
      </div>
      <div className="finder">
        <SearchBar value={libraryQuery} change={searchLibrary} />
        <LibraryFilters value={category} change={browse} />
        {notices}
      </div>
      {toolbar}
    </>
  );
  return (
    <main className={home ? "shell home" : "shell"}>
      <AppHeader {...header}>{nav}</AppHeader>
      <section className="catalogue" aria-label={tab}>
        {!home && (
          <>
            {notices}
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
            {tab === "Search" && (
              <SearchBar value={query} change={search} focus />
            )}
            {!grouped && !isQueue && !!count && toolbar}
          </>
        )}
        <Windowed
          key={
            home
              ? `home:${prefs.compactList}`
              : `${tab}:${groupId}:${term}:${prefs.compactList}`
          }
          before={libraryTop}
          count={count}
          compact={prefs.compactList}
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
                showAlbum={prefs.showAlbum}
                move={group?.list || isQueue ? changeOrder : undefined}
                play={() =>
                  isQueue
                    ? void playAt({ ...queue, index: i })
                    : playList(ids, i)
                }
                more={() => options(id, i)}
                onSwipeDelete={
                  tracks.has(id)
                    ? () =>
                        show({
                          kind: "Delete songs",
                          ids: [id],
                          name: tracks.get(id)?.title ?? id,
                        })
                    : undefined
                }
                onSwipePlaylist={
                  tracks.has(id)
                    ? () => show({ kind: "Add to playlist", ids: [id] })
                    : undefined
                }
              />
            );
          }}
          empty={
            <div className="empty">
              {group?.id === "Favourites" ? <Heart /> : <Music2 />}
              <h2>
                {isQueue
                  ? "Your queue is empty"
                  : tab === "Search" || (home && term.trim())
                    ? "No matches"
                    : group
                      ? "No songs here yet"
                      : "No music found"}
              </h2>
              <p>
                {isQueue
                  ? "Play a song or use its menu to queue it."
                  : tab === "Search" || (home && term.trim())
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
          }
        />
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
  const [theme, setTheme] = useState<Theme>("light");
  const [prefs, setPrefs] = useState<Prefs>(() => readPrefs());
  const root = usePlayer((s) => s.root);
  const message = usePlayer((s) => s.message);
  const flipTheme = () => setTheme(toggleTheme());
  const savePrefs = (next: Prefs) => {
    writePrefs(next);
    setPrefs(next);
  };
  useEffect(() => {
    applyPrefs(readPrefs());
    let cleanup: (() => void) | undefined,
      alive = true;
    void boot().then(() => {
      if (alive) {
        setTheme(bootTheme());
        cleanup = attach();
      }
    });
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      const ready = navigator.serviceWorker;
      // First install can claim the tab during folder selection. Never interrupt it.
      void ready.register("/sw.js", { updateViaCache: "none" }).catch(() => {});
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
        <Browser
          show={show}
          theme={theme}
          flipTheme={flipTheme}
          prefs={prefs}
        />
      ) : (
        <Welcome
          help={() => show({ kind: "How it works" })}
          theme={theme}
          flipTheme={flipTheme}
        />
      )}
      {sheet && (
        <Sheets
          key={sheet.kind}
          sheet={sheet}
          change={show}
          theme={theme}
          flipTheme={flipTheme}
          prefs={prefs}
          savePrefs={savePrefs}
        />
      )}
      <Scan />
      <div role="status" className="toast">
        {message}
      </div>
    </>
  );
}
