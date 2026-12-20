import { Events } from "discord.js";

import { defineEvent } from "@/discord/events/types.ts";
import { captureAvatar } from "@/discord/members/avatar-capture.ts";
import { AVATAR_THUMBNAIL_SIZE } from "@/domain/phaethon/phaethon-rules.ts";
import { identityOf } from "@/discord/members/identity.ts";

/** Nom d'utilisateur, nom affiché et avatar du compte (communs à tous les serveurs). */
export const userUpdate = defineEvent({
  name: Events.UserUpdate,
  execute({ phaethonTracker, phaethonService, memberService }, oldUser, newUser) {
    if (newUser.bot || oldUser.partial) {
      return;
    }

    // L'événement vaut pour tous les serveurs : il est daté dans chaque serveur du bot où le membre est présent.
    const guilds = [...newUser.client.guilds.cache.values()].filter((guild) => guild.members.cache.has(newUser.id));
    const guildIds = guilds.map((guild) => guild.id);

    if (oldUser.globalName !== newUser.globalName || oldUser.avatar !== newUser.avatar || oldUser.username !== newUser.username) {
      for (const guild of guilds) {
        const member = guild.members.cache.get(newUser.id);

        if (member) {
          void memberService.setIdentity(guild.id, newUser.id, identityOf(member)).catch(() => undefined);
        }
      }
    }

    const at = new Date();
    const emit = (kind: "username" | "display-name" | "avatar" | "banner", oldValue: string | null, newValue: string | null) => {
      for (const guildId of guildIds) {
        phaethonTracker.recordIdentity({
          id: crypto.randomUUID(),
          guildId,
          memberId: newUser.id,
          kind,
          oldValue,
          newValue,
          at,
        });
      }
    };

    if (oldUser.username !== newUser.username) {
      emit("username", oldUser.username, newUser.username);
    }

    if (oldUser.globalName !== newUser.globalName) {
      emit("display-name", oldUser.globalName, newUser.globalName);
    }

    if (oldUser.avatar !== newUser.avatar) {
      emit("avatar", oldUser.avatar, newUser.avatar);
      void captureAvatar(
        phaethonService,
        guildIds,
        newUser.id,
        newUser.avatar,
        newUser.avatarURL({ extension: "webp", size: AVATAR_THUMBNAIL_SIZE }),
      );
    }

    // `undefined` : bannière non chargée, on ne devine pas.
    if (oldUser.banner !== undefined && newUser.banner !== undefined && oldUser.banner !== newUser.banner) {
      emit("banner", oldUser.banner, newUser.banner);
    }
  },
});
