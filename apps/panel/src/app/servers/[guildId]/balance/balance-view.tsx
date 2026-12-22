"use client";

import { useEffect, useState, useTransition } from "react";
import { payOutFromTreasury, saveEconomyRules, searchMembers } from "@/app/servers/[guildId]/balance/actions";
import { memberAvatarUrl } from "@/lib/discord-guilds";
import { dayShort, dayTitle, number, short, signed, timeAgo } from "@/lib/format";
import { RULE_LIMITS, type Economy, type EconomyRules } from "@/lib/panel-db/economy/economy-schema";
import { PAYOUT_LIMITS, describeMovement, type MemberHit, type Treasury } from "@/lib/panel-db/treasury/treasury-schema";
import {
  Button,
  EmptyState,
  Icon,
  Input,
  KpiStrip,
  Modal,
  PageHeader,
  Range,
  SaveStatus,
  Segmented,
  Tile,
  useAutoSave,
  useToast,
} from "@/v2";
import { BalanceChart } from "./balance-chart";

type Tab = "overview" | "reserve" | "rules";
type Flow = "all" | "in" | "out";

const rate = (permille: number) => (permille === 0 ? "Off" : `${(permille / 10).toFixed(1)}%`);
const initials = (name: string) =>
  name
    .replace(/[^A-Za-z0-9 ]/g, "")
    .slice(0, 2)
    .toUpperCase() || name.slice(0, 2).toUpperCase();

/** Change of the coins in circulation since yesterday, in %, or null when there is nothing to compare. */
function sinceYesterday(circulation: Economy["circulation"]): number | null {
  const today = circulation[circulation.length - 1]?.coins ?? 0;
  const yesterday = circulation[circulation.length - 2]?.coins;
  return yesterday === undefined || yesterday === 0 ? null : Math.round(((today - yesterday) / yesterday) * 1000) / 10;
}

function Avatar({ id, avatar, name }: Readonly<{ id: string; avatar: string | null; name: string }>) {
  const url = memberAvatarUrl(id, avatar);
  return (
    <span className="pfp">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- Discord CDN avatar, size fixed by the tile
        <img src={url} alt="" />
      ) : (
        initials(name)
      )}
    </span>
  );
}

/** The economy in three views: the overview, the reserve (with its pay out) and the rules (autosaved). */
export function BalanceView({
  guildId,
  serverName,
  economy,
  treasury,
}: Readonly<{ guildId: string; serverName: string; economy: Economy; treasury: Treasury }>) {
  const [tab, setTab] = useState<Tab>("overview");
  const [rules, setRules] = useState<EconomyRules>(economy.rules);
  const unit = rules.currencyName.trim() || economy.rules.currencyName;
  const name = rules.currencyName.trim();
  const valid = name.length > 0;

  // While the name is empty the last complete rules are kept, so nothing the database would refuse is ever sent.
  const trimmed = { ...rules, currencyName: name };
  const [sent, setSent] = useState(trimmed);
  const changed = (Object.keys(trimmed) as Array<keyof EconomyRules>).some((key) => trimmed[key] !== sent[key]);
  if (valid && changed) setSent(trimmed);

  const state = useAutoSave(
    sent,
    async (value) => {
      const result = await saveEconomyRules(guildId, value);
      if (!result.ok) throw new Error(result.error);
    },
    { label: "economy rules" },
  );

  const set = <K extends keyof EconomyRules>(key: K, value: EconomyRules[K]) => setRules((current) => ({ ...current, [key]: value }));

  return (
    <div className="pg-balance">
      <PageHeader title="Balance" description={`${serverName} · The server currency, its reserve and its rules`}>
        <SaveStatus state={state} />
      </PageHeader>
      <div className="ecseg">
        <Segmented
          label="Balance view"
          value={tab}
          onChange={setTab}
          options={[
            { value: "overview", label: "Overview", icon: "chart" },
            { value: "reserve", label: "Reserve", icon: "coins" },
            { value: "rules", label: "Rules", icon: "doc" },
          ]}
        />
      </div>
      {tab === "overview" && <Overview economy={economy} unit={unit} />}
      {tab === "reserve" && <Reserve guildId={guildId} treasury={treasury} unit={unit} />}
      {tab === "rules" && <Rules rules={rules} set={set} name={name} />}
    </div>
  );
}

