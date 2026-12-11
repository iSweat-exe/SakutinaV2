"use client";

import { Moon, Sun } from "runeicons-react";
import { Button } from "@/components/ui/button";

const DURATION_MS = 650;

function save(dark: boolean) {
  try {
    localStorage.setItem("sakutina-theme", dark ? "dark" : "light");
  } catch {
    // Stockage refusé : le thème vaut pour cette page seulement.
  }
}

/**
 * Bascule clair / sombre. Le nouveau thème « s'ouvre » en cercle depuis le bouton (View Transitions + `clip-path`).
 * Sans View Transitions ou avec « réduire les animations », la bascule est instantanée.
 * Les deux icônes sont dans le HTML et le CSS choisit : aucun état, donc aucun décalage à l'hydratation.
 */
export function ThemeToggle() {
  const toggle = (event: React.MouseEvent<HTMLButtonElement>) => {
    const root = document.documentElement;
    const apply = () => {
      save(root.classList.toggle("dark"));
    };

    if (typeof document.startViewTransition !== "function" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      apply();
      return;
    }

    const rect = event.currentTarget.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));

    void document.startViewTransition(apply).ready.then(() => {
      root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: DURATION_MS, easing: "cubic-bezier(0.65, 0, 0.35, 1)", pseudoElement: "::view-transition-new(root)" },
      );
    });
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
