/** D'où vient le droit d'être développeur : l'application Discord (équipe ou propriétaire), ou `DEVELOPER_IDS`. */
export type DeveloperSource = "application" | "env";

export type DeveloperEntry = Readonly<{ discordId: string; source: DeveloperSource }>;

/** Copie en base des développeurs : c'est ce que lisent les fonctions `panel_dev_*` pour ouvrir `/dev`. */
export interface DeveloperStore {
  /** Remplace l'ensemble : celui qui n'y figure plus perd son accès au panneau. */
  replace(entries: readonly DeveloperEntry[], at: Date): Promise<void>;
}
