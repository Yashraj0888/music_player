import {
  useEffect,
  useRef,
  useMemo,
  useState,
  type CSSProperties,
} from "react";
import {
  ChevronDown,
  ChevronUp,
  Ellipsis,
  Heart,
  ListMusic,
  LoaderCircle,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Cover, Dialog } from "./shared";
import { armAngle, hash, hue, recordLabel } from "../vinyl";
import { usePlayer, heart, saveQueue, get } from "../store";
import { toggle, skip, seek, volume } from "../audio";
import { clock, shuffle, type Track } from "../model";

export function Like({ id }: { id: string }) {
  const liked = usePlayer((s) => s.liked.has(id));
  return (
    <button
      className="icon"
      aria-label="Favourite"
      aria-pressed={liked}
      onClick={() => heart(id)}
    >
      <Heart fill={liked ? "currentColor" : "none"} />
    </button>
  );
}
function Transport({ full = false }: { full?: boolean }) {
  const playing = usePlayer((s) => s.playing);
  const loading = usePlayer((s) => s.loading);
  const queue = usePlayer((s) => s.queue);
  const Icon = loading ? LoaderCircle : playing ? Pause : Play;
  return (
    <div className="transport">
      {full && (
        <button
          className="icon"
          aria-label="Shuffle"
          aria-pressed={queue.shuffle}
          onClick={() => saveQueue(shuffle(queue, !queue.shuffle))}
        >
          <Shuffle />
        </button>
      )}
      <button
        className="icon previous"
        aria-label="Previous song"
        onClick={() => skip(-1)}
      >
        <SkipBack fill="currentColor" />
      </button>
      <button
        className="icon play"
        aria-label={playing || loading ? "Pause" : "Play"}
        onClick={toggle}
      >
        <Icon
          className={loading ? "spin" : ""}
          fill={loading ? "none" : "currentColor"}
        />
      </button>
      <button className="icon" aria-label="Next song" onClick={() => skip(1)}>
        <SkipForward fill="currentColor" />
      </button>
      {full && (
        <button
          className="icon"
          aria-label={`Repeat: ${queue.repeat}`}
          aria-pressed={queue.repeat !== "off"}
          onClick={() =>
            saveQueue({
              ...queue,
              repeat:
                queue.repeat === "off"
                  ? "all"
                  : queue.repeat === "all"
                    ? "one"
                    : "off",
            })
          }
        >
          {queue.repeat === "one" ? <Repeat1 /> : <Repeat />}
        </button>
      )}
    </div>
  );
}
function Volume() {
  const value = usePlayer((s) => s.volume);
  const last = useRef(1);
  return (
    <div className="volume">
      <button
        className="icon"
        aria-label={value ? "Mute" : "Unmute"}
        onClick={() => {
          if (value) last.current = value;
          volume(value ? 0 : last.current);
        }}
      >
        {value ? <Volume2 /> : <VolumeX />}
      </button>
      <input
        aria-label="Volume"
        type="range"
        min="0"
        max="1"
        step=".01"
        value={value}
        onChange={(e) => volume(+e.target.value)}
      />
    </div>
  );
}
function Progress({ track, full = false }: { track: Track; full?: boolean }) {
  const duration = usePlayer((s) => s.duration) || track.duration;
  const time = usePlayer((s) => s.time);
  const [preview, display] = useState<number>();
  const drag = useRef<{ x: number; time: number }>(null);
  const fraction = duration ? Math.min(1, (preview ?? time) / duration) : 0;
  const bars = useMemo(() => {
    if (!full) return;
    const seed = hash(track.id);
    return Array.from({ length: 240 }, (_, i) => (
      <i
        key={i}
        style={{
          height: `${12 + Math.abs(Math.sin(i * 23 + seed) * Math.cos(i * 0.125 + seed)) * 81}%`,
        }}
      />
    ));
  }, [track, full]);
  if (!full)
    return (
      <div className="line">
        <div style={{ transform: `scaleX(${fraction})` }} />
      </div>
    );
  function draggedTime(x: number, width: number) {
    const start = drag.current;
    if (!start || !width) return time;
    const delta = ((start.x - x) * duration) / (2 * width);
    return Math.max(0, Math.min(duration, start.time + delta));
  }
  return (
    <div className="scrubber">
      <div
        className="wave"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, time };
          display(time);
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          display(draggedTime(e.clientX, e.currentTarget.clientWidth));
        }}
        onPointerUp={(e) => {
          if (!drag.current) return;
          if (Math.abs(e.clientX - drag.current.x) < 4) {
            const rect = e.currentTarget.getBoundingClientRect();
            seek(((e.clientX - rect.left) * duration) / rect.width);
          } else {
            // A fast swipe can end before React paints the last preview.
            seek(draggedTime(e.clientX, e.currentTarget.clientWidth));
          }
          drag.current = null;
          display(undefined);
        }}
        onPointerCancel={() => {
          drag.current = null;
          display(undefined);
        }}
      >
        <div
          className="bars"
          style={{ transform: `translate3d(${25 - 100 * fraction}%,0,0)` }}
        >
          {bars}
        </div>
        <div className="played" aria-hidden="true">
          <div
            className="bars"
            style={{ transform: `translate3d(${25 - 100 * fraction}%,0,0)` }}
          >
            {bars}
          </div>
        </div>
        <input
          aria-label="Seek"
          aria-valuetext={`${clock(preview ?? time)} of ${clock(duration)}`}
          type="range"
          min={0}
          max={duration || 1}
          value={preview ?? time}
          onChange={(e) => seek(+e.target.value)}
        />
      </div>
      <div className="times">
        <span>{clock(preview ?? time)}</span>
        <span>{clock(duration)}</span>
      </div>
    </div>
  );
}

