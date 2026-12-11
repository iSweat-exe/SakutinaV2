"use client";

import { useState, type ReactNode } from "react";
import { Menu } from "runeicons-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

/** Sur petit écran, le menu s'ouvre dans un `Sheet`. */
export function MobileNav({ children }: Readonly<{ children: ReactNode }>) {
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="outline" size="icon" className="md:hidden" aria-label="Open menu">
          <Menu />
        </Button>
      </SheetTrigger>
      <SheetContent
        side="left"
        className="w-72 overflow-y-auto p-4"
        onClick={(event) => (event.target as HTMLElement).closest("a") && setOpen(false)}
      >
        <SheetHeader className="p-0">
          <SheetTitle>Sakutina</SheetTitle>
          <SheetDescription>Navigation</SheetDescription>
        </SheetHeader>
        {children}
      </SheetContent>
    </Sheet>
  );
}
