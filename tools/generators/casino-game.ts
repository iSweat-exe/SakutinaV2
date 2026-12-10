import { join } from "node:path";

import { GAMES, MAX_BET, WORST_NET } from "../../apps/bot/src/domain/casino/casino-rules.ts";
import { EditError, insertImport, insertInBlock, replaceOnce } from "../lib/edit.ts";
import type { Generated } from "../lib/generator.ts";
import { camel, kebab, snake } from "../lib/names.ts";
import { path, type Paths } from "../lib/paths.ts";
import { Plan } from "../lib/plan.ts";
import { nextMigrationNumber, migrationFiles } from "./migration.ts";
import { registerCommand } from "./command.ts";

export type CasinoGameOptions = Readonly<{
  /** Nom du jeu : minuscules et chiffres, un seul mot (c'est aussi le nom de la sous-commande `/casino <nom>`). */
  name: string;
  maxBet: number;
  /** Pire gain net en multiple de la mise (ce que le compte du casino doit pouvoir couvrir). */
  worstNet: number;
  description?: string;
  /** Jeux déjà connus de la base : les prochains numéros de migration en dépendent (testable). */
  existing?: readonly string[];
}>;

const str = (value: string) => JSON.stringify(value);
const pascal = (value: string) => camel(value).replace(/^./, (c) => c.toUpperCase());
const titleCase = (value: string) => value.replace(/[-_]+/g, " ").replace(/^./, (c) => c.toUpperCase());

/** Le jeu de départ : un pile ou face (49 %, gain double, rendement 98 %), à remplacer par les vraies règles. */
export function domainSource(id: string, title: string): string {
  const type = `${pascal(id)}Result`;

  return `import type { Random } from "./casino-rules.ts";

/** Chance de gagner de ${title} en pour cent, et multiple de la mise (mise comprise) payé quand on gagne. */
export const WIN_PERCENT = 49;
export const MULTIPLE = 2;

export type ${type} = Readonly<{ win: boolean; payout: number }>;

/** Gain arrondi à l'inférieur, au profit du casino. */
export const winnings = (bet: number): number => Math.floor(bet * MULTIPLE);

/**
 * Une partie de ${title}. MODÈLE À REMPLACER : pour l'instant un pile ou face à 49 %. Règle de l'économie fermée :
 * le jeu rend toujours MOINS que la mise en moyenne (\`theoreticalReturn\` < 1) et son pire gain net tient dans
 * \`WORST_NET.${id}\` (casino-rules.ts). Le test du jeu le vérifie.
 */
export function settle${pascal(id)}(random: Random, bet: number): ${type} {
  const win = random() < WIN_PERCENT / 100;

  return { win, payout: win ? winnings(bet) : 0 };
}

/** Rendement théorique (avant arrondi) : ce que le joueur récupère en moyenne par pièce misée. */
export const theoreticalReturn = (): number => (WIN_PERCENT / 100) * MULTIPLE;
`;
}

export function domainTestSource(id: string): string {
  return `import { expect, test } from "bun:test";

import { WORST_NET } from "@/domain/casino/casino-rules.ts";
import { MULTIPLE, settle${pascal(id)}, theoreticalReturn, winnings } from "@/domain/casino/${kebab(id)}.ts";

/** Parcourt tout l'intervalle [0, 1) par pas fins : le calcul est exact et ne dépend d'aucun aléa. */
const STEPS = 10_000;
const sweep = (bet: number) => Array.from({ length: STEPS }, (_, step) => settle${pascal(id)}(() => step / STEPS, bet));

test("${id} : rend toujours moins que la mise en moyenne", () => {
  expect(theoreticalReturn()).toBeLessThan(1);

  for (const bet of [10, 11, 99, 1_000, 99_999]) {
    const average = sweep(bet).reduce((sum, result) => sum + result.payout, 0) / STEPS / bet;

    expect(average).toBeLessThanOrEqual(1);
  }
});

test("${id} : le pire gain net tient dans WORST_NET (ce que le casino doit couvrir)", () => {
  for (const bet of [10, 11, 99, 1_000, 99_999]) {
    expect(Math.max(...sweep(bet).map((result) => result.payout - bet))).toBeLessThanOrEqual(WORST_NET.${id} * bet);
  }

  expect(winnings(1_000)).toBe(1_000 * MULTIPLE);
});
`;
}

