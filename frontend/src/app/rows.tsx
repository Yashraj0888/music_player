import { useRef, useState, type ReactNode, type CSSProperties } from "react";
import {
  AudioLines,
  ChevronRight,
  Ellipsis,
  Folder,
  GripVertical,
  Heart,
  ListMusic,
  ListPlus,
  Music2,
  Disc3,
  Trash2,
} from "lucide-react";
import { fold, type Track } from "../model";
import type { Group } from "../catalogue";
import { usePlayer } from "../store";
import { Cover } from "./shared";
import { Like } from "./deck";

const swipeMax = 108;
const swipeCommit = 64;

const cozy = 84;
const tight = 68;
export function Windowed({
  count,
  render,
  compact = false,
  before,
  empty,
}: {
  count: number;
  render: (index: number) => ReactNode;
  compact?: boolean;
  before?: ReactNode;
  empty?: ReactNode;
}) {
  const height = compact ? tight : cozy;
  const rows = useRef<HTMLDivElement>(null);
  const [first, scroll] = useState(0);
  const start = Math.max(0, Math.min(count - 45, first));
  return (
    <div
      className="window"
      tabIndex={0}
      aria-label="Library entries"
      role="region"
      style={{ "--row-height": `${height}px` } as CSSProperties}
      onScroll={(e) => {
        // The library hero scrolls with the list, but isn't a virtual row.
        const offset = rows.current?.offsetTop ?? 0;
        scroll(
          Math.max(
            0,
            Math.floor((e.currentTarget.scrollTop - offset) / height) - 7,
          ),
        );
      }}
    >
      {before}
      <div
        ref={rows}
        className="entries"
        style={
          count
            ? { height: count * height, paddingTop: start * height }
            : undefined
        }
      >
        {!count && empty}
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
  const [step, setStep] = useState(cozy);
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
        setStep(e.currentTarget.closest(".row")!.clientHeight);
        drag.current = e.clientY;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (drag.current !== null)
          preview(
            Math.min(
              (total - index - 1) * step,
              Math.max(-index * step, e.clientY - drag.current),
            ),
          );
      }}
      onPointerUp={() => {
        if (drag.current !== null)
          move(index, index + Math.round(offset / step));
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
          Move to {index + Math.round(offset / step) + 1}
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
  showAlbum?: boolean;
  onSwipeDelete?: () => void;
  onSwipePlaylist?: () => void;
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
  showAlbum = false,
  onSwipeDelete,
  onSwipePlaylist,
}: SongProps) {
  const liked = usePlayer((s) => s.liked.has(id));
  const swipe = useRef<{
    id: number;
    x: number;
    y: number;
    axis?: "x" | "y";
  } | null>(null);
  const shiftRef = useRef(0);
  const [shift, setShift] = useState(0);
  const [snapping, setSnapping] = useState(false);
  const skipped = useRef(false);
  const canSwipe = Boolean(track && (onSwipeDelete || onSwipePlaylist));
  const pull = (value: number) => {
    shiftRef.current = value;
    setShift(value);
  };

  const finishSwipe = (value: number) => {
    setSnapping(true);
    if (value <= -swipeCommit && onSwipeDelete) {
      pull(-swipeMax);
      window.setTimeout(() => {
        pull(0);
        onSwipeDelete();
      }, 140);
    } else if (value >= swipeCommit && onSwipePlaylist) {
      pull(swipeMax);
      window.setTimeout(() => {
        pull(0);
        onSwipePlaylist();
      }, 140);
    } else pull(0);
  };

  const front = (
    <>
      {move && <Handle index={index} total={total} move={move} />}
      <button
        className="details"
        disabled={!track}
        onClick={() => {
          if (skipped.current) {
            skipped.current = false;
            return;
          }
          play();
        }}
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
              showAlbum ? (
                <>
                  <Highlight label={track.artist} query={query} /> ·{" "}
                  <Highlight label={track.album} query={query} />
                </>
              ) : (
                <Highlight label={track.artist} query={query} />
              )
            ) : (
              "Unavailable"
            )}
          </span>
        </span>
        {active && <AudioLines className="active-icon" />}
      </button>
      {(query || liked) && <Like id={id} />}
      <button
        className="icon more"
        aria-label={`Options for ${track?.title ?? id}`}
        onClick={more}
      >
        <Ellipsis />
      </button>
    </>
  );

  if (!canSwipe) return front;

  return (
    <div className={`swipe${shift ? " revealing" : ""}`}>
      <div className="swipe-behind" aria-hidden="true">
        <span className="swipe-playlist">
          <ListPlus /> Playlist
        </span>
        <span className="swipe-delete">
          Delete <Trash2 />
        </span>
      </div>
      <div
        className={`swipe-front${snapping ? " snap" : ""}`}
        style={{ transform: `translate3d(${shift}px,0,0)` }}
        onTransitionEnd={() => setSnapping(false)}
        onPointerDown={(e) => {
          if (e.button !== 0 || !e.isPrimary) return;
          if ((e.target as Element).closest(".handle,.more,button.icon"))
            return;
          setSnapping(false);
          swipe.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
          skipped.current = false;
        }}
        onPointerMove={(e) => {
          const start = swipe.current;
          if (!start || start.id !== e.pointerId) return;
          const dx = e.clientX - start.x;
          const dy = e.clientY - start.y;
          if (!start.axis) {
            if (Math.hypot(dx, dy) < 8) return;
            start.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
            if (start.axis === "x")
              e.currentTarget.setPointerCapture(e.pointerId);
          }
          if (start.axis !== "x") return;
          e.preventDefault();
          skipped.current = true;
          const min = onSwipeDelete ? -swipeMax : 0;
          const max = onSwipePlaylist ? swipeMax : 0;
          pull(Math.min(max, Math.max(min, dx)));
        }}
        onPointerUp={(e) => {
          const start = swipe.current;
          if (!start || start.id !== e.pointerId) return;
          swipe.current = null;
          if (start.axis === "x") finishSwipe(shiftRef.current);
          else pull(0);
        }}
        onPointerCancel={() => {
          swipe.current = null;
          pull(0);
        }}
      >
        {front}
      </div>
    </div>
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
