import { expect, test } from "bun:test";

import { mediaNameFor } from "./store";

test("mediaNameFor makes a safe name, keeps the extension and avoids taken names", () => {
  expect(mediaNameFor("My Cool Pic (1).PNG", new Set())).toBe("my-cool-pic-1.png");
  expect(mediaNameFor("photo.jpeg", new Set())).toBe("photo.jpg");
  expect(mediaNameFor("a.png", new Set(["a.png", "a-2.png"]))).toBe("a-3.png");
  expect(mediaNameFor("../../etc/passwd", new Set())).toBeNull();
  expect(mediaNameFor("évènement.gif", new Set())).toBe("v-nement.gif");
  expect(mediaNameFor("script.svg", new Set())).toBeNull();
});