export function commandSource(id: string, name: string): string {
  return `import { SlashCommandSubcommandBuilder } from "discord.js";

import { ${id}Panel } from "@/discord/casino/panels.ts";
import type { Command } from "@/discord/commands/command.ts";
import { replayedPanel, replyOnEconomyError } from "@/discord/commands/economy/shared.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { respond } from "@/discord/ui/replies.ts";
import { BET_CEILING, MIN_BET } from "@/domain/casino/casino-rules.ts";

/** \`/casino ${name}\` : jeu à issue immédiate, réglé en une écriture du grand livre (\`CasinoService.${id}\`). */
export const ${id}Command: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName(${str(name)})
    .setDescription(messages.casino.${id}.description)
    .addIntegerOption((option) =>
      option.setName("bet").setDescription(messages.casino.betOption).setMinValue(MIN_BET).setMaxValue(BET_CEILING).setRequired(true),
    )
    .toJSON(),
  requiredRole: "member",
  async execute(interaction, { casinoService, guildService }) {
    const guildId = guildIdOf(interaction);
    const { currencyName } = await guildService.settings(guildId);

    await replyOnEconomyError(interaction, currencyName, async () => {
      const played = await casinoService.${id}(guildId, interaction.user.id, interaction.options.getInteger("bet", true), interaction.id);

      await (played.replayed ? respond(interaction, replayedPanel(), { ephemeral: true }) : respond(interaction, ${id}Panel(played, currencyName)));
    });
  },
};
`;
}

export function commandTestSource(id: string, name: string, dir = "casino"): string {
  return `import { expect, test } from "bun:test";

import { ${id}Command } from "@/discord/commands/${dir}/${kebab(name)}.ts";
import { findCommand } from "@/discord/commands/index.ts";
import { messages } from "@/discord/messages.ts";
import { BET_CEILING, MIN_BET } from "@/domain/casino/casino-rules.ts";
import { GUILD, ME, commandInteraction, createContext } from "../../../support/fakes.ts";
import { textOf } from "../../../support/panel-text.ts";

const member = { role: "member" } as const;

test("/casino ${name} est ouverte à tous, avec une mise bornée", () => {
  expect(findCommand("casino", ${str(name)})).toBe(${id}Command);
  expect(${id}Command.requiredRole).toBe("member");
  expect(${id}Command.definition.description.length).toBeLessThanOrEqual(100);

  const bet = (${id}Command.definition.options ?? []).find((option) => option.name === "bet") as { required?: boolean; min_value?: number; max_value?: number };
  expect(bet).toMatchObject({ required: true, min_value: MIN_BET, max_value: BET_CEILING });
});

test("/casino ${name} : une partie répond d'un panneau et passe par l'économie", async () => {
  const { context, economyService } = createContext();
  await economyService.grantStartingBalance(GUILD, ME, 1_000);
  const command = commandInteraction({ integers: { bet: 100 } });

  await ${id}Command.execute(command.fake, context, member);

  expect(command.replies).toHaveLength(1);
  expect(textOf(command.replies[0])).toContain(messages.casino.${id}.title);
});
`;
}

export function panelSource(id: string): string {
  return `
export function ${id}Panel(played: Played<${pascal(id)}Result>, currency: string): Panel {
  return createPanel({
    category: "casino",
    tone: toneOf(played.net),
    title: text.${id}.title,
    description: [text.${id}.landed(played.result.win), settled(played.bet, played.net, played.account.wallet, currency)].join("\\n"),
  });
}
`;
}

export function messagesBlock(id: string, title: string, description: string): string {
  return `  ${id}: {
    description: ${str(description)},
    title: ${str(title)},
    landed: (win: boolean) => (win ? "Gagné." : "Perdu."),
  },`;
}

/** Colonnes ajoutées à `guild_settings` pour un jeu : nom SQL, et Drizzle. */
const column = (name: string, suffix: "enabled" | "max_bet") => `casino_${snake(name)}_${suffix}`;

