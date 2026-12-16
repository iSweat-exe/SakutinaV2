import "server-only";
import type { Period } from "../market/market-schema";
import { parseNasdaq, parseNasdaqCandles, type Nasdaq, type NasdaqCandles } from "./nasdaq-schema";
import { callGuildFunction } from "../rpc";

/** The Nasdaq-100 share of one server (read-only), with the signed-in user's session. */
export function getNasdaq(guildId: string): Promise<Nasdaq> {
  return callGuildFunction("panel_nasdaq", guildId, {}, parseNasdaq);
}

/** The Nasdaq-100 share's candles for one period (read-only), with the signed-in user's session. */
export function getNasdaqCandles(guildId: string, period: Period): Promise<NasdaqCandles> {
  return callGuildFunction("panel_nasdaq_candles", guildId, { p_period: period }, parseNasdaqCandles);
}
