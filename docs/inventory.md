# Inventaire du dépôt

> Généré par `bun run inventory` — **ne pas modifier à la main**. `bun run verify` (et la CI) échouent si ce fichier est périmé.
> Il répond à « qu'est-ce qui existe déjà ? » sans lire tout le code. Les règles et le « pourquoi » sont dans [architecture.md](./architecture.md).

## Commandes Discord (144)

Rôle minimal par sous-commande ; `*` = option obligatoire. Ajouter : `bun run new command`.

| Commande | Rôle | Options | Fichier |
| --- | --- | --- | --- |
| `/economy balance` | member | member: membre | `apps/bot/src/discord/commands/economy/balance.ts` |
| `/economy work` | member | — | `apps/bot/src/discord/commands/economy/work.ts` |
| `/economy daily` | member | — | `apps/bot/src/discord/commands/economy/daily.ts` |
| `/economy deposit` | member | amount: entier, all: booléen | `apps/bot/src/discord/commands/economy/deposit.ts` |
| `/economy withdraw` | member | amount: entier, all: booléen | `apps/bot/src/discord/commands/economy/withdraw.ts` |
| `/economy history` | member | — | `apps/bot/src/discord/commands/economy/history.ts` |
| `/economy pay` | member | member*: membre, amount*: entier | `apps/bot/src/discord/commands/economy/pay.ts` |
| `/casino slots` | member | bet*: entier | `apps/bot/src/discord/commands/casino/slots.ts` |
| `/casino blackjack` | member | bet*: entier | `apps/bot/src/discord/commands/casino/blackjack.ts` |
| `/casino roulette` | member | bet*: entier, on*: texte, number: entier | `apps/bot/src/discord/commands/casino/roulette.ts` |
| `/casino coinflip` | member | bet*: entier, side*: texte | `apps/bot/src/discord/commands/casino/coinflip.ts` |
| `/casino dice` | member | bet*: entier, side*: texte, chance*: entier | `apps/bot/src/discord/commands/casino/dice.ts` |
| `/casino wheel` | member | bet*: entier | `apps/bot/src/discord/commands/casino/wheel.ts` |
| `/casino plinko` | member | bet*: entier, risk*: texte | `apps/bot/src/discord/commands/casino/plinko.ts` |
| `/casino des` | member | bet*: entier, spot*: texte | `apps/bot/src/discord/commands/casino/des.ts` |
| `/casino poker` | member | bet*: entier | `apps/bot/src/discord/commands/casino/poker.ts` |
| `/market view` | member | — | `apps/bot/src/discord/commands/market/view.ts` |
| `/market buy` | member | count*: entier | `apps/bot/src/discord/commands/market/buy.ts` |
| `/market sell` | member | count*: entier | `apps/bot/src/discord/commands/market/sell.ts` |
| `/market nasdaq` | member | — | `apps/bot/src/discord/commands/market/nasdaq.ts` |
| `/market nasdaq-buy` | member | count*: entier | `apps/bot/src/discord/commands/market/nasdaq.ts` |
| `/market nasdaq-sell` | member | count*: entier | `apps/bot/src/discord/commands/market/nasdaq.ts` |
| `/shop view` | member | — | `apps/bot/src/discord/commands/shop/view.ts` |
| `/shop buy` | member | item*: texte, quantity: entier | `apps/bot/src/discord/commands/shop/buy.ts` |
| `/shop sell` | member | item*: texte, quantity: entier | `apps/bot/src/discord/commands/shop/sell.ts` |
| `/player inventory` | member | member: membre | `apps/bot/src/discord/commands/player/inventory.ts` |
| `/player use` | member | item*: texte | `apps/bot/src/discord/commands/player/use.ts` |
| `/player gift` | member | member*: membre, item*: texte, quantity: entier | `apps/bot/src/discord/commands/player/gift.ts` |
| `/interact hug` | member | member: membre | `apps/bot/src/discord/commands/interact/interact.ts` |
| `/interact cuddle` | member | member: membre | `apps/bot/src/discord/commands/interact/interact.ts` |
| `/interact sleep` | member | member: membre | `apps/bot/src/discord/commands/interact/interact.ts` |
| `/interact confused` | member | member: membre | `apps/bot/src/discord/commands/interact/interact.ts` |
| `/interact blush` | member | member: membre | `apps/bot/src/discord/commands/interact/interact.ts` |
| `/interact think` | member | member: membre | `apps/bot/src/discord/commands/interact/interact.ts` |
| `/interact highfive` | member | member: membre | `apps/bot/src/discord/commands/interact/interact.ts` |
| `/interact bite` | member | member: membre | `apps/bot/src/discord/commands/interact/interact.ts` |
| `/interact shocked` | member | member: membre | `apps/bot/src/discord/commands/interact/interact.ts` |
| `/interact bleh` | member | member: membre | `apps/bot/src/discord/commands/interact/interact.ts` |
| `/interact bored` | member | member: membre | `apps/bot/src/discord/commands/interact/interact.ts` |
| `/interact nya` | member | member: membre | `apps/bot/src/discord/commands/interact/interact.ts` |
| `/interact pat` | member | member: membre | `apps/bot/src/discord/commands/interact/interact.ts` |
| `/interact angry` | member | member: membre | `apps/bot/src/discord/commands/interact/interact.ts` |
| `/interact kiss` | member | member: membre | `apps/bot/src/discord/commands/interact/interact.ts` |
| `/interact handshake` | member | member: membre | `apps/bot/src/discord/commands/interact/interact.ts` |
| `/interact cry` | member | member: membre | `apps/bot/src/discord/commands/interact/interact.ts` |
| `/interact lappillow` | member | member: membre | `apps/bot/src/discord/commands/interact/interact.ts` |
| `/interact blowkiss` | member | member: membre | `apps/bot/src/discord/commands/interact/interact.ts` |
| `/interact waifu` | member | member: membre | `apps/bot/src/discord/commands/interact/interact.ts` |
| `/interact laugh` | member | member: membre | `apps/bot/src/discord/commands/interact/interact.ts` |
| `/interact thumbsup` | member | member: membre | `apps/bot/src/discord/commands/interact/interact.ts` |
| `/interact shake` | member | member: membre | `apps/bot/src/discord/commands/interact/interact.ts` |
| `/interact yawn` | member | member: membre | `apps/bot/src/discord/commands/interact/interact.ts` |
| `/marry propose` | member | member*: membre | `apps/bot/src/discord/commands/marry/propose.ts` |
| `/marry divorce` | member | — | `apps/bot/src/discord/commands/marry/divorce.ts` |
| `/marry status` | member | member: membre | `apps/bot/src/discord/commands/marry/status.ts` |
| `/social stats` | member | member: membre | `apps/bot/src/discord/commands/social/stats.ts` |
| `/social top` | member | type: texte, action: texte | `apps/bot/src/discord/commands/social/top.ts` |
| `/social privacy` | member | allow: booléen | `apps/bot/src/discord/commands/social/privacy.ts` |
| `/social block` | member | member*: membre | `apps/bot/src/discord/commands/social/block.ts` |
| `/social unblock` | member | member*: membre | `apps/bot/src/discord/commands/social/unblock.ts` |
| `/social blocked` | member | — | `apps/bot/src/discord/commands/social/blocked.ts` |
| `/bot help` | member | — | `apps/bot/src/discord/commands/bot/help.ts` |
| `/bot changelog` | member | — | `apps/bot/src/discord/commands/bot/changelog.ts` |
| `/suggestion send` | member | text*: texte | `apps/bot/src/discord/commands/suggestion/send.ts` |
| `/nsfw neko` | member | — | `apps/bot/src/discord/commands/nsfw/nsfw.ts` |
| `/nsfw waifu` | member | — | `apps/bot/src/discord/commands/nsfw/nsfw.ts` |
| `/shop-admin add` | admin | — | `apps/bot/src/discord/commands/shop-admin/add.ts` |
| `/shop-admin edit` | admin | item*: texte | `apps/bot/src/discord/commands/shop-admin/edit.ts` |
| `/shop-admin remove` | admin | item*: texte | `apps/bot/src/discord/commands/shop-admin/remove.ts` |
| `/shop-admin stock` | admin | item*: texte, count: entier | `apps/bot/src/discord/commands/shop-admin/stock.ts` |
| `/shop-admin give` | admin | member*: membre, item*: texte, quantity: entier | `apps/bot/src/discord/commands/shop-admin/give.ts` |
| `/shop-admin take` | admin | member*: membre, item*: texte, quantity: entier | `apps/bot/src/discord/commands/shop-admin/give.ts` |
| `/me stats` | member | member: membre, days: entier | `apps/bot/src/discord/commands/tracking/stats.ts` |
| `/me xp` | member | — | `apps/bot/src/discord/commands/tracking/xp.ts` |
| `/me achievements` | member | — | `apps/bot/src/discord/commands/tracking/achievements.ts` |
| `/me quests` | member | — | `apps/bot/src/discord/commands/tracking/quests.ts` |
| `/me job` | member | choose: texte | `apps/bot/src/discord/commands/tracking/job.ts` |
| `/me card` | member | — | `apps/bot/src/discord/commands/profile/card.ts` |
| `/me forget` | member | — | `apps/bot/src/discord/commands/tracking/forgetme.ts` |
| `/info user` | member | member: membre | `apps/bot/src/discord/commands/general/userinfo.ts` |
| `/info avatar` | member | member: membre | `apps/bot/src/discord/commands/general/avatar.ts` |
| `/info ping` | member | — | `apps/bot/src/discord/commands/general/ping.ts` |
| `/server info` | member | — | `apps/bot/src/discord/commands/general/serverinfo.ts` |
| `/server leaderboard` | member | category*: texte, days: entier | `apps/bot/src/discord/commands/tracking/leaderboard.ts` |
| `/server channels` | admin | days: entier | `apps/bot/src/discord/commands/tracking/channels.ts` |
| `/server stats` | admin | days: entier | `apps/bot/src/discord/commands/tracking/serverstats.ts` |
| `/server inactive` | admin | days: entier | `apps/bot/src/discord/commands/tracking/inactive.ts` |
| `/server health` | admin | — | `apps/bot/src/discord/commands/administration/health.ts` |
| `/server treasury` | member | — | `apps/bot/src/discord/commands/general/treasury.ts` |
| `/server lockdown` | admin | — | `apps/bot/src/discord/commands/anti-raid/lockdown.ts` |
| `/server unlock` | admin | — | `apps/bot/src/discord/commands/anti-raid/unlock.ts` |
| `/server alerts` | admin | channel: salon, remove: booléen | `apps/bot/src/discord/commands/administration/alerts.ts` |
| `/mod warn` | moderator | member*: membre, reason*: texte | `apps/bot/src/discord/commands/moderation/warn.ts` |
| `/mod warnings` | moderator | member*: membre | `apps/bot/src/discord/commands/moderation/warnings.ts` |
| `/mod unwarn` | admin | id*: entier | `apps/bot/src/discord/commands/moderation/unwarn.ts` |
| `/mod timeout` | moderator | member*: membre, duration*: texte, reason*: texte | `apps/bot/src/discord/commands/moderation/timeout.ts` |
| `/mod untimeout` | moderator | member*: membre, reason: texte | `apps/bot/src/discord/commands/moderation/untimeout.ts` |
| `/mod kick` | moderator | member*: membre, reason*: texte | `apps/bot/src/discord/commands/moderation/kick.ts` |
| `/mod ban` | admin | member*: membre, reason*: texte, delete_days: entier | `apps/bot/src/discord/commands/moderation/ban.ts` |
| `/mod unban` | admin | user_id*: texte, reason: texte | `apps/bot/src/discord/commands/moderation/unban.ts` |
| `/mod purge` | moderator | count*: entier, member: membre | `apps/bot/src/discord/commands/moderation/purge.ts` |
| `/mod tempmute` | moderator | member*: membre, duration*: texte, reason*: texte, start_in: texte | `apps/bot/src/discord/commands/moderation/tempmute.ts` |
| `/mod tempban` | admin | member*: membre, duration*: texte, reason*: texte, start_in: texte, delete_days: entier | `apps/bot/src/discord/commands/moderation/tempban.ts` |
| `/mod scheduled` | moderator | cancel: entier | `apps/bot/src/discord/commands/moderation/scheduled.ts` |
| `/role all` | admin | role*: rôle, bots: booléen, duration: texte | `apps/bot/src/discord/commands/role/all.ts` |
| `/role members` | admin | source*: rôle, role*: rôle, bots: booléen, duration: texte | `apps/bot/src/discord/commands/role/members.ts` |
| `/role give` | admin | member*: membre, role*: rôle, duration: texte | `apps/bot/src/discord/commands/role/give.ts` |
| `/role cancel` | admin | — | `apps/bot/src/discord/commands/role/cancel.ts` |
| `/role list` | admin | — | `apps/bot/src/discord/commands/role/list.ts` |
| `/ticket panel` | admin | — | `apps/bot/src/discord/commands/ticket/panel.ts` |
| `/ticket close` | member | — | `apps/bot/src/discord/commands/ticket/close.ts` |
| `/ticket add` | member | member*: membre | `apps/bot/src/discord/commands/ticket/members.ts` |
| `/ticket remove` | member | member*: membre | `apps/bot/src/discord/commands/ticket/members.ts` |
| `/verification create` | admin | channel*: salon, role*: rôle, title: texte, label: texte | `apps/bot/src/discord/commands/verification/create.ts` |
| `/poll create` | member | question*: texte, option1*: texte, option2*: texte, option3: texte, option4: texte, option5: texte, option6: texte, hours: entier, multiple: booléen | `apps/bot/src/discord/commands/poll/create.ts` |
| `/invites show` | member | member: membre | `apps/bot/src/discord/commands/invites/show.ts` |
| `/invites top` | member | — | `apps/bot/src/discord/commands/invites/top.ts` |
| `/counting set` | admin | channel*: salon | `apps/bot/src/discord/commands/counting/set.ts` |
| `/counting off` | admin | — | `apps/bot/src/discord/commands/counting/off.ts` |
| `/sticky set` | admin | channel*: salon, text*: texte | `apps/bot/src/discord/commands/sticky/sticky.ts` |
| `/sticky remove` | admin | channel*: salon | `apps/bot/src/discord/commands/sticky/sticky.ts` |
| `/birthday set` | member | month*: entier, day*: entier, year: entier | `apps/bot/src/discord/commands/birthday/birthday.ts` |
| `/birthday remove` | member | — | `apps/bot/src/discord/commands/birthday/birthday.ts` |
| `/birthday view` | member | member: membre | `apps/bot/src/discord/commands/birthday/birthday.ts` |
| `/birthday config` | admin | channel: salon, role: rôle | `apps/bot/src/discord/commands/birthday/birthday.ts` |
| `/starboard set` | admin | channel*: salon, threshold: entier, emoji: texte | `apps/bot/src/discord/commands/starboard/starboard.ts` |
| `/starboard off` | admin | — | `apps/bot/src/discord/commands/starboard/starboard.ts` |
| `/giveaway start` | admin | prize*: texte, duration*: texte, winners: entier, coins: entier, role: rôle | `apps/bot/src/discord/commands/giveaway/giveaway.ts` |
| `/giveaway end` | admin | giveaway*: texte | `apps/bot/src/discord/commands/giveaway/giveaway.ts` |
| `/giveaway reroll` | admin | giveaway*: texte | `apps/bot/src/discord/commands/giveaway/giveaway.ts` |
| `/giveaway cancel` | admin | giveaway*: texte | `apps/bot/src/discord/commands/giveaway/giveaway.ts` |
| `/job list` | member | — | `apps/bot/src/discord/commands/job/list.ts` |
| `/job choose` | member | profession*: texte | `apps/bot/src/discord/commands/job/choose.ts` |
| `/job play` | member | profession: texte | `apps/bot/src/discord/commands/job/play.ts` |
| `/job inventory` | member | — | `apps/bot/src/discord/commands/job/inventory.ts` |
| `/job market` | member | — | `apps/bot/src/discord/commands/job/market.ts` |
| `/job sell` | member | item*: texte, quantity: entier | `apps/bot/src/discord/commands/job/sell.ts` |
| `/bug report` | member | — | `apps/bot/src/discord/commands/bug/report.ts` |
| `/config start` | admin | — | `apps/bot/src/discord/commands/config/start.ts` |
| `/phaethon profile` | admin | member*: membre | `apps/bot/src/discord/commands/phaethon/profile.ts` |
| `/phaethon search` | admin | — | `apps/bot/src/discord/commands/phaethon/search.ts` |
| `/phaethon compare` | admin | member_a*: membre, member_b*: membre | `apps/bot/src/discord/commands/phaethon/compare.ts` |
| `/phaethon activity` | admin | member: membre | `apps/bot/src/discord/commands/administration/activity.ts` |
| `/phaethon watchlist` | admin | — | `apps/bot/src/discord/commands/phaethon/watchlist.ts` |

