"use client";

import { useState } from "react";
import { number } from "@/lib/format";
import type { DevVerifications, VerificationRecord } from "@/lib/panel-db/developer/verifications-schema";
import { Button, Icon, Input, KpiStrip, Section, Segmented, Tag, useToast } from "@/v2";

type Filter = "all" | "flagged" | "proxy";

const FLAGGED_FROM = 40;
const yesNo = (value: boolean | null) => (value === null ? "null (unknown)" : value ? "true" : "false");
/** `2026-12-21 19:21:08`, from the ISO timestamp the database returns. */
const stamp = (iso: string) => new Date(iso).toISOString().slice(0, 19).replace("T", " ");

const haystack = (r: VerificationRecord) =>
  [r.id, r.guildId, r.gateId, r.userId, r.ipHash, r.fingerprintHash, r.country].join(" ").toLowerCase();

type Field = readonly [name: string, value: string, copy?: boolean];

const groups = (r: VerificationRecord): ReadonlyArray<readonly [string, readonly Field[]]> => [
  [
    "Record",
    [
      ["id", r.id, true],
      ["verified_at", r.verifiedAt],
      ["role_given", yesNo(r.roleGiven)],
    ],
  ],
  [
    "Who",
    [
      ["user_id", r.userId, true],
      ["guild_id", r.guildId, true],
      ["gate_id", r.gateId ?? "null", r.gateId !== null],
    ],
  ],
  [
    "Risk",
    [
      ["risk_score", String(r.riskScore)],
      ["risk_reasons", r.riskReasons.join(", ") || "[] (none)"],
    ],
  ],
  [
    "Network",
    [
      ["ip_hash", r.ipHash, true],
      ["country", r.country ?? "null (unknown)"],
      ["proxy", yesNo(r.proxy)],
    ],
  ],
  [
    "Device",
    [
      ["fingerprint_hash", r.fingerprintHash, true],
      ["user_agent", r.userAgent, true],
      ...r.clientInfo.map(([key, value]): Field => [`client_info.${key}`, value]),
    ],
  ],
];

/** The newest verification records, searchable; a row opens on every column. */
export function VerificationsView({ data }: Readonly<{ data: DevVerifications }>) {
  const toast = useToast();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<string | null>(null);

  const query = search.trim().toLowerCase();
  const records = data.records.filter(
    (r) =>
      (filter === "all" || (filter === "flagged" ? r.riskScore >= FLAGGED_FROM : r.proxy === true)) &&
      (query === "" || haystack(r).includes(query)),
  );
  const { totals } = data;

  function copy(text: string, what: string) {
    navigator.clipboard.writeText(text).then(
      () => toast.ok(`${what} copied`),
      () => toast.bad("The clipboard is not available."),
    );
  }

  function showOnly(hash: string) {
    setSearch(hash);
    setFilter("all");
  }

  return (
    <>
      <KpiStrip
        items={[
          { label: "Records", value: number(totals.records), context: "CAPTCHA passes stored" },
          { label: "Members", value: number(totals.members), context: "distinct user_id" },
          { label: "Devices", value: number(totals.devices), context: "distinct fingerprint_hash" },
          { label: "Flagged", value: number(totals.flagged), context: `risk score ${FLAGGED_FROM} or more` },
        ]}
      />
      <Section title="Records" caption="Newest first. Open a row to see every column.">
        <div>
          <div className="vf-bar">
            <Input
              icon="search"
              aria-label="Search records"
              placeholder="User, server, gate, record ID or hash"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <Segmented
              label="Filter records"
              value={filter}
              onChange={setFilter}
              options={[
                { value: "all", label: "All" },
                { value: "flagged", label: "Flagged" },
                { value: "proxy", label: "Proxy" },
              ]}
            />
          </div>
          <p className="vf-count" role="status">
            {number(records.length)} of {number(data.records.length)} records
            {totals.records > data.records.length && ` · the newest ${number(data.records.length)} of ${number(totals.records)}`}
          </p>
          <div className="vf-head" aria-hidden="true">
            <span>Verified at (UTC)</span>
            <span>user_id</span>
            <span>guild_id</span>
            <span>Country</span>
            <span>Risk</span>
          </div>
          {records.map((r) => (
            <div className={`vf-rec${open === r.id ? " open" : ""}`} key={r.id}>
              <button type="button" className="vf-row" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>
                <span className="vf-m">{stamp(r.verifiedAt)}</span>
                <span className="vf-m">{r.userId}</span>
                <span className="vf-m vf-guild">{r.guildId}</span>
                <span className="vf-country">{r.country ?? "—"}</span>
                <span>
                  <Tag tone={r.riskScore >= FLAGGED_FROM ? "bad" : r.riskScore > 0 ? "warn" : "ac"}>{r.riskScore}</Tag>
                </span>
                <Icon name="down" />
              </button>
              {open === r.id && (
                <div className="vf-det">
                  {groups(r).map(([name, fields]) => (
                    <section className="vf-grp" key={name}>
                      <h3>{name}</h3>
                      <dl>
                        {fields.map(([key, value, copyable]) => (
                          <div className="vf-f" key={key}>
                            <dt>{key}</dt>
                            <dd>
                              <span>{value}</span>
                              {copyable && (
                                <button type="button" aria-label={`Copy ${key}`} onClick={() => copy(value, key)}>
                                  <Icon name="copy" />
                                </button>
                              )}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </section>
                  ))}
                  <div className="vf-acts">
                    <Button variant="soft" icon="search" onClick={() => showOnly(r.ipHash)}>
                      Same IP: {data.records.filter((other) => other.ipHash === r.ipHash).length}
                    </Button>
                    <Button variant="soft" icon="search" onClick={() => showOnly(r.fingerprintHash)}>
                      Same device: {data.records.filter((other) => other.fingerprintHash === r.fingerprintHash).length}
                    </Button>
                    <Button variant="soft" icon="copy" onClick={() => copy(JSON.stringify(r.raw, null, 2), "Record")}>
                      Copy as JSON
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ))}
          {records.length === 0 && (
            <div className="vf-none">
              <b>No record matches</b>
              <p>{data.records.length === 0 ? "Nobody has passed a verification yet." : "Change the search or the filter."}</p>
            </div>
          )}
        </div>
      </Section>
    </>
  );
}
