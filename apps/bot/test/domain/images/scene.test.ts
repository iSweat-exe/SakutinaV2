import { expect, test } from "bun:test";

import { fill, scene } from "@/domain/images/scene.ts";

test("fill remplace les variables et vide les inconnues", () => {
  expect(fill("Bravo {{ name }} : {{score}} {{missing}}!", { name: "Camille", score: 12 })).toBe("Bravo Camille : 12 !");
});

test("compose résout textes et couleurs, ignore une image sans données, ne modifie pas le gabarit", () => {
  const base = scene(400, 200, "{{bg}}").rect({ x: 0, y: 0, w: 400, h: 60, color: "{{accent}}" });
  const template = base
    .text({ x: 20, y: 40, size: 24, text: "Pêche de {{name}}", color: "#ffffff", maxWidth: 300 })
    .image({ x: 300, y: 80, w: 64, h: 64, radius: 32, source: "avatar" });
  const text = { bg: "#101010", accent: "#f2a65a", name: "Camille" };

  const without = template.compose({ text });
  expect(without.background).toBe("#101010");
  expect(without.layers.map((layer) => layer.kind)).toEqual(["rect", "text"]);
  expect(without.layers[1]).toMatchObject({ text: "Pêche de Camille", maxWidth: 300 });

  const withAvatar = template.compose({ text, images: { avatar: new Uint8Array([1]) } });
  expect(withAvatar.layers.map((layer) => layer.kind)).toEqual(["rect", "text", "image"]);

  expect(base.compose({ text }).layers).toHaveLength(1);
});
