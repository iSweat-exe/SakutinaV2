/**
 * Le journal des nouveautés : une entrée par version visible des utilisateurs ou des administrateurs, la plus récente
 * d'abord. C'est ce que le bot publie dans le salon choisi (une seule fois par serveur et par version), ce que montre
 * `/bot changelog` et ce que le panneau affiche. À écrire dans la même PR que le changement de version
 * (`apps/bot/package.json`) ; `test/domain/changelog/changelog.test.ts` vérifie que la version courante a son entrée.
 */
export type ChangelogEntry = Readonly<{
  version: string;
  /** Jour de sortie, `AAAA-MM-JJ`. */
  date: string;
  title: string;
  /** Les nouveautés, une phrase chacune. Du français, écrit pour des membres. */
  items: readonly string[];
}>;

export const CHANGELOG: readonly ChangelogEntry[] = [
  {
    version: "0.41.1",
    date: "2026-12-22",
    title: "Panel Polish Update",
    items: [
      "Panneau : les actions destructrices (supprimer, révoquer, bannir, réinitialiser, restaurer…) demandent de maintenir le bouton, à la souris comme au clavier.",
      "Panneau, page Phaethon : la fiche d'un membre peu fiable est réorganisée en trois onglets (profil, score, historique).",
      "Panneau, page « Verification » : les dernières vérifications affichent la photo de profil des membres.",
      "Panneau : la fenêtre « Settings » a un onglet « Language ». Le panneau reste pour l'instant en anglais.",
    ],
  },
  {
    version: "0.41.0",
    date: "2026-12-22",
    title: "Anti-Nuke, Roles & Auto-Mod Update",
    items: [
      "Nouvelle protection anti-nuke : le bot arrête un administrateur ou un bot qui supprime en masse des salons ou des rôles, bannit, crée des webhooks ou ajoute des bots, puis remet le serveur en état à partir de sa dernière sauvegarde. Les messages supprimés ne peuvent pas revenir. Elle est désactivée par défaut, seul le propriétaire du serveur la règle, et le bot a besoin des permissions « Voir les logs d'audit » et « Gérer les webhooks ».",
      "Nouvelles commandes `/role` (administrateurs) : donner un rôle à tout le serveur ou aux porteurs d'un autre rôle, donner un rôle temporaire, suivre et annuler l'opération. Les rôles aux permissions sensibles sont refusés.",
      "Menus de rôles : par réactions, boutons ou liste déroulante, avec plusieurs modes (ajouter ou retirer, ajouter seulement, retirer seulement, un seul à la fois), une limite par membre et des rôles temporaires.",
      "Nouvelles commandes `/mod tempmute`, `/mod tempban` et `/mod scheduled` : bannissements et mises en sourdine temporaires, à appliquer tout de suite ou plus tard, levés automatiquement.",
      "Auto-modération : filtres personnalisés par expression régulière, réglages par salon et par rôle, et sanctions graduées selon le nombre d'infractions (avertissement, sourdine, puis bannissement si un administrateur ajoute ce palier).",
      "Changements de comportement de l'auto-modération : le spam et les mentions de masse donnent d'abord un avertissement au lieu d'une sourdine immédiate ; la règle des liens vise désormais tous les membres non exemptés ; les invitations vers votre propre serveur sont autorisées.",
      "Panneau : nouveau design de toutes les pages, fenêtre « Settings » (thème, teinte, taille du texte, animations), page Anti-Nuke, nouvelle page d'accueil et documentation revue. Le thème est clair par défaut.",
    ],
  },
  {
    version: "0.40.1",
    date: "2026-12-21",
    title: "Moderation & Reliability Update",
    items: [
      "L'auto-modération s'applique désormais aussi aux messages modifiés (la règle anti-spam mise à part) : poster puis modifier ne permet plus de la contourner.",
      "Un message supprimé par l'auto-modération ne rapporte plus d'XP, ne compte plus dans l'activité et ne déclenche plus de réponse automatique ni d'automatisation.",
      "`/me forget` efface aussi vos données sur les serveurs que le bot a quittés, répond sans délai, et son message indique correctement ce qui est effacé : solde, actions et historique d'économie compris.",
      "Économie : un dépôt ou un retrait lancé en même temps qu'une autre opération ne la fait plus échouer.",
      "Une main de blackjack ne reste plus bloquée après une panne momentanée, et pendant un redémarrage du bot les nouvelles commandes et mises sont refusées pour qu'aucune pièce ne se perde.",
    ],
  },
  {
    version: "0.40.0",
    date: "2026-12-21",
    title: "Verification Studio Update",
    items: [
      "Panneau : vous pouvez maintenant créer un portail de vérification depuis la page « Verification » (titre, texte du bouton, salon et rôle) ; le bot publie le message dans les secondes qui suivent.",
      "Panneau : chaque portail affiche le nom et la couleur du rôle donné, et les dernières vérifications montrent le drapeau du pays.",
      "Panneau : la page « Verification » est mieux espacée, et la page que voit le membre pour se vérifier reprend le design du panneau, avec un écran « Verified » à la fin.",
    ],
  },
  {
    version: "0.39.0",
    date: "2026-12-21",
    title: "Anti-Bot Verification Update",
    items: [
      "Nouvelle commande `/verification create` (administrateurs) : publie dans un salon un bouton de vérification qui donne un rôle de votre choix au membre qui réussit un CAPTCHA.",
      "Le membre reçoit, dans le salon et visible de lui seul, un lien personnel à usage unique valable 10 minutes. La page web explique, avant tout, quelles données sont enregistrées, pourquoi, qui peut les lire et combien de temps ; continuer vaut acceptation de la politique de confidentialité et des conditions d'utilisation.",
      "Le bot repère à l'avance les comptes à risque : adresse IP (jamais gardée en clair), navigateur, comptes multiples sur la même connexion et antécédents de raid ou de bannissement sur les serveurs qui utilisent Sakutina. Si le score est élevé, le personnel est alerté avec le score et les types d'antécédents, sans nom de serveur ni identité ; personne n'est sanctionné automatiquement.",
      "Panneau : une page « Verification » liste vos portails (ouvrir ou fermer) et les dernières vérifications avec leur risque. Les données de vérification sont conservées un an.",
    ],
  },
  {
    version: "0.38.0",
    date: "2026-12-20",
    title: "Behaviour Profiles Update",
    items: [
      "Le profil type de chaque membre est désormais calculé sur dix traits mesurés (activité, vocal, ouverture aux autres, régularité, activité de nuit, stabilité d'identité, réactions, partage de médias, longueur des messages, rafales), comparés au reste du serveur, et non plus par une règle unique.",
      "Treize profils : membre central, contributeur écrit, contributeur vocal, contributeur de médias, fortement connecté, participant régulier, observateur, activité nocturne, interactions par réaction, activité par pics, nouvel arrivant, inactif et identité instable. Un second profil apparaît quand il est presque aussi marqué, et un indice de confiance dit combien de données soutiennent le profil.",
      "Panneau, page Phaethon : une section « Member profiles » montre la répartition des profils du serveur et, pour chacun, les membres dont le profil est le plus sûr ; le détail d'un membre affiche son profil, sa confiance et ses dix traits.",
      "`/phaethon profile` affiche le profil principal, le second profil et la confiance.",
    ],
  },
  {
    version: "0.37.1",
    date: "2026-12-20",
    title: "Reliability Details Update",
    items: [
      "Panneau, page Phaethon : un clic sur un membre peu fiable ouvre son détail (facteurs du score avec leurs points, photos de profil conservées, historique des pseudos, noms, arrivées et départs) et la page est mieux espacée.",
    ],
  },
  {
    version: "0.37.0",
    date: "2026-12-20",
    title: "Trust & Member Profiles Update",
    items: [
      "Chaque membre reçoit un score de fiabilité de 0 à 100, recalculé toutes les 30 minutes à partir de l'âge de son compte Discord, de son ancienneté, de son activité et de ses changements de nom ou d'avatar, avec un profil type (nouvel arrivant, inactif, identité instable, contributeur vocal ou écrit, fortement connecté, participant régulier ou observateur).",
      "Nouvelle commande `/phaethon watchlist` (administrateurs) : les membres sous 25/100, du moins fiable au plus fiable, avec les facteurs qui pèsent sur chaque score. Le score est une indication à vérifier, jamais un jugement.",
      "Panneau, page Phaethon : une section « Low reliability » liste ces mêmes membres avec leur profil type et les raisons de leur score.",
      "Le dossier d'un membre (`/phaethon profile`) affiche son score et son profil type, et sa chronologie garde désormais un an les anciens pseudos, noms, changements de bannière, arrivées et départs.",
      "Les photos de profil sont conservées en miniature pendant 90 jours pour retrouver d'anciennes photos ; `/me forget` les efface avec le reste.",
    ],
  },
  {
    version: "0.36.0",
    date: "2026-12-20",
    title: "Automation & Variables Update",
    items: [
      "Automatisations, dix nouveaux déclencheurs : un membre part ou est banni, entre ou sort d'un vocal, une réaction est ajoutée (émoji et salon au choix), un niveau est franchi, une quête ou un niveau de métier est atteint, un gain au casino, un achat en boutique.",
      "Automatisations, neuf nouvelles actions : envoyer un embed (titre, texte, pied de page, couleur, vignette avatar ou icône du serveur) dans un salon ou en message privé, envoyer un message privé, publier via un webhook sous un nom choisi, réagir à un message, l'épingler, créer un fil, renommer un salon, changer le pseudo d'un membre et verser des pièces.",
      "Verser des pièces se fait toujours depuis la réserve du serveur, dans la limite du budget de récompenses du jour : aucune pièce n'est créée, un membre ne reçoit qu'un versement par heure et par automatisation, et chaque versement est écrit dans le journal.",
      "Variables dans tous les textes d'une automatisation : le membre (`{user.level}`, `{user.balance}`, `{user.job}`, `{user.joined}`…), le serveur (`{server.members}`, `{server.boosts}`), la date et l'heure, et les données de l'événement (`{level}`, `{amount}`, `{emoji}`…).",
      "Syntaxe enrichie : valeur par défaut `{user.job|aucun}`, nombre aléatoire `{random:1-100}`, choix au hasard `{pick:a|b|c}` et texte conditionnel `{if:user.level>=10|vétéran|débutant}`.",
      "Panneau, éditeur d'automatisations : les nouveaux blocs et déclencheurs, un sélecteur de variables propre à chaque déclencheur, un aperçu du texte avec des valeurs d'exemple et trois modèles prêts à l'emploi (au revoir, récompense de niveau, épingler les messages étoilés).",
    ],
  },
  {
    version: "0.35.1",
    date: "2026-12-20",
    title: "Presence Icons Update",
    items: [
      "Panneau, page Presence : le classement des activités affiche l'icône de chaque jeu (une pastille avec les initiales quand le jeu n'en a pas, comme Spotify). Les icônes apparaissent au fur et à mesure que les jeux sont rejoués.",
    ],
  },
  {
    version: "0.35.0",
    date: "2026-12-19",
    title: "Community Engagement Update",
    items: [
      "Giveaways : `/giveaway start` lance un tirage au sort avec un bouton « Participer » (lot libre, plusieurs gagnants, rôle exigé en option). Le lot peut aussi être des pièces versées par la réserve du serveur, dans la limite du quart de la réserve. `/giveaway end`, `reroll` et `cancel` complètent la gestion.",
      "Anniversaires : `/birthday set` enregistre le vôtre (l'année est facultative), `/birthday view` montre les prochains du serveur. Les administrateurs choisissent le salon d'annonce et un rôle donné pendant la journée avec `/birthday config`.",
      "Starboard : `/starboard set` choisit un salon, un seuil et un emoji ; les messages les plus aimés y sont repostés, avec un lien vers l'original.",
      "Messages épinglés : `/sticky set` garde un message en bas d'un salon, remis à sa place après chaque nouveau message.",
      "`/me forget` efface aussi votre anniversaire et vos participations aux giveaways.",
    ],
  },
  {
    version: "0.34.0",
    date: "2026-12-19",
    title: "Profile Card Redesign Update",
    items: [
      "`/me card` change de look : bannière, avatar rond, niveau avec sa barre de progression, et vos messages, votre temps vocal, votre portefeuille et votre banque en un coup d'œil. Le partenaire s'affiche toujours quand vous êtes marié.",
    ],
  },
  {
    version: "0.33.1",
    date: "2026-12-19",
    title: "Automation Canvas Update",
    items: [
      "L'éditeur d'automatisations devient un espace de travail libre : placez vos blocs où vous voulez, reliez-les par des câbles, et branchez les conditions vers « vrai » ou « faux ».",
    ],
  },
  {
    version: "0.33.0",
    date: "2026-12-19",
    title: "Server Automations Update",
    items: [
      "Les administrateurs peuvent créer des automatisations pour leur serveur depuis le panneau (onglet Automation) : un déclencheur, des conditions, un délai éventuel et des actions comme envoyer un message ou donner un rôle.",
      "Les messages de pêche se suppriment tout seuls une minute après la fin de la partie, au lieu d'encombrer le salon.",
    ],
  },
  {
    version: "0.32.1",
    date: "2026-12-16",
    title: "Correctif de `/bug report`",
    items: ["`/bug report` fonctionne de nouveau, et les statistiques de ventes de la boutique ne risquent plus d'échouer."],
  },
  {
    version: "0.32.0",
    date: "2026-12-16",
    title: "Economy & Interactive Professions Update",
    items: [
      "Les métiers arrivent avec `/job` : choisissez Fermier ou Pêcheur, remplissez votre inventaire et revendez plus cher que ce que ça vous coûte.",
      "Fermier : achetez des graines (blé, maïs, orge…), plantez, attendez la pousse, récoltez et vendez.",
      "Pêcheur : lancez la ligne, attendez qu'un poisson morde puis cliquez vite pour le remonter ; neuf poissons de cinq raretés.",
      "Les prix varient selon l'offre et la demande de votre serveur : si tout le monde vend la même chose, son prix baisse et les autres montent.",
      "Nouvelle commande `/bug report` pour signaler un bug à l'équipe en quelques secondes.",
      "L'Activity s'ouvre sur un menu : Casino ou Aventure, où daily, work, quêtes, boutique, inventaire, bourse et métiers se gèrent sans commande.",
      "Machine à sous plus rapide et solde plus fiable dans l'Activity ; la version s'affiche discrètement en bas à droite.",
      "Le bot remplace l'ancienne annonce des nouveautés au lieu d'en empiler une nouvelle à chaque version.",
      "Panneau : courbe du NASDAQ sur la page Market, et le propriétaire du bot peut limiter les zones accessibles à chaque administrateur.",
    ],
  },
  {
    version: "0.31.0",
    date: "2026-12-13",
    title: "Prêt pour des milliers de serveurs",
    items: [
      "Le bot se répartit seul en plusieurs connexions à Discord (des « shards ») quand le nombre de serveurs grandit : rien ne change pour vous, mais il pourra accueillir bien plus de serveurs sans ralentir ni se couper.",
      "La page `/dev` du panneau gagne une page « Shards » : état, ping, serveurs et membres de chaque connexion, avec une alerte si l'une d'elles décroche.",
    ],
  },
  {
    version: "0.30.0",
    date: "2026-12-13",
    title: "Les tenues se voient",
    items: [
      "Dans l'Activity, les cadres, dos de cartes et jetons que portent les autres joueurs s'affichent à leur place dans tous les jeux (cadre autour de la photo, dos des cartes au poker et au blackjack, jetons au blackjack).",
      "L'équipe du bot reçoit un message privé quand la base approche de sa limite de 500 Mo ou qu'une erreur survient.",
    ],
  },
  {
    version: "0.29.0",
    date: "2026-12-13",
    title: "Le compteur infini",
    items: [
      "Un administrateur choisit un salon avec `/counting set` ou depuis l'onglet « Counter » du panneau : tout le monde y compte 1, 2, 3, 4… sans fin, et le premier message doit être 1.",
      "Un message qui ne suit pas l'ordre, ou qui n'est pas un nombre, est supprimé aussitôt. `/counting off` éteint le compteur.",
    ],
  },
  {
    version: "0.28.0",
    date: "2026-12-13",
    title: "Une boutique de cosmétiques dans l'Activity",
    items: [
      "Dans l'Activity, les cosmétiques de « Ma tenue » s'achètent avec les pièces du serveur, ou se débloquent à un certain niveau d'XP ; tes achats sont gardés par le bot (et effacés par `/me forget`).",
      "Les personnes qui développent le bot ont des cosmétiques uniques dans leur boutique.",
      "Lancée en dehors d'un serveur (messages privés, appel de groupe), l'Activity te demande à quel serveur lier ta partie.",
      "Seul dans le salon, un jeu se lance d'un clic (« Lancer ») ; Snake et Poker, qui demandent deux joueurs, sont fermés tant que tu es seul.",
      "Annuler le lobby après « C'est parti » ferme bien la partie au lieu de te laisser compté dedans ; le nom des joueurs ne déborde plus de sa place, la liste du salon n'est plus rognée au survol, et « Réglages » devient une icône.",
    ],
  },
  {
    version: "0.27.0",
    date: "2026-12-13",
    title: "Le développeur se remarque dans l'Activity",
    items: [
      "Dans l'Activity, le pseudo des personnes qui développent le bot (l'équipe de son application Discord) s'affiche en dégradé violet animé, avec de petites étincelles, partout où il apparaît : salon, tables, classements.",
    ],
  },
  {
    version: "0.26.0",
    date: "2026-12-12",
    title: "Un espace réservé à l'équipe du bot",
    items: [
      "Le bot sait désormais qui le développe (l'équipe de son application Discord) : le panneau ouvre à ces personnes, et à elles seules, une page `/dev` avec l'état du bot (version, ping, Render), le nombre de serveurs et d'utilisateurs, et la liste des derniers serveurs.",
      "La page `/dev` gagne un menu latéral et sept pages : erreurs du bot (les plus fréquentes en tête), tâches de fond avec alerte si l'une s'arrête, disponibilité sur 30 jours, commandes les plus utilisées et en échec, taille des serveurs, courbe de croissance et taille de la base face à la limite de 500 Mo.",
    ],
  },
  {
    version: "0.25.2",
    date: "2026-12-11",
    title: "Nouveaux noms de domaine",
    items: [
      "Le bot et son panneau d'administration changent d'adresse : le panneau est désormais sur `panel.sakutina.isweat.xyz`, et les liens du bot y mènent.",
    ],
  },
  {
    version: "0.25.1",
    date: "2026-12-11",
    title: "Un bot plus réactif aux heures de pointe",
    items: [
      "Les commandes qui prennent du temps (`/me quests`, `/me job`, `/me achievements`…) répondent plus vite : elles n'attendent plus l'écriture de la progression de tous les membres.",
      "Si une commande tarde, le bot l'accuse tout de suite en privé au lieu d'afficher « l'application ne répond pas ».",
      "Un membre ne peut plus lancer plus de trois commandes à la fois : la suivante est refusée avec un message, le temps que les précédentes finissent.",
      "L'XP des messages et les paris du casino s'écrivent avec beaucoup moins d'allers-retours vers la base ; sous forte charge, l'XP d'un message peut être ignorée plutôt que de ralentir les commandes.",
    ],
  },
  {
    version: "0.25.0",
    date: "2026-12-11",
    title: "Invitations, présence, variables et documentation",
    items: [
      "Invitations : le bot sait qui a invité qui. `/invites show` donne le compteur d'un membre (arrivés, toujours là, repartis), qui l'a invité et ses derniers invités ; `/invites top` donne le classement. Une page du panneau gère le classement et les remises à zéro.",
      "Messages personnalisés : les réponses acceptent des variables comme `${userBalance}`, `${userLevel}` ou `${userInvites}`, remplacées par les données du membre. La liste est dans le panneau.",
      "Quêtes de la communauté : l'objectif de la semaine suit la taille du serveur sans compter les bots.",
      "Panneau : une page Présence (temps en ligne, absent ou hors ligne, activités les plus jouées) et une documentation publique avec les conditions d'utilisation et la politique de confidentialité.",
      "`/config start` renvoie simplement vers le panneau et son guide de démarrage.",
      "Seule la dernière annonce de nouveautés reste affichée : le bot supprime la précédente.",
    ],
  },
  {
    version: "0.24.0",
    date: "2026-12-11",
    title: "Tickets, accueil, rôles, sondages et /config",
    items: [
      "Tickets : `/ticket panel` publie un bouton qui ouvre un salon privé avec l'équipe ; `/ticket close`, `add` et `remove` le gèrent. Les tickets fermés sont effacés après 30 jours, sans transcription.",
      "Accueil : rôles automatiques, message de bienvenue, message privé et message d'au revoir, réglés depuis le panneau.",
      "Panneaux de rôles : des boutons pour s'attribuer ou retirer des rôles, publiés par le bot depuis le panneau.",
      "Messages personnalisés : des réponses automatiques à un mot-clé, avec un délai entre deux réponses.",
      "`/poll create` lance un sondage Discord natif (jusqu'à 6 choix).",
      "`/config start` guide l'installation du bot, étape par étape.",
      "Auto-Mod : nouvelles règles majuscules et invitations, rôles exemptés et salon de journal, avec une page dédiée dans le panneau.",
    ],
  },
  {
    version: "0.23.1",
    date: "2026-12-11",
    title: "Casino : la mise maximale suit la réserve",
    items: [
      "Le réglage « mise maximale » du panneau disparaît : il ne servait à rien dès que la réserve du casino était plus basse.",
      "La mise maximale d'un jeu est son plafond propre, ou ce que la réserve du casino couvre si c'est moins. Le panneau l'affiche.",
    ],
  },
  {
    version: "0.23.0",
    date: "2026-12-11",
    title: "Poker et Dés dans l'Activity",
    items: [
      "Nouveau jeu : Poker Texas Hold'em, de 2 à 6 joueurs. Tapis de 200 à 1 000, blinds 5 et 10.",
      "Le casino ne prend qu'un rake de 5 % (30 au plus), seulement si le flop est distribué.",
      "Nouveau jeu : Dés, un lancer en 3D commun à la table. Chacun parie contre le casino.",
      "Nouvelles commandes /casino des (un pari sur deux dés) et /casino poker (une main contre la banque, ×1,9).",
    ],
  },
  {
    version: "0.22.0",
    date: "2026-12-11",
    title: "Activity : Snake Battle, 2 à 8 joueurs",
    items: [
      "Nouveau jeu dans l'Activity : Snake Battle. Jusqu'à 8 serpents s'affrontent sur la même grille, les bords téléportent, le dernier en vie gagne la manche.",
      "Chacun met la même mise dans la cagnotte (10, 25, 50 ou 100) ; le meilleur des 3 manches remporte tout, et une égalité parfaite partage la cagnotte. Quitter en pleine partie, c'est perdre sa mise.",
      "Bonus à garder (vitesse, taille +, taille −) et malus consommés tout de suite (ralenti, commandes inversées) apparaissent sur la grille. Flèches ou ZQSD pour tourner, Espace pour utiliser son bonus.",
      "On peut regarder une partie de Snake Battle en spectateur, comme les autres jeux. Sa carte « Nouveau » est sur la deuxième page de l'accueil.",
    ],
  },
  {
    version: "0.21.1",
    date: "2026-12-11",
    title: "Activity : « Salon » ferme la partie quand on est seul",
    items: [
      "Quand le dernier joueur quitte la table avec « Salon », même en pleine manche, la partie se ferme : sa main est jouée et payée, et le salon revient au vote au lieu d'afficher une partie fantôme.",
      "La musique démarre maintenant à 10 % par défaut (réglable dans Réglages).",
    ],
  },
  {
    version: "0.21.0",
    date: "2026-12-11",
    title: "Activity : de la musique de fond",
    items: [
      "L'Activity joue maintenant 4 musiques de fond, dans un ordre aléatoire et sans fin, dès ton premier clic.",
      "Les musiques ont été égalisées : aucune n'est plus forte qu'une autre au même volume, et chacune entre et sort en fondu.",
      "Le volume général, le volume Musique et le bouton Muet de l'écran Réglages la contrôlent.",
    ],
  },
  {
    version: "0.20.0",
    date: "2026-12-11",
    title: "Activity : le nouvel écran Réglages",
    items: [
      "Nouvel écran Réglages dans l'Activity : volume général, musique et effets (avec un bouton Muet chacun), langue et affichage.",
      "Les interrupteurs Secousses d'écran, Confettis et Animations réduites s'appliquent tout de suite à la table, à la roulette et à la machine à sous.",
      "Un aperçu permet d'essayer les réglages ; les sons eux-mêmes arrivent bientôt.",
      "En regardant un joueur, il n'est plus marqué « (toi) » et ne porte plus tes jetons ni ton cadre.",
    ],
  },
  {
    version: "0.19.2",
    date: "2026-12-11",
    title: "Événements aléatoires : les nouveaux jeux sortent enfin",
    items: [
      "Les serveurs qui avaient enregistré leurs événements avant l'arrivée des nouveaux jeux (drapeau, premier à réagir, quiz, suite, mots mélangés, devinette, frappe) ne les recevaient jamais : ils sont maintenant ajoutés, sauf pour ceux qui avaient choisi une liste personnalisée.",
      "Deux événements de suite ne sont plus jamais du même genre.",
    ],
  },
  {
    version: "0.19.1",
    date: "2026-12-11",
    title: "Activity : le tampon BUST est lisible",
    items: [
      "Au blackjack, le tampon « BUST » d'une main qui dépasse 21 affichait un grand rectangle rose vide ; il montre de nouveau son texte, à la bonne taille.",
    ],
  },
  {
    version: "0.19.0",
    date: "2026-12-11",
    title: "Activity : jouer seul, regarder, réglages",
    items: [
      "Dans l'Activity, le bouton « Seul » ouvre un jeu sans attendre la majorité du salon ; les autres peuvent ensuite le rejoindre.",
      "On peut regarder un joueur (bouton « Regarder » dans la liste du salon) ou la partie en cours : on voit son jeu en direct, sans pouvoir jouer, et on peut la rejoindre à tout moment.",
      "Un joueur qui n'a pas de quoi miser ne fait plus attendre la table de blackjack ni la roulette : la manche démarre dès que les autres ont misé.",
      "Nouvel écran « Réglages » : volume sonore et langue y sont préparés (les sons et l'anglais arriveront plus tard).",
    ],
  },
  {
    version: "0.18.0",
    date: "2026-12-10",
    title: "Images NSFW (module optionnel)",
    items: [
      "Nouvelles commandes /nsfw neko et /nsfw waifu : une image pour adultes tirée au hasard.",
      "Le module est fermé par défaut : un administrateur doit l'ouvrir dans le panneau, page Modules.",
      "Même ouvert, les commandes ne répondent que dans un salon marqué « soumis à une limite d'âge » (et dans ses fils).",
    ],
  },
  {
    version: "0.17.0",
    date: "2026-12-10",
    title: "La machine à sous dans l'Activity",
    items: [
      "La machine à sous est jouable dans l'Activity : vote « Machine à sous » au salon, choisis ta mise et tire le levier.",
      "Mêmes règles, mêmes probabilités, mêmes limites et même cagnotte que /casino slots : jouer dans l'Activity ne change rien aux gains.",
      "Chacun joue sa propre machine ; les gains du salon s'affichent à gauche quand les rouleaux se sont arrêtés.",
    ],
  },
  {
    version: "0.16.2",
    date: "2026-12-10",
    title: "Cadre et photo de profil à la table",
    items: ["Avec un cadre équipé, ta photo de profil reste affichée à la table de blackjack au lieu de ton initiale."],
  },
  {
    version: "0.16.1",
    date: "2026-12-10",
    title: "Photos de profil dans l'Activity",
    items: [
      "Les photos de profil Discord des membres s'affichent dans l'Activity (salon, table, roulette, classement) ; le croupier porte celle du bot.",
      "Ton portefeuille se met à jour en direct dans l'Activity : un /work ou un /daily fait pendant que tu joues apparaît en quelques secondes.",
      "Le compte à rebours du lancement ne saccade plus : son cercle se remplit de façon continue.",
    ],
  },
  {
    version: "0.16.0",
    date: "2026-12-10",
    title: "La roulette à plusieurs",
    items: [
      "La roulette est jouable dans l'Activity : vote « Roulette » au salon, puis pose tes jetons sur un numéro, une couleur, une douzaine ou une colonne.",
      "Tout le monde mise en même temps ; la bille part quand chacun est prêt (ou à la fin du compte à rebours) et le résultat s'affiche pour la table entière.",
      "Ta mise totale est débitée au moment de « Prêt » et remboursée si tu annules ou quittes avant le tirage.",
    ],
  },
  {
    version: "0.15.0",
    date: "2026-12-10",
    title: "Une nouvelle interface pour l'Activity",
    items: [
      "L'Activity a un nouveau décor : un salon où l'on vote pour le jeu (la majorité le lance), un compte à rebours, puis la table de blackjack, avec cartes animées, jetons, confettis et réactions en emoji.",
      "À la fin de chaque manche, un classement cumule les gains de la soirée à la table, et ton niveau s'affiche à côté de ton portefeuille.",
      "La table passe à 4 places ; les autres membres du salon regardent depuis la tribune et s'assoient à la manche suivante.",
      "« Ma tenue » : choisis le dos de tes cartes, tes jetons, ton tapis et ton cadre (visibles sur ton écran seulement ; certains se débloquent avec ton niveau).",
    ],
  },
  {
    version: "0.14.0",
    date: "2026-12-10",
    title: "Blackjack à plusieurs, dans une Activity Discord",
    items: [
      "Dans un salon vocal, lance l'Activity Sakutina (la manette de Discord) : une table de blackjack partagée, jusqu'à 5 joueurs contre le même croupier.",
      "Chacun mise, tire, reste ou double à son tour ; sans action pendant 30 secondes, ta main s'arrête d'elle-même.",
      "Mêmes règles, mêmes gains et mêmes limites de mise que `/casino blackjack` : jouer à plusieurs ne donne aucun avantage.",
      "Si tu quittes la table avant la donne, ta mise t'est rendue.",
    ],
  },
  {
    version: "0.13.1",
    date: "2026-12-10",
    title: "Événements aléatoires : plus de défi resté sans réponse",
    items: [
      "Après une mise à jour du bot, un défi en cours (calcul, pendu, quiz…) n'est plus laissé dans le salon sans que personne ne puisse le gagner : son message est supprimé au redémarrage.",
      "Un défi sans réponse disparaît à son échéance exacte (plus de message qui reste affiché sans réagir) et, si Discord refuse la suppression, le bot réessaie.",
    ],
  },
  {
    version: "0.13.0",
    date: "2026-12-10",
    title: "Journal des nouveautés",
    items: [
      "Le bot annonce chaque nouvelle version dans le salon choisi par les administrateurs, une seule fois.",
      "`/bot changelog` : relire les nouveautés de toutes les versions, page par page.",
      "Une page du panneau liste les anciennes nouveautés et règle l'annonce.",
    ],
  },
  {
    version: "0.12.0",
    date: "2026-12-10",
    title: "Métiers",
    items: [
      "Cinq métiers de 20 niveaux : orateur, chroniqueur, ouvrier, joueur et trader. Chaque niveau est un long défi chiffré.",
      "Un métier à la fois ; changer demande d'attendre quelques jours, et la progression de chaque métier est conservée.",
      "Chaque niveau rapporte de l'XP et des pièces de la réserve. `/me job` pour voir et choisir.",
    ],
  },
  {
    version: "0.11.0",
    date: "2026-12-10",
    title: "Quêtes",
    items: [
      "Chaque jour, 3 quêtes ; chaque semaine, 3 autres. `/me quests` montre l'avancement.",
      "Une quête de la communauté chaque semaine : quand tout le serveur y parvient, de l'argent entre dans la réserve, et le serveur le redistribue par ses salaires, ses niveaux et ses récompenses.",
      "Les quêtes se renouvellent à minuit, dans le fuseau du serveur.",
    ],
  },
  {
    version: "0.10.0",
    date: "2026-12-10",
    title: "Succès",
    items: [
      "33 succès, dont des secrets, à débloquer en écrivant, parlant, travaillant, jouant ou échangeant.",
      "`/me achievements` montre votre avancement et la part des membres qui a chaque succès.",
      "Chaque succès rapporte un peu d'XP et d'argent de la réserve.",
    ],
  },
  {
    version: "0.9.0",
    date: "2026-12-10",
    title: "XP et niveaux",
    items: [
      "Les messages, le temps en vocal et les réactions rapportent de l'XP, avec un gain qui diminue au fil de la journée.",
      "Chaque niveau franchi verse une petite part de la réserve du serveur.",
      "Les administrateurs retrouvent l'historique complet d'un membre dans le panneau.",
    ],
  },
];

/** Les chiffres d'une version `x.y.z`, pour les comparer. */
const parts = (version: string): number[] => version.split(".").map((part) => Number.parseInt(part, 10) || 0);

/** Négatif si `a` est plus ancienne que `b`, positif si elle est plus récente. */
export function compareVersions(a: string, b: string): number {
  const left = parts(a);
  const right = parts(b);

  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);

    if (difference !== 0) {
      return difference;
    }
  }

  return 0;
}

/** Les entrées jusqu'à `version` comprise, de la plus ancienne à la plus récente. */
export const entriesUpTo = (version: string, entries: readonly ChangelogEntry[] = CHANGELOG): readonly ChangelogEntry[] =>
  entries.filter((entry) => compareVersions(entry.version, version) <= 0).sort((a, b) => compareVersions(a.version, b.version));
