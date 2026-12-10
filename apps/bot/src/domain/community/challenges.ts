/** Les défis des événements aléatoires : calcul mental, pendu, mot mélangé, devinette et course de frappe. Purs, l'aléa est injecté. */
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


/** Un défi à réponse écrite : le premier message qui correspond à l'une des réponses acceptées gagne. */
export type TextChallenge = Readonly<{ prompt: string; answers: readonly string[] }>;

/** Une réponse comparée sans accent, sans majuscule, sans ponctuation ni espaces superflus. */
export function normalizeAnswer(text: string): string {
  return normalizeLetters(text).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

/** Le message est-il l'une des réponses acceptées ? (« Un Piano ! » vaut « piano » ; un bavardage ne vaut jamais rien.) */
export function matchesAnswer(content: string, answers: readonly string[]): boolean {
  const given = normalizeAnswer(content);

  return given.length > 0 && answers.some((answer) => normalizeAnswer(answer) === given);
}

/** Mélange les lettres d'un mot (Fisher-Yates) ; ne rend jamais le mot lui-même (sauf mot d'une seule lettre répétée). */
export function scramble(word: string, random: () => number): string {
  const letters = [...word];

  for (let attempt = 0; attempt < 10; attempt += 1) {
    for (let i = letters.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [letters[i], letters[j]] = [letters[j]!, letters[i]!];
    }

    if (letters.join("") !== word) {
      break;
    }
  }

  return letters.join("");
}

/** Un mot mélangé à retrouver (parmi les mots du pendu de plus de cinq lettres : assez longs pour être un défi). */
export function makeUnscrambleChallenge(random: () => number): TextChallenge {
  const words = HANGMAN_WORDS.filter((word) => word.length >= 6);
  const word = words[Math.floor(random() * words.length)]!;

  return { prompt: scramble(word, random), answers: [word] };
}

type Riddle = Readonly<{ question: string; answers: readonly string[] }>;

export const RIDDLES: readonly Riddle[] = [
  { question: "Plus on en prend, plus on en laisse derrière soi. Qu'est-ce que c'est ?", answers: ["pas", "des pas", "les pas"] },
  { question: "Je suis plein de trous et pourtant je retiens l'eau. Qu'est-ce que je suis ?", answers: ["eponge", "une eponge", "l'eponge"] },
  { question: "Je parle sans bouche et j'entends sans oreilles. Je n'ai pas de corps, mais le vent me fait naître. Qui suis-je ?", answers: ["echo", "un echo", "l'echo"] },
  { question: "Qu'est-ce qui monte et ne descend jamais ?", answers: ["age", "l'age", "mon age", "votre age"] },
  { question: "Qu'est-ce qui a des dents mais ne mord pas ?", answers: ["peigne", "un peigne", "le peigne", "engrenage", "un engrenage"] },
  { question: "Qu'est-ce qui appartient à vous mais que les autres utilisent plus que vous ?", answers: ["prenom", "un prenom", "votre prenom", "nom", "votre nom", "mon prenom", "mon nom"] },
  { question: "J'ai des villes mais pas de maisons, des forêts mais pas d'arbres, de l'eau mais pas de poissons. Qui suis-je ?", answers: ["carte", "une carte", "la carte"] },
  { question: "Plus je sèche, plus je suis mouillée. Qui suis-je ?", answers: ["serviette", "une serviette", "la serviette"] },
  { question: "Qu'est-ce qui voyage tout autour du monde en restant dans son coin ?", answers: ["timbre", "un timbre", "le timbre"] },
  { question: "On me brise sans me toucher et sans me voir. Qui suis-je ?", answers: ["silence", "le silence", "un silence", "promesse", "une promesse", "la promesse"] },
  { question: "J'ai un cou mais pas de tête, deux bras mais pas de mains. Qu'est-ce que c'est ?", answers: ["chemise", "une chemise", "la chemise"] },
  { question: "Plus il y en a, moins on voit. Qu'est-ce que c'est ?", answers: ["obscurite", "l'obscurite", "noir", "le noir", "ombre", "l'ombre", "nuit", "la nuit", "brouillard", "le brouillard"] },
  { question: "Qu'est-ce qui a quatre pattes le matin, deux à midi et trois le soir ?", answers: ["homme", "l'homme", "un homme", "etre humain", "l'etre humain", "humain", "l'humain"] },
  { question: "Je vole sans ailes, je pleure sans yeux. Qui suis-je ?", answers: ["nuage", "un nuage", "le nuage"] },
];

export function makeRiddle(random: () => number): TextChallenge {
  const riddle = RIDDLES[Math.floor(random() * RIDDLES.length)]!;

  return { prompt: riddle.question, answers: riddle.answers };
}

/** Phrases de la course de frappe : courtes, sans ponctuation compliquée, pour que la vitesse soit le seul obstacle. */
export const TYPING_PHRASES: readonly string[] = [
  "le renard brun saute par dessus le chien paresseux",
  "portez ce vieux whisky au juge blond qui fume",
  "sakutina veille sur le serveur jour et nuit",
  "un chasseur sachant chasser sait chasser sans son chien",
  "il pleut des cordes sur la montagne endormie",
  "les petits ruisseaux font les grandes rivieres",
  "la fortune sourit aux audacieux qui tapent vite",
  "trois sorciers cuisinent des gateaux au citron",
  "le dragon dort sur son tresor au fond de la grotte",
  "chaque seconde compte quand on a le clavier sous les doigts",
];

export function makeTypingChallenge(random: () => number): TextChallenge {
  const phrase = TYPING_PHRASES[Math.floor(random() * TYPING_PHRASES.length)]!;

  return { prompt: phrase, answers: [phrase] };
}
