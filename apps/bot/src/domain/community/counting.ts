/** Au-delà, `Number` perdrait de la précision : un tel message n'est pas un compte valide. */
const MAX_COUNT = Number.MAX_SAFE_INTEGER - 1;

/** Le nombre que ce message annonce, ou `null` : seul un entier écrit en chiffres (sans texte autour) compte. */
export function parseCount(content: string): number | null {
  const trimmed = content.trim();

  if (!/^\d{1,15}$/.test(trimmed)) {
    return null;
  }

  const value = Number(trimmed);

  return value <= MAX_COUNT ? value : null;
}

/** Le prochain nombre attendu : 1 tant que le salon n'a aucun compte, sinon le précédent plus un. */
export function expectedCount(previous: number | null): number {
  return previous === null ? 1 : previous + 1;
}
