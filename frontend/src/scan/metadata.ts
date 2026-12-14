import {
  getArtist,
  parseBlob,
  selectCover,
  type ICommonTagsResult,
} from "music-metadata";
import { thumbnail } from "./artwork";
import type { ScanResult, Tags } from "./index";

function positiveInt(value = 0) {
  return Number.isSafeInteger(value) && value > 0 ? value : 0;
}

export function normalizeTags(
  name: string,
  common: ICommonTagsResult,
  duration = 0,
): Tags {
  const stem = name.replace(/\.[^.]*$/, "").trim() || name;
  // Only strip explicit track prefixes, not names such as "50 Cent" or "1979".
  const prefix = /^(\d{1,3})(?:\.\s+|\s*[-–—]\s+)(?=\S)/.exec(stem);
  const rest = stem.slice(prefix?.[0].length ?? 0);
  const credit = /^(.+?)\s+[-–—]\s+(.+)$/.exec(rest);
  const albumArtist =
    common.albumArtist?.trim() || common.albumArtists?.[0]?.trim();
  const artist =
    getArtist(common)?.trim() ||
    credit?.[1].trim() ||
    albumArtist ||
    "Unknown artist";
  const date = common.date || common.releaseDate || common.originalDate;
  return {
    title: common.title?.trim() || credit?.[2].trim() || rest,
    artist,
    album: common.album?.trim() || "Unknown album",
    albumArtist: albumArtist || artist,
    genre:
      common.genres?.find((genre) => genre.trim())?.trim() || "Unknown genre",
    track: positiveInt(common.trackNumber) || positiveInt(Number(prefix?.[1])),
    year:
      positiveInt(common.year) ||
      positiveInt(Number(date?.match(/^\d{4}/)?.[0])) ||
      positiveInt(common.originalYear),
    duration: Number.isFinite(duration) && duration > 0 ? duration : 0,
    color: "",
  };
}

async function parse(file: File) {
  // Blob random access keeps tail tags cheap. Do not force a full duration scan.
  const options = { duration: false, maxMemoryAllocation: 16 * 1024 * 1024 };
  try {
    return await parseBlob(file, options);
  } catch (error) {
    // A large cover can exceed the parser's payload limit but still be skippable.
    if (
      !(error instanceof Error) ||
      !/allocation limit|buffering limit/i.test(error.message)
    )
      throw error;
    return parseBlob(file, { ...options, skipCovers: true });
  }
}

export async function readMetadata(file: File): Promise<ScanResult> {
  const { common, format } = await parse(file);
  // The parser can return partial results for header-only and truncated files.
  if (
    !format.hasAudio ||
    !format.sampleRate ||
    (format.container === "WAVE" && !format.duration)
  ) {
    throw new Error("Missing or invalid audio stream");
  }
  const tags = normalizeTags(file.name, common, format.duration);
  const picture = selectCover(common.picture);
  if (!picture) return { tags };
  try {
    const { color, art } = await thumbnail(picture);
    tags.color = color;
    return art ? { tags, art } : { tags };
  } catch {
    // A damaged picture should not discard a playable song.
    return { tags };
  }
}
