import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Building blocks of the documentation pages: plain elements with the reading styles of the docs. */
export const P = ({ children }: Readonly<{ children: ReactNode }>) => <p className="leading-7 text-foreground/90">{children}</p>;

export const Code = ({ children }: Readonly<{ children: ReactNode }>) => (
  <code className="rounded-md border bg-muted/60 px-1.5 py-0.5 font-mono text-[0.85em]">{children}</code>
);

export const UL = ({ children }: Readonly<{ children: ReactNode }>) => (
  <ul className="ml-5 flex list-disc flex-col gap-1.5 leading-7 text-foreground/90 marker:text-primary">{children}</ul>
);

export const OL = ({ children }: Readonly<{ children: ReactNode }>) => (
  <ol className="ml-5 flex list-decimal flex-col gap-1.5 leading-7 text-foreground/90 marker:text-primary">{children}</ol>
);

export const A = ({ href, children }: Readonly<{ href: string; children: ReactNode }>) => (
  <Link href={href} className="font-medium text-primary underline underline-offset-4 hover:opacity-80">
    {children}
  </Link>
);

export function Callout({ title, children }: Readonly<{ title: string; children: ReactNode }>) {
  return (
    <aside className="rounded-xl border border-primary/30 bg-primary/5 p-4">
      <p className="mb-1 text-sm font-semibold">{title}</p>
      <div className="flex flex-col gap-2 text-sm leading-6 text-foreground/90">{children}</div>
    </aside>
  );
}

/** The feature cards of the introduction: a title and a line, in a grid. */
export function Cards({ items }: Readonly<{ items: ReadonlyArray<Readonly<{ title: string; text: string; href?: string }>> }>) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {items.map((item) => {
        const card = (
          <div className={cn("h-full rounded-xl border bg-card p-5", item.href && "transition-colors hover:border-primary/50")}>
            <p className="font-semibold">{item.title}</p>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">{item.text}</p>
          </div>
        );

        return item.href ? (
          <Link key={item.title} href={item.href}>
            {card}
          </Link>
        ) : (
          <div key={item.title}>{card}</div>
        );
      })}
    </div>
  );
}

/** A table of commands (or of any two or three columns). */
export function Table({ head, rows }: Readonly<{ head: readonly string[]; rows: ReadonlyArray<readonly ReactNode[]> }>) {
  return (
    <div className="overflow-x-auto rounded-xl border">
      <table className="w-full text-left text-sm">
        <thead className="bg-muted/50 text-xs text-muted-foreground uppercase">
          <tr>
            {head.map((cell) => (
              <th key={cell} scope="col" className="px-4 py-2.5 font-medium">
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((row, index) => (
            <tr key={index} className="align-top">
              {row.map((cell, column) => (
                <td key={column} className="px-4 py-2.5 leading-6">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