/** Fonctions SQL du panneau (`panel_casino`, `panel_set_casino_game`), complètes pour la liste de jeux donnée. */
export function casinoFunctionsSql(games: readonly string[], maxBet: Readonly<Record<string, number>>, worstNet: Readonly<Record<string, number>>): string {
  const when = (suffix: "enabled" | "max_bet", fallback: (game: string) => string) =>
    games
      .map((game, index) => {
        const value = `coalesce(s.${column(game, suffix)}, ${fallback(game)})`;

        return index === games.length - 1 ? `        ELSE ${value}` : `        WHEN '${game}' THEN ${value}`;
      })
      .join("\n");
  const values = games.map((game, index) => `(${index + 1}, '${game}', ${maxBet[game]}, ${worstNet[game]})`).join(", ");
  const list = games.map((game) => `'${game}'`).join(", ");
  const updates = games
    .map(
      (game) =>
        `      ${column(game, "enabled")} = CASE WHEN p_game = '${game}' THEN coalesce(p_enabled, ${column(game, "enabled")}) ELSE ${column(game, "enabled")} END,\n` +
        `      ${column(game, "max_bet")} = CASE WHEN p_game = '${game}' THEN coalesce(p_max_bet, ${column(game, "max_bet")}) ELSE ${column(game, "max_bet")} END,`,
    )
    .join("\n");

  return `-- Le casino d'un serveur : chaque jeu (ouvert ou non, mise maximale réglée et mise que le compte du casino couvre vraiment,
-- valeur par défaut, parties et résultat des dernières 24 h) et le compte du casino lui-même.
CREATE OR REPLACE FUNCTION panel_casino(p_guild_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_games jsonb;
  v_fund bigint;
  v_jackpot bigint;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  SELECT coalesce(max(f.balance), 0), coalesce(max(f.jackpot), 0) INTO v_fund, v_jackpot
  FROM casino_fund f WHERE f.guild_id = p_guild_id;

  SELECT jsonb_agg(
    jsonb_build_object(
      'game', d.game,
      'enabled', CASE d.game
${when("enabled", () => "true")}
      END,
      'max_bet', CASE d.game
${when("max_bet", () => "d.def")}
      END,
      'covered_bet', least(v_fund / 100, (v_fund * 20 / 100) / d.max_net),
      'default_max_bet', d.def,
      'rounds_24h', st.rounds,
      'house_net_24h', st.net
    ) ORDER BY d.ord
  )
  INTO v_games
  FROM (VALUES ${values})
    AS d(ord, game, def, max_net)
  LEFT JOIN guild_settings s ON s.guild_id = p_guild_id
  CROSS JOIN LATERAL (
    -- Une main de blackjack compte une fois (sa mise) ; les autres jeux écrivent une ligne par partie non nulle.
    SELECT
      count(*) FILTER (WHERE d.game <> 'blackjack' OR c.reason = 'casino:blackjack:bet') AS rounds,
      coalesce(sum(c.amount), 0) AS net
    FROM casino_entry c
    WHERE c.guild_id = p_guild_id
      AND c.pool = 'casino'
      AND c.created_at > now() - interval '24 hours'
      AND c.reason LIKE 'casino:' || d.game || ':%'
  ) st;

  RETURN jsonb_build_object(
    'generated_at', now(),
    'currency_name', coalesce((SELECT s.currency_name FROM guild_settings s WHERE s.guild_id = p_guild_id), 'pièces'),
    'min_bet', 10,
    'bet_ceiling', 100000,
    'fund', v_fund,
    'jackpot', v_jackpot,
    'games', v_games
  );
END;
$$;
--> statement-breakpoint
-- Ouvre ou ferme un jeu, ou change sa mise maximale (les arguments omis ne changent rien). Journalisé avec son auteur.
-- Renvoie le casino à jour.
CREATE OR REPLACE FUNCTION panel_set_casino_game(
  p_guild_id text,
  p_game text DEFAULT NULL,
  p_enabled boolean DEFAULT NULL,
  p_max_bet integer DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_game IS NULL OR p_game NOT IN (${list}) THEN
    RAISE EXCEPTION 'invalid game' USING ERRCODE = '22023';
  END IF;
  IF p_max_bet IS NOT NULL AND p_max_bet NOT BETWEEN 10 AND 100000 THEN
    RAISE EXCEPTION 'invalid max bet' USING ERRCODE = '22023';
  END IF;

  IF p_enabled IS NOT NULL OR p_max_bet IS NOT NULL THEN
    INSERT INTO guild_settings (guild_id) VALUES (p_guild_id) ON CONFLICT (guild_id) DO NOTHING;

    UPDATE guild_settings SET
${updates}
      updated_at = now()
    WHERE guild_id = p_guild_id;

    INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
    VALUES (
      gen_random_uuid(),
      'settings.casino',
      p_guild_id,
      now(),
      panel_caller_discord_id(),
      NULL,
      jsonb_strip_nulls(jsonb_build_object(
        'game', p_game,
        'enabled', p_enabled,
        'max_bet', p_max_bet,
        'source', 'panel'
      ))
    );
  END IF;

  RETURN panel_casino(p_guild_id);
END;
$$;
`;
}

