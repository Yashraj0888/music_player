import "fake-indexeddb/auto";
import { expect, it } from "vitest";
import { openDB } from "idb";
import { commit, db, load, openLibrary } from "../src/storage";
import { alphabetical, filter, groups } from "../src/catalogue";
import {
  difference,
  edit,
  enqueue,
  fold,
  initialCollection,
  initialQueue,
  move,
  reorderQueue,
  restoreBackup,
  shuffle,
  step,
  unchanged,
  withoutTracks,
  type Track,
} from "../src/model";

function song(id: string): Track {
  return {
    id,
    title: id,
    artist: "Élan",
    albumArtist: "Élan",
    album: "Horizon",
    genre: "Ambient",
    color: "",
    year: 1998,
    track: 2,
    duration: 124,
    key: fold(id + " Élan Horizon"),
    size: 32,
    modified: 10,
    added: 8,
  };
}
it("merges a changed and a new file without rewriting unmodified rows", async () => {
  const stable = song("unchanged"),
    gone = song("missing"),
    original = song("edit");
  const before = new Map([stable, gone, original].map((t) => [t.id, t]));
  const replacement = { ...original, modified: 11 },
    added = song("new");
  const after = new Map([stable, added, replacement].map((t) => [t.id, t]));
  const file = new File(["a".repeat(32)], "x", { lastModified: 10 });
  expect(unchanged(stable, file)).toBe(true);
  expect(unchanged(replacement, file)).toBe(false);
  expect(difference(before, after)).toEqual({
    put: [added, replacement],
    remove: [gone],
  });
  const collection = {
    hearts: [gone.id],
    lists: [{ name: "Mix", ids: [gone.id, stable.id], id: "one" }],
  };
  const storage = await db();
  await storage.put("state", collection, "collection");
  await storage.put("state", { ...initialQueue, ids: [stable.id] }, "queue");
  await storage.put("stats", { plays: 4, last: 3 }, stable.id);
  await commit(new Map(), before, { name: "Music" });
  await commit(before, after, { name: "Music" });
  const data = await load();
  expect(data.collection).toEqual(collection);
  expect(data.tracks).toEqual(after);
  expect(data.queue?.ids).toEqual([stable.id]);
  expect(data.stats.get(stable.id)?.plays).toBe(4);
});
it("upgrades a version one library without dropping playlists", async () => {
  const name = "old";
  const old = await openDB(name, 1, {
    upgrade(d) {
      d.createObjectStore("state");
      d.createObjectStore("tracks", { keyPath: "id" });
    },
  });
  const collection = {
    lists: [{ name: "Rain", ids: ["Clouds"], id: "1" }],
    hearts: ["Clouds"],
  };
  await old.put("state", collection, "collection");
  old.close();
  const upgraded = await openLibrary(name);
  expect(await upgraded.get("state", "collection")).toEqual(collection);
  expect(upgraded.objectStoreNames.contains("stats")).toBe(true);
  upgraded.close();
});
it("creates, de-duplicates, renames, moves, copies and removes songs and lists", () => {
  let lists = edit([], { type: "create", name: "  Night  ", ids: ["a", "b"] });
  const id = lists[0].id;
  lists = edit(lists, { type: "add", id, ids: ["b", "c"] });
  lists = edit(lists, { type: "move", id, from: 2, to: 0 });
  lists = edit(lists, { type: "rename", id, name: "Morning" });
  lists = edit(lists, { type: "duplicate", id });
  lists = edit(lists, { type: "remove", id, ids: ["a"] });
  expect(lists[0].ids).toEqual(["c", "b"]);
  expect(lists[1].ids).toEqual(["c", "a", "b"]);
  expect(lists[1].id).not.toBe(id);
  expect(edit(lists, { type: "delete", id })[0].name).toBe("Morning (copy)");
  expect(() => edit(lists, { type: "create", name: "   " })).toThrow();
  expect(move(["x"], 0, 1)).toEqual(["x"]);
});
it("rejects malformed backups and merges imports without overwriting", () => {
  const original = {
    lists: [{ name: "Mix", id: "m", ids: ["one"] }],
    hearts: ["one"],
  };
  expect(
    restoreBackup(JSON.stringify({ version: 1, ...original }), original).lists,
  ).toHaveLength(2);
  expect(() =>
    restoreBackup('{"version":1,"hearts":[2],"lists":[]}', original),
  ).toThrow();
  expect(() => restoreBackup("null", original)).toThrow();
});
const q = { ...initialQueue, ids: ["x", "y", "z"], index: 1 };
it("handles repeat modes, missing tracks and one-song queues", () => {
  const any = () => true;
  expect(step(q, 1, (id) => id !== "z")).toBe(-1);
  expect(step({ ...q, repeat: "one" }, 1, any, true)).toBe(1);
  expect(step({ ...q, repeat: "one" }, 1, any)).toBe(2);
  expect(step({ ...q, repeat: "all" }, 1, (id) => id !== "z")).toBe(0);
  expect(step({ ...q, repeat: "all" }, -1, () => false)).toBe(-1);
  expect(step({ ...initialQueue, ids: ["solo"], repeat: "all" }, 1, any)).toBe(
    0,
  );
});
it("shuffles without losing current track and restores original order", () => {
  const mixed = shuffle(q, true, () => 0);
  expect(mixed.ids).toEqual(["y", "z", "x"]);
  const normal = shuffle({ ...mixed, index: 1 }, false);
  expect(normal.ids).toEqual(q.ids);
  expect(normal.index).toBe(2);
});
it("preserves current occurrence while reordering and enqueueing duplicates", () => {
  const result = enqueue(q, ["x", "z"], true);
  expect(result.ids).toEqual(["x", "y", "x", "z", "z"]);
  expect(reorderQueue(result, 0, 4).index).toBe(0);
  expect(reorderQueue(result, 1, 3).index).toBe(3);
  expect(enqueue(q, ["w"], false).ids.at(-1)).toBe("w");
});
it("drops deleted songs from the queue and keeps playback on a neighbour", () => {
  expect(withoutTracks(q, new Set(["y"])).ids).toEqual(["x", "z"]);
  expect(withoutTracks(q, new Set(["y"])).index).toBe(1);
  expect(withoutTracks(q, new Set(["x", "y", "z"])).ids).toEqual([]);
  expect(withoutTracks({ ...q, original: ["z", "y", "x"] }, new Set(["y"])))
    .toMatchObject({ ids: ["x", "z"], original: ["z", "x"] });
});
it("filters 50,000 records with forgiving Unicode matching and groups by decade", () => {
  const songs = alphabetical(
    new Map(
      Array.from({ length: 50000 }, (_, i) => [String(i), song(`Mélo ☾ ${i}`)]),
    ),
  );
  expect(filter(songs, "melo 49999 elan")[0].id).toBe("Mélo ☾ 49999");
  expect(filter(songs, "hrzn")).toHaveLength(50000);
  const mixes = groups(songs, "Mixes", new Map(), initialCollection);
  expect(mixes.find((m) => m.name === "1990s")?.ids.length).toBe(50000);
});
