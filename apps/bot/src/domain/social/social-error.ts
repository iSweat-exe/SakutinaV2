/** Pourquoi une interaction ou un mariage est refusé : le service lève, la commande traduit en message. */
export type SocialErrorCode =
  | "module_disabled"
  | "action_disabled"
  | "marriage_disabled"
  | "self"
  | "already_married"
  | "target_married"
  | "not_married";

export class SocialError extends Error {
  constructor(readonly code: SocialErrorCode) {
    super(code);
    this.name = "SocialError";
  }
}