export function migrationSource(o: { name: string; maxBet: number; worstNet: number; games: readonly string[]; allMaxBet: Record<string, number>; allWorstNet: Record<string, number> }): string {
  return `-- Casino : nouveau jeu \`${o.name}\`, réglé comme les autres depuis le panneau (ouvert ou fermé, mise maximale).
-- Mise maximale par défaut ${o.maxBet} ; pire gain net ${o.worstNet} fois la mise (\`WORST_NET.${o.name}\` côté bot, repris dans \`panel_casino\`).
-- Règles de l'économie fermée (docs/architecture.md) : aucun jeu ne rend plus que la mise en moyenne.
-- Généré par \`bun run new casino-game ${o.name}\` : \`panel_casino\` et \`panel_set_casino_game\` sont réécrites pour tous les jeux.

ALTER TABLE guild_settings
  ADD COLUMN IF NOT EXISTS ${column(o.name, "enabled")} boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS ${column(o.name, "max_bet")} integer NOT NULL DEFAULT ${o.maxBet};
--> statement-breakpoint
ALTER TABLE guild_settings ADD CONSTRAINT guild_settings_casino_${snake(o.name)}_max_bet CHECK (${column(o.name, "max_bet")} BETWEEN 10 AND 100000);
--> statement-breakpoint
${casinoFunctionsSql(o.games, o.allMaxBet, o.allWorstNet)}`;
}

