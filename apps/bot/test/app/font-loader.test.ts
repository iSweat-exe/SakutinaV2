import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, readdir, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createFontLoader, isFontFile, type FontFetch } from "@/app/font-loader.ts";

const TTF = new Uint8Array([0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4]);
const FILE_URL = "https://fonts.gstatic.com/s/roboto/v1/a.ttf";

let directory = "";

beforeEach(async () => {
  directory = `${await mkdtemp(join(tmpdir(), "fonts-"))}/`;
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

type Fake = Readonly<{ fetch: FontFetch; calls: string[]; peak: () => number }>;

/** A Google Fonts stand-in: the CSS API points at `FILE_URL`; `file` decides what that URL answers. */
function fakeGoogle(file: () => Response | Promise<Response> = () => new Response(TTF), delayMs = 0): Fake {
  const calls: string[] = [];
  let active = 0;
  let peak = 0;

  return {
    calls,
    peak: () => peak,
    fetch: async (url) => {
      calls.push(url);
      active += 1;
      peak = Math.max(peak, active);

      try {
        if (delayMs) {
          await new Promise((resolve) => setTimeout(resolve, delayMs));
        }

        return url.startsWith("https://fonts.googleapis.com/css2")
          ? new Response(`@font-face { src: url(${FILE_URL}) format('truetype'); }`)
          : await file();
      } finally {
        active -= 1;
      }
    },
  };
}

const request = (family: string, weight = 400, italic = false) => ({ family, weight, italic });

describe("isFontFile", () => {
  test("recognizes TrueType and OpenType headers only", () => {
    expect(isFontFile(TTF)).toBe(true);
    expect(isFontFile(new TextEncoder().encode("OTTO0000000000"))).toBe(true);
    expect(isFontFile(new TextEncoder().encode("<html>not a font</html>"))).toBe(false);
    expect(isFontFile(new Uint8Array(4))).toBe(false);
  });
});

describe("createFontLoader", () => {
  test("downloads a font once, then serves it from the disk cache", async () => {
    const google = fakeGoogle();
    const first = await createFontLoader({ directory, fetch: google.fetch }).load([request("Roboto", 700, true)]);

    expect(first["Roboto:700i"]).toEqual(TTF);
    expect(google.calls[0]).toContain("family=Roboto:ital,wght@1,700");
    expect(await readdir(directory)).toEqual(["roboto-700i.ttf"]);

    // A fresh loader (a restart) has no memory: the file on disk answers without the network.
    const restarted = fakeGoogle();
    const second = await createFontLoader({ directory, fetch: restarted.fetch }).load([request("Roboto", 700, true)]);

    expect(second["Roboto:700i"]).toEqual(TTF);
    expect(restarted.calls).toEqual([]);
  });

  test("asks the CSS API without ital for a family that has no italics", async () => {
    const google = fakeGoogle();

    await createFontLoader({ directory, fetch: google.fetch }).load([request("Lobster")]);

    expect(google.calls[0]).toContain("family=Lobster:wght@400");
  });

  test("shares one download between concurrent requests for the same font", async () => {
    const google = fakeGoogle(() => new Response(TTF), 10);
    const loader = createFontLoader({ directory, fetch: google.fetch });

    await Promise.all([loader.load([request("Roboto")]), loader.load([request("Roboto")]), loader.load([request("Roboto")])]);

    expect(google.calls.filter((url) => url === FILE_URL)).toHaveLength(1);
  });

  test("never runs more downloads at once than the limit", async () => {
    const google = fakeGoogle(() => new Response(TTF), 15);
    const loader = createFontLoader({ directory, fetch: google.fetch, maxConcurrentDownloads: 2 });

    await loader.load(["Roboto", "Lobster", "Pacifico", "Oswald", "Lato"].map((family) => request(family)));

    expect(google.peak()).toBeLessThanOrEqual(2);
    expect(await readdir(directory)).toHaveLength(5);
  });

  test("refuses a file larger than the limit and remembers the failure", async () => {
    const big = new Uint8Array(3000);
    big.set(TTF);
    const google = fakeGoogle(() => new Response(big));
    const loader = createFontLoader({ directory, fetch: google.fetch, maxFileBytes: 2000 });

    expect(await loader.load([request("Roboto")])).toEqual({});
    expect(await readdir(directory)).toEqual([]);

    const before = google.calls.length;
    expect(await loader.load([request("Roboto")])).toEqual({});
    expect(google.calls.length).toBe(before);
  });

  test("refuses a body that is not a font", async () => {
    const google = fakeGoogle(() => new Response("<html>oops</html> padding padding"));

    expect(await createFontLoader({ directory, fetch: google.fetch }).load([request("Roboto")])).toEqual({});
    expect(await readdir(directory)).toEqual([]);
  });

  test("falls back on network errors, bad statuses and a timeout", async () => {
    for (const file of [() => Promise.reject(new Error("offline")), () => new Response("no", { status: 500 })]) {
      const google = fakeGoogle(file);

      expect(await createFontLoader({ directory, fetch: google.fetch }).load([request("Roboto")])).toEqual({});
    }

    const slow: FontFetch = (_url, { signal }) =>
      new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(new Error("timeout"))));

    expect(await createFontLoader({ directory, fetch: slow, timeoutMs: 20 }).load([request("Roboto")])).toEqual({});
  });

  test("retries a failed font once the failure delay has passed", async () => {
    let time = 0;
    let healthy = false;
    const google = fakeGoogle(() => (healthy ? new Response(TTF) : new Response("no", { status: 503 })));
    const loader = createFontLoader({ directory, fetch: google.fetch, now: () => time, failureTtlMs: 1000 });

    expect(await loader.load([request("Roboto")])).toEqual({});
    healthy = true;
    expect(await loader.load([request("Roboto")])).toEqual({});
    time = 2000;
    expect((await loader.load([request("Roboto")]))["Roboto:400"]).toEqual(TTF);
  });

  test("only downloads from fonts.gstatic.com and only catalogue families", async () => {
    const hijacked: FontFetch = async (url) =>
      url.startsWith("https://fonts.googleapis.com")
        ? new Response("@font-face { src: url(https://evil.example/x.ttf); }")
        : new Response(TTF);
    const google = fakeGoogle();

    expect(await createFontLoader({ directory, fetch: hijacked }).load([request("Roboto")])).toEqual({});
    expect(await createFontLoader({ directory, fetch: google.fetch }).load([request("Definitely Not A Font")])).toEqual({});
    expect(google.calls).toEqual([]);
  });

  test("uses the nearest available weight but answers under the requested key", async () => {
    const google = fakeGoogle();
    const found = await createFontLoader({ directory, fetch: google.fetch }).load([request("Lobster", 900)]);

    expect(found["Lobster:900"]).toEqual(TTF);
    expect(google.calls[0]).toContain("wght@400");
  });

  test("evicts the least recently used files beyond the cache limits", async () => {
    const google = fakeGoogle();
    const loader = createFontLoader({ directory, fetch: google.fetch, maxCacheFiles: 2 });

    for (const [index, family] of ["Roboto", "Lobster", "Pacifico"].entries()) {
      await writeFile(`${directory}${family.toLowerCase()}-400.ttf`, TTF);
      const time = new Date(Date.now() - (10 - index) * 60_000);

      await utimes(`${directory}${family.toLowerCase()}-400.ttf`, time, time);
    }

    await loader.load([request("Oswald")]);
    await new Promise((resolve) => setTimeout(resolve, 50));

    const left = (await readdir(directory)).sort();

    expect(left).toEqual(["oswald-400.ttf", "pacifico-400.ttf"]);
    expect((await stat(`${directory}oswald-400.ttf`)).size).toBe(TTF.byteLength);
  });

  test("a cached file that is not a font is replaced by a fresh download", async () => {
    await writeFile(`${directory}roboto-400.ttf`, "garbage garbage garbage");
    const google = fakeGoogle();

    expect((await createFontLoader({ directory, fetch: google.fetch }).load([request("Roboto")]))["Roboto:400"]).toEqual(TTF);
    expect(google.calls.length).toBe(2);
  });
});
