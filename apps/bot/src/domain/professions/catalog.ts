import { FARMING } from "@/domain/professions/farming.ts";
import { FISHING } from "@/domain/professions/fishing.ts";
import type { ProfessionDefinition, ProfessionItem } from "@/domain/professions/profession-types.ts";

/** Seule liste des métiers : en ajouter un = une définition (fichier de ce dossier) ici, plus son gestionnaire de jeu côté Discord. */
export const PROFESSIONS: readonly ProfessionDefinition[] = [FARMING, FISHING];

export const professionOf = (id: string): ProfessionDefinition | undefined => PROFESSIONS.find((profession) => profession.id === id);

const itemsById = new Map<string, ProfessionItem>(
  PROFESSIONS.flatMap((profession) => profession.items.map((item) => [item.id, item] as const)),
);

export const itemOf = (id: string): ProfessionItem | undefined => itemsById.get(id);

/** Les produits d'un métier : ceux qui se revendent et dont le prix suit le marché. */
export const productsOf = (professionId: string): readonly ProfessionItem[] =>
  professionOf(professionId)?.items.filter((item) => item.kind === "product") ?? [];

/** Les autres produits du même métier : la demande se reporte sur eux quand une denrée est saturée. */
export const neighboursOf = (item: ProfessionItem): readonly ProfessionItem[] =>
  productsOf(item.professionId).filter((other) => other.id !== item.id);
