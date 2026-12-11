import { useState } from "react";

import type { NewsEntry } from "@sakutina/activity-protocol";
import { BIG_CONFETTI } from "@/shared/lib/confetti.ts";
import { Confetti } from "@/shared/ui/confetti.tsx";
import { NewsArt } from "./news-art.tsx";

const COVERS = ["#8b4dff", "#ff4f8b", "#3b1f8f", "#14b88a"] as const;

const dateOf = (date: string): string => {
  const parsed = new Date(`${date}T12:00:00`);

  return Number.isNaN(parsed.getTime()) ? date : parsed.toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
};

function Check() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
      <circle cx="11" cy="11" r="9.5" fill="#3be07a" stroke="#170b38" strokeWidth="3" />
      <path d="M6.5 11.5 10 15 16 8" fill="none" stroke="#170b38" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

type Props = Readonly<{ news: readonly NewsEntry[]; onClose: () => void }>;

/** « Quoi de neuf ? »: one page per release, newest first; the first sentence leads, the rest are the points. */
export function WhatsNew({ news, onClose }: Props) {
  const [page, setPage] = useState(0);
  const [tick, setTick] = useState(0);
  const [done, setDone] = useState(false);
  const entry = news[page];

  if (!entry) return null;

  const last = page === news.length - 1;
  const [lead, ...points] = entry.items;
  const go = (next: number) => {
    if (next === page) return;

    setPage(next);
    setTick((value) => value + 1);
  };
  const finish = () => {
    setDone(true);
    setTimeout(onClose, 1_800);
  };

  if (done) return <Confetti pieces={BIG_CONFETTI} zIndex={80} />;

  return (
    <>
      <div className="wn-veil" style={{ overflow: "hidden" }}>
        <div className="wn-rays" />
      </div>
      <div className="wn-modal" role="dialog" aria-label="Nouveautés de la version" style={{ zIndex: 71 }}>
        <div className="wn-banner">
          <div className="wn-bt dsp">QUOI DE NEUF ?</div>
          <div className="wn-vers">
            Version {entry.version} · {dateOf(entry.date)}
          </div>
        </div>
        <button className="btn btn-g sm wn-x" onClick={onClose} aria-label="Fermer">
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <path d="M3 3 15 15M15 3 3 15" fill="none" stroke="#fff" strokeWidth="3.6" strokeLinecap="round" />
          </svg>
        </button>

        <div className={`wn-art wn-s${tick % 2}`} style={{ background: COVERS[page % COVERS.length] }}>
          <NewsArt version={entry.version} />
        </div>
        <div className={`wn-txt wn-s${tick % 2}`}>
          <div className="wn-new">{page === 0 ? "NOUVEAU" : "DÉJÀ LÀ"}</div>
          <div className="wn-ttl">{entry.title}</div>
          {lead && <div className="wn-desc">{lead}</div>}
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 6 }}>
            {points.map((point) => (
              <div key={point} className="wn-bl">
                <Check />
                {point}
              </div>
            ))}
          </div>
        </div>

        <div className="wn-foot">
          <div style={{ display: "flex", alignItems: "center", gap: 12 }} role="group" aria-label="Pages">
            {news.map((item, index) => (
              <button
                key={item.version}
                className={`wn-dt${index === page ? " on" : ""}`}
                onClick={() => go(index)}
                aria-label={`Version ${item.version}, ${index + 1} sur ${news.length}`}
              />
            ))}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            {page > 0 && (
              <button className="btn btn-g sm" onClick={() => go(page - 1)}>
                Précédent
              </button>
            )}
            <button className="btn btn-y lg" style={{ minWidth: 230 }} onClick={last ? finish : () => go(page + 1)}>
              {last ? "C'EST PARTI !" : "SUIVANT"}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