type Props = {
  track: Track;
  openQueue: () => void;
  expand: (value: boolean) => void;
};
export function Mini({ track, expand, openQueue }: Props) {
  return (
    <section className="mini" aria-label="Mini player">
      <Progress track={track} />
      <button
        className="details"
        aria-haspopup="dialog"
        title="Open Now Playing"
        onClick={() => expand(true)}
      >
        <ChevronUp className="expand" />
        <Cover track={track} />
        <span className="labels">
          <strong>{track.title}</strong>
          <span>{track.artist}</span>
        </span>
      </button>
      <Transport />
      <div className="extra">
        <Like id={track.id} />
        <Volume />
        <button className="icon" onClick={openQueue} aria-label="Show queue">
          <ListMusic />
        </button>
      </div>
    </section>
  );
}
export function Turntable({ track }: { track: Track }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const playing = usePlayer((s) => s.playing && !s.loading);
  const fraction = usePlayer(
    (s) => s.time / (s.duration || track.duration || 1),
  );
  useEffect(() => {
    const target = canvas.current;
    void recordLabel(track)
      .then((image) => {
        target?.getContext("2d")?.drawImage(image, 0, 0);
      })
      .catch(() => {});
  }, [track]);
  return (
    <span className="turntable" aria-hidden="true" data-spinning={playing}>
      <span className="platter">
        <span className="pressing">
          <canvas
            ref={canvas}
            width={320}
            height={320}
            className="record-label"
          />
        </span>
        <span className="spindle" />
      </span>
      <span
        className="tonearm"
        style={{ transform: `rotate(${playing ? armAngle(fraction) : -7}deg)` }}
      />
    </span>
  );
}

