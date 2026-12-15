import {
  fold,
  matches,
  type Collection,
  type Stats,
  type Track,
} from "./model";

export const categories = [
  "Songs",
  "Artists",
  "Albums",
  "Genres",
  "Folders",
  "Mixes",
] as const;
export type Category = (typeof categories)[number];
export type Group = {
  id: string;
  name: string;
  ids: string[];
  note?: string;
  list?: boolean;
};
const compare = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
});
export function alphabetical(tracks: Map<string, Track>) {
  return [...tracks.values()].sort(
    (a, b) => compare.compare(a.title, b.title) || compare.compare(a.id, b.id),
  );
}
export function filter(tracks: Track[], query: string) {
  const parts = query.trim().split(/\s+/).map(fold).filter(Boolean);
  if (!parts.length) return tracks;
  const direct: Track[] = [],
    fuzzy: Track[] = [];
  for (const t of tracks) {
    if (parts.every((s) => t.key.includes(s))) direct.push(t);
    else if (parts.every((s) => matches(t.key, s))) fuzzy.push(t);
  }
  return direct.concat(fuzzy);
}
export function recentlyPlayed(
  stats: Map<string, Stats>,
  tracks: Map<string, Track>,
) {
  return [...stats.keys()]
    .filter((id) => tracks.has(id))
    .sort((a, b) => stats.get(b)!.last - stats.get(a)!.last)
    .slice(0, 100);
}

export function groups(
  tracks: Track[],
  category: Category,
  stats: Map<string, Stats>,
  collection: Collection,
): Group[] {
  if (category === "Songs") return [];
  if (category === "Mixes") {
    const recent = tracks.filter((t) => stats.has(t.id));
    const buckets = [
      { name: "Favourites", ids: collection.hearts },
      {
        name: "Recently added",
        ids: tracks
          .slice()
          .sort((a, b) => b.added - a.added)
          .slice(0, 100)
          .map((t) => t.id),
      },
      {
        name: "Recently played",
        ids: recent
          .slice()
          .sort((a, b) => stats.get(b.id)!.last - stats.get(a.id)!.last)
          .slice(0, 100)
          .map((t) => t.id),
      },
      {
        name: "Most played",
        ids: recent
          .sort((a, b) => stats.get(b.id)!.plays - stats.get(a.id)!.plays)
          .slice(0, 100)
          .map((t) => t.id),
      },
      {
        name: "Quick spins",
        note: "Under 3 minutes",
        ids: tracks
          .filter((t) => t.duration > 0 && t.duration < 180)
          .map((t) => t.id),
      },
      {
        name: "Long cuts",
        note: "Over 6 minutes",
        ids: tracks.filter((t) => t.duration > 360).map((t) => t.id),
      },
      {
        name: "Unplayed",
        ids: tracks.filter((t) => !stats.has(t.id)).map((t) => t.id),
      },
    ];
    const decades = new Map<string, string[]>();
    for (const t of tracks) {
      if (t.year < 1000) continue;
      const name = `${Math.floor(t.year / 10) * 10}s`;
      if (!decades.has(name)) decades.set(name, []);
      decades.get(name)!.push(t.id);
    }
    for (const [name, ids] of decades) buckets.push({ name, ids });
    return buckets.map((b) => ({ ...b, id: b.name }));
  }
  const buckets = new Map<string, Group>();
  for (const t of tracks) {
    const album = category === "Albums";
    const folder = t.id.includes("/")
      ? t.id.slice(0, t.id.lastIndexOf("/"))
      : "Selected files";
    const label = album
      ? t.album
      : category === "Artists"
        ? t.artist
        : category === "Genres"
          ? t.genre
          : folder;
    const id = album ? JSON.stringify([label, t.albumArtist]) : label;
    let group = buckets.get(id);
    if (!group) {
      group = {
        name: label,
        id,
        ids: [],
        note: album ? t.albumArtist : undefined,
      };
      buckets.set(id, group);
    }
    group.ids.push(t.id);
  }
  if (category === "Albums") {
    const numbers = new Map(tracks.map((t) => [t.id, t.track]));
    for (const group of buckets.values())
      group.ids.sort((a, b) => numbers.get(a)! - numbers.get(b)!);
  }
  return [...buckets.values()].sort((a, b) => compare.compare(a.name, b.name));
}
