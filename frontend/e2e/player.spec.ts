import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

function wav(name: string) {
  const buffer = Buffer.alloc(44 + 8000 * 40 * 2);
  buffer.write("RIFF");
  buffer.writeUInt32LE(buffer.length - 8, 4);
  buffer.write("WAVEfmt ", 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(8000, 24);
  buffer.writeUInt32LE(16000, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(buffer.length - 44, 40);
  return { name: name + ".wav", mimeType: "audio/wav", buffer };
}
const music = [
  wav("Élan - Aurora"),
  wav("Night - Bronze"),
  wav("Star - Coast ☾🎧" + "abc ".repeat(22)),
];
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true }).first();
async function pick(page: Page, songs = music) {
  await page.locator("#pick-files").setInputFiles(songs);
  await expect(page.locator(".row").first()).toBeVisible({ timeout: 12000 });
}
async function layout(page: Page, area: string) {
  const errors = await page.locator(area).evaluate((node) => {
    const issues: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > innerWidth || root.scrollHeight > innerHeight + 1)
      issues.push(`overflow ${root.scrollWidth}×${root.scrollHeight}`);
    for (const el of node.querySelectorAll<HTMLElement>(
      "button,input:not([hidden])",
    )) {
      const { width, height } = el.getBoundingClientRect();
      if (width && height && (width < 43.9 || height < 43.9))
        issues.push(`small ${el.outerHTML.slice(0, 100)}`);
    }
    for (const el of node.querySelectorAll<HTMLElement>(
      "h1,h2,.copy p,.track-heading,.transport,.details",
    )) {
      if (el.scrollWidth > el.clientWidth + 1)
        issues.push("clipped " + el.outerHTML.slice(0, 100));
    }
    return issues;
  });
  expect(errors).toEqual([]);
}
async function axe(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    result.violations.map((v) => [
      v.id,
      v.nodes.map((n) => [n.target, n.failureSummary]),
    ]),
  ).toEqual([]);
}
async function swipe(page: Page, area: string, x: number, y: number) {
  const b = (await page.locator(area).boundingBox())!;
  const start = [b.x + b.width / 2, b.y + b.height / 2];
  await page.mouse.move(start[0], start[1]);
  await page.mouse.down();
  await page.mouse.move(start[0] + x, start[1] + y, { steps: 8 });
  await page.mouse.up();
}
for (const [width, height] of [
  [360, 800],
  [390, 844],
  [430, 932],
  [820, 1180],
  [1440, 900],
  [1920, 1080],
]) {
  test(`responsive player ${width}`, async ({ page, browserName }, info) => {
    const windowsWebKit =
      browserName === "webkit" && process.platform === "win32";
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error" || m.type() === "warning") errors.push(m.text());
    });
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await expect(button(page, "Choose folder")).toBeEnabled();
    await page.evaluate(() => document.fonts.ready);
    const capture = async (name: string) =>
      page.screenshot({
        path: info.outputPath(`${name}.png`),
        animations: "disabled",
      });
    await capture("welcome");
    await layout(page, "main");
    const audit =
      browserName === "chromium" && (width === 390 || width === 1440);
    if (audit) await axe(page);
    await pick(page);
    await page.locator(".row .details").first().click();
    if (windowsWebKit)
      await expect(
        page.getByRole("status").filter({ hasText: "Can’t play" }),
      ).toBeVisible();
    else await expect(button(page, "Pause")).toBeVisible();
    await capture("library");
    await layout(page, "main");
    if (audit) await axe(page);
    await page.locator(".mini .details").click();
    await capture("now");
    await layout(page, "dialog");
    if (audit) await axe(page);
    await swipe(page, ".wave", -88, 0);
    await expect
      .poll(() =>
        page.getByRole("slider", { name: "Seek" }).inputValue().then(Number),
      )
      .toBeGreaterThan(2);
    await swipe(page, ".art", -110, 0);
    await expect(page.locator(".track-heading h2")).toHaveText("Bronze");
    await swipe(page, ".art", 0, 105);
    await expect(page.locator(".now")).toHaveCount(0);
    if (!windowsWebKit) await button(page, "Pause").click();
    expect(errors).toEqual([]);
  });
}
test("library menu follows the room and supports touch and keyboard", async ({
  page,
}, info) => {
  await page.goto("/");
  await expect(button(page, "Choose folder")).toBeEnabled();
  await pick(page);
  await expect(page.locator(".toast")).toBeEmpty();
  const trigger = page.getByRole("button", { name: /browse by/ });
  const menu = page.getByRole("menu", { name: "Browse library by" });
  await expect(page.locator(".hero-copy p")).toHaveCSS(
    "font-family",
    /Fredoka/,
  );
  await trigger.tap();
  await expect(menu).toBeInViewport({ ratio: 0.99 });
  await expect(menu).toHaveCSS("background-color", "rgb(255, 249, 242)");
  await expect(menu.getByRole("menuitemradio")).toHaveCount(7);
  await page.screenshot({ path: info.outputPath("menu-day.png") });
  await menu.getByRole("menuitemradio", { name: "Folders" }).tap();
  await expect(trigger).toContainText("Folders");
  await expect(menu).toBeHidden();
  await button(page, "Switch to dark mode").tap();
  await expect(page.locator(".midnight")).toHaveCSS("opacity", "1");
  await trigger.tap();
  await expect(menu).toHaveCSS("background-color", "rgb(33, 26, 23)");
  await expect(
    menu.getByRole("menuitemradio", { name: "Folders" }),
  ).toBeFocused();
  await page.screenshot({ path: info.outputPath("menu-night.png") });
  await axe(page);
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await expect(trigger).toContainText("Genres");
  await expect(trigger).toBeFocused();
  await trigger.press("ArrowDown");
  await expect(
    menu.getByRole("menuitemradio", { name: "Genres" }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await page.setViewportSize({ width: 1280, height: 800 });
  await trigger.click();
  await expect(menu).toBeInViewport({ ratio: 0.99 });
  await page.screenshot({ path: info.outputPath("desktop-menu.png") });
  await page.getByRole("searchbox").click();
  await expect(menu).toBeHidden();
});
test("listening room, playback history, filters and persisted lighting", async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.emulateMedia({
    colorScheme: "light",
    reducedMotion: "no-preference",
  });
  await page.goto("/");
  await expect(button(page, "Choose folder")).toBeEnabled();
  await pick(
    page,
    [
      "Mira Vale - Autumn Letters",
      "The Acacias - Blue Hour",
      "Luna - Carousel",
      "The Acacias - Daybreak",
      "August Park - Evening Train",
      "Atlas - Far Away",
      "Mira Vale - Golden Light",
      "Atlas - Harbour",
      "Luna - In Bloom",
    ].map(wav),
  );
  const night = page.locator(".midnight");
  const lamp = page.locator(".lamplight");
  await expect(night).toHaveCSS("opacity", "0");
  await expect(page.locator(".recent")).toHaveCount(0);
  await button(page, "Play all").click();
  await expect(page.locator(".recent-sleeves button")).toHaveCount(1);
  for (let n = 2; n <= 5; n++) {
    await button(page, "Next song").click();
    await expect(page.locator(".recent-sleeves button")).toHaveCount(n);
  }
  await expect(page.locator(".mini strong")).toHaveText("Evening Train");
  const newest = page.locator(".recent-sleeves button").first();
  await expect(newest).toContainText("Evening Train");
  await expect(newest).toBeInViewport({ ratio: 0.95 });
  await expect
    .poll(() => page.evaluate(() => navigator.mediaSession.playbackState))
    .toBe("playing");
  await expect(page.locator(".toast")).toBeEmpty();
  const capture = async (name: string) => {
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: info.outputPath(name + ".png") });
    await layout(page, "main");
  };
  await capture("day");
  const switchRoom = async (dark: boolean) => {
    await button(page, `Switch to ${dark ? "dark" : "light"} mode`).click();
    await expect
      .poll(
        () =>
          night.evaluate((el) => {
            const opacity = Number(getComputedStyle(el).opacity);
            return opacity > 0 && opacity < 1;
          }),
        { timeout: 2000, intervals: [50] },
      )
      .toBe(true);
    await expect(night).toHaveCSS("opacity", dark ? "1" : "0");
    await expect(lamp).toHaveCSS("opacity", dark ? "1" : "0");
    await expect(page.locator("body")).toHaveCSS(
      "background-color",
      dark ? "rgb(23, 19, 16)" : "rgb(247, 239, 230)",
    );
  };
  await switchRoom(true);
  await capture("night");
  await axe(page);
  await page.setViewportSize({ width: 820, height: 1180 });
  await capture("tablet-night");
  await page.setViewportSize({ width: 1280, height: 800 });
  await capture("desktop-night");
  await switchRoom(false);
  await capture("desktop-day");
  await expect
    .poll(() => page.evaluate(() => navigator.mediaSession.playbackState))
    .toBe("playing");
  await button(page, "Pause").click();
  await button(page, "See all").click();
  await expect(page.locator(".row")).toHaveCount(5);
  await expect(page.locator(".row strong").first()).toHaveText("Evening Train");
  await button(page, "Go back").click();
  await button(page, "Artists").click();
  await page.getByRole("searchbox").fill("acacias");
  await expect(page.locator(".row")).toHaveCount(1);
  await page.locator(".row .details").click();
  await expect(page.locator(".row")).toHaveCount(2);
  await button(page, "Go back").click();
  await button(page, "Songs").click();
  await expect(page.locator(".row")).toHaveCount(2);
  await page.getByRole("searchbox").clear();
  await expect(page.locator(".row")).toHaveCount(9);
  await page.setViewportSize({ width: 360, height: 740 });
  await button(page, "Playlists").click();
  await button(page, "New").click();
  await page.getByLabel("Playlist name").fill("Afternoon");
  await button(page, "Create playlist").click();
  await expect(page.getByRole("dialog", { name: "Add songs" })).toBeVisible();
  await button(page, "Close").click();
  await page.getByText("Afternoon", { exact: true }).click();
  await button(page, "Add songs").click();
  await page.getByRole("checkbox", { name: "Select Autumn Letters" }).check();
  await page.getByRole("checkbox", { name: "Select In Bloom" }).check();
  await expect
    .poll(() =>
      page.locator(".pick-list .window").evaluate((el) => el.scrollTop),
    )
    .toBeGreaterThan(0);
  await button(page, "Add 2 songs").click();
  await expect(page.locator(".row")).toHaveCount(2);
  await button(page, "Library").click();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await button(page, "Switch to dark mode").click();
  await expect(night).toHaveCSS("transition-duration", "0s");
  await page.reload();
  await expect(button(page, "Switch to light mode")).toBeVisible();
  await expect(lamp).toHaveCSS("opacity", "1");
  expect(errors).toEqual([]);
});
test("search, playlist backup, reload, re-link and unavailable files", async ({
  page,
}) => {
  await page.goto("/");
  await expect(button(page, "Choose folder")).toBeEnabled();
  await pick(page);
  await button(page, "Search").click();
  await page.getByRole("searchbox").fill("elan");
  await expect(page.locator(".row")).toHaveCount(1);
  await expect(page.locator("mark").first()).toHaveText("É");
  await button(page, "Favourite").click();
  await button(page, "Options for Aurora").click();
  await button(page, "Add to playlist").click();
  await button(page, "New playlist").click();
  await page.getByLabel("Playlist name").fill("Road mix");
  await button(page, "Create playlist").click();
  await button(page, "Playlists").click();
  await page.getByText("Road mix", { exact: true }).click();
  await expect(page.locator(".row .details")).toContainText("Aurora");
  await button(page, "Settings").click();
  const download = page.waitForEvent("download");
  await button(page, "Export playlists").click();
  const file = await (await download).path();
  await page.locator("#restore").setInputFiles(file);
  await expect(
    page.getByRole("status").filter({ hasText: "imported" }),
  ).toBeVisible();
  await page.reload();
  await expect(button(page, "Re-link library")).toBeVisible();
  await expect(button(page, "Favourite")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const chooser = page.waitForEvent("filechooser");
  await button(page, "Re-link library").click();
  await (await chooser).setFiles([music[1]]);
  await expect(page.locator(".row")).toHaveCount(1);
  await button(page, "Playlists").click();
  await expect(page.getByText("Road mix", { exact: true })).toHaveCount(2);
  await page.getByText("Road mix", { exact: true }).first().click();
  await expect(page.getByText("Unavailable")).toBeVisible();
});
test("queue drag and keyboard, repeated skips release old blobs", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const create = URL.createObjectURL.bind(URL),
      revoke = URL.revokeObjectURL.bind(URL);
    const urls = new Map<string, string>();
    Object.assign(window, { urls });
    URL.createObjectURL = (blob) => {
      const url = create(blob);
      urls.set(url, blob instanceof Blob ? blob.type : "");
      return url;
    };
    URL.revokeObjectURL = (url) => {
      urls.delete(url);
      revoke(url);
    };
  });
  await page.goto("/");
  await expect(button(page, "Choose folder")).toBeEnabled();
  await pick(page);
  await button(page, "Play all").click();
  await button(page, "Queue").click();
  await swipe(page, ".handle >> nth=1", 0, 72);
  await expect(page.locator(".labels strong").nth(1)).toContainText("Coast");
  await page.locator(".handle").nth(1).press("ArrowDown");
  await expect(page.locator(".labels strong").nth(1)).toHaveText("Bronze");
  await page.evaluate(() => {
    for (let i = 0; i < 16; i++)
      document.querySelectorAll<HTMLElement>(".row .details")[i % 3].click();
  });
  await expect(page.locator(".mini strong")).toHaveText("Aurora");
  await expect(button(page, "Pause")).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() => navigator.mediaSession.metadata?.artwork[0]?.src),
    )
    .toMatch(/^blob:/);
  const types = await page.evaluate(
    () => [...Reflect.get(window, "urls").values()] as string[],
  );
  expect(
    types.filter((type) => type.startsWith("audio/")).length,
  ).toBeLessThanOrEqual(2);
  expect(types.filter((type) => type.startsWith("image/"))).toEqual([
    "image/png",
  ]);
  await button(page, "Clear queue").click();
  await expect(page.locator(".row")).toHaveCount(1);
});
test("offline cold reload, metadata worker and playback", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await context.setOffline(true);
  await page.reload();
  await expect(button(page, "Choose folder")).toBeEnabled();
  await pick(page, [music[0]]);
  await button(page, "Play all").click();
  await expect(button(page, "Pause")).toBeVisible();
  await expect(page.locator(".mini strong")).toHaveText("Aurora");
});
test("failed import can recover through the visible file picker", async ({
  page,
}) => {
  await page.goto("/");
  await expect(button(page, "Choose folder")).toBeEnabled();
  await page.locator("#pick-files").setInputFiles([
    {
      name: "bad.mp3",
      mimeType: "audio/mpeg",
      buffer: Buffer.from("invalid"),
    },
  ]);
  await expect(
    page.getByRole("alert").filter({ hasText: "No playable music" }),
  ).toBeVisible();
  await button(page, "More options").click();
  const chooser = page.waitForEvent("filechooser");
  await button(page, "Select audio files").click();
  await (await chooser).setFiles(music);
  await expect(page.locator(".row")).toHaveCount(3);
  await button(page, "Artists").click();
  await page.getByText("Élan", { exact: true }).click();
  await button(page, "Collection options").click();
  await button(page, "Add to queue").click();
  await button(page, "Queue").click();
  await expect(page.locator(".row")).toHaveCount(1);
});
test("directory handle persists, resumes and rescans nested paths", async ({
  page,
}) => {
  // A real structured-cloneable handle in a disposable browser profile.
  await page.addInitScript(() => {
    window.showDirectoryPicker = async () =>
      (await navigator.storage.getDirectory()).getDirectoryHandle("Records", {
        create: true,
      });
  });
  await page.goto("/");
  await expect(button(page, "Choose folder")).toBeEnabled();
  await page.evaluate(
    async (header) => {
      const dir = await window.showDirectoryPicker();
      for (const name of ["one", "two"]) {
        const sub = await dir.getDirectoryHandle(name, { create: true });
        const f = await sub.getFileHandle("Twin.wav", { create: true });
        const w = await f.createWritable();
        const bytes = new Uint8Array(640044);
        bytes.set(header);
        await w.write(bytes);
        await w.close();
      }
    },
    Array.from(music[0].buffer.subarray(0, 44)),
  );
  await button(page, "Choose folder").click();
  await expect(page.locator(".row")).toHaveCount(2);
  await button(page, "Play all").click();
  await page.locator(".mini .details").click();
  await page.getByRole("slider", { name: "Seek" }).press("ArrowRight");
  await swipe(page, ".wave", -94, 0);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Pause", exact: true })
    .click();
  await page.reload();
  await expect(page.locator(".mini strong")).toHaveText("Twin");
  await expect(button(page, "Re-link library")).toHaveCount(0);
  await button(page, "Play").click();
  await page.locator(".mini .details").click();
  await expect
    .poll(() =>
      page.getByRole("slider", { name: "Seek" }).inputValue().then(Number),
    )
    .toBeGreaterThan(3);
  await button(page, "Minimise").click();
  await page.evaluate(async () => {
    await (
      await window.showDirectoryPicker()
    ).removeEntry("two", { recursive: true });
  });
  await button(page, "Settings").click();
  await button(page, "Rescan library").click();
  await expect(page.locator(".row")).toHaveCount(1);
});
test("a 50,000-row stored library stays windowed, searchable and scrollable", async ({
  page,
}) => {
  await page.goto("/");
  await expect(button(page, "Choose folder")).toBeEnabled();
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("nightpress");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    for (let start = 0; start < 50000; start += 1000) {
      const tx = db.transaction(["tracks", "state"], "readwrite");
      if (!start) tx.objectStore("state").put({ name: "Archive" }, "root");
      const store = tx.objectStore("tracks");
      for (let i = start; i < start + 1000; i++) {
        const n = String(i).padStart(5, "0");
        store.put({
          id: `Archive/${n}.flac`,
          title: `Song ${n}`,
          artist: "Lantern",
          album: "Night ride",
          genre: "Jazz",
          albumArtist: "Lantern",
          color: "",
          duration: 219,
          year: 2020,
          track: 1,
          size: 8000,
          modified: 5,
          added: 5,
          key: `song${n}lanternnightride`,
        });
      }
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
      });
    }
    db.close();
  });
  await page.reload();
  await expect(page.locator(".row")).toHaveCount(45, { timeout: 15000 });
  await page.locator(".window").evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await expect(page.getByText("Song 49999", { exact: true })).toBeInViewport();
  await button(page, "Search").click();
  await page.getByRole("searchbox").fill("49997");
  await expect(page.locator(".row")).toHaveCount(1);
  await expect(page.locator(".row strong")).toHaveText("Song 49997");
});
test("declining folder access keeps the initial screen usable", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.showDirectoryPicker = async () => {
      throw new DOMException("Denied", "NotAllowedError");
    };
  });
  await page.goto("/");
  await button(page, "Choose folder").click();
  await expect(page.getByText(/Grant read access/)).toBeVisible();
  await button(page, "More options").click();
  await expect(button(page, "Select audio files")).toBeVisible();
});

