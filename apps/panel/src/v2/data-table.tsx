import type { CSSProperties, ReactNode } from "react";
import { EmptyState, Skeleton } from "./primitives";
import type { IconName } from "./icon";

export interface Column<T> {
  key: string;
  label: string;
  /** Grid track, e.g. `"1.4fr"`, `"96px"`. Default `1fr`. */
  width?: string;
  /** Right-aligned mono figures: counts, ms, MB, ids, dates. */
  numeric?: boolean;
  /** At 760 px and below the row stacks: the `title` column leads the first line, the `status` column sits at its right. */
  role?: "title" | "status";
  cell: (row: T) => ReactNode;
}

/**
 * Not a `<table>` box: a grid of hairline-separated rows under a muted header. Stacks on mobile, shows `loading`
 * skeleton rows (so the layout does not shift when data arrives) and an empty state with a dashed outline.
 */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  onRowClick,
  loading,
  empty,
  label,
}: Readonly<{
  columns: ReadonlyArray<Column<T>>;
  rows: readonly T[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  /** Number of skeleton rows to show instead of the data. */
  loading?: number;
  empty?: { icon: IconName; title: string; hint?: string };
  label: string;
}>) {
  const style = { ["--cols" as string]: columns.map((c) => c.width ?? "1fr").join(" ") } as CSSProperties;
  const cellClass = (c: Column<T>) => `tc${c.numeric ? " r m" : ""}`;

  if (!loading && rows.length === 0 && empty) return <EmptyState {...empty} />;

  return (
    <div className="dt" role="table" aria-label={label} style={style}>
      <div className="tr th" role="row">
        {columns.map((c) => (
          <span key={c.key} role="columnheader" className={`tc${c.numeric ? " r" : ""}`}>
            {c.label}
          </span>
        ))}
      </div>
      {loading
        ? Array.from({ length: loading }, (_, i) => (
            <div className="tr" role="row" key={i} aria-hidden="true">
              {columns.map((c) => (
                <span key={c.key} className={cellClass(c)} data-role={c.role} data-label={c.label}>
                  <Skeleton width={c.numeric ? 48 : "70%"} height={16} />
                </span>
              ))}
            </div>
          ))
        : rows.map((row) => {
            const cells = columns.map((c) => (
              <span key={c.key} role="cell" className={cellClass(c)} data-role={c.role} data-label={c.label}>
                {c.cell(row)}
              </span>
            ));
            return onRowClick ? (
              <button type="button" role="row" className="tr lk" key={rowKey(row)} onClick={() => onRowClick(row)}>
                {cells}
              </button>
            ) : (
              <div className="tr" role="row" key={rowKey(row)}>
                {cells}
              </div>
            );
          })}
    </div>
  );
}