export function planCasinoGame(o: CasinoGameOptions, paths: Paths = path): Generated {
  const name = o.name;

  if (!/^[a-z][a-z0-9]{1,19}$/.test(name)) {
    throw new Error(`Nom « ${name} » invalide : minuscules et chiffres, un seul mot de 2 à 20 caractères (ex. : crash).`);
  }
  if ((GAMES as readonly string[]).includes(name)) {
    throw new Error(`Le jeu « ${name} » existe déjà (jeux : ${GAMES.join(", ")}).`);
  }
  if (!Number.isInteger(o.maxBet) || o.maxBet < 10 || o.maxBet > 100_000) throw new Error("--max-bet : un entier entre 10 et 100000.");
  if (!Number.isInteger(o.worstNet) || o.worstNet < 1) throw new Error("--worst-net : un entier d'au moins 1 (pire gain net, en multiple de la mise).");

  const id = camel(name);
  const title = titleCase(name);
  const description = o.description ?? `${title} : à décrire`;
  if (description.length > 100) throw new Error("La description d'une commande Discord est limitée à 100 caractères.");

  const games = [...GAMES, name] as readonly string[];
  const allMaxBet = { ...MAX_BET, [name]: o.maxBet } as Record<string, number>;
  const allWorstNet = { ...WORST_NET, [name]: o.worstNet } as Record<string, number>;
  const migration = `${nextMigrationNumber(o.existing ?? migrationFiles(paths.migrations))}_casino_${snake(name)}.sql`;
  const cap = pascal(name);
  const src = paths.botSrc;

  const plan = new Plan()
    .create(join(src, "domain/casino", `${kebab(name)}.ts`), domainSource(id, title))
    .create(join(paths.botTest, "domain/casino", `${kebab(name)}.test.ts`), domainTestSource(id))
    .create(join(src, "discord/commands/casino", `${kebab(name)}.ts`), commandSource(id, name))
    .create(join(paths.botTest, "discord/commands/casino", `${kebab(name)}.test.ts`), commandTestSource(id, name))
    .create(join(paths.migrations, migration), migrationSource({ name, maxBet: o.maxBet, worstNet: o.worstNet, games, allMaxBet, allWorstNet }))
    .edit(join(src, "domain/casino/casino-rules.ts"), "règles du casino (casino-rules.ts)", (source) => {
      const withGames = replaceOnce(source, /(export const GAMES = \[[^\]]*)(\] as const;)/, (_m, head, tail) => `${head}, ${str(name)}${tail}`, "liste des jeux");
      const withMax = insertInBlock(withGames, /export const MAX_BET: [^=]+= \{/, `  ${name}: ${o.maxBet},`, "mises maximales");

      return replaceOnce(withMax, /(export const WORST_NET: [^=]+= \{[^}]*?) \};/, (_m, head) => `${head}, ${name}: ${o.worstNet} };`, "pires gains nets");
    })
    .edit(join(src, "domain/casino/casino-service.ts"), "service du casino (casino-service.ts)", (source) => {
      const withImport = insertImport(source, `import { settle${cap}, type ${cap}Result } from "./${kebab(name)}.ts";`, "./", "casino-service.ts");
      const method = `  /** ${title} : jeu à issue immédiate, réglé en une écriture du grand livre. */
  async ${id}(guildId: string, memberId: string, bet: number, key: string): Promise<Played<${cap}Result>> {
    await this.assertPlayable(guildId, ${str(name)}, bet);
    const result = settle${cap}(this.random, bet);

    return this.finish(guildId, memberId, ${str(name)}, bet, result.payout, key, result);
  }

`;

      return replaceOnce(withImport, /(  \/\*\*\n   \* Début d'une main de blackjack)/, (_m, head) => `${method}${head}`, "emplacement de la méthode");
    })
    .edit(join(src, "discord/casino/panels.ts"), "panneaux du casino (panels.ts)", (source) => {
      const withImport = insertImport(source, `import type { ${cap}Result } from "@/domain/casino/${kebab(name)}.ts";`, "@/domain/casino/", "panels.ts");

      return `${withImport.replace(/\n*$/, "\n")}${panelSource(id)}`;
    })
    .edit(join(src, "discord/messages/casino.ts"), "textes du casino (messages/casino.ts)", (source) => insertInBlock(source, /export const casinoMessages = \{/, messagesBlock(id, title, description), "messages/casino.ts"))
    .edit(join(src, "database/postgres/schema/guild.ts"), "colonnes de guild_settings (schema/guild.ts)", (source) => {
      const lines = `  casino${cap}Enabled: boolean(${str(column(name, "enabled"))}).notNull().default(true),\n  casino${cap}MaxBet: integer(${str(column(name, "max_bet"))}).notNull().default(${o.maxBet}),\n`;
      const last = [...source.matchAll(/^  casino\w+MaxBet: [^\n]*\n/gm)].at(-1);

      if (!last) throw new EditError("schema/guild.ts : colonnes casino introuvables");

      const end = last.index + last[0].length;

      return `${source.slice(0, end)}${lines}${source.slice(end)}`;
    })
    .edit(join(paths.panelSrc, "lib/panel-db/casino/casino-schema.ts"), "liste des jeux du panneau (casino-schema.ts)", (source) =>
      replaceOnce(source, /(export const GAMES = \[[^\]]*)(\] as const;)/, (_m, head, tail) => `${head}, ${str(name)}${tail}`, "liste des jeux du panneau"),
    )
    .edit(join(paths.panelSrc, "lib/panel-db/treasury/treasury-schema.ts"), "noms des jeux du panneau (treasury-schema.ts)", (source) =>
      replaceOnce(source, /(const GAMES: Record<string, string> = \{[^}]*?) \};/, (_m, head) => `${head}, ${name}: ${str(title)} };`, "noms des jeux"),
    )
    .edit(join(paths.panelSrc, "components/casino/casino-view.tsx"), "tuiles des jeux (casino-view.tsx)", (source) =>
      insertInBlock(
        source,
        /const GAME_INFO: [^=]+= \{/,
        `  ${name}: { title: ${str(title)}, command: ${str(`/casino ${name}`)}, blurb: ${str(description)}, icon: "dice" },`,
        "casino-view.tsx",
      ),
    );

  registerCommand(plan, { group: "casino", dir: "casino", name, id }, paths);

  return {
    plan,
    checks: [
      { label: "types du bot", command: ["bun", "run", "check"], cwd: paths.bot },
      { label: "tests du casino et de la base", command: ["bun", "test", "test/domain/casino", "test/discord", "test/database", "test/architecture.test.ts"], cwd: paths.bot },
    ],
    next: [
      `Écrire les vraies règles dans apps/bot/src/domain/casino/${kebab(name)}.ts : le modèle généré est un pile ou face à 49 %. Garder \`theoreticalReturn\` < 1 et le pire gain net sous WORST_NET.${name} (casino-rules.ts), puis adapter son test.`,
      `Compléter les textes de messages/casino.ts (« ${id} ») et la tuile de apps/panel/src/components/casino/casino-view.tsx (icône, description).`,
      "Ajouter le jeu à la phrase de `messages.groups.casino` (messages/groups.ts), à la liste de modules-view.tsx et de play-preview.tsx (panneau).",
      "Le panneau liste les jeux depuis la base : la migration générée réécrit `panel_casino` et `panel_set_casino_game`. Version du bot : nouvelle commande = version mineure (apps/bot/package.json).",
    ],
  };
}
