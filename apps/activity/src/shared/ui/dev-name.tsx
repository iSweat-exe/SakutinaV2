import { createContext, useContext, useMemo, type ReactNode } from "react";

const DevelopersContext = createContext<ReadonlySet<string>>(new Set());

/** Gives every name below it the developer effect for the members the server flagged (`HallView.developers`). */
export function DevelopersProvider({ ids, children }: { ids: readonly string[]; children: ReactNode }) {
  const set = useMemo(() => new Set(ids), [ids]);

  return <DevelopersContext.Provider value={set}>{children}</DevelopersContext.Provider>;
}

/** A member's name: plain, or an animated purple gradient with sparkles when the member develops the bot. */
export function PlayerName({ id, name }: { id: string; name: string }) {
  const developer = useContext(DevelopersContext).has(id);

  if (!developer) return <>{name}</>;

  return (
    <span className="devname">
      {name}
      <i className="devspark s1" aria-hidden />
      <i className="devspark s2" aria-hidden />
      <i className="devspark s3" aria-hidden />
    </span>
  );
}
