import type { Tags } from "./scan";

export type Track = Tags & {
  id: string;
  size: number;
  modified: number;
  added: number;
  art?: string;
  key: string;
};
export type Stats = { plays: number; last: number };
export type Playlist = { id: string; name: string; ids: string[] };
export type Collection = { lists: Playlist[]; hearts: string[] };
export type Queue = {
  ids: string[];
  index: number;
  repeat: "off" | "all" | "one";
  shuffle: boolean;
  original?: string[];
};
export const initialQueue: Queue = {
  ids: [],
  index: 0,
  repeat: "off",
  shuffle: false,
};
export const initialCollection: Collection = { lists: [], hearts: [] };

function playlistId() {
  return (
    crypto.randomUUID?.() ??
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
      n.toString(16).padStart(2, "0"),
    ).join("")
  );
}

export function move<T>(items: T[], from: number, to: number) {
  if (
    from === to ||
    Math.min(from, to) < 0 ||
    Math.max(from, to) >= items.length
  )
    return items;
  const result = items.slice();
  result.splice(to, 0, ...result.splice(from, 1));
  return result;
}

export type Change =
  | { type: "create"; name: string; ids?: string[] }
  | { type: "rename"; id: string; name: string }
  | { type: "duplicate" | "delete"; id: string }
  | { type: "add" | "remove"; id: string; ids: string[] }
  | { type: "move"; id: string; from: number; to: number };

export function edit(lists: Playlist[], change: Change): Playlist[] {
  if (change.type === "create") {
    const name = change.name.trim().slice(0, 120);
    if (!name) throw Error("Enter a playlist name.");
    return [
      ...lists,
      { id: playlistId(), name, ids: [...new Set(change.ids)] },
    ];
  }
  const list = lists.find((l) => l.id === change.id);
  if (!list) return lists;
  if (change.type === "delete") return lists.filter((l) => l !== list);
  if (change.type === "duplicate")
    return edit(lists, {
      type: "create",
      name: list.name.slice(0, 113) + " (copy)",
      ids: list.ids,
    });
  let updated = list;
  switch (change.type) {
    case "rename":
      if (!change.name.trim()) throw Error("Enter a playlist name.");
      updated = { ...list, name: change.name.trim().slice(0, 120) };
      break;
    case "move":
      updated = { ...list, ids: move(list.ids, change.from, change.to) };
      break;
    case "add":
      updated = { ...list, ids: [...new Set([...list.ids, ...change.ids])] };
      break;
    case "remove": {
      const removed = new Set(change.ids);
      updated = { ...list, ids: list.ids.filter((id) => !removed.has(id)) };
      break;
    }
  }
  return lists.map((l) => (l === list ? updated : l));
}

export function restoreBackup(text: string, current: Collection): Collection {
  const data = JSON.parse(text);
  const valid = (ids: unknown): ids is string[] =>
    Array.isArray(ids) &&
    ids.every((x) => typeof x === "string" && x.length > 0 && x.length <= 8192);
  if (data?.version !== 1 || !valid(data.hearts) || !Array.isArray(data.lists))
    throw Error("Invalid backup");
  const lists = data.lists.map((l: Playlist) => {
    if (!valid(l?.ids) || typeof l?.name !== "string" || !l.name.trim())
      throw Error("Invalid playlist");
    return {
      name: l.name.trim().slice(0, 120),
      id: playlistId(),
      ids: [...new Set(l.ids)],
    };
  });
  return {
    lists: [...current.lists, ...lists],
    hearts: [...new Set([...current.hearts, ...data.hearts])],
  };
}

export function shuffle(
  queue: Queue,
  on: boolean,
  random = Math.random,
): Queue {
  const current = queue.ids[queue.index];
  if (!on) {
    const ids = queue.original ?? queue.ids;
    return {
      ...queue,
      ids,
      index: Math.max(0, ids.indexOf(current)),
      shuffle: false,
      original: undefined,
    };
  }
  const rest = queue.ids.filter((_, i) => i !== queue.index);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return {
    ...queue,
    ids: current ? [current, ...rest] : [],
    original: queue.ids,
    index: 0,
    shuffle: true,
  };
}

export function step(
  q: Queue,
  delta: 1 | -1,
  available: (id: string) => boolean,
  ended = false,
) {
  if (ended && q.repeat === "one" && available(q.ids[q.index])) return q.index;
  let i = q.index;
  for (let j = 0; j < q.ids.length; j++) {
    i += delta;
    if (i >= q.ids.length || i < 0) {
      if (q.repeat !== "all") return -1;
      i = (i + q.ids.length) % q.ids.length;
    }
    if (available(q.ids[i])) return i;
  }
  return -1;
}

export function reorderQueue(q: Queue, from: number, to: number): Queue {
  const positions = q.ids.map((_, i) => i);
  return {
    ...q,
    ids: move(q.ids, from, to),
    index: move(positions, from, to).indexOf(q.index),
    original: undefined,
  };
}

export function enqueue(q: Queue, ids: string[], next: boolean): Queue {
  const result = q.ids.slice();
  const i = next ? q.index + 1 : result.length;
  return {
    ...q,
    ids: result.slice(0, i).concat(ids, result.slice(i)),
    original: undefined,
  };
}

export function withoutTracks(q: Queue, gone: Set<string>): Queue {
  if (!gone.size) return q;
  const current = q.ids[q.index];
  const ids = q.ids.filter((id) => !gone.has(id));
  if (!ids.length)
    return { ...q, ids: [], index: 0, original: undefined, shuffle: false };
  let index = ids.indexOf(current);
  if (index < 0) {
    const next =
      q.ids.slice(q.index + 1).find((id) => !gone.has(id)) ??
      q.ids.slice(0, q.index).reverse().find((id) => !gone.has(id));
    index = next ? ids.indexOf(next) : 0;
  }
  const original = q.original?.filter((id) => !gone.has(id));
  return {
    ...q,
    ids,
    index,
    original: original?.length ? original : undefined,
  };
}

export function fold(value: string) {
  return value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{S}]/gu, "");
}
export function matches(key: string, query: string) {
  if (key.includes(query)) return true;
  if (query.length < 3) return false;
  let i = 0;
  for (let n = 0; n < key.length; n++)
    if (key[n] === query[i] && ++i === query.length) return true;
  return false;
}
export function unchanged(t: Track | undefined, file: File) {
  return t?.size === file.size && t.modified === file.lastModified;
}
export function difference(
  before: Map<string, Track>,
  after: Map<string, Track>,
) {
  return {
    remove: [...before.values()].filter((t) => !after.has(t.id)),
    put: [...after.values()].filter((t) => before.get(t.id) !== t),
  };
}
export function clock(seconds: number) {
  if (!Number.isFinite(seconds)) return "0:00";
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}
