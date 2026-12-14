export type Tags = {
  title: string;
  artist: string;
  album: string;
  albumArtist: string;
  genre: string;
  track: number;
  year: number;
  duration: number;
  color: string;
};

export type ScanResult = { tags: Tags; art?: Blob };
export type ScanReply =
  ScanResult | { error: string; domName?: string; fallback?: Tags };

const audioTypes = new Map<string, string[]>([
  ["mp3", ["audio/mpeg"]],
  ["m4a", ["audio/mp4", "audio/x-m4a"]],
  ["m4b", ["audio/mp4"]],
  ["mp4", ["audio/mp4"]],
  ["mpga", ["audio/mpeg"]],
  ["aac", ["audio/aac", "audio/aacp"]],
  ["flac", ["audio/flac", "audio/x-flac"]],
  ["wav", ["audio/wav", "audio/x-wav"]],
  ["wave", ["audio/wav", "audio/x-wav"]],
  ["ogg", ["audio/ogg", "audio/ogg; codecs=vorbis", "audio/ogg; codecs=opus"]],
  ["oga", ["audio/ogg", "audio/ogg; codecs=vorbis", "audio/ogg; codecs=opus"]],
  ["opus", ["audio/ogg; codecs=opus"]],
  ["weba", ["audio/webm"]],
  ["webm", ["audio/webm"]],
  ["aif", ["audio/aiff", "audio/x-aiff"]],
  ["aiff", ["audio/aiff", "audio/x-aiff"]],
  ["wma", ["audio/x-ms-wma"]],
]);

function typesFor(name: string) {
  return audioTypes.get(/\.([^.]+)$/.exec(name)?.[1].toLowerCase() ?? "");
}

export function isAudio(name: string): boolean {
  return typesFor(name) !== undefined;
}

export function createScanner() {
  const probe = typeof Audio === "undefined" ? null : new Audio();
  // Some environments stub canPlayType and return "" for every format.
  const canProbe = probe?.canPlayType?.("audio/mpeg");
  let worker: Worker | undefined;
  let closed = false;
  let cancel: (() => void) | undefined;
  let queue = Promise.resolve();

  function terminate() {
    worker?.terminate();
    worker = undefined;
  }

  // Some decodable files have no parser duration (e.g. raw AAC or VBR).
  // Only probe those; this scanner never holds more than one temporary URL.
  function duration(file: File): Promise<number> {
    if (!probe || closed) return Promise.resolve(0);
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const timer = setTimeout(() => finish(0), 5000);
      function finish(value: number) {
        clearTimeout(timer);
        cancel = undefined;
        if (probe) {
          probe.onerror = probe.onloadedmetadata = null;
          probe.removeAttribute("src");
          probe.load();
        }
        URL.revokeObjectURL(url);
        resolve(Number.isFinite(value) ? value : 0);
      }
      cancel = () => finish(0);
      probe.preload = "metadata";
      probe.onerror = () => finish(0);
      probe.onloadedmetadata = () => finish(probe.duration);
      probe.src = url;
    });
  }

  async function scan(file: File): Promise<ScanResult> {
    if (closed) throw new Error("Scanner closed");
    const types = typesFor(file.name);
    if (
      !types ||
      (canProbe && !types.some((type) => probe?.canPlayType(type)))
    ) {
      throw new Error("Unsupported audio format");
    }
    if (!file.size) throw new Error("Empty audio file");

    worker ??= new Worker(new URL("./metadata.worker.ts", import.meta.url), {
      type: "module",
    });
    const current = worker;
    let timer: ReturnType<typeof setTimeout>;
    const result = await new Promise<ScanReply>((resolve, reject) => {
      function fail(error: Error) {
        terminate();
        reject(error);
      }
      timer = setTimeout(() => fail(new Error("Audio scan timed out")), 20_000);
      cancel = () => fail(new Error("Scanner closed"));
      current.onerror = () => fail(new Error("Audio worker failed"));
      current.onmessageerror = () =>
        fail(new Error("Invalid audio worker response"));
      current.onmessage = ({ data }: MessageEvent<ScanReply>) => {
        if ("error" in data && data.domName) {
          reject(new DOMException(data.error, data.domName));
        } else resolve(data);
      };
      // File is structured-cloned by reference; no full-file buffer is needed.
      try {
        current.postMessage(file);
      } catch (error) {
        fail(
          error instanceof Error
            ? error
            : new Error("Could not send audio file to worker"),
        );
      }
    }).finally(() => {
      clearTimeout(timer);
      cancel = undefined;
      current.onmessage = current.onerror = current.onmessageerror = null;
    });
    if ("error" in result) {
      const seconds = await duration(file);
      if (!seconds || !result.fallback) throw new Error(result.error);
      return { tags: { ...result.fallback, duration: seconds } };
    }
    if (!result.tags.duration) result.tags.duration = await duration(file);
    return result;
  }

  return {
    read(file: File): Promise<ScanResult> {
      const result = queue.then(() => scan(file));
      queue = result.then(
        () => undefined,
        () => undefined,
      );
      return result;
    },
    close() {
      closed = true;
      cancel?.();
      terminate();
    },
  };
}
