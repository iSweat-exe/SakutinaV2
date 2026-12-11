import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

/** Base commune à postgres-js (production) et PGlite (tests). */
export type Database = PgDatabase<PgQueryResultHKT>;

export type PostgresConnection = Readonly<{
  db: Database;
  close: () => Promise<void>;
}>;

export const DEFAULT_POOL_MAX = 10;

/**
 * Ouvre le pool du processus bot. La taille borne les requêtes en vol : à 5, le débit plafonnait à 5 / latence
 * (≈ 24 événements/s à 10 ms de latence) ; `connect_timeout` évite qu'une base injoignable bloque tout indéfiniment.
 */
export function connectPostgres(url: string, poolMax: number = DEFAULT_POOL_MAX): PostgresConnection {
  // `prepare: false` : compatible avec le pooler Supabase en mode transaction.
  const client = postgres(url, { max: poolMax, idle_timeout: 30, connect_timeout: 10, max_lifetime: 60 * 30, prepare: false });

  return {
    db: drizzle(client),
    close: () => client.end({ timeout: 5 }),
  };
}
