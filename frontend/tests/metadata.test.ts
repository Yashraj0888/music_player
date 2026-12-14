import { Buffer } from "node:buffer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createScanner, isAudio, type ScanReply } from "../src/scan";
import { thumbnail } from "../src/scan/artwork";
import { normalizeTags, readMetadata } from "../src/scan/metadata";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// Four MPEG-1 Layer III frames at 128 kbps / 44.1 kHz, optionally prefixed by ID3v2.3.
function mp3(name: string, fields: Record<string, string | Buffer> = {}) {
  const audio = Buffer.alloc(417);
  audio.writeUInt32BE(0xfffb9000);
  const frames = Object.entries(fields).map(([id, value]) => {
    const data = typeof value === "string" ? Buffer.from("\0" + value) : value;
    const header = Buffer.alloc(10);
    header.write(id);
    header.writeUInt32BE(data.length, 4);
    return Buffer.concat([header, data]);
  });
  const body = Buffer.concat(frames);
  const header = Buffer.from([
    73,
    68,
    51,
    3,
    0,
    0,
    0,
    0,
    body.length >> 7,
    body.length & 127,
  ]);
  const tags = body.length ? [header, body] : [];
  return new File([...tags, audio, audio, audio, audio], name, {
    type: "audio/mpeg",
  });
}

describe("metadata", () => {
  it("reads real ID3 fields, duration and cover without buffering the file", async () => {
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      "base64",
    );
    const file = mp3("01 - Wrong - Filename.mp3", {
      TIT2: "Actual title",
      TPE1: "Singer",
      TPE2: "Ensemble",
      TALB: "Record",
      TCON: "Rock",
      TRCK: "7/12",
      TYER: "2021",
      APIC: Buffer.concat([Buffer.from("\0image/png\0\x03\0"), png]),
    });
    const fullRead = vi.spyOn(file, "arrayBuffer");
    const { tags, art } = await readMetadata(file);
    expect(fullRead).not.toHaveBeenCalled();
    expect(tags).toMatchObject({
      title: "Actual title",
      artist: "Singer",
      albumArtist: "Ensemble",
      album: "Record",
      genre: "Rock",
      track: 7,
      year: 2021,
      color: "",
    });
    expect(tags.duration).toBeCloseTo((4 * 1152) / 44100);
    expect(art?.type).toBe("image/png");
    expect(art?.size).toBe(png.length);
  });

  it("uses the filename for missing credits, preserving dashes in song titles", async () => {
    const { tags, art } = await readMetadata(
      mp3("03. 50 Cent – Title - Live.MP3"),
    );
    expect(tags).toMatchObject({
      title: "Title - Live",
      artist: "50 Cent",
      albumArtist: "50 Cent",
      track: 3,
      album: "Unknown album",
      genre: "Unknown genre",
      year: 0,
      color: "",
    });
    expect(art).toBeUndefined();
  });

  it("normalizes blank fields and invalid numbers without inventing a track number", () => {
    expect(
      normalizeTags(
        "1979.flac",
        { title: " ", trackNumber: -1, year: NaN },
        Infinity,
      ),
    ).toEqual({
      title: "1979",
      artist: "Unknown artist",
      albumArtist: "Unknown artist",
      album: "Unknown album",
      genre: "Unknown genre",
      track: 0,
      year: 0,
      duration: 0,
      color: "",
    });
  });

  it("rejects both renamed junk and a truncated MPEG header", async () => {
    for (const bytes of [
      Buffer.from("not audio"),
      Buffer.from([255, 251, 144, 0]),
    ]) {
      await expect(
        readMetadata(new File([bytes], "fake.mp3", { type: "audio/mpeg" })),
      ).rejects.toThrow();
    }
  });

  it("does not retain a large original cover in browsers lacking canvas support", async () => {
    const data = new Uint8Array(256 * 1024);
    expect(await thumbnail({ format: "image/jpeg", data })).toEqual({
      color: "",
    });
  });

  it("derives a hex accent, bounds output size and releases decoded cover memory", async () => {
    const close = vi.fn();
    vi.stubGlobal("createImageBitmap", async () => ({ close }));
    vi.stubGlobal(
      "OffscreenCanvas",
      class {
        constructor(
          readonly width: number,
          readonly height: number,
        ) {}
        getContext() {
          const data = new Uint8ClampedArray(this.width * this.height * 4);
          for (let i = 0; i < data.length; i += 4)
            data.set([1, 32, 255, 255], i);
          return { drawImage() {}, getImageData: () => ({ data }) };
        }
        async convertToBlob() {
          return new Blob([new Uint8Array(256 * 1024)]);
        }
      },
    );
    expect(
      await thumbnail({ format: "image/png", data: Uint8Array.of(1) }),
    ).toEqual({ color: "#0120ff" });
    expect(close).toHaveBeenCalledOnce();
  });
});

