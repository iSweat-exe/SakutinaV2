export const POLL_MAX_OPTIONS = 6;

/**
 * Les réponses saisies, sans les vides ni les espaces en trop. `null` si deux réponses sont identiques (sans tenir
 * compte de la casse) : un sondage où l'on ne sait pas quoi choisir n'a pas de sens.
 */
export function normalizePollAnswers(raw: readonly (string | null)[]): string[] | null {
  const answers = raw.map((value) => value?.trim() ?? "").filter((value) => value !== "");
  const unique = new Set(answers.map((value) => value.toLowerCase()));

  return unique.size === answers.length ? answers : null;
}
