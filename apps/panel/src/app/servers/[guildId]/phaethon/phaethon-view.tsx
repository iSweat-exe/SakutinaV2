"use client";

import { useState, useTransition } from "react";
import { ban, review } from "@/app/servers/[guildId]/phaethon/actions";
import { CATEGORIES, FACTORS, band, toEntity, type Entity, type Filter } from "@/components/phaethon/model";
import { number } from "@/lib/format";
import { BAN_REASON_MAX, type Phaethon, type Review } from "@/lib/panel-db/phaethon/phaethon-schema";
import type { PhaethonTrust, ProfileMix } from "@/lib/panel-db/phaethon-trust/phaethon-trust-schema";
import { ProfileMixSection, TrustSection } from "./trust-section";
import { AutoRefresh, Button, EmptyState, KpiStrip, Meter, Modal, Segmented, Tag, Textarea, useToast } from "@/v2";

const initials = (name: string) =>
  name
    .replace(/[^A-Za-z0-9 ]/g, "")
    .slice(0, 2)
    .toUpperCase() || name.slice(0, 2).toUpperCase();

function Avatar({ entity }: Readonly<{ entity: Entity }>) {
  return (
    <span className="pfp">
      {entity.avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- Discord CDN avatar, size fixed by the tile
        <img src={entity.avatarUrl} alt="" />
      ) : (
        initials(entity.name)
      )}
    </span>
  );
}

/** The watchlist, scored by the database; a click opens the dossier where the decision is taken. */
export function PhaethonView({
  guildId,
  phaethon,
  trust,
  mix,
}: Readonly<{ guildId: string; phaethon: Phaethon; trust: PhaethonTrust; mix: ProfileMix }>) {
  const [now] = useState(() => Date.parse(phaethon.generatedAt));
  const entities = phaethon.entries.map((entry) => toEntity(entry, now)).sort((a, b) => b.score - a.score);
  const [filter, setFilter] = useState<Filter>("All");
  const [openId, setOpenId] = useState<string | null>(null);
  const shown = entities.filter((entity) => filter === "All" || (entity.cats as readonly string[]).includes(filter));
  const open = entities.find((entity) => entity.id === openId) ?? null;
  const waiting = entities.some((entity) => entity.banStatus === "pending");

  return (
    <div className="pg-phaethon">
      {waiting && <AutoRefresh ms={4000} />}
      <KpiStrip
        items={[
          { label: "On the list", value: number(entities.length), context: "worth a look" },
          { label: "Members tracked", value: number(phaethon.membersTracked), context: "scored" },
          { label: "Banned, 7 d", value: number(phaethon.banned7d), context: "decided here" },
          { label: "Dismissed, 7 d", value: number(phaethon.dismissed7d), context: "cleared" },
        ]}
      />
      <section aria-label="Watchlist">
        <div className="sh">
          <div>
            <h2 className="t">Watchlist</h2>
            <p>Click an account to review it.</p>
          </div>
        </div>
        <div className="phf">
          <Segmented label="Signal" value={filter} onChange={setFilter} options={CATEGORIES.map((value) => ({ value, label: value }))} />
        </div>
        {shown.length === 0 ? (
          <EmptyState
            icon="check"
            title={entities.length === 0 ? "No account flagged" : "No match"}
            hint={entities.length === 0 ? "Suspicious accounts show up here." : undefined}
          />
        ) : (
          <div className="feed">
            {shown.map((entity) => (
              <button type="button" className="row phrow" key={entity.id} onClick={() => setOpenId(entity.id)}>
                <Avatar entity={entity} />
                <span className="grow">
                  <b>{entity.name}</b>
                  <small>{entity.tags.length > 0 ? entity.tags.join(" · ") : "No signal"}</small>
                </span>
                <span className="phscore">
                  <span className="phbar">
                    <i
                      className={entity.score >= 70 ? "hi" : entity.score >= 45 ? "md" : ""}
                      style={{ width: `${Math.min(100, entity.score)}%` }}
                    />
                  </span>
                  <b>{entity.score}</b>
                  {entity.delta !== 0 && (
                    <small className={entity.delta > 0 ? "up" : "dn"}>
                      {entity.delta > 0 ? "+" : "−"}
                      {Math.abs(entity.delta)}
                    </small>
                  )}
                </span>
                <span className="phdec">
                  {entity.banStatus === "pending" ? (
                    <Tag tone="bad">Ban pending</Tag>
                  ) : entity.review === "watch" ? (
                    <Tag tone="warn">Watching</Tag>
                  ) : entity.review === "dismissed" ? (
                    <Tag tone="ac">Dismissed</Tag>
                  ) : null}
                </span>
              </button>
            ))}
          </div>
        )}
      </section>
      <TrustSection guildId={guildId} trust={trust} />
      <ProfileMixSection guildId={guildId} mix={mix} />
      {open && <Dossier key={open.id} guildId={guildId} entity={open} onClose={() => setOpenId(null)} />}
    </div>
  );
}

