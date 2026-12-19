"use client";

import { useSyncExternalStore } from "react";
import { PanelLeft, PanelLeftClose, PanelLeftFill } from "runeicons-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

const SIZES = [
  { id: "collapsed", label: "Collapse the menu (60 px)", icon: PanelLeftClose, hideWhenCollapsed: true },
  { id: "standard", label: "Standard menu (240 px)", icon: PanelLeft, hideWhenCollapsed: false },
  { id: "large", label: "Large menu (340 px)", icon: PanelLeftFill, hideWhenCollapsed: true },
] as const;

type Size = (typeof SIZES)[number]["id"];

const read = (): Size => {
  const value = document.documentElement.dataset.sidebar;
  return value === "collapsed" || value === "large" ? value : "standard";
};

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-sidebar"] });
  return () => observer.disconnect();
}

/**
 * Width of the left column. The choice lives on <html data-sidebar> (applied by an inline script before first paint, so
 * a reload never jumps) and in localStorage. While collapsed only the "standard" button is left, as the way back.
 */
export function SidebarSize() {
  const size = useSyncExternalStore(subscribe, read, (): Size => "standard");

  const choose = (next: Size) => {
    const root = document.documentElement;
    if (next === "standard") root.removeAttribute("data-sidebar");
    else root.setAttribute("data-sidebar", next);

    try {
      if (next === "standard") localStorage.removeItem("sakutina-sidebar");
      else localStorage.setItem("sakutina-sidebar", next);
    } catch {
      // Storage refused: the choice holds for this page only.
    }
  };

  return (
    <div className="flex items-center justify-center gap-1 max-lg:hidden" role="group" aria-label="Menu width">
      {SIZES.map(({ id, label, icon: Icon, hideWhenCollapsed }) => (
        <Tooltip key={id}>
          <TooltipTrigger asChild>
            <Button
              variant={size === id ? "secondary" : "ghost"}
              size="icon"
              className={cn("size-8 pointer-coarse:size-10", hideWhenCollapsed && "sb-hide-collapsed")}
              aria-label={label}
              aria-pressed={size === id}
              onClick={() => choose(id)}
            >
              <Icon size={16} />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="top">{size === "collapsed" && id === "standard" ? "Expand the menu" : label}</TooltipContent>
        </Tooltip>
      ))}
    </div>
  );
}