## Événements Discord (29)

Ajouter : `bun run new event`.

| Événement | Une fois | Fichier |
| --- | --- | --- |
| `clientReady` | oui | `apps/bot/src/discord/events/ready.ts` |
| `messageCreate` | non | `apps/bot/src/discord/events/message-create.ts` |
| `messageUpdate` | non | `apps/bot/src/discord/events/message-update.ts` |
| `messageDelete` | non | `apps/bot/src/discord/events/message-delete.ts` |
| `messageDeleteBulk` | non | `apps/bot/src/discord/events/message-delete-bulk.ts` |
| `voiceStateUpdate` | non | `apps/bot/src/discord/events/voice-state-update.ts` |
| `guildMemberAdd` | non | `apps/bot/src/discord/events/guild-member-add.ts` |
| `guildMemberRemove` | non | `apps/bot/src/discord/events/guild-member-remove.ts` |
| `messageReactionAdd` | non | `apps/bot/src/discord/events/message-reaction-add.ts` |
| `guildMemberUpdate` | non | `apps/bot/src/discord/events/guild-member-update.ts` |
| `userUpdate` | non | `apps/bot/src/discord/events/user-update.ts` |
| `presenceUpdate` | non | `apps/bot/src/discord/events/presence-update.ts` |
| `interactionCreate` | non | `apps/bot/src/discord/events/interaction-create.ts` |
| `guildCreate` | non | `apps/bot/src/discord/events/guild-create.ts` |
| `guildUpdate` | non | `apps/bot/src/discord/events/guild-update.ts` |
| `guildDelete` | non | `apps/bot/src/discord/events/guild-delete.ts` |
| `roleCreate` | non | `apps/bot/src/discord/events/role-create.ts` |
| `roleUpdate` | non | `apps/bot/src/discord/events/role-update.ts` |
| `roleDelete` | non | `apps/bot/src/discord/events/role-delete.ts` |
| `guildBanAdd` | non | `apps/bot/src/discord/events/guild-ban-add.ts` |
| `guildBanRemove` | non | `apps/bot/src/discord/events/guild-ban-remove.ts` |
| `channelCreate` | non | `apps/bot/src/discord/events/channel-create.ts` |
| `channelUpdate` | non | `apps/bot/src/discord/events/channel-update.ts` |
| `channelDelete` | non | `apps/bot/src/discord/events/channel-delete.ts` |
| `emojiCreate` | non | `apps/bot/src/discord/events/emoji-create.ts` |
| `emojiUpdate` | non | `apps/bot/src/discord/events/emoji-update.ts` |
| `emojiDelete` | non | `apps/bot/src/discord/events/emoji-delete.ts` |
| `messageReactionRemove` | non | `apps/bot/src/discord/events/message-reaction-remove.ts` |
| `guildAuditLogEntryCreate` | non | `apps/bot/src/discord/events/guild-audit-log-entry-create.ts` |

## Migrations (86)

Les migrations font foi ; le dossier `schema/` (Drizzle) doit rester aligné (un test le vérifie). Ajouter : `bun run new migration`.