function Dossier({ guildId, entity, onClose }: Readonly<{ guildId: string; entity: Entity; onClose: () => void }>) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [reason, setReason] = useState(entity.banReason);
  const [confirming, setConfirming] = useState(false);
  const waiting = entity.banStatus === "pending";

  function decide(status: Review | "clear", done: string) {
    start(async () => {
      const result = await review(guildId, entity.id, status);
      if (result.ok) {
        toast.ok(done, { key: `ph:${entity.id}` });
        if (status !== "watch") onClose();
      } else {
        toast.bad("That decision was refused", { key: `ph:${entity.id}` });
      }
    });
  }

  function confirmBan() {
    start(async () => {
      const result = await ban(guildId, entity.id, reason);
      if (result.ok) {
        setConfirming(false);
        toast.ok("Ban requested, the bot does it within seconds", { key: `ph:${entity.id}` });
      } else {
        toast.bad("Could not request the ban", { key: `ph:${entity.id}` });
      }
    });
  }

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={entity.name}
      description={`${entity.uid} · score ${entity.score} (${band(entity.score).label})`}
    >
      <div className="phdos">
        <p className="phv">{entity.verdict}</p>
        <dl className="phfacts">
          <dt>Account created</dt>
          <dd>{entity.created}</dd>
          <dt>Joined</dt>
          <dd>{entity.joined}</dd>
          <dt>Activity</dt>
          <dd>{entity.status}</dd>
          <dt>Confidence</dt>
          <dd>{entity.conf}%</dd>
        </dl>
        <h3>Score by factor</h3>
        {FACTORS.map(([label, max], index) => (
          <div className="phfac" key={label}>
            <span>{label}</span>
            <Meter value={entity.pts[index] ?? 0} max={max} label={label} />
          </div>
        ))}
        {entity.links.length > 0 && (
          <>
            <h3>Linked accounts</h3>
            {entity.links.map((link) => (
              <p className="phline" key={link.memberId}>
                {link.name ?? `Member …${link.memberId.slice(-4)}`} · {link.relations.join(", ")}
                {link.banned ? " · banned" : ""}
                {link.score !== null ? ` · score ${link.score}` : ""}
              </p>
            ))}
          </>
        )}
        {entity.eco && (
          <>
            <h3>Economy</h3>
            {entity.eco.transfers.map(([who, direction, coins]) => (
              <p className="phline" key={`${who}-${direction}`}>
                {direction === "in" ? "Received" : "Sent"} {number(coins)} {direction === "in" ? "from" : "to"} {who}
              </p>
            ))}
            {entity.eco.casino && (
              <p className="phline">
                Won {entity.eco.casino[0]} of {entity.eco.casino[1]} casino games
              </p>
            )}
          </>
        )}
        <h3>Evidence</h3>
        {entity.events.length === 0 && <p className="phline">Nothing recorded yet.</p>}
        {entity.events.map(([time, kind, , text], index) => (
          <p className="phline" key={index}>
            <span className="phtime">
              {time} · {kind} ·{" "}
            </span>
            {text}
          </p>
        ))}
        <div className="phact">
          <Button
            variant={entity.review === "watch" ? "soft" : "quiet"}
            disabled={pending}
            onClick={() => decide("watch", "Keeping an eye on it")}
          >
            Keep watching
          </Button>
          <Button variant="quiet" disabled={pending} onClick={() => decide("dismissed", "Dismissed")}>
            Dismiss
          </Button>
          {entity.review && (
            <Button variant="quiet" disabled={pending} onClick={() => decide("clear", "Decision cleared")}>
              Clear decision
            </Button>
          )}
          <Button variant="danger" disabled={pending || waiting} onClick={() => setConfirming((value) => !value)}>
            {waiting ? "Ban pending…" : "Ban"}
          </Button>
        </div>
        {entity.banStatus === "failed" && <p className="phbad">The bot could not ban this account.</p>}
        {confirming && (
          <div className="phban">
            <label htmlFor="ph-reason">Reason (kept in the audit log)</label>
            <Textarea
              id="ph-reason"
              rows={3}
              maxLength={BAN_REASON_MAX}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
            <div className="phact">
              <Button variant="danger" hold="Hold to ban" busy={pending} disabled={reason.trim().length === 0} onClick={confirmBan}>
                Confirm ban
              </Button>
              <Button variant="quiet" onClick={() => setConfirming(false)}>
                Cancel
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
