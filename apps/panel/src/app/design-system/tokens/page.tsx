import { PageHeader, Section } from "@/v2";

const COLORS = [
  ["--bg", "Page background"],
  ["--surface", "Sheet, menus"],
  ["--surface-2", "Inset areas"],
  ["--line", "Hairlines"],
  ["--line-strong", "Input borders"],
  ["--ink", "Primary text"],
  ["--ink-2", "Secondary text"],
  ["--ink-3", "Captions"],
  ["--accent", "Accent"],
  ["--accent-soft", "Accent tint"],
  ["--warn-bg", "Warning"],
  ["--bad-bg", "Error"],
] as const;

const TYPE = [
  ["h1 32 / 650", "Page title", 32, 650],
  ["Section 19 / 650", "Section title", 19, 650],
  ["Body 14.5", "Settings use the sheet's hairlines, never nested cards.", 14.5, 400],
  ["Caption 13", "Captions and labels use --ink-3", 13, 400],
] as const;

export default function TokensPage() {
  return (
    <>
      <PageHeader title="Tokens" description="Defined once in v2/styles/tokens.css. Never hard-code a colour, radius, shadow or easing." />
      <Section title="Colour" caption="Toggle the theme from the sidebar footer to check both palettes.">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(180px,1fr))", gap: 16 }}>
          {COLORS.map(([token, use]) => (
            <div key={token} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <span style={{ height: 56, borderRadius: 10, background: `var(${token})`, boxShadow: "inset 0 0 0 1px var(--line)" }} />
              <span style={{ fontFamily: "var(--v2-mono)", fontSize: 12 }}>{token}</span>
              <span style={{ fontSize: 13, color: "var(--ink-3)" }}>{use}</span>
            </div>
          ))}
        </div>
      </Section>
      <Section title="Type" caption="Schibsted Grotesk for the UI, Martian Mono for numbers, IDs and timestamps.">
        <div className="feed">
          {TYPE.map(([name, sample, size, weight]) => (
            <div className="row" key={name}>
              <span style={{ width: 160, fontFamily: "var(--v2-mono)", fontSize: 12, color: "var(--ink-3)" }}>{name}</span>
              <span style={{ fontSize: size, fontWeight: weight, letterSpacing: size > 30 ? "-.03em" : undefined }}>{sample}</span>
            </div>
          ))}
          <div className="row">
            <span style={{ width: 160, fontFamily: "var(--v2-mono)", fontSize: 12, color: "var(--ink-3)" }}>Mono 12</span>
            <span style={{ fontFamily: "var(--v2-mono)", fontSize: 12 }}>1 284 560 · 19:10 UTC · 0xA3F2</span>
          </div>
        </div>
      </Section>
    </>
  );
}
