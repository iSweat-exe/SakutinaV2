"use client";

import { Braces } from "runeicons-react";
import { VARIABLES, VARIABLE_GROUPS, type VariableType } from "@sakutina/embed-design";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/** The catalogue of data a design can show, as a menu. `types` limits it (a text takes text, numbers and ratios). */
export function InsertData({
  types,
  onPick,
  label = "Insert data",
  variant = "outline",
}: Readonly<{ types: readonly VariableType[]; onPick: (name: string) => void; label?: string; variant?: "outline" | "secondary" }>) {
  const groups = VARIABLE_GROUPS.map((group) => ({
    group,
    items: VARIABLES.filter((variable) => variable.group === group && types.includes(variable.type)),
  })).filter(({ items }) => items.length > 0);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant={variant} size="sm" className="min-h-9 pointer-coarse:min-h-10 gap-1.5">
          <Braces size={14} /> {label}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 w-64 overflow-y-auto">
        {groups.map(({ group, items }, index) => (
          <div key={group}>
            {index > 0 ? <DropdownMenuSeparator /> : null}
            <DropdownMenuLabel>{group}</DropdownMenuLabel>
            {items.map((variable) => (
              <DropdownMenuItem
                key={variable.name}
                onSelect={() => onPick(variable.name)}
                className="flex items-center justify-between gap-3"
              >
                <span>{variable.label}</span>
                <code className="text-xs text-muted-foreground">{variable.name}</code>
              </DropdownMenuItem>
            ))}
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
