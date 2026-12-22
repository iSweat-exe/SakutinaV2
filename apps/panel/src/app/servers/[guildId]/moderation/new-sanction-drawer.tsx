"use client";

import { useState } from "react";
import { dayLabel } from "@/lib/panel-db/moderation/moderation-format";
import { SANCTION_LIMITS, type NewSanction } from "@/lib/panel-db/moderation/moderation-schema";
import type { MemberHit } from "@/lib/panel-db/treasury/treasury-schema";
import { Dropdown, Icon } from "@/v2";
import { Choice } from "./choice";
import { HoldButton } from "./hold-button";
import { MemberPicker } from "./member-picker";
import { useDialog } from "./use-dialog";

type Kind = NewSanction["kind"];

const DURATIONS: Record<Kind, ReadonlyArray<Readonly<{ value: string; label: string; seconds: number | null }>>> = {
  mute: [
    { value: "10m", label: "10 min", seconds: 600 },
    { value: "1h", label: "1 hour", seconds: 3_600 },
    { value: "24h", label: "24 hours", seconds: 86_400 },
    { value: "7d", label: "7 days", seconds: 604_800 },
    { value: "28d", label: "28 days", seconds: SANCTION_LIMITS.muteSeconds.max },
  ],
  ban: [
    { value: "1h", label: "1 hour", seconds: 3_600 },
    { value: "24h", label: "24 hours", seconds: 86_400 },
    { value: "7d", label: "7 days", seconds: 604_800 },
    { value: "30d", label: "30 days", seconds: 2_592_000 },
    { value: "perm", label: "Permanent", seconds: null },
  ],
};
const TIMES = ["00:00", "06:00", "09:00", "12:00", "18:00", "20:00", "22:00"].map((time) => ({ value: time, label: time }));
const DAYS_AHEAD = 6;
const DAY_MS = 86_400_000;

/** The UTC instant of `time` ("20:00") `ahead` days after today. */
function startOf(now: number, ahead: number, time: string): number {
  const day = new Date(now);

  return Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate() + ahead, Number(time.slice(0, 2)), Number(time.slice(3)));
}

export function NewSanctionDrawer({
  guildId,
  onClose,
  onSubmit,
}: Readonly<{ guildId: string; onClose: () => void; onSubmit: (sanction: NewSanction, name: string) => void }>) {
  const { ref, onKeyDown } = useDialog(onClose);
  const [member, setMember] = useState<MemberHit | null>(null);
  const [kind, setKind] = useState<Kind>("mute");
  const [duration, setDuration] = useState("24h");
  const [start, setStart] = useState<"now" | "later">("now");
  const [ahead, setAhead] = useState("1");
  const [time, setTime] = useState("20:00");
  const [reason, setReason] = useState("");
  const [openedAt] = useState(() => Date.now());

  const later = start === "later";
  const ban = kind === "ban";
  const startsAt = later ? startOf(openedAt, Number(ahead), time) : null;
  const why = !member
    ? "Choose a member"
    : !reason.trim()
      ? "Give a reason"
      : startsAt !== null && startsAt <= openedAt
        ? "Pick a later time"
        : "";
  const hold = ban && !later && !why;
  const className = `btn${why ? " off" : ""}${ban && !later ? " dng" : ""}`;
  const action = later ? "Schedule" : ban ? "Ban member" : "Mute member";
  const days = Array.from({ length: DAYS_AHEAD }, (_, index) => ({
    value: String(index),
    label: dayLabel(openedAt + index * DAY_MS, openedAt),
  }));

  const apply = () => {
    if (why || !member) return;

    onSubmit(
      {
        memberId: member.memberId,
        kind,
        durationSeconds: DURATIONS[kind].find((option) => option.value === duration)?.seconds ?? null,
        startsAt: startsAt === null ? null : new Date(startsAt).toISOString(),
        reason: reason.trim(),
      },
      member.name,
    );
  };

  return (
    <div className="ov vov" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div ref={ref} className="vdr" role="dialog" aria-modal="true" aria-label="New sanction" tabIndex={-1} onKeyDown={onKeyDown}>
        <header>
          <div className="grow">
            <h2>New sanction</h2>
            <p>Temporary sanctions lift on their own.</p>
          </div>
          <button type="button" className="icb" aria-label="Close" onClick={onClose}>
            <Icon name="x" />
          </button>
        </header>
        <div className="vxvb">
          <div className="nxf">
            <span>Member</span>
            <MemberPicker guildId={guildId} value={member} onChange={setMember} />
          </div>
          <div className="nxf">
            <span>Type</span>
            <Choice
              label="Type"
              value={kind}
              onChange={(next) => {
                setKind(next);
                setDuration("24h");
              }}
              options={[
                { value: "mute", label: "Mute" },
                { value: "ban", label: "Ban" },
              ]}
            />
          </div>
          <div className="nxf">
            <span>Duration</span>
            <Dropdown label="Duration" value={duration} onChange={setDuration} options={DURATIONS[kind]} />
            <p className="nxnote">{ban ? "The member is unbanned automatically at the end." : "Discord limits a time-out to 28 days."}</p>
          </div>
          <div className="nxf">
            <span>Start</span>
            <Choice
              label="Start"
              value={start}
              onChange={setStart}
              options={[
                { value: "now", label: "Now" },
                { value: "later", label: "Later" },
              ]}
            />
          </div>
          {later && (
            <div className="nxwhen">
              <div className="nxf">
                <span>Day</span>
                <Dropdown label="Day" value={ahead} onChange={setAhead} options={days} />
              </div>
              <div className="nxf">
                <span>Time (UTC)</span>
                <Dropdown label="Time" value={time} onChange={setTime} options={TIMES} />
              </div>
            </div>
          )}
          <label className="nxf">
            <span>Reason</span>
            <input
              className="nxin"
              type="text"
              maxLength={SANCTION_LIMITS.reason}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
        </div>
        <footer>
          <span className="why" role="status">
            {why}
          </span>
          <button type="button" className="btn quiet" onClick={onClose}>
            Cancel
          </button>
          {hold ? (
            <HoldButton className={className} hint="Hold to ban" onConfirm={apply}>
              {action}
            </HoldButton>
          ) : (
            <button type="button" className={className} aria-disabled={why ? true : undefined} onClick={apply}>
              {action}
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
