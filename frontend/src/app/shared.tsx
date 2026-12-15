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
  Moon,
  Settings2,
  Sun,
  X,
  AudioLines,
  ChevronRight,
} from "lucide-react";
import type { Track } from "../model";
import { db } from "../storage";
import { usePlayer, set } from "../store";
import { cancelScan, choose } from "../library";
import { hash } from "../vinyl";
import type { Theme } from "../theme";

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
      Let&apos;s Play
    </div>
  );
}
type HeaderProps = {
  theme: Theme;
  flipTheme: () => void;
  settings: () => void;
  help?: boolean;
  children?: ReactNode;
};

export function AppHeader({
  settings,
  theme,
  flipTheme,
  help,
  children,
}: HeaderProps) {
  const label =
    theme === "light" ? "Switch to dark mode" : "Switch to light mode";
  return (
    <header className="app-bar">
      <Brand />
      {children}
      <div className="header-actions">
        <button
          className="icon"
          aria-label={label}
          title={label}
          onClick={flipTheme}
        >
          {theme === "light" ? <Moon /> : <Sun />}
        </button>
        <button
          className="icon"
          onClick={settings}
          aria-label={help ? "How it works" : "Settings"}
        >
          {help ? <CircleHelp /> : <Settings2 />}
        </button>
      </div>
    </header>
  );
}

export function AmbientRoom() {
  return (
    <div className="room" aria-hidden="true">
      <div className="midnight" />
      <div className="lamplight" />
    </div>
  );
}

export function Welcome({
  help,
  theme,
  flipTheme,
}: {
  help: () => void;
  theme: Theme;
  flipTheme: () => void;
}) {
  const ready = usePlayer((s) => s.ready);
  const warning = usePlayer((s) => s.warning);
  return (
    <main className="welcome">
      <AppHeader theme={theme} flipTheme={flipTheme} settings={help} help />
      <div className="intro">
        <div className="press" aria-hidden="true">
          <div className="vinyl">
            <span className="vinyl-disc" />
          </div>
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

// Three-colour pocket prints for untagged files only. The same track always
// gets the same landscape in the library, history, playlists and mini player.
const inks = [
  ["#f3c588", "#d6754a", "#71382c"],
  ["#f3d1ae", "#a98467", "#424635"],
  ["#374557", "#88676a", "#231f2a"],
  ["#a7c5bd", "#4e7778", "#223c46"],
  ["#eaa895", "#b7554b", "#542738"],
  ["#e4c8a7", "#9d9b70", "#354436"],
];
function Sleeve({ seed }: { seed: number }) {
  const [sky, middle, foreground] = inks[seed % inks.length];
  const coast = seed % 7 < 3;
  return (
    <svg viewBox="0 0 100 100" className="sleeve">
      <rect width="100" height="100" fill={sky} />
      <circle
        cx={25 + (seed % 51)}
        cy={24 + (seed % 23)}
        r={12 + (seed % 11)}
        fill="#ffebbc"
      />
      <g transform={seed % 5 < 2 ? "translate(100 0) scale(-1 1)" : undefined}>
        <path
          fill={middle}
          d={
            coast
              ? "M0 49H100V100H0Z"
              : "M0 52L18 33 30 44 45 40 70 63 100 47V100H0Z"
          }
        />
        {coast && (
          <path d="M23 52h30m-22 4h20m-12 4h23m-6 5h17m-12 5h7" stroke={sky} />
        )}
        <path
          fill={foreground}
          d={
            coast
              ? "M0 32Q26 46 32 67L66 87 100 92V100H0Z"
              : "M0 92Q33 68 55 66T100 32V100H0Z"
          }
        />
        <path
          d="M13 22q4-1 6 3 2-5 7-5m2-8q3 0 4 3 1-4 5-4"
          fill="none"
          stroke={foreground}
        />
      </g>
    </svg>
  );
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
  const style: CSSProperties | undefined =
    blob && blob.id === id
      ? { backgroundImage: `url("${blob.url}")` }
      : undefined;
  return (
    <span className="cover" aria-hidden="true" style={style}>
      {!style && <Sleeve seed={hash(track.artist + track.title)} />}
    </span>
  );
}
