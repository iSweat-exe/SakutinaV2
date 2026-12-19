"use client";

import { useState, type ReactNode } from "react";
import { Menu } from "runeicons-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

/** Sur petit écran, le menu s'ouvre dans un `Sheet`. */
export function MobileNav({ children, top, bottom }: Readonly<{ children: ReactNode; top?: ReactNode; bottom?: ReactNode }>) {
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="outline" size="icon" className="lg:hidden" aria-label="Open menu">
          <Menu />
        </Button>
      </SheetTrigger>
      <SheetContent
        side="left"
        className="w-[min(20rem,88vw)] gap-3 p-4 pt-[max(1rem,env(safe-area-inset-top))] sm:max-w-none"
        onClick={(event) => (event.target as HTMLElement).closest("a") && setOpen(false)}
      >
        <SheetHeader className="p-0 pr-8">
          <SheetTitle>Sakutina</SheetTitle>
          <SheetDescription>Navigation</SheetDescription>
        </SheetHeader>
        {top}
        <div className="-mx-1 min-h-0 flex-1 overflow-y-auto overscroll-contain px-1">{children}</div>
        {bottom}
      </SheetContent>
    </Sheet>
  );
}