function Overview({ economy, unit }: Readonly<{ economy: Economy; unit: string }>) {
  const change = sinceYesterday(economy.circulation);
  const last = economy.circulation.length - 1;
  const data = economy.circulation.map((point, index) => ({
    label: index === last ? "Today" : dayShort(point.day),
    value: point.coins,
    tip: `${dayTitle(point.day)}: ${number(point.coins)}`,
  }));

  return (
    <>
      <KpiStrip
        items={[
          { label: "Reserve", value: short(economy.pools.reserve) },
          { label: "Casino account", value: short(economy.pools.casino) },
          { label: "Jackpot", value: short(economy.pools.jackpot) },
          { label: "Money supply", value: short(economy.pools.moneySupply) },
        ]}
      />
      <div className="cols2">
        <section className="col colA" aria-label="In circulation">
          <div className="bhd">
            <div>
              <h2 className="t">{unit} in circulation</h2>
              <div className="bigv" title={number(economy.coinsTotal)}>
                {short(economy.coinsTotal)}
              </div>
            </div>
            {change !== null && (
              <span className={change < 0 ? "dlt dn" : "dlt"}>
                {change > 0 ? "+" : change < 0 ? "−" : "±"}
                {Math.abs(change)}% · 24 h
              </span>
            )}
          </div>
          <BalanceChart title={`${unit} in circulation`} data={data} />
        </section>
        <section className="col colB" aria-label="Right now">
          <h2 className="t">Right now</h2>
          <div className="ecs">
            {[
              ["Holders", number(economy.holders)],
              ["Average balance", short(economy.average)],
              ["Earned, 24 h", short(economy.earned24h)],
              ["Spent, 24 h", short(economy.spent24h)],
            ].map(([label, value]) => (
              <div className="ecrow" key={label}>
                <span className="grow">
                  <b>{label}</b>
                </span>
                <span className="num">{value}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
      <section className="sub2" aria-label="Top holders">
        <div className="sh">
          <div>
            <h2 className="t">Top holders</h2>
            <p>Who holds the most {unit.toLowerCase()}.</p>
          </div>
        </div>
        {economy.top.length === 0 ? (
          <EmptyState icon="coins" title={`Nobody holds ${unit.toLowerCase()} yet`} />
        ) : (
          economy.top.map((holder, index) => {
            const share = economy.coinsTotal > 0 ? (holder.coins / economy.coinsTotal) * 100 : 0;
            const name = holder.name ?? `Member …${holder.memberId.slice(-6)}`;
            return (
              <div className="bhold" key={holder.memberId}>
                <span className="rk">{index + 1}</span>
                <Avatar id={holder.memberId} avatar={holder.avatar} name={name} />
                <span className="grow">{name}</span>
                <span className="bhb">
                  <i style={{ width: `${Math.min(100, share * 4)}%` }} />
                </span>
                <span className="amt" title={number(holder.coins)}>
                  {short(holder.coins)}
                </span>
                <span className="pc">{share.toFixed(1)}%</span>
              </div>
            );
          })
        )}
      </section>
    </>
  );
}

function Reserve({ guildId, treasury, unit }: Readonly<{ guildId: string; treasury: Treasury; unit: string }>) {
  const [flow, setFlow] = useState<Flow>("all");
  const [paying, setPaying] = useState(false);
  const [now] = useState(() => new Date(treasury.generatedAt));
  const moves = treasury.recent.filter((move) => flow === "all" || (flow === "in" ? move.amount > 0 : move.amount < 0));

  return (
    <>
      <section aria-label="Reserve">
        <div className="rsv">
          <Tile icon="coins" accent />
          <span className="grow">
            <span className="rl">In the reserve</span>
            <div className="bigv" title={number(treasury.balance)}>
              {short(treasury.balance)}
            </div>
          </span>
          <span className="fl">
            <span className="rin">+{short(treasury.in24h)} in</span>
            <span className="rout">−{short(treasury.out24h)} out</span>
          </span>
          <Button icon="bolt" onClick={() => setPaying(true)}>
            Pay out
          </Button>
        </div>
      </section>
      <section className="sub2" aria-label="Movements">
        <div className="sh">
          <div>
            <h2 className="t">Movements</h2>
            <p>Last 24 h.</p>
          </div>
          <div className="mvseg">
            <Segmented
              label="Direction"
              value={flow}
              onChange={setFlow}
              options={[
                { value: "all", label: "All" },
                { value: "in", label: "In" },
                { value: "out", label: "Out" },
              ]}
            />
          </div>
        </div>
        {moves.length === 0 ? (
          <EmptyState icon="clock" title="Nothing yet" />
        ) : (
          moves.map((move) => (
            <div className="mv" key={move.id}>
              <span className={move.amount > 0 ? "tile ac" : "tile dn"}>
                <Icon name="arrdown" />
              </span>
              <span className="grow">
                <b>
                  {describeMovement(move.reason)}
                  {move.note ? ` · ${move.note}` : ""}
                </b>
                <small>{move.memberId ? (move.memberName ?? `Member …${move.memberId.slice(-4)}`) : "Server"}</small>
              </span>
              <span className={move.amount > 0 ? "amt pin" : "amt pout"} title={number(Math.abs(move.amount))}>
                {signed(move.amount)}
              </span>
              <span className="when">{timeAgo(new Date(move.createdAt), now)}</span>
            </div>
          ))
        )}
      </section>
      {paying && <PayOut guildId={guildId} balance={treasury.balance} unit={unit} onClose={() => setPaying(false)} />}
    </>
  );
}

function PayOut({ guildId, balance, unit, onClose }: Readonly<{ guildId: string; balance: number; unit: string; onClose: () => void }>) {
  const toast = useToast();
  const [member, setMember] = useState<MemberHit | null>(null);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<readonly MemberHit[]>([]);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();

  useEffect(() => {
    const text = query.trim();
    if (member || text.length < 2) return;
    let current = true;
    const timer = setTimeout(() => {
      searchMembers(guildId, text).then((found) => current && setHits(found));
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [guildId, query, member]);

  const value = Number(amount);
  const max = Math.min(balance, PAYOUT_LIMITS.amountMax);
  const valid = member !== null && Number.isSafeInteger(value) && value >= 1 && value <= max;

  function submit() {
    if (!member || !valid) return;
    start(async () => {
      const result = await payOutFromTreasury(guildId, member.memberId, value, note);
      if (result.ok) {
        toast.ok(`Paid ${number(value)} ${unit.toLowerCase()} to ${member.name}`, { key: "payout" });
        onClose();
      } else {
        const text = {
          forbidden: "You cannot pay out from this server's reserve",
          invalid: "Check the member and the amount",
          insufficient: "The reserve does not hold that much",
          limit: "That would take the member over the maximum balance",
          unavailable: "The pay out could not be made right now",
        }[result.error];
        toast.bad(text, { key: "payout" });
      }
    });
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Pay out from the reserve"
      description={`Send ${unit.toLowerCase()} to a member. It is logged with your name.`}
      actions={
        <>
          <Button variant="quiet" onClick={onClose}>
            Cancel
          </Button>
          <Button busy={pending} disabled={!valid} hold="Hold to pay out" onClick={submit}>
            Pay out
          </Button>
        </>
      }
    >
      <div className="pay">
        {member ? (
          <div className="row">
            <Avatar id={member.memberId} avatar={member.avatar} name={member.name} />
            <span className="grow">
              <b>{member.name}</b>
            </span>
            <button
              type="button"
              className="rev"
              onClick={() => {
                setMember(null);
                setQuery("");
                setHits([]);
              }}
            >
              Change
            </button>
          </div>
        ) : (
          <>
            <Input
              icon="search"
              type="search"
              autoComplete="off"
              aria-label="Member to pay"
              placeholder="Search a member by name"
              maxLength={40}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            {query.trim().length >= 2 && (
              <div className="feed">
                {hits.map((hit) => (
                  <button type="button" className="row paypick" key={hit.memberId} onClick={() => setMember(hit)}>
                    <Avatar id={hit.memberId} avatar={hit.avatar} name={hit.name} />
                    <span className="grow">
                      <b>{hit.name}</b>
                    </span>
                  </button>
                ))}
                {hits.length === 0 && <p className="payhint">No member of this server matches.</p>}
              </div>
            )}
          </>
        )}
        <Input
          type="number"
          inputMode="numeric"
          min={1}
          max={max}
          aria-label="Amount"
          placeholder={`Amount in ${unit.toLowerCase()}`}
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
        />
        <Input
          aria-label="Reason"
          maxLength={PAYOUT_LIMITS.noteMax}
          placeholder="Reason (optional), e.g. event prize"
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
        {balance === 0 && <p className="payhint">The reserve is empty.</p>}
      </div>
    </Modal>
  );
}

function Rules({
  rules,
  set,
  name,
}: Readonly<{ rules: EconomyRules; set: <K extends keyof EconomyRules>(key: K, value: EconomyRules[K]) => void; name: string }>) {
  const row = (title: string, hint: string, key: Exclude<keyof EconomyRules, "currencyName">, max: number, text: string, step = 1) => (
    <div className="ecrow" key={key}>
      <span className="grow">
        <b>{title}</b>
        <small>{hint}</small>
      </span>
      <Range label={title} min={0} max={max} step={step} value={rules[key]} text={text} onChange={(value) => set(key, value)} />
    </div>
  );

  return (
    <div className="ecnar">
      <section aria-label="Currency and income">
        <div className="sh">
          <div>
            <h2 className="t">Currency</h2>
            <p>How coins are named.</p>
          </div>
        </div>
        <div className="ecrow">
          <span className="grow">
            <b>Name</b>
            <small>{name ? `Shown as 1,250 ${name}` : "Choose a name to save"}</small>
          </span>
          <Input
            className="curin"
            maxLength={RULE_LIMITS.currencyName.max}
            aria-label="Currency name"
            invalid={name.length === 0}
            value={rules.currencyName}
            onChange={(event) => set("currencyName", event.target.value)}
          />
        </div>
        <div className="sub2 sh">
          <div>
            <h2 className="t">Income</h2>
            <p>Paid from the reserve.</p>
          </div>
        </div>
        {row(
          "Salary budget",
          rules.salaryBudgetPermille === 0
            ? "Off: work and daily pay nothing"
            : `Reserve share paid daily: ${number(900 * rules.salaryBudgetPermille)} on 900K`,
          "salaryBudgetPermille",
          RULE_LIMITS.salaryBudgetPermille.max,
          rate(rules.salaryBudgetPermille),
        )}
        {row(
          "Starting balance",
          "Given once per new member",
          "startingBalance",
          RULE_LIMITS.startingBalance.max,
          number(rules.startingBalance),
          100,
        )}
        {row(
          "Bank interest",
          rules.bankInterestPermille === 0 ? "Off: bank earns nothing" : `Daily: 10,000 earns ${number(10 * rules.bankInterestPermille)}`,
          "bankInterestPermille",
          RULE_LIMITS.bankInterestPermille.max,
          rate(rules.bankInterestPermille),
        )}
      </section>
      <section className="sub2" aria-label="Taxes">
        <div className="sh">
          <div>
            <h2 className="t">Taxes</h2>
            <p>Taxed coins return to the reserve.</p>
          </div>
        </div>
        {row(
          "Transfer tax",
          `Sending 1,000 delivers ${number(1000 - 10 * rules.transferTaxPercent)}`,
          "transferTaxPercent",
          RULE_LIMITS.transferTaxPercent.max,
          `${rules.transferTaxPercent}%`,
        )}
        {row(
          "Wealth tax",
          "Sundays, above 3× the median",
          "wealthTaxPermille",
          RULE_LIMITS.wealthTaxPermille.max,
          rate(rules.wealthTaxPermille),
        )}
        {row(
          "Idle accounts tax",
          "Accounts idle for 14 days",
          "idleTaxPermille",
          RULE_LIMITS.idleTaxPermille.max,
          rate(rules.idleTaxPermille),
        )}
      </section>
    </div>
  );
}
