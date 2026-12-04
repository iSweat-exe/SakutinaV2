"use client";

import { useParams } from "next/navigation";

/** Link to a page of the server being viewed: `href("manage/phaethon")` → `/servers/<id>/manage/phaethon`. */
export function useGuildHref(): (page: string) => string {
  const { guildId } = useParams<{ guildId?: string }>();

  return (page) => (guildId ? `/servers/${guildId}/${page.replace(/^\//, "")}` : "/servers");
}

/** Link to a management page: `href("phaethon")` → `/servers/<id>/manage/phaethon`. */
export function useManageHref(): (page: string) => string {
  const guildHref = useGuildHref();

  return (page) => guildHref(`manage/${page.replace(/^\//, "")}`);
}
