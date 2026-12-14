import { useRef, useState, type ReactNode } from "react";
import {
  AudioLines,
  ChevronRight,
  Ellipsis,
  Folder,
  GripVertical,
  Heart,
  ListMusic,
  Music2,
  Disc3,
} from "lucide-react";
import { clock, fold, type Track } from "../model";
import type { Group } from "../catalogue";
import { usePlayer } from "../store";
import { Cover } from "./shared";
import { Like } from "./deck";

const height = 72;
export function Windowed({
  count,
  render,
}: {
  count: number;
  render: (index: number) => ReactNode;
}) {
  const [top, scroll] = useState(0);
  const start = Math.max(0, Math.min(count - 45, Math.floor(top / height) - 7));
  return (
    <div
      className="window"
      tabIndex={0}
      aria-label="Library entries"
      role="region"
      onScroll={(e) => scroll(e.currentTarget.scrollTop)}
    >
      <div style={{ height: count * height, paddingTop: start * height }}>
        {Array.from({ length: Math.min(45, count - start) }, (_, i) => (
          <div className="row" key={start + i}>
            {render(start + i)}
          </div>
        ))}
      </div>
    </div>
  );
}
function Highlight({ label, query }: { label: string; query: string }) {
  if (!query.trim()) return label;
  const chars = Array.from(label),
    indices: number[] = [];
  const key = chars
    .map((c, i) => {
      const f = fold(c);
      for (let n = 0; n < f.length; n++) indices.push(i);
      return f;
    })
    .join("");
  const hits = new Set<number>();
  for (const word of query.split(/\s+/).map(fold).filter(Boolean)) {
    const pos = key.indexOf(word);
    if (pos >= 0)
      indices.slice(pos, pos + word.length).forEach((i) => hits.add(i));
    else {
      let n = 0;
      const match: number[] = [];
      for (let i = 0; i < key.length && n < word.length; i++)
        if (key[i] === word[n]) {
          n++;
          match.push(indices[i]);
        }
      if (n === word.length) match.forEach((i) => hits.add(i));
    }
  }
  return chars.map((ch, i) => (hits.has(i) ? <mark key={i}>{ch}</mark> : ch));
}

function Handle({
  index,
  total,
  move,
}: {
  index: number;
  total: number;
  move: (i: number, j: number) => void;
}) {
  const drag = useRef<number>(null);
  const [offset, preview] = useState(0);
  return (
    <button
      className="icon handle"
      aria-label={`Move item ${index + 1}, drag or use arrow keys`}
      onKeyDown={(e) => {
        if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          e.preventDefault();
          const next = index + (e.key === "ArrowUp" ? -1 : 1);
          if (next < 0 || next >= total) return;
          const row = e.currentTarget.closest(".row")!;
          (
            (next > index
              ? row.nextElementSibling
              : row.previousElementSibling
            )?.querySelector(".handle") as HTMLElement
          )?.focus();
          move(index, next);
        }
      }}
      onPointerDown={(e) => {
        drag.current = e.clientY;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (drag.current !== null)
          preview(
            Math.min(
              (total - index - 1) * height,
              Math.max(-index * height, e.clientY - drag.current),
            ),
          );
      }}
      onPointerUp={() => {
        if (drag.current !== null)
          move(index, index + Math.round(offset / height));
        drag.current = null;
        preview(0);
      }}
      onPointerCancel={() => {
        drag.current = null;
        preview(0);
      }}
    >
      <GripVertical />
      {offset !== 0 && (
        <span
          className="dragging"
          style={{ transform: `translateY(${offset}px)` }}
        >
          Move to {index + Math.round(offset / height) + 1}
        </span>
      )}
    </button>
  );
}

type SongProps = {
  id: string;
  track?: Track;
  query: string;
  active: boolean;
  play: () => void;
  more: () => void;
  index: number;
  total: number;
  move?: (i: number, j: number) => void;
};
export function Song({
  id,
  track,
  query,
  active,
  play,
  more,
  index,
  total,
  move,
}: SongProps) {
  return (
    <>
      {move && <Handle index={index} total={total} move={move} />}
      <button
        className="details"
        disabled={!track}
        onClick={play}
        aria-current={active ? "true" : undefined}
      >
        {track ? (
          <Cover track={track} />
        ) : (
          <span className="cover">
            <Music2 />
          </span>
        )}
        <span className="labels">
          <strong>
            <Highlight
              label={track?.title ?? id.split("/").pop()!}
              query={query}
            />
          </strong>
          <span>
            {track ? (
              <>
                <Highlight label={track.artist} query={query} /> ·{" "}
                <Highlight label={track.album} query={query} />
              </>
            ) : (
              "Unavailable"
            )}
          </span>
        </span>
        {active && <AudioLines className="active-icon" />}
      </button>
      {track && (
        <span className="length">
          {track.duration ? clock(track.duration) : "–:––"}
        </span>
      )}
      <Like id={id} />
      <button
        className="icon"
        aria-label={`Options for ${track?.title ?? id}`}
        onClick={more}
      >
        <Ellipsis />
      </button>
    </>
  );
}
export function GroupRow({
  group,
  open,
  folder,
  more,
}: {
  group: Group;
  open: () => void;
  folder: boolean;
  more: () => void;
}) {
  const track = usePlayer((s) => s.tracks.get(group.ids[0]));
  const Icon = folder
    ? Folder
    : group.list
      ? ListMusic
      : group.id === "Favourites"
        ? Heart
        : Disc3;
  return (
    <>
      <button className="details" onClick={open}>
        {track && !folder && group.id !== "Favourites" ? (
          <Cover track={track} />
        ) : (
          <span className="cover">
            <Icon />
          </span>
        )}
        <span className="labels">
          <strong>{group.name}</strong>
          <span>
            {group.note && `${group.note} · `}
            {group.ids.length.toLocaleString()}{" "}
            {group.ids.length === 1 ? "song" : "songs"}
          </span>
        </span>
        <ChevronRight />
      </button>
      <button
        className="icon"
        aria-label={`Options for ${group.name}`}
        onClick={more}
      >
        <Ellipsis />
      </button>
    </>
  );
}
