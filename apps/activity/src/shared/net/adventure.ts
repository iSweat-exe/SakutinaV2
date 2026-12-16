import type { AdventureAction, AdventureActionType, AdventureBalance, AdventureFailure, AdventureReply } from "@sakutina/activity-protocol";

/** What the interface supplies for an action: everything but `type` and the request id, which the client adds. */
export type ActionParams<T extends AdventureActionType> = Omit<Extract<AdventureAction, { type: T }>, "type" | "requestId">;

export type AdventureClient = Readonly<{
  call: <T extends AdventureActionType>(
    type: T,
    ...params: keyof ActionParams<T> extends never ? [] : [ActionParams<T>]
  ) => Promise<AdventureReply<T>>;
}>;

const newRequestId = (): string =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;

const unreachable: AdventureFailure = { ok: false, error: "unavailable" };

/**
 * One call = one POST. The player and the server are the session token's: nothing else is sent. Each call that moves money
 * carries an id, and a network failure is retried once with the same id, so a lost answer never pays twice.
 */
export function createAdventureClient(token: string, onBalance: (balance: AdventureBalance) => void): AdventureClient {
  async function send(body: unknown): Promise<Response> {
    return fetch("/api/activity/adventure", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
  }

  return {
    async call(type, ...params) {
      const body = { type, requestId: newRequestId(), ...(params[0] ?? {}) };
      let response: Response;

      try {
        response = await send(body).catch(() => send(body));
      } catch {
        return unreachable;
      }

      try {
        const reply = (await response.json()) as AdventureReply<typeof type>;

        if (reply.ok) onBalance(reply.balance);

        return reply;
      } catch {
        return unreachable;
      }
    },
  };
}
