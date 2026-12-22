import type { RoleJobFailure, RoleJobStatus } from "@/domain/roles/role-types.ts";

const status: Readonly<Record<RoleJobStatus, string>> = {
  running: "Attribution en cours",
  done: "Attribution terminée",
  cancelled: "Attribution arrêtée",
  failed: "Attribution interrompue",
};

const failure: Readonly<Record<RoleJobFailure, string>> = {
  missing_role: "le rôle n'existe plus",
  unsafe_role: "le rôle a désormais des permissions sensibles ou se trouve au-dessus de celui du bot",
  missing_source: "le rôle de départ n'existe plus",
  discord: "Discord refuse les changements de rôle (permission « Gérer les rôles » ?)",
};

export const rolesMessages = {
  title: "Rôles",
  option: {
    role: "Le rôle à donner",
    source: "Donner le rôle à ceux qui ont ce rôle-ci",
    member: "Le membre",
    bots: "Inclure les bots (non par défaut)",
    duration: "Durée : 30m, 2h, 7d… (sans durée : pour de bon)",
  },
  description: {
    all: "Donner un rôle à tous les membres",
    members: "Donner un rôle à tous ceux qui ont un autre rôle",
    give: "Donner un rôle à un membre, pour un temps ou pour de bon",
    cancel: "Arrêter l'attribution de rôle en cours",
    list: "Voir l'attribution en cours et les rôles temporaires",
  },
  refusalTitle: "Rôle refusé",
  refusals: {
    everyone: "@everyone ne se donne pas : tout le monde l'a déjà.",
    managed: "Ce rôle est géré par Discord ou par une intégration : personne ne peut le donner.",
    sensitive: "Ce rôle a des permissions sensibles (administration, modération, gestion ou mention de tout le monde).",
    bot_permission: "Il me manque la permission « Gérer les rôles ».",
    bot_rank: "Ce rôle est au-dessus du mien : placez le rôle du bot plus haut dans la liste.",
    caller_rank: "Ce rôle est égal ou supérieur à votre rôle le plus haut.",
  },
  sameRole: "Le rôle à donner et le rôle de départ sont les mêmes.",
  durationTitle: "Durée illisible",
  duration: "Exemples : 30m, 2h, 7d. De 1 minute à 365 jours.",
  busyTitle: "Déjà en cours",
  busy: "Une attribution est déjà en cours sur ce serveur. Attendez sa fin ou arrêtez-la avec `/role cancel`.",
  nobodyTitle: "Personne à traiter",
  nobody: "Aucun membre ne correspond.",

  confirmTitle: "Confirmer l'attribution",
  confirmAll: (role: string, count: string) => `Donner ${role} à tous les membres (environ ${count}).`,
  confirmMembers: (role: string, source: string, count: string) => `Donner ${role} à tous ceux qui ont ${source} (environ ${count}).`,
  confirmBots: (included: boolean) => (included ? "Les bots sont inclus." : "Les bots sont exclus."),
  confirmDuration: (duration: string | null) =>
    duration ? `Le rôle sera retiré au bout de ${duration}. Ceux qui l'ont déjà pour de bon le gardent.` : "Le rôle est donné pour de bon.",
  confirmHint: "Le travail se fait en arrière-plan, au rythme que Discord autorise. `/role cancel` l'arrête.",
  confirmButton: "Lancer",
  abortButton: "Annuler",
  aborted: "Rien n'a été changé.",
  abortedTitle: "Attribution abandonnée",
  notAllowed: "Il faut être administrateur du serveur.",
  startedTitle: "Attribution lancée",
  started: "La progression s'affiche dans ce salon. `/role list` la donne aussi.",
  startedSilently: "Je ne peux pas écrire dans ce salon : suivez la progression avec `/role list`.",

  status: (value: RoleJobStatus) => status[value],
  failure: (value: RoleJobFailure) => failure[value],
  progress: {
    role: "Rôle",
    target: "Membres visés",
    everyone: "Tout le serveur",
    holders: (role: string) => `Ceux qui ont ${role}`,
    duration: "Durée",
    permanent: "Pour de bon",
    done: "Avancement",
    count: (processed: string, total: string) => `${processed} / ${total}`,
    result: "Résultat",
    counts: (added: string, skipped: string, failed: string) => `${added} rôles donnés · ${skipped} déjà en règle · ${failed} échecs`,
    reason: "Raison",
    stop: "Arrêter",
  },
  cancelledTitle: "Attribution arrêtée",
  cancelled: "Les rôles déjà donnés restent en place.",
  nothingToCancelTitle: "Rien à arrêter",
  nothingToCancel: "Aucune attribution n'est en cours sur ce serveur.",

  given: {
    title: "Rôle donné",
    permanent: (member: string, role: string) => `${member} a maintenant ${role}.`,
    temporary: (member: string, role: string, until: string) => `${member} a ${role} jusqu'au ${until}.`,
    alreadyTitle: "Rien à faire",
    already: (member: string, role: string) => `${member} a déjà ${role} pour de bon : une durée le lui retirerait.`,
    failedTitle: "Rôle non donné",
    failed: "Discord a refusé. Vérifiez la position du rôle du bot et sa permission « Gérer les rôles ».",
    goneTitle: "Membre introuvable",
    gone: "Ce membre n'est pas (ou plus) sur le serveur.",
  },

  list: {
    title: "Rôles temporaires",
    empty: "Aucun rôle temporaire en attente.",
    line: (role: string, member: string, end: string) => `${role} · ${member} · ${end}`,
    more: (count: string) => `Et ${count} autres.`,
    running: (role: string, processed: string, total: string) => `En cours : ${role}, ${processed} / ${total} membres.`,
  },

  reason: {
    command: (user: string) => `Donné par ${user}`,
  },
} as const;
