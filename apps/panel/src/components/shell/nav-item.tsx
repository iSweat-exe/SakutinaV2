"use client";

import Link from "next/link";
import { useRef, type ReactNode } from "react";
import { SlidingIndicator } from "@/components/kit/sliding-indicator";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/**
 * One menu entry: a 16 px icon at a fixed 12 px inset (so it stays centred in the 60 px column) and a label that fades out
 * when the column is collapsed. The tooltip only exists visually in that state (`.sb-tip`).
 */
export function NavItem({
  href,
  active,
  icon,
  label,
  trailing,
}: Readonly<{ href: string; active: boolean; icon: ReactNode; label: string; trailing?: ReactNode }>) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          asChild
          variant="ghost"
          className="relative z-10 w-full justify-start px-3 has-[>svg]:px-3 aria-[current=page]:bg-secondary aria-[current=page]:text-secondary-foreground group-data-[indicator-ready]/nav:aria-[current=page]:bg-transparent"
        >
          <Link href={href} aria-current={active ? "page" : undefined} aria-label={label}>
            {icon}
            <span className="sb-label flex-1 text-left">{label}</span>
            {trailing}
          </Link>
        </Button>
      </TooltipTrigger>
      <TooltipContent side="right" className="sb-tip">
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

export function NavGroupLabel({ children, className }: Readonly<{ children: ReactNode; className?: string }>) {
  return <p className={cn("sb-label px-3 text-xs font-medium text-muted-foreground", className)}>{children}</p>;
}

/** The menu's `<nav>`: the current entry's highlight glides from one page to the next instead of swapping. */
export function NavFrame({ label, children }: Readonly<{ label: string; children: ReactNode }>) {
  const ref = useRef<HTMLElement>(null);

  return (
    <nav ref={ref} aria-label={label} className="group/nav relative flex flex-col gap-4">
      <SlidingIndicator container={ref} activeSelector='a[aria-current="page"]' className="rounded-md bg-secondary" />
      {children}
    </nav>
  );
}
