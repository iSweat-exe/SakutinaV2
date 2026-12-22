import Link from "next/link";
import type { ReactNode } from "react";
import { Icon, type IconName } from "@/v2/icon";
import { CopyChip } from "./copy-chip";

/** Building blocks of the documentation pages; their styles are those of `.dcs` (components/public/docs.css). */
export const P = ({ children }: Readonly<{ children: ReactNode }>) => <p>{children}</p>;

/** A command becomes a button that copies it; anything else stays inline code. */
export const Code = ({ children }: Readonly<{ children: ReactNode }>) =>
  typeof children === "string" && children.startsWith("/") ? <CopyChip text={children} /> : <code>{children}</code>;

export const UL = ({ children }: Readonly<{ children: ReactNode }>) => <ul className="ql">{children}</ul>;

export const OL = ({ children }: Readonly<{ children: ReactNode }>) => <ol>{children}</ol>;

export const A = ({ href, children }: Readonly<{ href: string; children: ReactNode }>) => <Link href={href}>{children}</Link>;

export function Callout({ title, children }: Readonly<{ title: string; children: ReactNode }>) {
  return (
    <aside className="note">
      <Icon name="lock" />
      <p>
        <strong>{title}</strong> {children}
      </p>
    </aside>
  );
}

/** The feature cards of the introduction. */
export function Cards({
  items,
}: Readonly<{ items: ReadonlyArray<Readonly<{ title: string; icon: IconName; text: string; href: string }>> }>) {
  return (
    <div className="cards">
      {items.map((item) => (
        <Link key={item.title} href={item.href} className="fc">
          <span className="tile">
            <Icon name={item.icon} />
          </span>
          <span>
            <b>{item.title}</b>
            <span>{item.text}</span>
          </span>
        </Link>
      ))}
    </div>
  );
}

/** "Where to start": one line per kind of reader. */
export function Paths({ items }: Readonly<{ items: ReadonlyArray<Readonly<{ who: string; text: string; href: string }>> }>) {
  return (
    <div className="paths">
      {items.map((item) => (
        <Link key={item.who} href={item.href} className="path">
          <b>{item.who}</b>
          <span>{item.text}</span>
          <Icon name="right" />
        </Link>
      ))}
    </div>
  );
}

/** A table of two or three columns. */
export function Table({ head, rows }: Readonly<{ head: readonly string[]; rows: ReadonlyArray<readonly ReactNode[]> }>) {
  return (
    <div className="tbl">
      <table>
        <thead>
          <tr>
            {head.map((cell) => (
              <th key={cell} scope="col">
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {row.map((cell, column) => (
                <td key={column}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
