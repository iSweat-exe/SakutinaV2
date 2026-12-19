/** D'où vient le droit d'être développeur : l'application Discord (équipe ou propriétaire), ou `DEVELOPER_IDS`. */
export type DeveloperSource = "application" | "env";

/** Name and picture as Discord shows them: what the panel displays for a task's assignee. */
export type DeveloperProfile = Readonly<{ displayName: string; avatarUrl: string | null }>;

/** The profile is only present once Discord has been asked: a failed lookup leaves the last stored one. */
export type DeveloperEntry = Readonly<{ discordId: string; source: DeveloperSource; profile?: DeveloperProfile }>;

/** Copie en base des développeurs : c'est ce que lisent les fonctions `panel_dev_*` pour ouvrir `/dev`. */
export interface DeveloperStore {
  /** Remplace l'ensemble : celui qui n'y figure plus perd son accès au panneau. Un profil absent ne change pas celui déjà stocké. */
  replace(entries: readonly DeveloperEntry[], at: Date): Promise<void>;
}
