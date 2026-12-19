"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { payOutFromTreasury, searchMembers, type PayOutResult } from "@/app/servers/[guildId]/balance/actions";
import { Person } from "@/components/dashboard/person";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { memberAvatarUrl } from "@/lib/discord-guilds";
import { number } from "@/lib/format";
import { PAYOUT_LIMITS, type MemberHit } from "@/lib/panel-db/treasury/treasury-schema";
import { SwapLabel } from "@/components/kit/swap-label";

const MESSAGES: Record<Extract<PayOutResult, { ok: false }>["error"], string> = {
  forbidden: "Your Discord account cannot pay out from this server's treasury.",
  invalid: "Check the member and the amount, then try again.",
  insufficient: "The treasury does not hold that much.",
  limit: "That would take the member's wallet over the maximum balance.",
  unavailable: "The pay out could not be made right now. Try again in a moment.",
};

/** Qui reçoit : deux lettres d'un nom, on choisit le membre. */
export function MemberPicker({
  guildId,
  chosen,
  onChoose,
}: Readonly<{ guildId: string; chosen: MemberHit | null; onChoose: (member: MemberHit | null) => void }>) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<readonly MemberHit[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const text = query.trim();
    if (chosen || text.length < 2) return;

    let current = true;
    const timer = setTimeout(() => {
      setSearching(true);
      searchMembers(guildId, text)
        .then((found) => current && setHits(found))
        .finally(() => current && setSearching(false));
    }, 250);

    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [guildId, query, chosen]);

  if (chosen) {
    return (
      <div className="flex h-9 items-center justify-between gap-2 rounded-md border px-3">
        <Person name={chosen.name} avatarUrl={memberAvatarUrl(chosen.memberId, chosen.avatar)} />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            onChoose(null);
            setQuery("");
            setHits([]);
          }}
        >
          Change
        </Button>
      </div>
    );
  }

  const text = query.trim();

  return (
    <div className="flex flex-col gap-1">
      <Input
        type="search"
        autoComplete="off"
        aria-label="Member to pay"
        placeholder="Search a member by name"
        maxLength={40}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {text.length >= 2 ? (
        <ul className="flex flex-col" aria-label="Matching members">
          {hits.map((member) => (
            <li key={member.memberId}>
              <button
                type="button"
                onClick={() => onChoose(member)}
                className="flex w-full items-center rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent"
              >
                <Person name={member.name} avatarUrl={memberAvatarUrl(member.memberId, member.avatar)} />
              </button>
            </li>
          ))}
          {hits.length === 0 ? (
            <li className="px-2 py-1.5 text-sm text-muted-foreground">{searching ? "Searching…" : "No member of this server matches."}</li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}

export function PayOutForm({ guildId, balance, unit }: Readonly<{ guildId: string; balance: number; unit: string }>) {
  const router = useRouter();
  const [member, setMember] = useState<MemberHit | null>(null);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [round, setRound] = useState(0);
  const [pending, startPaying] = useTransition();
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const value = Number(amount);
  const valid = member !== null && Number.isSafeInteger(value) && value >= 1 && value <= Math.min(balance, PAYOUT_LIMITS.amountMax);

  function submit() {
    if (!member || !valid) return;
    setNotice(null);
    startPaying(async () => {
      const result = await payOutFromTreasury(guildId, member.memberId, value, note);
      if (result.ok) {
        setNotice({ tone: "ok", text: `Paid ${number(value)} ${unit.toLowerCase()} to ${member.name}.` });
        setMember(null);
        setAmount("");
        setNote("");
        setRound((current) => current + 1);
        router.refresh();
      } else {
        setNotice({ tone: "error", text: MESSAGES[result.error] });
      }
    });
  }

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <MemberPicker key={round} guildId={guildId} chosen={member} onChoose={setMember} />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="payout-amount">Amount</Label>
        <Input
          id="payout-amount"
          type="number"
          inputMode="numeric"
          min={1}
          max={Math.min(balance, PAYOUT_LIMITS.amountMax)}
          placeholder={`Amount in ${unit.toLowerCase()}`}
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="payout-note">Reason (optional)</Label>
        <Input
          id="payout-note"
          maxLength={PAYOUT_LIMITS.noteMax}
          placeholder="e.g. event prize"
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={!valid || pending}>
          <SwapLabel active={pending} idle="Pay out" busy="Paying…" />
        </Button>
        <span role="status" className={`text-sm ${notice?.tone === "error" ? "text-danger" : "text-muted-foreground"}`}>
          {notice?.text ?? (balance === 0 ? "The treasury is empty." : "")}
        </span>
      </div>
    </form>
  );
}
