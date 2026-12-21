import { expect, test } from "bun:test";

import { MemoryVerificationStore } from "@/database/in-memory/memory-verification-store.ts";
import { syncVerificationGates } from "@/discord/verification/gate-sync.ts";
import { VerificationService } from "@/domain/verification/verification-service.ts";

function setup() {
  const store = new MemoryVerificationStore();
  const service = new VerificationService(store, "sel");
  const posted: string[] = [];
  const channel = (writable: boolean) => ({
    isSendable: () => writable,
    send: async (payload: unknown) => (posted.push(JSON.stringify(payload).slice(0, 40)), { id: "m-1" }),
  });
  const guild = {
    name: "Serveur",
    channels: {
      cache: new Map([
        ["c-ok", channel(true)],
        ["c-ro", channel(false)],
      ]),
      fetch: async () => null,
    },
  };
  const client = { guilds: { cache: new Map([["g", guild]]) } } as never;

  return { store, service, client, posted };
}

const pending = async (service: VerificationService, store: MemoryVerificationStore, channelId: string) => {
  const gate = await service.createGate({
    guildId: "g",
    channelId,
    roleId: "r",
    title: "Vérification",
    buttonLabel: "Vérifier",
    createdBy: "admin",
  });
  // The panel writes `pending`; the command writes `posted`.
  await store.markGate(gate.id, "posted", null);
  (store as unknown as { gateList: Map<string, unknown> }).gateList.set(gate.id, { ...gate, status: "pending" });

  return gate;
};

test("un portail demandé par le panneau est publié, retenu avec son message, et ne l'est qu'une fois", async () => {
  const { store, service, client, posted } = setup();
  const gate = await pending(service, store, "c-ok");

  await syncVerificationGates(client, service);
  await syncVerificationGates(client, service);

  expect(posted).toHaveLength(1);
  expect(await service.gate(gate.id)).toMatchObject({ status: "posted", messageId: "m-1" });
});

test("un salon où le bot ne peut pas écrire, ou inconnu, marque le portail « failed » sans bloquer les autres", async () => {
  const { store, service, client, posted } = setup();
  const blocked = await pending(service, store, "c-ro");
  const unknown = await pending(service, store, "c-gone");
  const fine = await pending(service, store, "c-ok");

  await syncVerificationGates(client, service);

  expect((await service.gate(blocked.id))?.status).toBe("failed");
  expect((await service.gate(unknown.id))?.status).toBe("failed");
  expect((await service.gate(fine.id))?.status).toBe("posted");
  expect(posted).toHaveLength(1);
});
