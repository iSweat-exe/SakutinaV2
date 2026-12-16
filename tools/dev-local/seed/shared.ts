/** Ce que partagent le peuplement principal et ses modules. */

/** Utilisateurs de démonstration : connexion en un clic sur /__dev. */
export const DEV_USERS = {
  owner: { id: "00000000-0000-4000-8000-000000000001", discordId: "900000000000000001", name: "Mika", username: "mika", role: "owner" },
  admin: { id: "00000000-0000-4000-8000-000000000002", discordId: "900000000000000002", name: "Aiko", username: "aiko", role: "admin" },
  /** L'administrateur suprême du panneau : seul à régler les permissions des autres (identifiant fixé par la base). */
  supreme: {
    id: "00000000-0000-4000-8000-000000000004",
    discordId: "1138590489176707093",
    name: "Reika",
    username: "reika",
    role: "admin",
  },
  stranger: {
    id: "00000000-0000-4000-8000-000000000003",
    discordId: "900000000000000003",
    name: "Visiteur",
    username: "visiteur",
    role: null,
  },
} as const;

export type DevUserKey = keyof typeof DEV_USERS;

export const memberId = (index: number) => String(100000000000000000n + BigInt(index));
