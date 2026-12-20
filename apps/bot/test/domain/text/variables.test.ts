import { expect, test } from "bun:test";

import { renderTemplate, variablesIn } from "@/domain/text/variables.ts";

const values = { name: "Ana", "user.level": "12", "user.job": "", "user.balance": "0", server: "Uwu" };
const render = (template: string, random = () => 0) => renderTemplate(template, values, random);

test("a known variable is replaced, an unknown one stays as typed", () => {
  expect(render("Salut {name} sur {server} {nope} {user.level}")).toBe("Salut Ana sur Uwu {nope} 12");
});

test("a default replaces an empty value only", () => {
  expect(render("{user.job|aucun} / {name|inconnu} / {user.balance|rien}")).toBe("aucun / Ana / 0");
});

test("random and pick use the injected generator, in range", () => {
  expect(render("{random:1-6}", () => 0)).toBe("1");
  expect(render("{random:1-6}", () => 0.999)).toBe("6");
  expect(render("{random:6-1}", () => 0.999)).toBe("6");
  expect(render("{pick:a|b|c}", () => 0.5)).toBe("b");
  expect(render("{random:x-y}")).toBe("{random:x-y}");
});

test("a condition compares numbers as numbers and texts without case", () => {
  expect(render("{if:user.level>=10|veteran|rookie}")).toBe("veteran");
  expect(render("{if:user.level<10|veteran|rookie}")).toBe("rookie");
  expect(render("{if:name=ana|oui|non}")).toBe("oui");
  expect(render("{if:name!=bob|oui|non}")).toBe("oui");
  expect(render("{if:user.job|oui|non}")).toBe("non");
  expect(render("{if:user.balance|oui|non}")).toBe("non");
  expect(render("{if:name|oui|non}")).toBe("oui");
  expect(render("{if:name}")).toBe("{if:name}");
});

test("variablesIn lists each name once, helpers excluded", () => {
  expect([...variablesIn("{name} {name|x} {if:user.level>=3|a|b} {random:1-3} {pick:x|y} {user.job|aucun}")].sort()).toEqual(
    ["name", "user.job", "user.level"].sort(),
  );
});

test("a token never nests: braces inside a value are not interpreted again", () => {
  expect(renderTemplate("{name}", { name: "{server}", server: "X" })).toBe("{server}");
});