describe("scanner", () => {
  it("matches complete audio extensions and rejects unsupported playback before posting", async () => {
    expect(
      ["song.MP3", "a.flac", "b.OPUS", "c.m4a", "d.wav"].every(isAudio),
    ).toBe(true);
    expect(["mp3", "song.mp3.txt", "photo.jpg", "songmp3"].some(isAudio)).toBe(
      false,
    );
    vi.stubGlobal(
      "Audio",
      class {
        canPlayType(type: string) {
          return type === "audio/mpeg" ? "probably" : "";
        }
      },
    );
    const scanner = createScanner();
    await expect(scanner.read(new File(["data"], "file.wma"))).rejects.toThrow(
      /unsupported/i,
    );
    await expect(scanner.read(new File([], "empty.mp3"))).rejects.toThrow(
      /empty/i,
    );
    scanner.close();
  });

  it("preserves file access failures as DOM exceptions for the library", async () => {
    vi.stubGlobal(
      "Worker",
      class {
        onmessage?: (event: { data: ScanReply }) => void;
        postMessage() {
          this.onmessage?.({
            data: { error: "Access revoked", domName: "NotReadableError" },
          });
        }
        terminate = vi.fn();
      },
    );
    const scanner = createScanner();
    const read = scanner.read(mp3("unreadable.mp3"));
    await expect(read).rejects.toBeInstanceOf(DOMException);
    await expect(read).rejects.toHaveProperty("name", "NotReadableError");
    scanner.close();
  });

  it("serializes reads, replaces a stalled worker, and cancels pending work on close", async () => {
    vi.useFakeTimers();
    const workers: FakeWorker[] = [];
    class FakeWorker {
      constructor() {
        workers.push(this);
      }
      onmessage?: (event: { data: ScanReply }) => void;
      postMessage = vi.fn();
      terminate = vi.fn();
    }
    vi.stubGlobal("Worker", FakeWorker);
    const scanner = createScanner();
    const first = expect(scanner.read(mp3("stalled.mp3"))).rejects.toThrow(
      /timed out/i,
    );
    const next = scanner.read(mp3("next.mp3"));
    await vi.advanceTimersByTimeAsync(0);
    expect(workers[0].postMessage).toHaveBeenCalledOnce();
    await vi.advanceTimersToNextTimerAsync();
    await first;
    expect(workers[0].terminate).toHaveBeenCalledOnce();
    const tags = normalizeTags("next.mp3", {});
    workers[1].onmessage?.({ data: { tags } });
    await expect(next).resolves.toEqual({ tags });
    const pending = scanner.read(mp3("pending.mp3"));
    const queued = scanner.read(mp3("queued.mp3"));
    await vi.advanceTimersByTimeAsync(0);
    scanner.close();
    await expect(pending).rejects.toThrow(/closed/i);
    await expect(queued).rejects.toThrow(/closed/i);
    expect(workers[1].terminate).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });
});
