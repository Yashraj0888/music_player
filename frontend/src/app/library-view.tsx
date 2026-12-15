import {
  AudioLines,
  Check,
  ChevronDown,
  Disc3,
  Folder,
  Layers,
  Music2,
  Search,
  Shuffle,
  UsersRound,
} from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { categories, type Category } from "../catalogue";
import { playList } from "../audio";
import { usePlayer } from "../store";
import { AmbientRoom, Cover } from "./shared";

export type Filter = "All" | Category;
const primary = ["All", "Songs", "Artists", "Albums"] as const;
const choices = ["All", ...categories] as const;
const icons = {
  All: Layers,
  Songs: Music2,
  Artists: UsersRound,
  Albums: Disc3,
  Genres: AudioLines,
  Folders: Folder,
  Mixes: Shuffle,
};

export function LibraryHero({ children }: { children: ReactNode }) {
  return (
    <div className="library-hero">
      <AmbientRoom />
      {children}
      <div className="hero-copy">
        <p>
          Your
          <br />
          Music Library
        </p>
        <span>
          Good vibes. Great tunes. <b>♡</b>
        </span>
      </div>
      <Music2 className="note" aria-hidden="true" />
    </div>
  );
}

export function SearchBar({
  value,
  change,
  focus = false,
}: {
  value: string;
  change: (value: string) => void;
  focus?: boolean;
}) {
  return (
    <label className="search-bar">
      <Search aria-hidden="true" />
      <input
        type="search"
        aria-label="Search music"
        aria-keyshortcuts="Meta+K Control+K"
        autoFocus={focus}
        placeholder="Search songs..."
        value={value}
        onChange={(e) => change(e.target.value)}
      />
      {!value && <kbd aria-hidden="true"></kbd>}
    </label>
  );
}

export function LibraryFilters({
  value,
  change,
}: {
  value: Filter;
  change: (value: Filter) => void;
}) {
  return (
    <div className="filters" role="group" aria-label="Library filters">
      {primary.map((name) => (
        <button
          key={name}
          aria-pressed={name === value}
          onClick={() => change(name)}
        >
          {name}
        </button>
      ))}
    </div>
  );
}

export function BrowseBy({
  value,
  change,
}: {
  value: Filter;
  change: (value: Filter) => void;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const label = primary.some((name) => name === value) ? "Library" : value;

  useEffect(() => {
    const panel = menu.current!;
    const scroller = panel.closest(".window");
    const dismiss = () => {
      if (panel.matches(":popover-open")) panel.hidePopover();
    };
    scroller?.addEventListener("scroll", dismiss);
    window.addEventListener("resize", dismiss);
    return () => {
      scroller?.removeEventListener("scroll", dismiss);
      window.removeEventListener("resize", dismiss);
    };
  }, []);

  return (
    <div className="browse">
      <h1>
        <button
          ref={trigger}
          popoverTarget={id}
          aria-haspopup="menu"
          aria-label={`${label}: browse by, ${value} selected`}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              menu.current?.showPopover();
            }
          }}
        >
          {label} <ChevronDown aria-hidden="true" />
        </button>
      </h1>
      <div
        ref={menu}
        id={id}
        className="browse-menu"
        popover="auto"
        role="menu"
        aria-label="Browse library by"
        onBeforeToggle={(e) => {
          if (e.newState !== "open") return;
          const panel = e.currentTarget;
          const rect = trigger.current!.getBoundingClientRect();
          const bounds = panel.closest(".window")!.getBoundingClientRect();
          const above = rect.top - bounds.top;
          const below = bounds.bottom - rect.bottom;
          const up = above > below && below < 340;
          panel.style.left = `${rect.left}px`;
          panel.style.top = up ? "auto" : `${rect.bottom + 4}px`;
          panel.style.bottom = up ? `${innerHeight - rect.top + 4}px` : "auto";
          panel.style.maxHeight = `${Math.max(108, (up ? above : below) - 12)}px`;
        }}
        onToggle={(e) => {
          if (e.newState === "open")
            e.currentTarget
              .querySelector<HTMLButtonElement>('[aria-checked="true"]')
              ?.focus();
        }}
        onKeyDown={(e) => {
          if (e.key === "Tab" || e.key === "Escape") {
            e.currentTarget.hidePopover();
            trigger.current?.focus({ preventScroll: true });
            return;
          }
          const items = Array.from(e.currentTarget.querySelectorAll("button"));
          const i = items.indexOf(document.activeElement as HTMLButtonElement);
          const target = {
            ArrowDown: (i + 1) % items.length,
            ArrowUp: (i + items.length - 1) % items.length,
            Home: 0,
            End: items.length - 1,
          }[e.key];
          if (target !== undefined) {
            e.preventDefault();
            items[target].focus();
          }
        }}
      >
        {choices.map((name) => {
          const Icon = icons[name];
          return (
            <button
              key={name}
              role="menuitemradio"
              aria-checked={value === name}
              tabIndex={-1}
              onClick={() => {
                menu.current?.hidePopover();
                trigger.current?.focus({ preventScroll: true });
                change(name);
              }}
            >
              <Icon aria-hidden="true" /> {name}
              {value === name && <Check aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function RecentlyPlayed({
  ids,
  open,
}: {
  ids: string[];
  open: () => void;
}) {
  const tracks = usePlayer((s) => s.tracks);
  if (!ids.length) return null;
  return (
    <section className="recent" aria-label="Recently Played">
      <header>
        <h2>Recently Played</h2>
        <button onClick={open}>See all</button>
      </header>
      <div className="recent-sleeves">
        {ids.slice(0, 6).map((id, index) => {
          const track = tracks.get(id)!;
          return (
            <button
              key={id}
              onClick={() => playList(ids, index)}
              title={`Play ${track.title} by ${track.artist}`}
            >
              <Cover track={track} />
              <span className="labels">
                <strong>{track.title}</strong>
                <span>{track.artist}</span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
