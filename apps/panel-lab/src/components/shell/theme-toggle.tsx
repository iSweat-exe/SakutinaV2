"use client";

import { Moon, Sun } from "runeicons-react";
import { Button } from "@/components/ui/button";

/** Bascule clair / sombre. Les deux icônes sont dans le HTML et le CSS choisit : aucun état, donc aucun décalage à l'hydratation. */
export function ThemeToggle() {
  const toggle = () => {
    const dark = document.documentElement.classList.toggle("dark");

    try {
      localStorage.setItem("lab-theme", dark ? "dark" : "light");
    } catch {
      // Stockage refusé : le thème vaut pour cette page seulement.
    }
  };

  return (
    <Button variant="outline" size="icon" onClick={toggle} aria-label="Toggle light or dark theme">
      <span className="hidden dark:block">
        <Sun />
      </span>
      <span className="dark:hidden">
        <Moon />
      </span>
    </Button>
  );
}
