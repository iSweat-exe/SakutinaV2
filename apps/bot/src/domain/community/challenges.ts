/** Les défis des événements aléatoires : calcul mental et pendu. Purs, l'aléa est injecté. */
export type MathChallenge = Readonly<{ question: string; answer: number }>;

const between = (random: () => number, min: number, max: number): number => min + Math.floor(random() * (max - min + 1));

/** Un calcul mental à réponse entière : addition, soustraction positive, multiplication ou somme avec un produit. */
export function makeMathChallenge(random: () => number): MathChallenge {
  const kind = Math.floor(random() * 4);

  if (kind === 0) {
    const a = between(random, 12, 99);
    const b = between(random, 12, 99);

    return { question: `${a} + ${b}`, answer: a + b };
  }

  if (kind === 1) {
    const a = between(random, 40, 199);
    const b = between(random, 11, a - 1);

    return { question: `${a} − ${b}`, answer: a - b };
  }

  if (kind === 2) {
    const a = between(random, 3, 15);
    const b = between(random, 3, 15);

    return { question: `${a} × ${b}`, answer: a * b };
  }

  const a = between(random, 5, 40);
  const b = between(random, 2, 9);
  const c = between(random, 2, 9);

  return { question: `${a} + ${b} × ${c}`, answer: a + b * c };
}

/** La réponse d'un message au calcul : un entier seul (espaces tolérés), sinon `null` (un bavardage n'est jamais une réponse). */
export function parseAnswer(content: string): number | null {
  const trimmed = content.trim();

  return /^-?\d{1,9}$/.test(trimmed) ? Number(trimmed) : null;
}

/** Mots du pendu, sans accent ni tiret : on les tape tels quels. */
export const HANGMAN_WORDS: readonly string[] = [
  "ordinateur", "clavier", "souris", "fenetre", "jardin", "montagne", "voiture", "bateau", "fromage", "chocolat",
  "dragon", "chateau", "pirate", "tresor", "galaxie", "planete", "cuisine", "musique", "guitare", "orage",
  "soleil", "nuage", "tempete", "foret", "riviere", "ocean", "desert", "volcan", "licorne", "sorcier",
  "magicien", "chevalier", "epee", "bouclier", "aventure", "mystere", "fantome", "citrouille", "bonbon", "gateau",
  "biscuit", "cerise", "framboise", "ananas", "banane", "citron", "pingouin", "dauphin", "elephant", "girafe",
  "papillon", "hibou", "renard", "tortue", "serveur", "discord", "partage", "communaute", "message", "salon",
];

export const HANGMAN_MAX_MISTAKES = 6;

/** Minuscules sans accent : « É » et « e » sont la même lettre. */
export function normalizeLetters(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export type HangmanGuess =
  /** Pas une proposition (bavardage, mauvaise longueur) : le message n'est pas touché. */
  | Readonly<{ kind: "ignored" }>
  /** Lettre déjà proposée. */
  | Readonly<{ kind: "repeat" }>
  | Readonly<{ kind: "hit" | "miss" | "won" | "lost" }>;

/** Une partie de pendu. Une lettre seule propose une lettre ; un mot de la bonne longueur propose le mot. */
export class Hangman {
  readonly word: string;
  readonly tried = new Set<string>();
  mistakes = 0;
  private finished = false;

  constructor(word: string) {
    this.word = normalizeLetters(word);
  }

  /** Le mot avec ses lettres trouvées, les autres en tirets bas : `_ a _ _`. */
  masked(): string {
    return [...this.word].map((letter) => (this.tried.has(letter) ? letter : "_")).join(" ");
  }

  isSolved(): boolean {
    return [...this.word].every((letter) => this.tried.has(letter));
  }

  guess(content: string): HangmanGuess {
    const text = normalizeLetters(content.trim());

    if (this.finished || !/^[a-z]+$/.test(text) || (text.length !== 1 && text.length !== this.word.length)) {
      return { kind: "ignored" };
    }

    if (text.length > 1) {
      if (text === this.word) {
        for (const letter of this.word) {
          this.tried.add(letter);
        }

        this.finished = true;

        return { kind: "won" };
      }

      return this.miss();
    }

    if (this.tried.has(text)) {
      return { kind: "repeat" };
    }

    this.tried.add(text);

    if (!this.word.includes(text)) {
      return this.miss();
    }

    if (this.isSolved()) {
      this.finished = true;

      return { kind: "won" };
    }

    return { kind: "hit" };
  }

  private miss(): HangmanGuess {
    this.mistakes += 1;

    if (this.mistakes >= HANGMAN_MAX_MISTAKES) {
      this.finished = true;

      return { kind: "lost" };
    }

    return { kind: "miss" };
  }
}