export function Now({
  track,
  expand,
  openQueue,
  more,
}: Props & { more: () => void }) {
  const drag = useRef<{ x: number; y: number; art: boolean }>(null);
  const swiped = useRef(false);
  const lastTap = useRef(0);
  const tapTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [burst, setBurst] = useState(0);
  const active = usePlayer((s) => s.playing || s.loading);
  const message = usePlayer((s) => s.message);
  const close = () => expand(false);
  const queue = usePlayer((s) => s.queue);
  const favour = () => {
    if (!get().liked.has(track.id)) heart(track.id);
    setBurst((n) => n + 1);
  };
  return (
    <Dialog label="Now playing" kind="now" close={close}>
      <div
        className="deck"
        style={{ "--art": hue(track) } as CSSProperties}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return;
          const target = e.target as Element;
          const art = target.closest(".art");
          if (!art && target.closest("button,input,.scrubber")) return;
          (art ?? e.currentTarget).setPointerCapture(e.pointerId);
          swiped.current = false;
          drag.current = {
            x: e.clientX,
            y: e.clientY,
            art: !!art,
          };
        }}
        onPointerMove={(e) => {
          const start = drag.current;
          if (!start || !e.isPrimary) return;
          const dx = e.clientX - start.x,
            dy = e.clientY - start.y;
          if (Math.hypot(dx, dy) > 10) swiped.current = true;
          e.currentTarget.style.setProperty(
            "--slide",
            `${start.art && Math.abs(dx) > Math.abs(dy) ? dx * 0.5 : 0}px`,
          );
          e.currentTarget.style.setProperty(
            "--pull",
            `${Math.abs(dx) < dy ? dy * 0.7 : 0}px`,
          );
        }}
        onPointerUp={(e) => {
          const start = drag.current;
          if (!start || !e.isPrimary) return;
          drag.current = null;
          e.currentTarget.style.removeProperty("--slide");
          e.currentTarget.style.removeProperty("--pull");
          const dx = e.clientX - start.x,
            dy = e.clientY - start.y;
          if (Math.hypot(dx, dy) > 10) swiped.current = true;
          if (dy > 65 && dy > Math.abs(dx)) close();
          else if (
            start.art &&
            Math.abs(dx) > 55 &&
            Math.abs(dx) > Math.abs(dy)
          ) {
            if (dx > 0 && get().time > 3) seek(0);
            skip(dx < 0 ? 1 : -1);
          }
        }}
        onPointerCancel={(e) => {
          drag.current = null;
          e.currentTarget.style.removeProperty("--slide");
          e.currentTarget.style.removeProperty("--pull");
        }}
      >
        <header>
          <button className="icon" aria-label="Minimise" onClick={close}>
            <ChevronDown />
          </button>
          <span className="eyebrow">Now playing</span>
          <button className="icon" aria-label="Song options" onClick={more}>
            <Ellipsis />
          </button>
        </header>
        <button
          className="art"
          key={track.id}
          aria-label={active ? "Pause record" : "Play record"}
          onClick={(e) => {
            if (e.detail === 0 || swiped.current) return;
            const now = performance.now();
            if (now - lastTap.current < 320) {
              clearTimeout(tapTimer.current);
              lastTap.current = 0;
              favour();
              return;
            }
            lastTap.current = now;
            clearTimeout(tapTimer.current);
            tapTimer.current = setTimeout(() => {
              if (lastTap.current === now) toggle();
            }, 280);
          }}
        >
          <Turntable track={track} />
          {burst > 0 && (
            <span
              key={burst}
              className="like-burst"
              aria-hidden="true"
              onAnimationEnd={() => setBurst(0)}
            >
              <Heart fill="currentColor" />
            </span>
          )}
        </button>
        <div className="controls">
          <div className="track-heading">
            <div>
              <h2 title={track.title}>{track.title}</h2>
              <p>
                {track.artist}
                {track.album !== "Unknown album" && ` · ${track.album}`}
              </p>
            </div>
            <Like id={track.id} />
          </div>
          <Progress key={track.id} track={track} full />
          <Transport full />
          <footer>
            <Volume />
            <button className="secondary" onClick={openQueue}>
              <ListMusic /> Queue · {queue.index + 1} / {queue.ids.length}
            </button>
          </footer>
        </div>
        <div role="status" className="toast">
          {message.endsWith("indexed") ? "" : message}
        </div>
      </div>
    </Dialog>
  );
}
