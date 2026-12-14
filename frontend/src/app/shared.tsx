import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type CSSProperties,
} from "react";
import {
  CircleHelp,
  FolderOpen,
  LockKeyhole,
  X,
  AudioLines,
  ChevronRight,
} from "lucide-react";
import type { Track } from "../model";
import { db } from "../storage";
import { usePlayer, set } from "../store";
import { cancelScan, choose } from "../library";

export function Brand() {
  return (
    <div className="brand">
      <svg viewBox="0 0 44 34" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <ellipse
            key={i}
            rx="5"
            ry="18"
            transform={`translate(${12 + i * 10} 17) rotate(34)`}
          />
        ))}
      </svg>
      Nightpress
    </div>
  );
}
export function Welcome({ help }: { help: () => void }) {
  const ready = usePlayer((s) => s.ready);
  const warning = usePlayer((s) => s.warning);
  return (
    <main className="welcome">
      <header>
        <Brand />
        <button className="help" onClick={help} aria-label="How it works">
          <CircleHelp size={19} />
          <span>How it works</span>
        </button>
      </header>
      <div className="intro">
        <div className="press" aria-hidden="true">
          <div className="vinyl" />
          <div className="sleeve" />
        </div>
        <div className="copy">
          <div className="eyebrow">
            <AudioLines size={21} /> Local music player
          </div>
          <h1>
            Your music,
            <br />
            right here<span>.</span>
          </h1>
          <p>Choose the folder where your music lives.</p>
          <button
            className="action pick"
            disabled={!ready}
            onClick={() => choose("new")}
          >
            <FolderOpen />
            {ready ? "Choose folder" : "Opening library…"}
          </button>
          <small>
            <LockKeyhole size={15} />
            On this device only. Nothing is uploaded.
          </small>
          {warning && (
            <div className="issue" role="alert">
              {warning}
              <button onClick={help}>
                More options <ChevronRight size={18} />
              </button>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}

export function Dialog({
  children,
  close,
  label,
  kind = "",
}: {
  children: ReactNode;
  close: () => void;
  label: string;
  kind?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = ref.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={kind}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      aria-label={label}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="dialog-content">
        {!kind && (
          <header>
            <h2>{label}</h2>
            <button className="icon" aria-label="Close" onClick={close}>
              <X />
            </button>
          </header>
        )}
        {children}
      </div>
    </dialog>
  );
}
export function Scan() {
  const scan = usePlayer((s) => s.scan);
  if (!scan) return null;
  return (
    <Dialog label="Scanning music" close={cancelScan} kind="scan">
      <div className="spinner" />
      <div className="eyebrow">Indexing your library</div>
      <h2>
        {scan.total
          ? `${scan.count.toLocaleString()} / ${scan.total.toLocaleString()}`
          : "Finding songs…"}
      </h2>
      <progress
        max={scan.total || 1}
        value={scan.total ? scan.count : undefined}
        aria-label="Scan progress"
      />
      <p className="truncate">{scan.file}</p>
      <button className="secondary" onClick={cancelScan}>
        Cancel scan
      </button>
    </Dialog>
  );
}
export function Notice() {
  const warning = usePlayer((s) => s.warning);
  return warning ? (
    <div className="notice" role="alert">
      {warning}
      <button
        className="icon"
        aria-label="Dismiss"
        onClick={() => set({ warning: "" })}
      >
        <X />
      </button>
    </div>
  ) : null;
}

export function hash(key: string) {
  let value = 1;
  for (const c of key) value = (value * 31 + c.charCodeAt(0)) >>> 0;
  return value;
}
const palette = [
  "#e17f52",
  "#dcbd75",
  "#708bbe",
  "#90b39c",
  "#b18cbd",
  "#ce6471",
  "#76b4b9",
  "#ee855d",
];
export const hue = (t: Track) =>
  t.color || palette[hash(t.artist + t.title) % palette.length];
function print(seed: number) {
  const at = `${10 + (seed % 80)}% ${10 + (Math.floor(seed / 93) % 80)}%`;
  const rotation = seed % 360;
  const patterns = [
    `repeating-radial-gradient(circle at ${at},transparent 0 4%,#181817 4.2% 6%,transparent 6.1% 8%)`,
    `radial-gradient(circle at ${at},#ffe4b3 0 16%,transparent 16.25%),repeating-linear-gradient(${rotation}deg,transparent 0 7%,#181817 7.2% 9%)`,
    `repeating-conic-gradient(from ${rotation}deg at ${at},#181817 0deg 6deg,transparent 6.2deg 15deg)`,
    `radial-gradient(circle at ${at},transparent 0 23%,#181817 23.3% 40%,transparent 40.4%),linear-gradient(${rotation + 90}deg,transparent 0 45%,#ffe6b0 45.3% 53%,transparent 53.3%)`,
  ];
  return `url("/grain.png"),${patterns[Math.floor(seed / 37) % 4]},linear-gradient(${rotation}deg,#141313 0 23%,transparent 23% 70%,#ffebbf 70%)`;
}
export function Cover({ track }: { track: Track }) {
  const [blob, show] = useState<{ id: string; url: string }>();
  const id = track.art;
  useEffect(() => {
    if (!id) return;
    let disposed = false,
      url = "";
    db()
      .then((d) => d.get("covers", id))
      .then((image) => {
        if (image && !disposed) {
          url = URL.createObjectURL(image);
          show({ id, url });
        }
      })
      .catch(() => {});
    return () => {
      disposed = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id]);
  const seed = hash(track.artist + track.title);
  const style: CSSProperties =
    blob && blob.id === id
      ? { backgroundImage: `url("${blob.url}")` }
      : {
          backgroundColor: hue(track),
          backgroundImage: print(seed),
          backgroundBlendMode: "soft-light,normal,normal,normal",
          backgroundSize: "165px 165px,cover,cover,cover",
        };
  return <span className="cover" aria-hidden="true" style={style} />;
}
