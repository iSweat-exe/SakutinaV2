import { afterAll, expect, test } from "bun:test";

import { randomNekosGif } from "@/shared/nekos-best.ts";

const server = Bun.serve({
  port: 0,
  async fetch(request) {
    const { pathname } = new URL(request.url);

    switch (pathname) {
      case "/hug":
        return Response.json({ results: [{ url: "https://nekos.best/api/v2/hug/1.gif", anime_name: "Anime" }] });
      case "/pat":
        return Response.json({ results: [{ url: "https://nekos.best/api/v2/pat/1.gif" }] });
      case "/insecure":
        return Response.json({ results: [{ url: "http://nekos.best/a.gif" }] });
      case "/empty":
        return Response.json({ results: [] });
      case "/broken":
        return new Response("not json");
      case "/slow":
        await Bun.sleep(3_500);
        return Response.json({ results: [{ url: "https://nekos.best/late.gif" }] });
      default:
        return new Response("no", { status: 404 });
    }
  },
});
const base = `http://localhost:${server.port}`;

afterAll(() => {
  server.stop(true);
});

test("renvoie l'adresse du GIF et le nom de l'anime quand il existe", async () => {
  expect(await randomNekosGif("hug", base)).toEqual({ url: "https://nekos.best/api/v2/hug/1.gif", animeName: "Anime" });
  expect(await randomNekosGif("pat", base)).toEqual({ url: "https://nekos.best/api/v2/pat/1.gif" });
});

test("renvoie null au moindre problème : statut, réponse vide, JSON cassé, adresse non https, serveur injoignable", async () => {
  for (const category of ["missing", "empty", "broken", "insecure"]) {
    expect(await randomNekosGif(category, base), category).toBeNull();
  }

  expect(await randomNekosGif("hug", "http://localhost:1")).toBeNull();
});

test("abandonne au bout de 3 secondes", async () => {
  const started = Date.now();

  expect(await randomNekosGif("slow", base)).toBeNull();
  expect(Date.now() - started).toBeLessThan(3_400);
}, 10_000);
