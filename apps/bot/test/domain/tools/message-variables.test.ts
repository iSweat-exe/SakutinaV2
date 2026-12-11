import { expect, test } from "bun:test";

import { MESSAGE_VARIABLES, renderVariables, usedVariables } from "@/domain/tools/message-variables.ts";

test("les variables connues sont remplacées, les inconnues restent écrites", () => {
  expect(renderVariables("Solde : ${userBalance} (${nope}) ${userBalance}", { userBalance: "120 pièces" })).toBe(
    "Solde : 120 pièces (${nope}) 120 pièces",
  );
});

test("une variable sans valeur reste écrite : l'erreur se voit au lieu d'un texte vide", () => {
  expect(renderVariables("${userLevel}", {})).toBe("${userLevel}");
});

test("seules les variables connues et utilisées sont demandées, une fois chacune", () => {
  expect(usedVariables("${userBalance} ${userBalance} ${inconnue} ${userLevel}")).toEqual(["userBalance", "userLevel"]);
  expect(usedVariables("rien ici, ni {user} ni $userBalance")).toEqual([]);
});

test("les noms sont uniques", () => {
  const names = MESSAGE_VARIABLES.map((variable) => variable.name);

  expect(new Set(names).size).toBe(names.length);
});
