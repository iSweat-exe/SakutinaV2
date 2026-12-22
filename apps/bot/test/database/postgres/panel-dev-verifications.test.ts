import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { actAs, installFakeSupabaseAuth } from "../../support/fake-supabase.ts";

// Le refus des non-développeurs est déjà vérifié pour toute fonction panel_dev_* par panel-functions.test.ts : ici, le contenu.
const DEV = "11111111-1111-1111-1111-111111111111";
let client: PGlite;

type Result = {
  totals: { records: number; members: number; devices: number; flagged: number };
  records: { user_id: string; guild_id: string; ip_hash: string; risk_score: number }[];
};

beforeAll(async () => {
  client = new PGlite();
  await migrate(drizzle(client) as unknown as Database);
  await installFakeSupabaseAuth(client);
  await client.exec(`
    INSERT INTO auth.identities VALUES ('${DEV}', 'discord', 'd-dev');
    INSERT INTO bot_developer (discord_id, source) VALUES ('d-dev', 'application');
    INSERT INTO verification_record (guild_id, user_id, ip_hash, fingerprint_hash, user_agent, risk_score, verified_at)
      SELECT 'g' || (n % 2), 'u' || (n % 3), 'ip', 'fp' || (n % 4), 'ua', CASE WHEN n < 5 THEN 55 ELSE 0 END,
             now() - make_interval(mins => n)
      FROM generate_series(0, 209) n;
  `);
});

afterAll(async () => {
  await client.close();
});

test("renvoie les 200 plus récentes de tous les serveurs, avec des totaux sur toute la table", async () => {
  await actAs(client, DEV);
  const { value } = (await client.query<{ value: Result }>("SELECT panel_dev_verifications() AS value")).rows[0]!;

  expect(value.totals).toEqual({ records: 210, members: 3, devices: 4, flagged: 5 });
  expect(value.records).toHaveLength(200);
  expect(value.records[0]).toMatchObject({ user_id: "u0", guild_id: "g0", risk_score: 55 });
  expect(new Set(value.records.map((record) => record.guild_id))).toEqual(new Set(["g0", "g1"]));
});
