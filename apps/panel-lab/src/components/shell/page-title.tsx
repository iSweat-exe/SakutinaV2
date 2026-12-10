"use client";

import { usePathname } from "next/navigation";
import { NAV } from "./nav";

/** Nom de la page courante, pour le fil d'Ariane (le layout est partagé par toutes les pages). */
export function PageTitle() {
  const slug = usePathname().split("/")[3];

  return <>{NAV.flatMap((group) => group.items).find((item) => item.slug === slug)?.name ?? "Overview"}</>;
}