| Fichier | Rôle |
| --- | --- |
| `0001_init.sql` | Crée activity_daily, audit_event |
| `0002_economy.sql` | Crée economy_account, economy_ledger |
| `0003_tracking.sql` | Crée activity_channel_daily, activity_hourly, member_profile ; modifie activity_daily |
| `0004_daily_reward.sql` | modifie economy_account |
| `0005_phaethon.sql` | Phaéthon : relations, rythme, présence, jeux et identité. Uniquement des métadonnées : |
| `0006_moderation.sql` | Avertissements de modération. Conservés un an : contrairement à l'activité, ils servent de mémoire aux modérateurs. |
| `0007_panel_access.sql` | Accès du panneau web à la base. Le panneau (Vercel) lit la base avec la session Supabase |
| `0008_multi_server.sql` | Multi-serveur : le bot sert tous les serveurs qui l'invitent. |
| `0009_panel_guilds.sql` | Panneau multi-serveur : les serveurs que l'appelant peut gérer, et la fiche d'un serveur. |
| `0010_panel_economy.sql` | Panneau : économie d'un serveur. Lecture seule, réservée aux administrateurs du serveur. |
| `0011_economy_rules_and_identity.sql` | 1. Nom affiché et photo des membres (Top Holders, sanctions, avertissements du panneau). |
| `0012_moderation_panel.sql` | Panneau de modération : sanctions actives (mutes et bannissements), file d'actions du panneau vers le bot, |
| `0013_audit_names.sql` | Journal du tableau de bord : le nom et la photo des membres au lieu de bouts d'identifiants, et les actions de |
| `0014_treasury.sql` | Trésor du serveur : ce que le serveur garde au lieu de le détruire. Il reçoit la taxe des paiements et la |
| `0015_bank_interest.sql` | Intérêts de la banque. Le serveur choisit un taux par jour (en pour mille, 0 = désactivé, 50 au plus = 5 %) ; les |
| `0016_hourly_voice.sql` | Temps vocal par heure UTC : le graphique d'activité du panneau montre enfin le vocal, pas seulement les messages. |
| `0017_panel_casino.sql` | Casino : un administrateur ouvre ou ferme chaque jeu et règle sa mise maximale depuis le panneau. |
| `0018_closed_economy.sql` | Économie en circuit fermé (SB-CLE). Plus aucune pièce n'est créée à partir de rien : |
| `0019_panel_phaethon.sql` | Panneau : Phaéthon. Liste de surveillance, score de risque expliqué, dossier de chaque compte, et les décisions |
| `0020_panel_profiling.sql` | Panneau : Profiling. La fiche de chaque membre : nom, nom d'utilisateur, photo, rôles, date d'arrivée, messages et |
| `0021_anti_raid.sql` | Anti-raid. Le bot repère une rafale d'arrivées (fenêtre glissante, les comptes Discord récents comptent double), |
| `0022_modules_and_alerts.sql` | Modules et salon d'alertes. |
| `0023_shop.sql` | Boutique (shop) : catalogue par serveur, inventaire des membres, boosts et protections actifs. |
| `0024_panel_shop.sql` | Boutique : la page Shop du panneau (catalogue, ventes, inventaires des membres, réglages). |
| `0025_social.sql` | Social : interactions (/interact), mariage (/marry) et GIF. |
| `0026_panel_social.sql` | Panneau : Social. Réglages, actions ouvertes ou fermées, GIF du serveur et compteurs d'interactions. |
| `0027_social_extras.sql` | Social, suite : compteurs « donnés », vie privée (blocage, refus des interactions) et anniversaire de mariage. |
| `0028_community.sql` | Communauté : suggestions anonymes, vocaux temporaires, journal de messages. Chaque outil est réglé depuis le panneau |
| `0029_server_log.sql` | Journal du serveur : le journal de messages (0028) couvre désormais tout ce qui se passe sur le serveur, au choix précis. |
| `0030_casino_games.sql` | Casino : trois nouveaux jeux à issue immédiate, réglés comme les autres depuis le panneau (ouvert ou fermé, mise maximale). |
| `0031_random_events.sql` | Événements aléatoires du bot (pluie de pièces, pluie d'XP, défi de calcul, pendu) et points d'expérience. |
| `0032_nasdaq.sql` | Action Nasdaq : une entreprise du marché dont le cours est lu sur la bourse (l'ETF QQQ, qui suit le Nasdaq-100), pas |
| `0033_event_minigames.sql` | Événements aléatoires : trois mini-jeux de plus (mot mélangé, devinette, course de frappe). Les genres autorisés |
| `0034_event_minigames_2.sql` | Événements aléatoires : quatre mini-jeux de plus (devine le drapeau, premier à réagir, quiz à boutons, complète la |
| `0035_panel_activity_trend.sql` | Panneau : activité par période (24 h, 7 j, 30 j) avec la période précédente, pour les tendances. Lecture seule, |
| `0036_audit_actor_avatar.sql` | Panneau : la modération récente montre aussi la photo de qui a agi (`actor_avatar`), comme `target_avatar` pour le membre visé. |
| `0037_progression.sql` | Progression, lot 1 : XP gagnée en parlant, en vocal et en réagissant ; niveaux qui rapportent une part de la réserve ; |
| `0038_achievements.sql` | Progression, lot 2 : compteurs de jeu par membre, succès (avec leur pourcentage d'acquisition) et annonces. |
| `0039_quests.sql` | Quêtes (lot 3 de la progression). |
| `0040_jobs.sql` | Métiers (lot 4 de la progression). |
| `0041_changelog.sql` | Journal des nouveautés (lot 5 de la progression). |
| `0042_event_post.sql` | Le message de l'événement aléatoire en cours sur un serveur (au plus un). L'événement lui-même vit en mémoire : si le |
| `0043_nsfw_module.sql` | Module « images NSFW » (/nsfw) : interrupteur par serveur, fermé par défaut. |
| `0044_backfill_event_kinds.sql` | Les mini-jeux d'événements ajoutés après coup (0033, 0034) n'ont changé que la valeur par défaut de `kinds` : les |
| `0045_activity_room.sql` | Instantané des salons ouverts de l'Activity, écrit par le bot toutes les quelques secondes (l'état des tables |
| `0046_panel_activity_rooms.sql` | Panneau : salons de l'Activity ouverts en ce moment (jeu, phase, présents). Lecture seule, réservée aux administrateurs du serveur. |
| `0047_casino_drop_max_bet.sql` | Casino : la mise maximale par jeu n'est plus un réglage du serveur. La limite réelle était déjà le plus petit de deux |
| `0048_server_tools.sql` | Outils de serveur : tickets, accueil (onboarding), panneaux de rôles, messages personnalisés, auto-modération étendue. |
| `0049_invites_and_more.sql` | Compteur d'invitations par membre, nombre de membres humains, et message du journal des nouveautés. |
| `0050_panel_invites.sql` | Panneau : Invitations. Le classement des membres qui font venir du monde, et la remise à zéro des compteurs. |
| `0051_panel_presence.sql` | Panneau : Présence. Combien de temps les membres sont en ligne, absents, ne pas déranger ou hors ligne, jour par jour, et |
| `0052_bot_developer.sql` | Développeurs du bot : l'équipe (ou le propriétaire) de l'application Discord, plus `DEVELOPER_IDS`. C'est le bot qui |
| `0053_dev_overview_users.sql` | Page /dev : le nombre d'utilisateurs distincts, tous serveurs confondus (une personne présente sur deux serveurs ne |
| `0054_dev_telemetry.sql` | Télémétrie du bot pour la page /dev du panneau : erreurs, usage des commandes, tâches de fond, battement de cœur (un par |
| `0055_activity_cosmetic.sql` | Cosmétiques de l'Activity achetés par un membre sur un serveur (`item` = « emplacement:identifiant »). Effacés par /me forget. |
| `0056_counting.sql` | Compteur infini : un salon par serveur où les membres comptent 1, 2, 3… Aucun message n'est conservé : le bot relit |
| `0057_panel_counting.sql` | Les outils d'un serveur (suggestions, vocaux temporaires, journal, compteur infini) et les salons à choisir (textuels où le bot écrit, et vocaux). Sans réglage : tout coupé. |
| `0058_shard_health.sql` | Santé des shards pour la page /dev du panneau : une ligne par shard de la passerelle Discord (état, ping, serveurs, |
| `0059_professions.sql` | Métiers interactifs (ferme, pêche, et ceux à venir) : un membre débloque un métier (accès), joue pour obtenir des |
| `0060_bug_report.sql` | Rapports de bug envoyés par `/bug report` : une donnée soumise volontairement par l'utilisateur (titre, description, |
| `0061_panel_dev_bugs.sql` | Page /dev du panneau : les rapports de bug envoyés par `/bug report`. Réservé aux développeurs du bot (équipe de |
| `0062_nasdaq_candles.sql` | Historique du cours de l'action Nasdaq (page Market du panneau, même graphique en bougies que l'action Casino). |
| `0063_panel_permissions.sql` | Permissions du panneau, par administrateur. L'administrateur suprême (identifiant Discord ci-dessous) donne ou retire à |
| `0064_dev_todo.sql` | Page /dev « TODO » : le carnet de bugs et de tâches des développeurs du bot. Notes internes, tous serveurs confondus : aucune |
| `0065_supreme_dev_access.sql` | L'administrateur suprême a toujours accès à /dev, même s'il ne figure pas (encore) dans `bot_developer`. Le reste de |
| `0066_dev_todo_links.sql` | TODO des développeurs : dépendances entre tâches et développeur assigné (texte libre, facultatif). Notes internes : aucune |
| `0067_automations.sql` | Automatisations par serveur : le personnel d'un serveur compose, depuis le panneau, des flux « quand ceci, si cela, alors |
| `0068_automation_layout.sql` | Éditeur d'automatisations en canvas libre : chaque nœud garde sa position (`x`, `y`) et le déclencheur la sienne |
| `0069_panel_dev_embed_samples.sql` | Éditeur d'embeds (/dev/embeds) : les données de l'appelant lui-même, serveur par serveur, pour que l'aperçu montre son |
| `0070_dev_todo_assignee_size_deadline.sql` | TODO des développeurs : l'assigné devient un vrai compte Discord de l'équipe (`assignee_discord_id`), chaque tâche a une |
| `0071_engagement.sql` | Messages épinglés (sticky), anniversaires, starboard et giveaways. Réglages et données par serveur (guild_id). |
| `0072_presence_game_icons.sql` | Icône des jeux du panneau (page Presence) : le bot retient désormais l'identifiant d'application Discord de l'activité |
| `0073_automation_triggers_actions.sql` | Automatisations : plus de déclencheurs, plus d'actions, des textes à variables. |
| `0074_panel_phaethon_trust.sql` | Phaéthon : score de fiabilité (0 à 100, bas = peu fiable) et profil type de chaque membre, plus l'historique long |
| `0075_panel_phaethon_member_history.sql` | Panneau : l'historique conservé d'un membre (changements de pseudo, de nom, d'avatar, arrivées et départs, et les |
| `0076_phaethon_behavior_profile.sql` | Phaéthon : profil comportemental. `profile` devient le profil principal (treize profils mesurés sur dix traits, |
| `0077_verification.sql` | Vérification anti-bot. Le personnel crée un portail (un bouton dans un salon) ; le membre qui clique reçoit un lien |
| `0078_panel_verification.sql` | Panneau : vérification anti-bot. Le personnel voit ses portails et les vérifications récentes (membre, date, score de |
| `0079_verification_from_panel.sql` | Vérification anti-bot : créer un portail depuis le panneau. Le panneau n'a aucun accès à Discord : il écrit un portail |
| `0080_bot_instance_lease.sql` | Which bot process may connect to Discord. During a deployment the old and the new instance run side by side: the new one |
| `0081_temporary_and_mass_roles.sql` | Rôles temporaires et attributions de masse. |
| `0082_self_role_menus.sql` | Self-role menus: reactions, buttons or a dropdown, an assignment mode, a limit per member and a duration per role. A new |
| `0083_anti_nuke.sql` | Anti-nuke : protection contre un administrateur ou un bot qui détruit le serveur, avec restauration. |
| `0085_temporary_moderation.sql` | Modération temporaire : mutes et bannissements programmés, et levée automatique des bannissements temporaires. |
| `0086_automod_ladder_filters.sql` | Auto-moderation: per-rule settings, custom regex filters, sanction ladder and offences. |
| `0087_panel_dev_verifications.sql` | Page /dev/verifications : les réussites au CAPTCHA, tous serveurs confondus, avec les signaux derrière leur score. |

## Tables (138)

Après application de toutes les migrations. RLS activé sans politique : seules les fonctions `panel_*` et le bot y accèdent. Clé primaire en **gras**.

### `achievement_unlock`

- **guild_id** : text
- **member_id** : text
- **achievement_id** : text
- unlocked_at : timestamp with time zone

### `activity_channel_daily`

- **guild_id** : text
- **member_id** : text
- **channel_id** : text
- **day** : date
- messages : integer
- voice_seconds : integer

### `activity_cosmetic`

- **guild_id** : text
- **member_id** : text
- **item** : text
- created_at : timestamp with time zone

### `activity_daily`

- **guild_id** : text
- **member_id** : text
- **day** : date
- messages : integer
- voice_seconds : integer
- joins : integer
- attributed_invites : integer
- characters : integer
- replies : integer
- attachments : integer
- mentions : integer
- reactions_given : integer
- reactions_received : integer
- leaves : integer

### `activity_hourly`

- **guild_id** : text
- **day** : date
- **hour** : smallint
- messages : integer
- voice_seconds : integer

### `activity_monthly`

- **guild_id** : text
- **member_id** : text
- **month** : text
- active_days : integer
- messages : integer
- characters : integer
- replies : integer
- attachments : integer
- mentions : integer
- reactions_given : integer
- reactions_received : integer
- voice_seconds : integer
- joins : integer
- leaves : integer
- attributed_invites : integer

### `activity_room`

- **guild_id** : text
- **channel_id** : text
- game : text, nullable
- phase : text
- members : integer
- players : integer
- spectators : integer
- opened_at : timestamp with time zone
- updated_at : timestamp with time zone

### `anti_nuke_command`

- **id** : uuid
- guild_id : text
- action : text
- requested_by : text
- requested_at : timestamp with time zone
- status : text
- processed_at : timestamp with time zone, nullable
- error : text, nullable

### `anti_nuke_id_map`

- **guild_id** : text
- **old_id** : text
- new_id : text
- created_at : timestamp with time zone

### `anti_nuke_incident`

- **id** : uuid
- guild_id : text
- trigger_kind : text
- opened_at : timestamp with time zone
- stopped_at : timestamp with time zone
- last_event_at : timestamp with time zone
- closed_at : timestamp with time zone, nullable
- resolved_at : timestamp with time zone, nullable
- snapshot_id : uuid, nullable

### `anti_nuke_incident_actor`

- **id** : bigint
- incident_id : uuid
- guild_id : text
- actor_id : text, nullable
- name : text, nullable
- bot : boolean
- outcome : text

### `anti_nuke_incident_item`

- **id** : bigint
- incident_id : uuid
- guild_id : text
- kind : text
- target_id : text
- member_id : text, nullable
- name : text, nullable

### `anti_nuke_incident_log`

- **id** : bigint
- incident_id : uuid
- guild_id : text
- at : timestamp with time zone
- code : text
- data : jsonb

### `anti_nuke_restore`

- **id** : uuid
- guild_id : text
- incident_id : uuid, nullable
- snapshot_id : uuid
- requested_by : text, nullable
- full_restore : boolean
- restore_channels : boolean
- restore_roles : boolean
- restore_bans : boolean
- restore_server : boolean
- status : text
- cursor : text, nullable
- restored_channels : integer
- restored_roles : integer
- unbanned : integer
- failed : integer
- not_before : timestamp with time zone
- created_at : timestamp with time zone
- finished_at : timestamp with time zone, nullable

### `anti_nuke_settings`

- **guild_id** : text
- enabled : boolean
- response : text
- auto_restore : boolean
- restore_channels : boolean
- restore_roles : boolean
- restore_bans : boolean
- restore_server : boolean
- limit_channels : integer
- limit_roles : integer
- limit_members : integer
- limit_webhooks : integer
- limit_bots : integer
- trusted_ids : ARRAY
- missing_permissions : ARRAY
- attempted_at : timestamp with time zone, nullable
- updated_at : timestamp with time zone

### `anti_nuke_snapshot`

- **id** : uuid
- guild_id : text
- created_at : timestamp with time zone
- taken_at : timestamp with time zone
- hash : text
- channel_count : integer
- role_count : integer
- data : jsonb

### `anti_nuke_snapshot_holder`

- **snapshot_id** : uuid
- guild_id : text
- **role_id** : text
- **member_id** : text

### `anti_nuke_snapshot_overwrite`

- **snapshot_id** : uuid
- guild_id : text
- **channel_id** : text
- **member_id** : text
- allow : text
- deny : text

### `anti_nuke_staff`

- **guild_id** : text
- **member_id** : text
- name : text
- bot : boolean

### `audit_event`

- **id** : uuid
- action : text
- guild_id : text
- occurred_at : timestamp with time zone
- actor_id : text, nullable
- target_id : text, nullable
- metadata : jsonb

### `automation`

- **id** : uuid
- guild_id : text
- name : text
- enabled : boolean
- trigger_kind : text
- graph : jsonb
- node_count : integer
- schedule_minutes : integer, nullable
- next_run_at : timestamp with time zone, nullable
- run_count : integer
- last_run_at : timestamp with time zone, nullable
- created_by : text
- updated_by : text
- created_at : timestamp with time zone
- updated_at : timestamp with time zone

### `automation_run`

- **id** : uuid
- guild_id : text
- automation_id : uuid
- node_id : text
- member_id : text, nullable
- context : jsonb
- depth : integer
- run_at : timestamp with time zone
- created_at : timestamp with time zone

### `automod_daily`

- **guild_id** : text
- **day** : date
- checked : integer

### `automod_filter`

- **id** : integer
- guild_id : text
- name : text
- pattern : text
- channel_mode : text
- channel_ids : ARRAY
- role_mode : text
- role_ids : ARRAY
- action : text
- enabled : boolean
- error : text, nullable
- created_at : timestamp with time zone

### `automod_offence`

- **id** : integer
- guild_id : text
- member_id : text
- rule : text
- filter_id : integer, nullable
- channel_id : text
- outcome : text
- minutes : integer, nullable
- ladder : boolean
- created_at : timestamp with time zone

### `bot_command_stat`

- **day** : date
- **command** : text
- ok : integer
- failed : integer
- total_ms : bigint

### `bot_developer`

- **discord_id** : text
- source : text
- synced_at : timestamp with time zone
- display_name : text, nullable
- avatar_url : text, nullable

### `bot_error`

- **id** : bigint
- occurred_at : timestamp with time zone
- source : text
- name : text
- guild_id : text, nullable
- message : text

### `bot_growth_daily`

- **day** : date
- guilds : integer
- members : integer
- unique_users : integer
- db_bytes : bigint, nullable

### `bot_guild`

- **guild_id** : text
- name : text
- icon : text, nullable
- banner : text, nullable
- owner_id : text
- member_count : integer
- joined_at : timestamp with time zone
- updated_at : timestamp with time zone
- human_count : integer, nullable

### `bot_heartbeat`

- **minute** : timestamp with time zone
- ping_ms : integer, nullable
- memory_mb : integer

### `bot_instance_lease`

- **name** : text
- holder : text
- expires_at : timestamp with time zone

### `bot_job_run`

- **job** : text
- interval_seconds : integer
- last_started_at : timestamp with time zone
- last_finished_at : timestamp with time zone
- last_duration_ms : integer
- last_ok : boolean
- last_error : text, nullable
- runs : bigint
- failures : bigint

### `bot_shard`

- **shard_id** : integer
- status : text
- ping_ms : integer, nullable
- guilds : integer
- members : integer
- disconnects : integer
- ready_at : timestamp with time zone, nullable
- updated_at : timestamp with time zone

### `bug_report`

- **id** : uuid
- guild_id : text
- user_id : text
- area : text
- title : text
- description : text
- steps : text, nullable
- app_version : text, nullable
- status : text
- created_at : timestamp with time zone
- resolved_at : timestamp with time zone, nullable
- resolved_by : text, nullable

### `casino_entry`

- seq : bigint
- **id** : uuid
- guild_id : text
- pool : text
- amount : bigint
- reason : text
- member_id : text, nullable
- created_at : timestamp with time zone

### `casino_fund`

- **guild_id** : text
- balance : bigint
- jackpot : bigint
- shares : bigint
- server_shares : bigint
- day : date, nullable
- day_start : bigint
- day_net : bigint
- week_net : bigint
- carried_loss : bigint
- updated_at : timestamp with time zone

### `catalog_entry`

- **kind** : text
- **id** : text
- sort : integer
- data : jsonb

### `changelog_entry`

- **version** : text
- released_on : date
- title : text
- items : jsonb
- sort : integer

### `changelog_posted`

- **guild_id** : text
- **version** : text
- posted_at : timestamp with time zone
- channel_id : text, nullable
- message_id : text, nullable

### `changelog_settings`

- **guild_id** : text
- enabled : boolean
- channel_id : text, nullable
- updated_at : timestamp with time zone

### `community_contribution`

- **guild_id** : text
- **week_start** : date
- **member_id** : text
- amount : bigint

### `community_quest`

- **guild_id** : text
- **week_start** : date
- quest_id : text
- goal : bigint
- progress : bigint
- done_at : timestamp with time zone, nullable
- minted : bigint

### `counting_settings`

- **guild_id** : text
- channel_id : text
- updated_at : timestamp with time zone

### `custom_message`

- **id** : uuid
- guild_id : text
- name : text
- trigger : text
- match_kind : text
- response : text
- enabled : boolean
- cooldown_seconds : integer
- created_at : timestamp with time zone

### `dev_todo`

- **id** : uuid
- title : text
- description : text, nullable
- status : text
- priority : text
- created_by : text
- updated_by : text
- created_at : timestamp with time zone
- updated_at : timestamp with time zone
- depends_on : ARRAY
- assignee_discord_id : text, nullable
- size : text
- deadline : timestamp with time zone, nullable
- reminded_24h_at : timestamp with time zone, nullable
- reminded_1h_at : timestamp with time zone, nullable
- reminded_late_at : timestamp with time zone, nullable

### `economy_account`

- **guild_id** : text
- **member_id** : text
- wallet : bigint
- bank : bigint
- last_work_at : timestamp with time zone, nullable
- created_at : timestamp with time zone
- updated_at : timestamp with time zone
- last_daily_at : timestamp with time zone, nullable
- daily_streak : integer
- casino_shares : bigint
- nasdaq_shares : bigint

### `economy_ledger`

- seq : bigint
- **id** : uuid
- guild_id : text
- member_id : text
- kind : text
- amount : bigint
- wallet_after : bigint
- bank_after : bigint
- reason : text
- idempotency_key : text
- created_at : timestamp with time zone

### `economy_week_run`

- **guild_id** : text
- **week** : date
- members_taxed : integer
- threshold : bigint
- wealth_tax : bigint
- profit : bigint
- dividends : bigint
- casino_tax : bigint
- carried_loss : bigint
- created_at : timestamp with time zone

### `engagement_settings`

- **guild_id** : text
- starboard_channel_id : text, nullable
- starboard_threshold : integer
- starboard_emoji : text
- birthday_channel_id : text, nullable
- birthday_role_id : text, nullable
- updated_at : timestamp with time zone

### `event_post`

- **guild_id** : text
- channel_id : text
- message_id : text
- created_at : timestamp with time zone

### `giveaway`

- **id** : uuid
- guild_id : text
- channel_id : text
- message_id : text, nullable
- host_id : text
- prize : text
- coins : bigint
- winners : smallint
- required_role_id : text, nullable
- ends_at : timestamp with time zone
- status : text
- winner_ids : ARRAY
- created_at : timestamp with time zone

### `giveaway_entry`

- **giveaway_id** : uuid
- guild_id : text
- **member_id** : text
- created_at : timestamp with time zone

### `guild_category`

- **guild_id** : text
- **category_id** : text
- name : text
- position : integer

### `guild_channel`

- **guild_id** : text
- **channel_id** : text
- name : text
- category : text, nullable
- position : integer

### `guild_manager`

- **guild_id** : text
- **member_id** : text

### `guild_role`

- **guild_id** : text
- **role_id** : text
- name : text
- color : integer
- position : integer
- assignable : boolean

### `guild_settings`

- **guild_id** : text
- admin_role_ids : ARRAY
- moderator_role_ids : ARRAY
- alert_channel_id : text, nullable
- updated_at : timestamp with time zone
- currency_name : text
- starting_balance : integer
- transfer_tax_percent : integer
- automod_spam : boolean
- automod_links : boolean
- automod_words : boolean
- automod_mentions : boolean
- banned_words : ARRAY
- default_mute_minutes : integer
- bank_interest_permille : integer
- casino_slots_enabled : boolean
- casino_blackjack_enabled : boolean
- casino_roulette_enabled : boolean
- casino_coinflip_enabled : boolean
- salary_budget_permille : integer
- wealth_tax_permille : integer
- idle_tax_permille : integer
- antiraid_enabled : boolean
- antiraid_join_threshold : integer
- antiraid_window_seconds : integer
- antiraid_min_account_age_days : integer
- antiraid_action : text
- antiraid_lock_channels : boolean
- antiraid_alert : boolean
- antiraid_raise_verification : boolean
- casino_enabled : boolean
- phaethon_enabled : boolean
- profiling_enabled : boolean
- casino_dice_enabled : boolean
- casino_wheel_enabled : boolean
- casino_plinko_enabled : boolean
- nsfw_enabled : boolean
- automod_caps : boolean
- automod_invites : boolean
- automod_exempt_role_ids : ARRAY
- automod_log_channel_id : text, nullable
- automod_rules : jsonb
- automod_ladder : jsonb, nullable
- automod_window_hours : integer

### `guild_treasury`

- **guild_id** : text
- balance : bigint
- updated_at : timestamp with time zone
- salary_day : date, nullable
- salary_budget : bigint, nullable
- salary_paid : bigint
- salary_active : integer

### `guild_voice_channel`

- **guild_id** : text
- **channel_id** : text
- name : text
- category : text, nullable
- position : integer

### `identity_event`

- **id** : uuid
- guild_id : text
- member_id : text
- kind : text
- old_value : text, nullable
- new_value : text, nullable
- occurred_at : timestamp with time zone

### `interest_run`

- **guild_id** : text
- **day** : date
- members : integer
- wanted : bigint
- paid : bigint
- created_at : timestamp with time zone

### `invite_join`

- **guild_id** : text
- **member_id** : text
- inviter_id : text, nullable
- code : text, nullable
- joined_at : timestamp with time zone
- left_at : timestamp with time zone, nullable

### `market_candle`

- **guild_id** : text
- **period** : text
- **bucket** : timestamp with time zone
- open : bigint
- high : bigint
- low : bigint
- close : bigint
- volume : bigint

### `market_quote`

- **symbol** : text
- price_cents : bigint
- previous_close_cents : bigint, nullable
- source : text
- fetched_at : timestamp with time zone

### `market_quote_candle`

- **symbol** : text
- **period** : text
- **bucket** : timestamp with time zone
- open : bigint
- high : bigint
- low : bigint
- close : bigint

### `marriage`

- **id** : uuid
- member_a : text
- member_b : text
- married_at : timestamp with time zone
- anniversary_notified_year : integer, nullable

### `marriage_member`

- **member_id** : text
- marriage_id : uuid

### `member_birthday`

- **guild_id** : text
- **member_id** : text
- month : smallint
- day : smallint
- year : smallint, nullable
- last_celebrated : date, nullable
- role_given : boolean
- created_at : timestamp with time zone

### `member_effect`

- **guild_id** : text
- **member_id** : text
- **kind** : text
- percent : integer
- expires_at : timestamp with time zone

### `member_hour_daily`

- **guild_id** : text
- **member_id** : text
- **day** : date
- **hour** : smallint
- messages : integer

### `member_job`

- **guild_id** : text
- **member_id** : text
- **job_id** : text
- level : integer
- progress : bigint
- updated_at : timestamp with time zone

### `member_job_choice`

- **guild_id** : text
- **member_id** : text
- job_id : text
- chosen_at : timestamp with time zone

### `member_profile`

- **guild_id** : text
- **member_id** : text
- first_seen_at : timestamp with time zone
- joined_at : timestamp with time zone, nullable
- left_at : timestamp with time zone, nullable
- last_active_at : timestamp with time zone, nullable
- display_name : text, nullable
- avatar : text, nullable
- username : text, nullable
- role_names : ARRAY

### `member_quest`

- **guild_id** : text
- **member_id** : text
- **period** : text
- **period_start** : date
- **quest_id** : text
- goal : bigint
- progress : bigint
- done_at : timestamp with time zone, nullable

### `member_stat`

- **guild_id** : text
- **member_id** : text
- **metric** : text
- value : bigint
- updated_at : timestamp with time zone

### `member_xp`

- **guild_id** : text
- **member_id** : text
- xp : integer
- updated_at : timestamp with time zone
- rewarded_level : integer

### `message_log_settings`

- **guild_id** : text
- enabled : boolean
- channel_id : text, nullable
- updated_at : timestamp with time zone
- log_events : ARRAY

### `moderation_command`

- **id** : uuid
- guild_id : text
- sanction_id : integer, nullable
- requested_by : text
- requested_at : timestamp with time zone
- status : text
- processed_at : timestamp with time zone, nullable
- error : text, nullable
- action : text
- member_id : text, nullable
- reason : text, nullable

### `moderation_sanction`

- **id** : integer
- guild_id : text
- member_id : text
- kind : text
- moderator_id : text, nullable
- reason : text
- created_at : timestamp with time zone
- ends_at : timestamp with time zone, nullable
- revoked_at : timestamp with time zone, nullable
- revoked_by : text, nullable
- lift_attempts : integer
- lift_after : timestamp with time zone, nullable

### `moderation_scheduled`

- **id** : integer
- guild_id : text
- member_id : text
- kind : text
- reason : text
- requested_by : text
- source : text
- delete_days : integer
- requested_at : timestamp with time zone
- starts_at : timestamp with time zone
- ends_at : timestamp with time zone, nullable
- status : text
- attempts : integer
- next_attempt_at : timestamp with time zone
- processed_at : timestamp with time zone, nullable
- error : text, nullable

### `moderation_warning`

- **id** : integer
- guild_id : text
- member_id : text
- moderator_id : text
- reason : text
- created_at : timestamp with time zone

### `onboarding_settings`

- **guild_id** : text
- welcome_enabled : boolean
- welcome_channel_id : text, nullable
- welcome_message : text
- farewell_enabled : boolean
- farewell_channel_id : text, nullable
- farewell_message : text
- dm_enabled : boolean
- dm_message : text
- auto_role_ids : ARRAY
- updated_at : timestamp with time zone

### `panel_admin`

- **guild_id** : text
- **discord_id** : text
- role : text
- created_at : timestamp with time zone

### `panel_admin_permission`

- **guild_id** : text
- **discord_id** : text
- permissions : ARRAY
- updated_by : text
- updated_at : timestamp with time zone

### `panel_function_area`

- **function_name** : text
- area : text
- manage : boolean

### `phaethon_alert`

- **guild_id** : text
- **key** : text
- created_at : timestamp with time zone

### `phaethon_avatar`

- **guild_id** : text
- **member_id** : text
- **hash** : text
- image : bytea
- captured_at : timestamp with time zone

### `phaethon_review`

- **guild_id** : text
- **member_id** : text
- status : text
- score : integer
- reviewed_by : text
- reviewed_at : timestamp with time zone

### `phaethon_trust`

- **guild_id** : text
- **member_id** : text
- score : integer
- profile : text
- factors : jsonb
- computed_at : timestamp with time zone
- secondary : text, nullable
- confidence : integer
- traits : jsonb

### `presence_game_daily`

- **guild_id** : text
- **member_id** : text
- **day** : date
- **kind** : text
- **name** : text
- seconds : integer
- application_id : text, nullable

### `presence_status_daily`

- **guild_id** : text
- **member_id** : text
- **day** : date
- **status** : text
- seconds : integer

### `profession_cast`

- **guild_id** : text
- **member_id** : text
- state : text
- channel_id : text, nullable
- message_id : text, nullable
- started_at : timestamp with time zone
- bite_at : timestamp with time zone
- expires_at : timestamp with time zone, nullable
- finished_at : timestamp with time zone, nullable

### `profession_inventory`

- **guild_id** : text
- **member_id** : text
- **item_id** : text
- quantity : integer
- updated_at : timestamp with time zone

### `profession_market`

- **guild_id** : text
- **item_id** : text
- pressure_milli : integer
- updated_at : timestamp with time zone

### `profession_membership`

- **guild_id** : text
- **member_id** : text
- **profession_id** : text
- xp : integer
- unlocked_at : timestamp with time zone

### `profession_plot`

- **guild_id** : text
- **member_id** : text
- **slot** : integer
- crop_id : text
- planted_at : timestamp with time zone
- ready_at : timestamp with time zone

### `progress_event`

- seq : bigint
- **id** : uuid
- guild_id : text
- member_id : text
- kind : text
- ref : text, nullable
- xp : integer
- coins : bigint
- detail : jsonb
- occurred_at : timestamp with time zone

### `progress_features`

- **guild_id** : text
- announce_channel_id : text, nullable
- updated_at : timestamp with time zone
- quests_enabled : boolean
- timezone : text
- community_mint_bp : integer
- jobs_enabled : boolean
- job_switch_hours : integer

### `progress_settings`

- **guild_id** : text
- enabled : boolean
- message_xp : integer
- message_cooldown_seconds : integer
- voice_xp : integer
- reaction_xp : integer
- decay_percent : integer
- daily_xp_cap : integer
- level_reward_bp : integer
- level_reward_min : integer
- level_reward_max : integer
- reward_budget_permille : integer
- announce_level_up : boolean
- updated_at : timestamp with time zone

### `raid_command`

- **id** : uuid
- guild_id : text
- action : text
- requested_by : text
- requested_at : timestamp with time zone
- status : text
- processed_at : timestamp with time zone, nullable
- error : text, nullable

### `raid_event`

- **id** : uuid
- guild_id : text
- started_at : timestamp with time zone
- ended_at : timestamp with time zone, nullable
- trigger : text
- started_by : text, nullable
- ended_by : text, nullable
- joins : integer
- window_seconds : integer
- action : text
- actioned : integer
- failed : integer
- locked_channels : integer
- verification_before : smallint, nullable

### `raid_lockdown_channel`

- **raid_id** : uuid
- guild_id : text
- **channel_id** : text
- had_overwrite : boolean
- allow : text
- deny : text

### `random_event_settings`

- **guild_id** : text
- enabled : boolean
- channel_id : text, nullable
- interval_minutes : integer
- kinds : ARRAY
- money_reward : integer
- xp_reward : integer
- updated_at : timestamp with time zone

### `reward_budget`

- **guild_id** : text
- **day** : date
- budget : bigint
- paid : bigint

### `risk_signal`

- **id** : uuid
- guild_id : text
- user_id : text
- kind : text
- occurred_at : timestamp with time zone
- revoked_at : timestamp with time zone, nullable
- revoked_by : text, nullable

### `role_grant`

- **guild_id** : text
- **member_id** : text
- **role_id** : text
- source : text
- expires_at : timestamp with time zone
- next_attempt_at : timestamp with time zone
- attempts : integer
- created_at : timestamp with time zone

### `role_job`

- **id** : uuid
- guild_id : text
- role_id : text
- source_role_id : text, nullable
- include_bots : boolean
- duration_seconds : integer, nullable
- requested_by : text
- channel_id : text
- message_id : text, nullable
- status : text
- failure : text, nullable
- cursor_member_id : text, nullable
- total : integer
- processed : integer
- added : integer
- skipped : integer
- failed : integer
- created_at : timestamp with time zone
- updated_at : timestamp with time zone
- finished_at : timestamp with time zone, nullable

### `role_panel`

- **id** : uuid
- guild_id : text
- title : text
- description : text
- channel_id : text
- message_id : text, nullable
- mode : text
- status : text
- created_at : timestamp with time zone
- updated_at : timestamp with time zone
- kind : text
- max_roles : integer
- posted_channel_id : text, nullable
- repost : boolean
- revision : integer

### `role_panel_item`

- **panel_id** : uuid
- **role_id** : text
- label : text
- position : integer
- duration_seconds : integer, nullable
- emoji : text

### `role_pick_daily`

- **guild_id** : text
- **day** : date
- picks : integer

### `shop_category`

- **id** : uuid
- guild_id : text
- name : text
- position : integer
- created_at : timestamp with time zone

### `shop_inventory`

- **guild_id** : text
- **member_id** : text
- **item_id** : uuid
- quantity : integer
- acquired_at : timestamp with time zone

### `shop_item`

- **id** : uuid
- guild_id : text
- category_id : uuid, nullable
- name : text
- description : text
- icon : text, nullable
- image_url : text, nullable
- kind : text
- price : bigint
- effect : jsonb
- stock : integer, nullable
- max_per_member : integer, nullable
- available_from : timestamp with time zone, nullable
- available_until : timestamp with time zone, nullable
- required_role_id : text, nullable
- required_days : integer, nullable
- required_item_id : uuid, nullable
- transferable : boolean
- sellable : boolean
- active : boolean
- archived_at : timestamp with time zone, nullable
- position : integer
- created_at : timestamp with time zone
- updated_at : timestamp with time zone

### `shop_purchase`

- **id** : uuid
- guild_id : text
- member_id : text
- item_id : uuid
- item_name : text
- kind : text
- quantity : integer
- unit_price : bigint
- total : bigint
- idempotency_key : text
- created_at : timestamp with time zone
- refunded_at : timestamp with time zone, nullable

### `shop_role_grant`

- **id** : uuid
- guild_id : text
- member_id : text
- role_id : text
- expires_at : timestamp with time zone
- created_at : timestamp with time zone

### `shop_settings`

- **guild_id** : text
- enabled : boolean
- resale_percent : integer
- boost_max_percent : integer
- updated_at : timestamp with time zone

### `social_action`

- **guild_id** : text
- **action** : text
- enabled : boolean

### `social_block`

- **member_id** : text
- **blocked_id** : text
- created_at : timestamp with time zone

### `social_count`

- **guild_id** : text
- **member_id** : text
- **action** : text
- count : integer

### `social_edge_daily`

- **guild_id** : text
- **member_id** : text
- **target_id** : text
- **day** : date
- replies : integer
- mentions : integer
- reactions : integer
- voice_seconds : integer

### `social_gif`

- **id** : uuid
- guild_id : text
- action : text
- url : text
- added_by : text, nullable
- created_at : timestamp with time zone

### `social_given`

- **guild_id** : text
- **member_id** : text
- **action** : text
- count : integer

### `social_optout`

- **member_id** : text
- created_at : timestamp with time zone

### `social_settings`

- **guild_id** : text
- enabled : boolean
- marriage_enabled : boolean
- custom_gifs_only : boolean
- updated_at : timestamp with time zone

### `starboard_post`

- **guild_id** : text
- **source_message_id** : text
- board_message_id : text
- stars : integer
- created_at : timestamp with time zone

### `sticky_message`

- **guild_id** : text
- **channel_id** : text
- content : text
- last_message_id : text, nullable
- updated_at : timestamp with time zone

### `suggestion`

- **id** : uuid
- guild_id : text
- author_id : text
- channel_id : text
- message_id : text
- created_at : timestamp with time zone

### `suggestion_settings`

- **guild_id** : text
- enabled : boolean
- channel_id : text, nullable
- updated_at : timestamp with time zone

### `temp_voice`

- **channel_id** : text
- guild_id : text
- owner_id : text
- created_at : timestamp with time zone

### `temp_voice_settings`

- **guild_id** : text
- enabled : boolean
- hub_channel_id : text, nullable
- name_template : text
- user_limit : integer
- updated_at : timestamp with time zone

### `ticket`

- **id** : uuid
- guild_id : text
- number : integer
- channel_id : text
- opener_id : text
- status : text
- created_at : timestamp with time zone
- closed_at : timestamp with time zone, nullable
- closed_by : text, nullable

### `ticket_settings`

- **guild_id** : text
- enabled : boolean
- category_id : text, nullable
- support_role_ids : ARRAY
- log_channel_id : text, nullable
- max_open : integer
- panel_title : text
- panel_text : text
- updated_at : timestamp with time zone

### `treasury_entry`

- seq : bigint
- **id** : uuid
- guild_id : text
- amount : bigint
- reason : text
- member_id : text, nullable
- actor_id : text, nullable
- note : text, nullable
- created_at : timestamp with time zone

### `verification_gate`

- **id** : uuid
- guild_id : text
- channel_id : text
- message_id : text, nullable
- role_id : text
- title : text
- button_label : text
- enabled : boolean
- created_by : text
- created_at : timestamp with time zone
- status : text

### `verification_link`

- **token_hash** : text
- gate_id : uuid
- guild_id : text
- user_id : text
- created_at : timestamp with time zone
- expires_at : timestamp with time zone
- used_at : timestamp with time zone, nullable

### `verification_record`

- **id** : uuid
- guild_id : text
- gate_id : uuid, nullable
- user_id : text
- ip_hash : text
- fingerprint_hash : text
- user_agent : text
- country : text, nullable
- client_info : jsonb
- proxy : boolean, nullable
- risk_score : integer
- risk_reasons : jsonb
- role_given : boolean
- verified_at : timestamp with time zone

### `xp_hourly`

- **guild_id** : text
- **member_id** : text
- **hour** : timestamp with time zone
- **source** : text
- xp : integer
- gains : integer

## Fonctions du panneau (131)

Seule porte d'entrée du panneau vers la base. Ajouter : `bun run new panel-fn`.

| Fonction | Arguments | SECURITY DEFINER |
| --- | --- | --- |
| `panel_achievements` | `p_guild_id text` | oui |
| `panel_activity_rooms` | `p_guild_id text` | oui |
| `panel_activity_trend` | `p_guild_id text, p_days integer DEFAULT 7` | oui |
| `panel_anti_nuke` | `p_guild_id text` | oui |
| `panel_antiraid` | `p_guild_id text` | oui |
| `panel_assert_admin` | `p_guild_id text` | oui |
| `panel_assert_developer` | `` | oui |
| `panel_assert_member` | `p_guild_id text` | oui |
| `panel_assert_signed_in` | `` | oui |
| `panel_assert_supreme` | `` | oui |
| `panel_automations` | `p_guild_id text` | oui |
| `panel_automod` | `p_guild_id text` | oui |
| `panel_automod_json` | `p_guild_id text` | oui |
| `panel_caller_discord_id` | `` | oui |
| `panel_cancel_scheduled_sanction` | `p_guild_id text, p_id integer DEFAULT NULL::integer` | oui |
| `panel_casino` | `p_guild_id text` | oui |
| `panel_changelog` | `p_guild_id text, p_page integer DEFAULT 1` | oui |
| `panel_community` | `p_guild_id text` | oui |
| `panel_create_verification_gate` | `p_guild_id text, p_gate jsonb DEFAULT NULL::jsonb` | oui |
| `panel_custom_messages` | `p_guild_id text` | oui |
| `panel_delete_automation` | `p_guild_id text, p_id uuid DEFAULT NULL::uuid` | oui |
| `panel_delete_automod_filter` | `p_guild_id text, p_id integer DEFAULT NULL::integer` | oui |
| `panel_delete_custom_message` | `p_guild_id text, p_id uuid DEFAULT NULL::uuid` | oui |
| `panel_delete_role_panel` | `p_guild_id text, p_id uuid DEFAULT NULL::uuid` | oui |
| `panel_dev_bugs` | `` | oui |
| `panel_dev_commands` | `` | oui |
| `panel_dev_database` | `` | oui |
| `panel_dev_embed_samples` | `` | oui |
| `panel_dev_errors` | `` | oui |
| `panel_dev_growth` | `` | oui |
| `panel_dev_guilds` | `` | oui |
| `panel_dev_jobs` | `` | oui |
| `panel_dev_overview` | `` | oui |
| `panel_dev_set_bug_status` | `p_id uuid, p_status text` | oui |
| `panel_dev_set_todo` | `p_id uuid DEFAULT NULL::uuid, p_action text DEFAULT 'save'::text, p_title text DEFAULT NULL::text, p_description text DEFAULT NULL::text, p_status text DEFAULT NULL::text, p_priority text DEFAULT NULL::text, p_assignee_discord_id text DEFAULT NULL::text, p_depends_on uuid[] DEFAULT NULL::uuid[], p_size text DEFAULT NULL::text, p_deadline timestamp with time zone DEFAULT NULL::timestamp with time zone, p_clear_deadline boolean DEFAULT false` | oui |
| `panel_dev_shards` | `` | oui |
| `panel_dev_todos` | `` | oui |
| `panel_dev_uptime` | `` | oui |
| `panel_dev_verifications` | `` | oui |
| `panel_economy` | `p_guild_id text` | oui |
| `panel_find_members` | `p_guild_id text, p_query text DEFAULT NULL::text` | oui |
| `panel_guild` | `p_guild_id text` | oui |
| `panel_invites` | `p_guild_id text` | oui |
| `panel_is_developer` | `` | oui |
| `panel_is_supreme` | `` | oui |
| `panel_jobs` | `p_guild_id text` | oui |
| `panel_market` | `p_guild_id text, p_period text DEFAULT '1H'::text` | oui |
| `panel_member_timeline` | `p_guild_id text, p_member_id text DEFAULT NULL::text, p_before timestamp with time zone DEFAULT NULL::timestamp with time zone, p_limit integer DEFAULT 50` | oui |
| `panel_moderation` | `p_guild_id text` | oui |
| `panel_modules` | `p_guild_id text` | oui |
| `panel_my_achievements` | `p_guild_id text` | oui |
| `panel_my_changelog` | `p_guild_id text, p_page integer DEFAULT 1` | oui |
| `panel_my_guilds` | `` | oui |
| `panel_my_jobs` | `p_guild_id text` | oui |
| `panel_my_quests` | `p_guild_id text` | oui |
| `panel_nasdaq` | `p_guild_id text` | oui |
| `panel_nasdaq_candles` | `p_guild_id text, p_period text DEFAULT '1H'::text` | oui |
| `panel_onboarding` | `p_guild_id text` | oui |
| `panel_overview` | `p_guild_id text` | oui |
| `panel_permission_level` | `p_guild_id text, p_area text` | oui |
| `panel_permissions` | `p_guild_id text` | oui |
| `panel_phaethon` | `p_guild_id text` | oui |
| `panel_phaethon_member_history` | `p_guild_id text, p_member_id text DEFAULT NULL::text` | oui |
| `panel_phaethon_profiles` | `p_guild_id text` | oui |
| `panel_phaethon_top` | `p_guild_id text, p_limit integer DEFAULT 3` | oui |
| `panel_phaethon_trust` | `p_guild_id text, p_below integer DEFAULT 25, p_limit integer DEFAULT 50` | oui |
| `panel_post_role_panel` | `p_guild_id text, p_id uuid DEFAULT NULL::uuid` | oui |
| `panel_presence` | `p_guild_id text, p_days integer DEFAULT 14` | oui |
| `panel_profiling` | `p_guild_id text, p_query text DEFAULT NULL::text` | oui |
| `panel_progress` | `p_guild_id text` | oui |
| `panel_progress_features` | `p_guild_id text` | oui |
| `panel_quests` | `p_guild_id text` | oui |
| `panel_random_events` | `p_guild_id text` | oui |
| `panel_recent_audit` | `p_guild_id text, p_limit integer DEFAULT 6` | oui |
| `panel_request_anti_nuke` | `p_guild_id text, p_action text DEFAULT NULL::text` | oui |
| `panel_request_ban` | `p_guild_id text, p_member_id text DEFAULT NULL::text, p_reason text DEFAULT NULL::text` | oui |
| `panel_request_raid` | `p_guild_id text, p_action text DEFAULT NULL::text` | oui |
| `panel_reset_invites` | `p_guild_id text, p_member_id text DEFAULT NULL::text` | oui |
| `panel_reset_social_counts` | `p_guild_id text, p_member_id text DEFAULT NULL::text, p_action text DEFAULT NULL::text` | oui |
| `panel_revoke_sanction` | `p_guild_id text, p_kind text DEFAULT NULL::text, p_id integer DEFAULT NULL::integer` | oui |
| `panel_role` | `p_guild_id text` | oui |
| `panel_role_panels` | `p_guild_id text` | oui |
| `panel_save_automod_filter` | `p_guild_id text, p_filter jsonb DEFAULT NULL::jsonb` | oui |
| `panel_schedule_sanction` | `p_guild_id text, p_member_id text DEFAULT NULL::text, p_kind text DEFAULT NULL::text, p_duration_seconds integer DEFAULT NULL::integer, p_starts_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_reason text DEFAULT NULL::text` | oui |
| `panel_set_alert_channel` | `p_guild_id text, p_channel_id text DEFAULT NULL::text` | oui |
| `panel_set_anti_nuke` | `p_guild_id text, p_settings jsonb DEFAULT NULL::jsonb` | oui |
| `panel_set_antiraid` | `p_guild_id text, p_enabled boolean DEFAULT NULL::boolean, p_join_threshold integer DEFAULT NULL::integer, p_window_seconds integer DEFAULT NULL::integer, p_min_account_age_days integer DEFAULT NULL::integer, p_action text DEFAULT NULL::text, p_lock_channels boolean DEFAULT NULL::boolean, p_alert_admins boolean DEFAULT NULL::boolean, p_raise_verification boolean DEFAULT NULL::boolean` | oui |
| `panel_set_auto_roles` | `p_guild_id text, p_roles jsonb DEFAULT NULL::jsonb` | oui |
| `panel_set_automation` | `p_guild_id text, p_item jsonb DEFAULT NULL::jsonb` | oui |
| `panel_set_automod` | `p_guild_id text, p_spam boolean DEFAULT NULL::boolean, p_links boolean DEFAULT NULL::boolean, p_words boolean DEFAULT NULL::boolean, p_mentions boolean DEFAULT NULL::boolean, p_banned_words text[] DEFAULT NULL::text[], p_mute_minutes integer DEFAULT NULL::integer` | oui |
| `panel_set_automod_general` | `p_guild_id text, p_log_channel_id text DEFAULT NULL::text, p_exempt_role_ids text[] DEFAULT NULL::text[]` | oui |
| `panel_set_automod_ladder` | `p_guild_id text, p_steps jsonb DEFAULT NULL::jsonb, p_window_hours integer DEFAULT NULL::integer` | oui |
| `panel_set_automod_rule` | `p_guild_id text, p_rule text DEFAULT NULL::text, p_settings jsonb DEFAULT NULL::jsonb` | oui |
| `panel_set_casino_game` | `p_guild_id text, p_game text DEFAULT NULL::text, p_enabled boolean DEFAULT NULL::boolean` | oui |
| `panel_set_changelog` | `p_guild_id text, p_settings jsonb DEFAULT NULL::jsonb` | oui |
| `panel_set_counting` | `p_guild_id text, p_enabled boolean DEFAULT NULL::boolean, p_channel_id text DEFAULT NULL::text` | oui |
| `panel_set_custom_message` | `p_guild_id text, p_item jsonb DEFAULT NULL::jsonb` | oui |
| `panel_set_economy_rules` | `p_guild_id text, p_currency_name text DEFAULT NULL::text, p_salary_budget_permille integer DEFAULT NULL::integer, p_starting_balance integer DEFAULT NULL::integer, p_transfer_tax_percent integer DEFAULT NULL::integer, p_bank_interest_permille integer DEFAULT NULL::integer, p_wealth_tax_permille integer DEFAULT NULL::integer, p_idle_tax_permille integer DEFAULT NULL::integer` | oui |
| `panel_set_message_log` | `p_guild_id text, p_enabled boolean DEFAULT NULL::boolean, p_channel_id text DEFAULT NULL::text, p_events text[] DEFAULT NULL::text[]` | oui |
| `panel_set_module` | `p_guild_id text, p_module text DEFAULT NULL::text, p_enabled boolean DEFAULT NULL::boolean` | oui |
| `panel_set_onboarding` | `p_guild_id text, p_settings jsonb DEFAULT NULL::jsonb` | oui |
| `panel_set_phaethon_review` | `p_guild_id text, p_member_id text DEFAULT NULL::text, p_status text DEFAULT NULL::text` | oui |
| `panel_set_progress` | `p_guild_id text, p_enabled boolean DEFAULT NULL::boolean, p_message_xp integer DEFAULT NULL::integer, p_message_cooldown_seconds integer DEFAULT NULL::integer, p_voice_xp integer DEFAULT NULL::integer, p_reaction_xp integer DEFAULT NULL::integer, p_decay_percent integer DEFAULT NULL::integer, p_daily_xp_cap integer DEFAULT NULL::integer, p_level_reward_bp integer DEFAULT NULL::integer, p_level_reward_min integer DEFAULT NULL::integer, p_level_reward_max integer DEFAULT NULL::integer, p_reward_budget_permille integer DEFAULT NULL::integer, p_announce_level_up boolean DEFAULT NULL::boolean` | oui |
| `panel_set_progress_features` | `p_guild_id text, p_settings jsonb DEFAULT NULL::jsonb` | oui |
| `panel_set_random_events` | `p_guild_id text, p_enabled boolean DEFAULT NULL::boolean, p_channel_id text DEFAULT NULL::text, p_interval_minutes integer DEFAULT NULL::integer, p_kinds text[] DEFAULT NULL::text[], p_money_reward integer DEFAULT NULL::integer, p_xp_reward integer DEFAULT NULL::integer` | oui |
| `panel_set_role_panel` | `p_guild_id text, p_panel jsonb DEFAULT NULL::jsonb` | oui |
| `panel_set_shop_category` | `p_guild_id text, p_category_id uuid DEFAULT NULL::uuid, p_name text DEFAULT NULL::text, p_delete boolean DEFAULT false` | oui |
| `panel_set_shop_inventory` | `p_guild_id text, p_member_id text DEFAULT NULL::text, p_item_id uuid DEFAULT NULL::uuid, p_delta integer DEFAULT NULL::integer` | oui |
| `panel_set_shop_item` | `p_guild_id text, p_item jsonb DEFAULT NULL::jsonb` | oui |
| `panel_set_shop_item_state` | `p_guild_id text, p_item_id uuid DEFAULT NULL::uuid, p_active boolean DEFAULT NULL::boolean, p_archive boolean DEFAULT false` | oui |
| `panel_set_shop_settings` | `p_guild_id text, p_enabled boolean DEFAULT NULL::boolean, p_resale_percent integer DEFAULT NULL::integer, p_boost_max_percent integer DEFAULT NULL::integer` | oui |
| `panel_set_social_action` | `p_guild_id text, p_action text DEFAULT NULL::text, p_enabled boolean DEFAULT NULL::boolean` | oui |
| `panel_set_social_gif` | `p_guild_id text, p_action text DEFAULT NULL::text, p_url text DEFAULT NULL::text, p_gif_id uuid DEFAULT NULL::uuid, p_delete boolean DEFAULT false` | oui |
| `panel_set_social_settings` | `p_guild_id text, p_enabled boolean DEFAULT NULL::boolean, p_marriage_enabled boolean DEFAULT NULL::boolean, p_custom_gifs_only boolean DEFAULT NULL::boolean` | oui |
| `panel_set_suggestions` | `p_guild_id text, p_enabled boolean DEFAULT NULL::boolean, p_channel_id text DEFAULT NULL::text` | oui |
| `panel_set_temp_voice` | `p_guild_id text, p_enabled boolean DEFAULT NULL::boolean, p_hub_channel_id text DEFAULT NULL::text, p_name_template text DEFAULT '{user}'::text, p_user_limit integer DEFAULT 0` | oui |
| `panel_set_tickets` | `p_guild_id text, p_settings jsonb DEFAULT NULL::jsonb` | oui |
| `panel_set_verification_gate` | `p_guild_id text, p_gate_id uuid DEFAULT NULL::uuid, p_enabled boolean DEFAULT NULL::boolean` | oui |
| `panel_shop` | `p_guild_id text` | oui |
| `panel_shop_member` | `p_guild_id text, p_member_id text DEFAULT NULL::text` | oui |
| `panel_shop_members` | `p_guild_id text, p_query text DEFAULT ''::text` | oui |
| `panel_shop_sales` | `p_guild_id text, p_days integer DEFAULT 30` | oui |
| `panel_social` | `p_guild_id text` | oui |
| `panel_social_members` | `p_guild_id text, p_query text DEFAULT ''::text` | oui |
| `panel_supreme_permissions` | `p_guild_id text DEFAULT NULL::text` | oui |
| `panel_supreme_set_permissions` | `p_guild_id text, p_discord_id text, p_permissions text[] DEFAULT NULL::text[]` | oui |
| `panel_tickets` | `p_guild_id text` | oui |
| `panel_toggle_automation` | `p_guild_id text, p_id uuid DEFAULT NULL::uuid, p_enabled boolean DEFAULT NULL::boolean` | oui |
| `panel_treasury` | `p_guild_id text` | oui |
| `panel_treasury_pay_out` | `p_guild_id text, p_member_id text DEFAULT NULL::text, p_amount bigint DEFAULT NULL::bigint, p_note text DEFAULT NULL::text` | oui |
| `panel_verification` | `p_guild_id text` | oui |

## Pages du panneau (72)

Routes de `apps/panel/src/app`.

| Route | Fichier |
| --- | --- |
| `/legal-notice` | `apps/panel/src/app/(legal)/legal-notice/page.tsx` |
| `/privacy` | `apps/panel/src/app/(legal)/privacy/page.tsx` |
| `/terms` | `apps/panel/src/app/(legal)/terms/page.tsx` |
| `/api/turnstile` | `apps/panel/src/app/api/turnstile/route.ts` |
| `/api/verification/complete` | `apps/panel/src/app/api/verification/complete/route.ts` |
| `/auth/callback` | `apps/panel/src/app/auth/callback/route.ts` |
| `/auth/signout` | `apps/panel/src/app/auth/signout/route.ts` |
| `/design-system/components` | `apps/panel/src/app/design-system/components/page.tsx` |
| `/design-system/data` | `apps/panel/src/app/design-system/data/page.tsx` |
| `/design-system` | `apps/panel/src/app/design-system/page.tsx` |
| `/design-system/tokens` | `apps/panel/src/app/design-system/tokens/page.tsx` |
| `/dev/bugs` | `apps/panel/src/app/dev/bugs/page.tsx` |
| `/dev/commands` | `apps/panel/src/app/dev/commands/page.tsx` |
| `/dev/database` | `apps/panel/src/app/dev/database/page.tsx` |
| `/dev/embed-api/designs/[name]` | `apps/panel/src/app/dev/embed-api/designs/[name]/route.ts` |
| `/dev/embed-api/designs` | `apps/panel/src/app/dev/embed-api/designs/route.ts` |
| `/dev/embed-api/media/[file]` | `apps/panel/src/app/dev/embed-api/media/[file]/route.ts` |
| `/dev/embed-api/media` | `apps/panel/src/app/dev/embed-api/media/route.ts` |
| `/dev/embed-api/preview` | `apps/panel/src/app/dev/embed-api/preview/route.ts` |
| `/dev/embeds/[name]` | `apps/panel/src/app/dev/embeds/[name]/page.tsx` |
| `/dev/embeds` | `apps/panel/src/app/dev/embeds/page.tsx` |
| `/dev/errors` | `apps/panel/src/app/dev/errors/page.tsx` |
| `/dev/growth` | `apps/panel/src/app/dev/growth/page.tsx` |
| `/dev/jobs` | `apps/panel/src/app/dev/jobs/page.tsx` |
| `/dev` | `apps/panel/src/app/dev/page.tsx` |
| `/dev/permissions` | `apps/panel/src/app/dev/permissions/page.tsx` |
| `/dev/servers` | `apps/panel/src/app/dev/servers/page.tsx` |
| `/dev/shards` | `apps/panel/src/app/dev/shards/page.tsx` |
| `/dev/todo` | `apps/panel/src/app/dev/todo/page.tsx` |
| `/dev/uptime` | `apps/panel/src/app/dev/uptime/page.tsx` |
| `/dev/verifications` | `apps/panel/src/app/dev/verifications/page.tsx` |
| `/docs/[slug]` | `apps/panel/src/app/docs/[slug]/page.tsx` |
| `/docs` | `apps/panel/src/app/docs/page.tsx` |
| `/login` | `apps/panel/src/app/login/page.tsx` |
| `/` | `apps/panel/src/app/page.tsx` |
| `/servers/[guildId]/achievements` | `apps/panel/src/app/servers/[guildId]/achievements/page.tsx` |
| `/servers/[guildId]/activity` | `apps/panel/src/app/servers/[guildId]/activity/page.tsx` |
| `/servers/[guildId]/anti-nuke` | `apps/panel/src/app/servers/[guildId]/anti-nuke/page.tsx` |
| `/servers/[guildId]/anti-raid` | `apps/panel/src/app/servers/[guildId]/anti-raid/page.tsx` |
| `/servers/[guildId]/auto-mod` | `apps/panel/src/app/servers/[guildId]/auto-mod/page.tsx` |
| `/servers/[guildId]/automation/[automationId]` | `apps/panel/src/app/servers/[guildId]/automation/[automationId]/page.tsx` |
| `/servers/[guildId]/automation` | `apps/panel/src/app/servers/[guildId]/automation/page.tsx` |
| `/servers/[guildId]/balance` | `apps/panel/src/app/servers/[guildId]/balance/page.tsx` |
| `/servers/[guildId]/casino` | `apps/panel/src/app/servers/[guildId]/casino/page.tsx` |
| `/servers/[guildId]/changelog` | `apps/panel/src/app/servers/[guildId]/changelog/page.tsx` |
| `/servers/[guildId]/community` | `apps/panel/src/app/servers/[guildId]/community/page.tsx` |
| `/servers/[guildId]/dashboard` | `apps/panel/src/app/servers/[guildId]/dashboard/page.tsx` |
| `/servers/[guildId]/events` | `apps/panel/src/app/servers/[guildId]/events/page.tsx` |
| `/servers/[guildId]/history` | `apps/panel/src/app/servers/[guildId]/history/page.tsx` |
| `/servers/[guildId]/invites` | `apps/panel/src/app/servers/[guildId]/invites/page.tsx` |
| `/servers/[guildId]/jobs` | `apps/panel/src/app/servers/[guildId]/jobs/page.tsx` |
| `/servers/[guildId]/market` | `apps/panel/src/app/servers/[guildId]/market/page.tsx` |
| `/servers/[guildId]/messages` | `apps/panel/src/app/servers/[guildId]/messages/page.tsx` |
| `/servers/[guildId]/moderation` | `apps/panel/src/app/servers/[guildId]/moderation/page.tsx` |
| `/servers/[guildId]/modules` | `apps/panel/src/app/servers/[guildId]/modules/page.tsx` |
| `/servers/[guildId]/onboarding` | `apps/panel/src/app/servers/[guildId]/onboarding/page.tsx` |
| `/servers/[guildId]/phaethon` | `apps/panel/src/app/servers/[guildId]/phaethon/page.tsx` |
| `/servers/[guildId]/play/achievements` | `apps/panel/src/app/servers/[guildId]/play/achievements/page.tsx` |
| `/servers/[guildId]/play/changelog` | `apps/panel/src/app/servers/[guildId]/play/changelog/page.tsx` |
| `/servers/[guildId]/play/jobs` | `apps/panel/src/app/servers/[guildId]/play/jobs/page.tsx` |
| `/servers/[guildId]/play/quests` | `apps/panel/src/app/servers/[guildId]/play/quests/page.tsx` |
| `/servers/[guildId]/presence` | `apps/panel/src/app/servers/[guildId]/presence/page.tsx` |
| `/servers/[guildId]/profiling` | `apps/panel/src/app/servers/[guildId]/profiling/page.tsx` |
| `/servers/[guildId]/progression` | `apps/panel/src/app/servers/[guildId]/progression/page.tsx` |
| `/servers/[guildId]/quests` | `apps/panel/src/app/servers/[guildId]/quests/page.tsx` |
| `/servers/[guildId]/roles` | `apps/panel/src/app/servers/[guildId]/roles/page.tsx` |
| `/servers/[guildId]/shop` | `apps/panel/src/app/servers/[guildId]/shop/page.tsx` |
| `/servers/[guildId]/social` | `apps/panel/src/app/servers/[guildId]/social/page.tsx` |
| `/servers/[guildId]/tickets` | `apps/panel/src/app/servers/[guildId]/tickets/page.tsx` |
| `/servers/[guildId]/verification` | `apps/panel/src/app/servers/[guildId]/verification/page.tsx` |
| `/servers` | `apps/panel/src/app/servers/page.tsx` |
| `/verify/[token]` | `apps/panel/src/app/verify/[token]/page.tsx` |

## Variables d'environnement

Valeurs d'exemple uniquement ; les vraies valeurs ne sont jamais dans le dépôt.

### `apps/bot/.env.example`

| Variable | Exemple | Rôle |
| --- | --- | --- |
| `DISCORD_TOKEN` | — | Discord application token. Never commit a real token. |
| `DISCORD_APPLICATION_ID` | `1566435489974845590` | Required only when registering guild slash commands manually. |
| `DISCORD_PRIMARY_GUILD_ID` | `1317931106993180763` | Facultatif. Le bot est multi-serveur : il sert tous les serveurs qui l'invitent. Serveur historique (Uwu Server) : ses anciens réglages ci-dessous sont repris une fois dans la table guild_settings, et ses anciennes commandes de serveur sont retirées à l'enregistrement. |
| `ADMIN_ROLE_IDS` | — | Anciens réglages du serveur historique (IDs séparés par des virgules), repris une fois dans guild_settings puis ignorés : les réglages se font désormais par serveur. |
| `MODERATOR_ROLE_IDS` | — | — |
| `ALERT_CHANNEL_ID` | — | — |
| `DEVELOPER_IDS` | — | Facultatif. Développeurs du bot : l'équipe (ou le propriétaire) de l'application Discord l'est déjà, ces identifiants (séparés par des virgules) s'y ajoutent et servent de secours si Discord ne répond pas. Ouvre l'accès à /dev du panneau. |
| `TRACK_PRESENCE` | `false` | Suivi de la présence (statut, jeux). Active l'intention privilégiée « Presence » : l'activer d'abord dans le portail développeur Discord (Bot > Privileged Gateway Intents), sinon la connexion est refusée. Désactivé par défaut. |
| `REGISTER_COMMANDS_ON_START` | `true` | Publie les slash commands au démarrage quand elles ont changé (false = seulement avec `bun run commands:register`). |
| `FONT_CACHE_DIR` | — | Facultatif. Dossier du cache disque des polices Google Fonts utilisées par les images (téléchargées à la demande). Par défaut : apps/bot/.cache/fonts. Sur Render, sans disque persistant, le cache se reconstruit après chaque déploiement. |
| `DATABASE_URL` | — | Chaîne de connexion PostgreSQL (Supabase, mode « session pooler » ou directe). Obligatoire en production ; sans elle, stockage en mémoire (données perdues au redémarrage). |
| `DATABASE_POOL_MAX` | `10` | Taille du pool de connexions (1 à 50, 10 par défaut). Plus grand : plus de requêtes en parallèle, mais plus de connexions ouvertes sur la base. |
| `SHARD_COUNT` | `auto` | Nombre de shards de la passerelle Discord. « auto » (défaut) : Discord recommande le nombre, environ un par millier de serveurs, et il est obligatoire au-delà de 2 500. Tous les shards tournent dans le même processus ; un entier (1 à 512) force le nombre. |
| `PORT` | `3000` | Render supplies PORT automatically; 3000 is the local default. |
| `NODE_ENV` | `development` | — |

### `apps/panel/.env.example`

| Variable | Exemple | Rôle |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | — | Supabase project used for sign-in (Discord OAuth). Public values. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | — | — |
| `BOT_API_URL` | `https://sakutina.isweat.xyz` | Where the panel reads the bot's health (GET /api/v1/health). Server-side only. |
| `NEXT_PUBLIC_DISCORD_APPLICATION_ID` | — | Optional. The bot's Discord application id: enables the "Add Bot" button on /servers. Without it the servers you administer are listed without a button. The panel is multi-server: a server opens to its owner and to members with Administrator or Manage Server (synced by the bot), plus manual entries in the `panel_admin` table. |
| `RENDER_API_KEY` | — | Optional. Shows the bot's Render service (region, plan, latest deploys) on /dev, for the bot's developers only. RENDER_SERVICE_ID is the `srv-…` id in the service's Render URL. Server-side only; the panel only reads (two GET requests), but a Render API key can do more than that: keep it out of the repository and rotate it if the panel's host is ever compromised. |
| `RENDER_SERVICE_ID` | — | — |
| `VERIFICATION_API_SECRET` | — | Anti-bot verification (/verify/<link>). Server-side only. Must equal the bot's VERIFICATION_API_SECRET: the bot refuses any request without it, because the IP address it records must come from this server. Without it the page says "unavailable" (it never lets anyone through). The bot also needs VERIFICATION_HASH_SALT (never change it) and TURNSTILE_SECRET_KEY. |

## Scripts (racine)

`bun run <nom>`. Détail des outils : [dev-tools.md](./dev-tools.md).

| Script | Commande |
| --- | --- |
| `dev` | `bun run --cwd apps/bot dev` |
| `start` | `bun run --cwd apps/bot start` |
| `check` | `bun run --cwd apps/bot check` |
| `test` | `bun run --cwd apps/bot test` |
| `commands:register` | `bun run --cwd apps/bot commands:register` |
| `db:migrate` | `bun run --cwd apps/bot db:migrate` |
| `panel:dev` | `bun run --cwd apps/panel dev` |
| `panel:build` | `bun run --cwd apps/panel build` |
| `native:build` | `bun run --cwd packages/native build` |
| `native:test` | `bun run --cwd packages/native test` |
| `verify` | `bun tools/verify.ts` |
| `new` | `bun tools/new.ts` |
| `inventory` | `bun tools/inventory.ts` |
| `doctor` | `bun tools/doctor.ts` |
| `todo` | `bun tools/todo.ts` |
| `embed` | `bun tools/embed.ts` |
| `dev:local` | `bun tools/dev-local/main.ts` |
| `tools:test` | `bun run --cwd tools test` |
| `lint` | `bun lint --no-script apps packages tools` |
| `format` | `bun fmt --no-script` |
| `format:check` | `bun fmt --no-script --check` |