test("embedded MP3 art is shared by album tracks and published to Media Session", async ({
  page,
}, info) => {
  await page.goto("/");
  await expect(button(page, "Choose folder")).toBeEnabled();
  const png = Buffer.from(
    await page.evaluate(async () => {
      const img = new Image();
      img.src = "/sleeve.webp";
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 320;
      canvas.getContext("2d")!.drawImage(img, 0, 0, 320, 320);
      return canvas.toDataURL().split(",")[1];
    }),
    "base64",
  );
  const frame = (key: string, value: Buffer) => {
    const header = Buffer.alloc(10);
    header.write(key);
    header.writeUInt32BE(value.length, 4);
    return Buffer.concat([header, value]);
  };
  const body = Buffer.concat([
    frame("TALB", Buffer.from("\0Sunrise")),
    frame("TPE1", Buffer.from("\0Haven")),
    frame("APIC", Buffer.concat([Buffer.from("\0image/png\0\x03\0"), png])),
  ]);
  const size = [21, 14, 7, 0].map((n) => (body.length >> n) & 127);
  const audio = Buffer.alloc(417);
  audio.writeUInt32BE(0xfffb9000);
  const buffer = Buffer.concat([
    Buffer.from([73, 68, 51, 3, 0, 0, ...size]),
    body,
    ...Array(500).fill(audio),
  ]);
  await page.locator("#pick-files").setInputFiles(
    ["North.mp3", "South.mp3"].map((name) => ({
      name,
      mimeType: "audio/mpeg",
      buffer,
    })),
  );
  await expect(page.locator(".row .cover").first()).toHaveCSS(
    "background-image",
    /blob:/,
  );
  await button(page, "Albums").tap();
  await expect(page.locator(".row")).toHaveCount(1);
  await expect(page.locator(".row")).toContainText("Sunrise");
  await page.locator(".row .details").tap();
  await button(page, "Play all").tap();
  await expect
    .poll(() =>
      page.evaluate(() => navigator.mediaSession.metadata?.artwork[0]?.src),
    )
    .toMatch(/^blob:/);
  expect(
    await page.evaluate(() => navigator.mediaSession.metadata?.artist),
  ).toBe("Haven");
  const covers = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const req = indexedDB.open("nightpress");
        req.onsuccess = () => {
          const count = req.result
            .transaction("covers")
            .objectStore("covers")
            .count();
          count.onsuccess = () => resolve(count.result);
          req.result.close();
        };
      }),
  );
  expect(covers).toBe(1);
  await page.locator(".mini .details").tap();
  const record = page.locator(".art");
  await expect(record).toHaveAccessibleName("Pause record");
  await expect(page.locator(".pressing")).toHaveCSS(
    "animation-play-state",
    "running",
  );
  await expect
    .poll(() =>
      page
        .locator(".record-label")
        .evaluate(
          (el: HTMLCanvasElement) =>
            el.getContext("2d")!.getImageData(160, 80, 1, 1).data[3],
        ),
    )
    .toBe(255);
  await page.screenshot({
    path: info.outputPath("turntable.png"),
    animations: "disabled",
  });
  const pixels = await page.evaluate(async () => {
    const img = new Image();
    img.src = navigator.mediaSession.metadata!.artwork[0].src;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 512;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    const label = document
      .querySelector<HTMLCanvasElement>(".record-label")!
      .getContext("2d")!;
    return {
      width: img.naturalWidth,
      center: [...ctx.getImageData(256, 207, 1, 1).data],
      original: [...label.getImageData(160, 80, 1, 1).data],
      groove: ctx.getImageData(130, 256, 1, 1).data[0],
      snapshot: canvas.toDataURL().split(",")[1],
    };
  });
  expect(pixels.width).toBe(512);
  expect(pixels.groove).toBeLessThan(110);
  pixels.center.forEach((channel, i) =>
    expect(Math.abs(channel - pixels.original[i])).toBeLessThan(25),
  );
  await info.attach("lock-screen.png", {
    body: Buffer.from(pixels.snapshot, "base64"),
    contentType: "image/png",
  });
  await record.tap();
  await expect(record).toHaveAccessibleName("Play record");
  await expect(page.locator(".pressing")).toHaveCSS(
    "animation-play-state",
    "paused",
  );
  await expect(page.locator(".tonearm")).toHaveAttribute("style", /-7deg/);
  await record.press("Enter");
  await expect(page.locator(".pressing")).toHaveCSS(
    "animation-play-state",
    "running",
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator(".pressing")).toHaveCSS("animation-name", "none");
});
