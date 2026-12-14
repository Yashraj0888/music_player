import type { ScanReply } from "./index";
import { normalizeTags, readMetadata } from "./metadata";

self.onmessage = async ({ data }: MessageEvent<File>) => {
  let reply: ScanReply;
  try {
    reply = await readMetadata(data);
  } catch (error) {
    reply = {
      error:
        error instanceof Error
          ? error.message
          : "Could not read audio metadata",
      domName: error instanceof DOMException ? error.name : undefined,
      fallback: normalizeTags(data.name, {}),
    };
  }
  self.postMessage(reply);
};
