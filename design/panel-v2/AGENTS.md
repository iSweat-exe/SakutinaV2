# AGENTS.md — Sakutina panel: UI/UX design system

Read this file in full before creating or changing any screen of the Sakutina admin panel (client panel and `/dev` panel). It explains the art direction, the tokens, the components, the interaction rules and the way pages are built. Copy it as `CLAUDE.md` if your tool expects that name. It is the single source of truth for design: if a screen disagrees with this file, fix the screen, or fix this file in the same change.

---

## 0. TL;DR (the 12 rules that matter most)

1. **Light first, airy, precise.** Mood: "precision instrument". Lots of white space, thin lines, no boxes inside boxes.
2. **One accent per screen.** Client = the tint chosen in Settings (deep green `#2B5846` by default). Dev = indigo `#3B4694`. Never use both in the same screen.
3. **Never hard-code a color, radius, shadow or easing.** Use the CSS variables of section 3.
4. **Hierarchy by type and space, not by borders.** Sections are separated by whitespace and a hairline, not by cards.
5. **Every state exists:** default, hover, focus-visible, active, disabled, loading, empty, error, saved.
6. **Every action gives feedback.** Settings auto-save and show a toast with Undo. No "Save" buttons on settings pages.
7. **No jitter.** Layout never shifts on hover, on load, on toast, on expand. Reserve space, animate `transform`/`opacity` only.
8. **Custom controls only.** No native `<select>`, native checkbox or native date input. Use the custom dropdown, switch, segmented control and calendar.
9. **Do not add what was not asked.** Redesign what the screenshots/spec show. No extra features, extra stats or extra sections unless explicitly requested.
10. **Do not copy the old layout.** The old panel is a content source only (labels, data, behaviours), never a layout reference.
11. **Desktop and mobile are both deliverables.** Every page ships both, designed, not just squeezed.
12. **UI copy is English.** Short, sentence case, no exclamation marks, no emoji.

---

## 1. Product and art direction

- **Product:** admin panel of a Discord bot. Two audiences: server owners/admins (client panel) and the bot developers (`/dev` panel).
- **Ambiance:** "Instrument de précision". Calm, exact, trustworthy. A tool you open every day, not a marketing page.
- **Density:** "airy but efficient". Generous padding, but a page must still show its key numbers and actions without scrolling on a 1440×900 screen.
- **Theme:** light mode is the reference. Dark mode is supported through `data-theme="dark"` and must be designed, not auto-inverted (see section 3.3).
- **Anti "AI slop" list (forbidden):** gradients on surfaces, glassmorphism, neon glows, emoji as icons, purple-to-blue hero blocks, stock three-card feature grids, giant rounded cards with colored left borders, decorative blobs, meaningless sparkline decorations, centered everything, drop shadows on every card.
- **Navigation model:** persistent left sidebar plus a command palette (`Ctrl K`). Both reach every page.
- **Motion:** expressive but short. Motion explains cause and effect (a row expands, a toast stacks, a bar grows). It is never decoration.

---

## 2. Two panels, one system

| | Client panel | Dev panel (`/dev`) |
|---|---|---|
| Accent | `#2B5846` (green) | `#3B4694` (indigo) |
| Accent hover / soft | `#214637` / `#E3EEE8` | `#2E3878` / `#E8EAF6` |
| Brand mark | green tile | indigo tile + `DEV` tag in mono |
| Sidebar groups | Security, Economy, Community, Progression, Member side, Updates; footer: Modules, Developer panel, Settings | Health, Usage, Product, Data, Access; footer: Back to client panel, Settings |
| Groups open on arrival | the group of the current page (Security on the Dashboard) | all of them |
| Marker | none | 3 px indigo rule at the top, indigo wash at the top of the sidebar |
| Tint setting | applies | ignored (always indigo) |
| Server switcher | yes (top of sidebar) | no (global scope) |

The Dev panel is the **same system** with only the accent token block swapped, so a developer instantly knows where they are. Everything else (neutrals, type, spacing, components, motion) is identical. Do not fork components for Dev.

---

## 3. Design tokens

All tokens are CSS custom properties declared on `.app` (light) and overridden on `.app[data-theme=dark]`. Pages must consume them, never redefine values locally.

### 3.1 Color tokens (light)

| Token | Value | Use |
|---|---|---|
| `--bg` | `#EEF0F1` | Page background around the sheet |
| `--surface` | `#FCFCFD` | The main sheet, menus, palette, toasts-on-light |
| `--surface-2` | `#F4F5F6` | Inset areas: segmented control track, icon tile, expanded detail |
| `--hover` | `rgba(20,24,27,.055)` | Hover wash on rows, nav items, chart columns |
| `--line` | `#E3E6E9` | Hairlines, row separators |
| `--line-strong` | `#CFD5D9` | Switch track off, input borders, baseline |
| `--ink` | `#14181B` | Primary text, numbers |
| `--ink-2` | `#444E54` | Secondary text, icons |
| `--ink-3` | `#5B666C` | Captions, labels, axis text (min AA on surface) |
| `--accent` / `--accent-hover` | panel accent | Primary button, active states, key data |
| `--accent-soft` | tint of accent | Icon tiles, selected rows, banners |
| `--accent-ink` | dark accent | Text on `--accent-soft` |
| `--on-accent` | `#FFFFFF` | Text on `--accent` |
| `--warn-fg` / `--warn-bg` | `#8A5200` / `#FBEFD9` | Warnings, partial states |
| `--bad-fg` / `--bad-bg` | `#A3362E` / `#FBE7E4` | Errors, destructive, limits |
| `--bar` / `--bar-hi` | `#6A9983` / `#2B5846` | Chart fill / hovered fill |
| `--tip-fg` | near white (light) / near black (dark) | Tooltip text. Tooltip background is `--ink` (no `--tip-bg`). |
| `--scrim` | `rgba(20,24,27,.38)` | Behind modals |
| `--focus` | `#3C7A60` | Focus ring |
| `--toast-card` | `--surface` light, `#232729` dark | Toast surface |

Client **tints** (Settings, `data-tint` on the root) replace `--accent`, `--accent-hover`, `--accent-soft`, `--accent-ink`, `--bar`, `--bar-hi`, `--focus`: Green (default), Teal `#1F5C66`, Blue `#2C5282`, Plum `#6B3A68`, Amber `#8A5314`, each with a lighter dark value (see `tokens.css`).

Status semantics: **green/accent = healthy or on**, **amber = attention**, **red = failure or limit**, **grey = neutral/off/unknown**. Status is never carried by color alone: add a dot **and** a word ("Healthy", "Ready", "Restricted").

### 3.2 Shadows and easing

- `--shadow-xs`: `0 1px 2px rgba(20,24,27,.06)` (inputs, small buttons)
- `--shadow-float`: floating layers only (menus, palette, toasts, dialogs)
- `--ease: cubic-bezier(.2,.7,.2,1)`: default for hovers, fades, pops
- `cubic-bezier(.16,1,.3,1)`: long movements (toast stack, sidebar section collapse)
- Durations: 140–160 ms hover/color, 200–240 ms state change and icon motion, 300 ms entrances, 600–900 ms chart reveals only.

### 3.3 Dark mode

Dark is its own palette, tuned by eye:

- Backgrounds step up in luminance: `--bg #0A0C0D` → `--surface #121516` → `--surface-2 #1A1E1F`. No pure black surface, no pure white text (`--ink #EDEEEC`).
- Lines become white alphas (`rgba(255,255,255,.075)` / `.15`) instead of greys.
- The accent becomes **lighter and desaturated** (`#8DB9A3` green, `#A3ADF0` Dev), with `--on-accent #0B1410` (`#0D1030` Dev).
- Semantic soft backgrounds become low-alpha tints (`rgba(color,.11)`).
- Tooltips invert (`--ink` background). Toasts are a raised card (`--toast-card`) with a 1 px line.
- Floating shadows are replaced by a heavier shadow **plus** a 1 px white-alpha ring, because shadows vanish on dark.
- Check contrast of every `--ink-3` text again in dark.

### 3.4 Typography

- **Sans:** `Schibsted Grotesk` (UI, headings). **Mono:** `Martian Mono` (numbers in tables, IDs, timestamps, commands, code, axis labels, small tags such as `DEV`).
- Base: 15 px / 1.5. Page title `h1`: 32 px (28 px mobile), weight 650, letter-spacing `-.03em`, line-height 1.15.
- Section title: 17–19 px, weight 600–650. Section caption: 13–13.5 px, `--ink-3`.
- Body 14–14.5 px. Labels and captions 12.5–13 px. Axis/tiny mono 10.5–11.5 px. Big KPI numbers 34–42 px, mono or tabular.
- Use only the sizes already in use (10.5, 11.5, 12, 12.5, 13, 13.5, 14, 14.5, 15, 19, 34, 42, plus 28/32 for h1). Do not invent new ones.
- Numbers that change or align (counts, ms, MB, ids, dates in tables) use mono or `font-variant-numeric: tabular-nums`.
- Never use all caps for long text. Small mono tags may be uppercase (`DEV`, `LAYERS`).

### 3.5 Spacing, radius, layout

- Spacing rhythm: multiples of 4, mostly 8 / 12 / 16 / 24 / 32 / 40. Page content padding: `40px 48px 64px` desktop, `28px 20px 48px` mobile. Vertical gap between sections: 40 px desktop, 32 px mobile.
- Content max width: 1120 px, centered inside the sheet.
- **Radius scale:** 6 (tags), 8 (rows, hover shapes, chart columns), 9–10 (buttons, inputs, tiles, segmented), 12 (toasts), 16 (palette, banners), 20 (the main sheet), 999 (switches, pills).
- **Shell:** CSS grid `272px | 1fr`. Sidebar is sticky, full height, on `--bg`. The right side is a single rounded **sheet** (`--surface`, 1 px `--line`, radius 20, 12 px outer margin). Nothing else gets a card treatment.
- Breakpoints: ≤1100 px (2-column layouts collapse to 1, KPI strips go 2×2), ≤900 px (the sidebar becomes a drawer behind a top bar with menu, brand and search), ≤760 px (tables become stacked rows, Settings goes full screen), ≤560 px (smaller KPI numbers, the strip stays 2×2 and a lone third figure spans the row).
- Icons: one inline SVG sprite (18 px, `stroke-width 1.75`, round caps/joins, `currentColor`). Each icon has an outline and a filled drawing: `--ico`/`--icf` cross-fade from one to the other on what is selected (active nav item, pressed option, selected palette row, page title), `--cut` colours the details cut out of the fill. Never use emoji.

---

## 4. Page anatomy (every page follows this order)

1. **Header:** `h1` with the filled icon of the page's sidebar entry (`h1.tt`, automatic in `PageHeader`) + one-line description (what the page is for, in plain words) on the left; on the right the *status slot*: "All changes saved" / "Synced 19:10 UTC" / the single primary action. One primary button per page maximum.
2. **KPI strip (optional):** 2 to 4 numbers separated by vertical hairlines, between two horizontal hairlines (`.kpis`). No cards, no shadows. Each KPI = small label, big number, one-line context. Variants `k2`, `k3`, default 4.
3. **Sections:** each has a title, a caption, then content. Sections are separated only by whitespace; lists inside use hairline-separated rows.
4. **Two-column split** (list + detail, or list + list) only when the two parts are read together: main column left, a hairline-separated side column right. It collapses to one column at ≤1100 px.
5. **Empty state** for every list/table: a soft icon tile, a bold sentence saying what is empty and why, one line saying what to do. Dashed outline, never an apologetic illustration.

Rules:
- Titles say what the page *is* ("Errors", "Background jobs"), descriptions say what it is *for*.
- Never two H1s, never more than three type sizes in one section.
- Tables are not `<table>` boxes: they are grids of hairline-separated rows with a small muted header row. Row hover = `--hover` wash. Numeric columns right-aligned and mono.
- At ≤760 px a table row becomes a stacked block: title + status on the first line, then each value on its own line with its label implied by context.

---

## 5. Components

Each component below already exists in the shared stylesheet or page template. Reuse it; extend it only if unavoidable, and then update this file.

- **Sidebar:** brand tile + name (+ `DEV` tag in Dev) over the running bot's version and commit; server switcher (client); items with a 18 px icon; collapsible groups with a chevron and a count (hidden while open). Expanding/collapsing **pushes the items below** with a smooth height animation (never overlay). Active item: `--surface` pill with `--ink` text and the filled accent icon. The list scrolls inside the sidebar with a slim custom scrollbar and fades at the ends that have more; brand, footer links and user block stay pinned. Footer: links then `Settings`; user block: avatar, name, role, theme button (sun/moon), sign-out.
- **Settings window:** opened from the sidebar, one section, **Appearance**: theme (Light, Dark, System, with preview cards), tint, text size (Small, Default, Large: zooms the page content only), Reduce motion. Full screen under 760 px. Choices apply at once, are kept in the browser and applied before the first paint; a change of look cross-fades. The mockups' Language tab is not built.
- **Command palette (`Ctrl K`):** centered 600 px panel, radius 16, `--shadow-float`, `pop` entrance, search input autofocused with an `Esc` key hint, up to 7 results with their group, arrow keys + Enter. Every sidebar page is reachable by typing.
- **Hold to confirm:** an irreversible button (`btn ghost`, `data-hold="Hold to delete"`, `<Button hold="…">`) only acts after a 900 ms press (pointer or Enter/Space); a red fill shows the progress, a short press shows the hint.
- **Buttons:** primary (accent fill, 40 px, radius 10, weight 600), secondary (surface, 1 px line), ghost (text + hover wash), danger (bad-fg text on bad-bg). Hover: color shift; active: `translateY(1px)` or scale .98. Icon inside a button nudges on hover (icons animate on hover and click, 240 ms).
- **Switch:** 44×26 pill, `--line-strong` off, accent on, knob slides with `--ease`. Always paired with an immediate toast.
- **Segmented control (`.seg`):** pill-shaped inset track on `--surface-2`; an accent pill slides over it, recolouring the labels as it passes (`.segov`, built by `Segmented`; never hand-write a `.seg`). Optional icon and count badge per option. For 2 to 4 mutually exclusive views or filters (Messages/Voice, Open/Resolved/All).
- **Custom dropdown (`.dd` + `.ddm`):** trigger shows the current value + chevron; menu is a floating surface with `.opt` rows, check icon on the selected one, keyboard support, closes on outside click/Esc. The open menu sits above neighbours (z-index) and never gets clipped by its container. Native `<select>` is forbidden.
- **Inputs:** 40 px, radius 10, 1 px `--line-strong`, `--shadow-xs`, accent focus ring. Search inputs carry a leading icon. Steppers (`− 6 +`) for small integers.
- **Custom calendar / date picker:** floating month grid in the same surface style; used instead of native date inputs.
- **Icon tile (`.tile`):** 36 px square, radius 10, `--surface-2`, 1 px inset line, icon in `--ink-2`; accent-soft variant for "on" or feature icons.
- **Row (`.row`):** flex row, 14 px vertical padding, `border-top` hairline except first. Left: tile/avatar, middle: title + muted subtitle, right: value or control.
- **Status:** dot + word (`.st`): `ok`/accent, `warn`, `bad`, `idle`. Chips for short flags.
- **Tag/mono token:** 20–24 px high, radius 6, `--surface-2` or accent-soft, mono 11.5–12.5 px (command names, sources, IDs).
- **Banner:** accent-soft (or warn) full-width strip with icon, one sentence, one action. For page-level state only.
- **Expandable row (`.er`):** a full-width button; click toggles a `--surface-2` detail block under it (`aria-expanded`). Used for errors: summary on one line with ellipsis, details revealed on demand.
- **Inline meter / bar:** 4–6 px track, accent fill, grows on load. Used in rankings (Top commands, largest tables).
- **Toast:** see section 7.
- **Modal / sheet:** scrim + centered surface, radius 16–20, focus trapped, `Esc` closes; on mobile it becomes a bottom sheet.
- **Avatars:** circular, real member photos where available, initials tile (`UW`, `SA`) on `--accent-soft` as fallback. Never broken image icons.

### 5.1 Charts (all hand-built, no chart library)

- **Bar chart (`.cx` + `.cxb`):** plot area with dashed gridlines, y labels in mono on the left gutter (right-aligned against the plot), x labels in a grid under the bars. One accent color; **amber** marks days with a problem; "no data" days are hidden, not zero-height. Bars have `max-width 34px`, radius `5 5 2 2`, grow from the baseline (`grow` keyframe, staggered with `--dl`).
- **Area/line chart:** SVG with `preserveAspectRatio=none` and `vector-effect: non-scaling-stroke`, Catmull-Rom smoothed path, 18% fill, 2 px line, `wipe` reveal. A dashed `--bad-fg` line marks a hard limit with a small label.
- **Tooltip:** appears on column hover, above the bar, `--ink` background. Hover also washes the column with `--hover` and darkens the bar to `--bar-hi`.
- **Mobile:** gutter widens (54 px) so labels never touch the screen edge; x labels thin out (every 2nd, then every 4th for 14/30-point series using the `alt` and `q` classes) so they never overlap.
- A chart always has: a title, a caption stating the unit and the period ("Last 14 days, UTC"), and an accessible text equivalent through the tooltips/labels.
- Never use pies, 3D, dual axes or more than one accent hue per chart.

---

## 6. Navigation and information architecture

- Every page belongs to exactly one sidebar group; the active item is always visible after navigation (auto-scroll into view).
- Pages that exist in both panels cross-link: the client sidebar has "Developer panel", the Dev sidebar has "Back to client panel".
- Overview cards link to the detail page they summarize (health cards on the Dev overview open Errors, Jobs, Availability, Shards).
- Breadcrumbs only for nested tools (Embeds / xp-card). Everything else is one level deep.
- The 404 page offers: "Back to dashboard", "Go back", and two shortcut links.
- Server context (client panel) lives in the switcher at the top of the sidebar; "All servers" is a dashboard-level page, not a modal.

---

## 7. Feedback, states and micro-interactions

### 7.1 Auto-save and toasts

- Settings pages have **no save button**. Each change calls `save(label, key)`, which flips the header slot to "Saving…" then "All changes saved" and pushes a toast.
- **Save indicator** (`.saved`): a check that pops when the change is written, faded and shrunk while "Saving…".
- Toast anatomy: tinted icon tile (success = check in the accent, info = blue, warning/error = alert), up to two lines of text, optional **Undo**, close button, countdown line at the bottom. Card surface, radius 14, 60 px high, **bottom right** on desktop (400 px), full width on mobile.
- Toasts **stack**: the newest is in front, older ones compress behind it (with a `+n` badge) and **unstack on hover**, with a "Clear all" button; hovering pauses the countdowns. A toast with the same `key` replaces the previous one instead of piling up. Errors have priority, shake, have a red edge and stay longer. Provide `Undo` for any reversible change.
- Copy: past tense, specific. "Polls turned on", "Channel set to #general". Not "Success!".

### 7.2 State checklist (design every one)

default · hover · focus-visible (2 px ring, 2 px offset) · pressed · selected · disabled (50% opacity, no pointer) · loading (skeleton rows or "Saving…", never a spinner in the middle of a page) · empty · error (inline, with what failed and what to do) · saved.

### 7.3 Motion catalogue (keyframes already in the stylesheet)

`fade`, `rise`, `pop` (menus, palette, dialogs), `grow` (bars), `draw` / `wipe` (lines, areas), `numIn` (KPI numbers), `tpA`/`tpB` (tooltip). Entrances stagger by 18 ms per item (`--dl`).
Rules: animate `transform` and `opacity` only; no layout-affecting animation except height reveals that push content (sidebar groups, expandable rows); always honor `prefers-reduced-motion` (a global rule disables all animation and transition) and the Reduce motion setting (`data-motion="off"` on the root: durations near zero; JavaScript animations check it too).

### 7.4 No-jitter rules

- Reserve space for anything that appears later (scrollbar: `scrollbar-gutter: stable`; status slot has fixed width; toasts are fixed-position).
- Hover never changes size, border width or text weight. Use background, color, `transform`, or an inset box-shadow.
- Dropdown menus and tooltips are absolutely positioned and never push siblings.
- Numbers that update use tabular/mono digits so widths do not change.

---

## 8. Accessibility baseline

- Contrast: body text ≥ 4.5:1; `--ink-3` is the lowest allowed text color. Never put `--ink-3` on `--accent` or on bar colors; check labels drawn over charts.
- Every interactive element is a `<button>` or `<a>`, reachable by Tab, with `:focus-visible` ring. Toggle buttons expose `aria-checked` / `aria-expanded` / `aria-selected`. Icon-only buttons have `aria-label`.
- Color is never the only signal (dot + word, icon + text).
- Hit targets ≥ 40 px height on touch layouts.
- Text must survive 200% zoom without overlap; the emulator "measured" warnings about overlap, cut-off text or empty frames are bugs to fix, not noise.

---

## 9. Responsive rules

- Desktop artboard 1440 wide, mobile artboard 390 wide. Both are deliverables for every page.
- Mobile: top bar (menu, brand, search), content padding 20 px, KPI strip stacks to one column below 560 px, side-by-side columns stack, tables become stacked rows, dropdowns go full width, filters wrap under the section title, modals become bottom sheets, sticky headers are avoided.
- The mobile board is a thin wrapper that imports the desktop component with `mobile="1"`: one source of truth for content, CSS media queries do the rest. Never fork content between desktop and mobile.

---

## 10. Copy and content rules

- English, sentence case, present tense for state ("Last pass written by the bot, once a minute"), past tense for confirmations.
- Describe, don't hype. No "Oops", "Awesome", "Let's get started".
- Units are always shown: `ms`, `MB`, `%`, "members", "runs". Dates in tables use ISO-like `2026-12-16 17:44 UTC` (mono); in prose "Dec 16".
- Empty-state formula: **what is empty** (bold) + **why / what to do** (muted). Example: "No failing command" / "Every run in the last 30 days succeeded."
- Mock data must look real (plausible names, ids, counts) and be consistent between pages (e.g. 2 servers, 74 members everywhere).
- Do not invent metrics, features or controls that the source screens do not have.

---

## 11. How pages are built (technical conventions)

- Each page is a `*.dc.html` component (`class Component extends DCLogic`), one file per page, plus a `*Mobile.dc.html` wrapper. Templates only support `{{ dotted.lookup }}` holes, `<sc-if value hint-placeholder-val>` and `<sc-for list as hint-placeholder-count>`; no expressions or negation, so provide inverted booleans from the logic (`isOff`, not `!on`). Events are camelCase (`onClick`, `onInput`).
- The shell (sidebar, header, palette, toasts, tokens, base CSS) is copied into each page file. When you change a shell rule, change it in **every** page (they are generated from a single builder; edit the builder, rebuild, redeploy; never hand-edit generated pages).
- State lives in `this.state`; changes go through helpers (`dvSet`, `save(label,key)`, `say(text, undo, key, tone)`). Charts are computed in JS (`mkTicks`, `mkCols`, `mkLbls`, `mkCurve`) and rendered as plain DOM/SVG.
- **CSS class collisions:** the shell already uses `.bars .ac .bc .fx .q .R .bar .in .out .last .n .opt .dd .ddm .seg .switch .tile .av .btn .saved .kpis .cols2 .colA .colB .sh .head .banner .hl .hc`. New page-specific CSS must use a unique prefix (Dev pages use `cx*` charts, `tb/tr/th/tc/st` tables, `er` errors, `fam/cm` commands, `who/ar2/areas` permissions, `meter`, `sel2`, `fl3`, `seg3`, `big` empty state).
- Fonts load from Google Fonts; icons from the shared SVG sprite. No external images except real avatars (uploaded assets).
- Verification loop: build → syntax check each generated script → publish → render with the emulator → read every "measured" warning (overlap, cut off, empty frame, low contrast) → fix → repeat. Known false positives: `{{ … }}` placeholders flagged in SVG attributes, blocked autofocus, 404 for `{{ x.img }}` placeholders, Google Fonts refusals in the sandbox.
- Canvas: pages are grouped (Client panel, Automation, Dev panel, Dev pages, Embed editor, States, Community, Security, Updates, Economy, Configuration, Progression). Desktop boards at x=0 (1440 wide), mobile at x=1520 (390 wide). Set each board's height to its content (no big empty bottom, no cut content). The final canvas opens on the Client panel page.

---

## 12. Design-system hygiene (known debt, do not make it worse)

- `--tip-bg` is removed (merged into `--ink`) and `--toast-bg` aliases `--ink` in light. Still duplicated: `--bar-hi` = `--accent` and `--focus` = `--accent-hover` in dark. In React, define each value ONCE in `tokens.css` and do not reproduce the duplicates.
- Near-identical radii (8/9/10), font sizes (14/14.5) and transitions: when touching code, pick the value from the scales above.
- The shell is duplicated per page by design of the format; edit through the generator.
- Toast colors are tokens (`--toast-*`); keep it that way.

---

## 13. Checklists

**Before you start a page**
- [ ] Which panel (accent)? Which sidebar group? What is the page *for* (one sentence)?
- [ ] What data/actions exist in the source screens? Nothing more will be added.
- [ ] Which components from section 5 cover it? Is each state defined (section 7.2)?

**Before you deliver**
- [ ] Only tokens, no raw hex/px outside the scales; light **and** dark considered.
- [ ] Header, KPI strip, sections, empty states follow section 4.
- [ ] Custom dropdowns/switches/segmented; auto-save + toast with Undo where reversible.
- [ ] No layout shift on hover/open/load; reduced-motion respected.
- [ ] Desktop 1440 and mobile 390 both rendered and inspected; no overlap, cut-off label, empty gap, or low-contrast text.
- [ ] Sidebar entry, palette entry and cross-links added; active item correct.
- [ ] Copy is English, short, specific; mock data is consistent.
- [ ] This file updated if a rule, token or component changed.

---

## 14. Definition of "good" for this panel

A page is finished when someone can open it cold, understand what it is for in two seconds, find the one number or control they came for without scrolling, change something and *see* that it worked, and do all of it on a phone. If a detail needs an explanation, simplify the detail.

---

# MIGRATION BRIEF: porting this design to React

Read this first if your task is to rebuild the panel in React. Everything below overrides nothing in the design rules; it explains how to translate them.

## A. What the files are
- `templates/*.dc.html` are **design mockups in a proprietary format**, not code to ship. Treat each as a visual and behavioural spec (structure, CSS, fake data, interactions). Format rules are in section 11.
- `tokens.css` is the **source of truth for tokens** (light, dark, Dev accent override via `.app.dev`). Import it once at the app root. Do not copy token blocks from pages.
- `canvas.json` lists every page and its desktop (1440 px) and mobile (390 px) board. Use it as the page inventory and the nav map.

## B. Format to React translation
| Mockup | React |
|---|---|
| `{{a.b}}` hole | `{a.b}` |
| `<sc-if value="x">` | `{x && (...)}` |
| `<sc-for list="rows" as="r">` | `rows.map(r => <... key={r.id} />)` |
| camelCase event (`onToggle`) | same handler on the element |
| `class Component extends DCLogic` state | `useState` / `useReducer` / a store |
| `<dc-import name="X" mobile="1">` | same component, responsive CSS (do NOT build separate mobile components) |
| Per-page copy of the shell | ONE `<Shell panel="client|dev" active="route">{children}</Shell>` |

## C. Target structure
```
src/
  styles/tokens.css        (from the zip, unchanged)
  styles/base.css          (reset, .app, .sheet, shared classes)
  components/              Shell, Sidebar, Topbar, CommandPalette, ToastProvider,
                           Button, Switch, Segmented, Dropdown, Tile, KpiRow, Card,
                           DataTable, ChartBars, ChartLine, Banner, EmptyState, Skeleton
  pages/client/*           one folder per page
  pages/dev/*
  lib/                     api client, formatters (nf, dates), hooks
```
Use CSS Modules or plain CSS with the existing class names. Do NOT introduce Tailwind, MUI, shadcn or any UI kit: the look comes from the tokens and would be lost. Fonts: Schibsted Grotesk and Martian Mono, self-hosted.

## D. Components to build first (in this order)
1. `tokens.css` + `base.css`, theme switch via `data-theme` on `.app`.
2. `Shell` (grid 272px | 1fr, rounded `.sheet`, grouped sidebar with animated expand/collapse, mobile drawer, `Ctrl K` palette). Dev uses the same Shell with `className="app dev"`.
3. `ToastProvider` + `useToast()`: priority, stack and unstack animation, auto-dismiss. Pages call `toast.ok/info/warn/bad`.
4. `useAutoSave(value, saveFn)`: debounced save, drives the "Saved" indicator and a toast on error. No manual Save buttons on settings pages.
5. Primitives: Button, Switch, Segmented, custom Dropdown (never native `<select>`), Tile, Banner, Skeleton, EmptyState.
6. Charts: Bars and Line as small SVG/CSS components with tooltip, hover wash, right-aligned y labels (gutter 30 px client mobile, 54 px Dev mobile), x labels thinned on 14/30-day ranges.

## E. Migration order (validate each step with the owner before the next)
1. Foundations + Shell + Toast + AutoSave.
2. Dashboard, All Servers.
3. Moderation group (Moderation, Auto-Mod, Anti-Raid, Phaethon, Invites).
4. Community, Progression, Economy, Casino.
5. Automation (list + canvas editor: use a library such as React Flow, restyled with tokens), Embeds editor.
6. Dev panel (10 pages + permissions list).
7. Onboarding, 404, Changelog, Modules.

## F. Rules for the agent
- **Add nothing that is not in the mockups.** No extra pages, fields, filters or copy. If something is missing (member-side pages, full Casino tabs), list it and ask.
- Keep UI language English and the copy rules of section 10.
- Fake data in mockups is placeholder: replace with real API data, keep the empty, loading and error states from the mockups.
- Keep the no-jitter rule: fixed heights or skeletons for anything that loads; never shift layout when data arrives.
- Keep a11y baseline (section 8): focus ring `--focus`, keyboard for dropdowns and palette, `prefers-reduced-motion` disables expressive motion.
- Dark mode is defined in tokens but was never visually validated: check each component in both themes.
- Merge duplicate tokens as stated in section 12; define each value once.
- Real behaviour (toasts, auto-save, dropdown state) is simulated in the mockups; wire to the real backend and keep the same feedback timing.

## G. Questions to ask the owner before starting
Backend/API shape and auth, router (React Router / Next), state library, where the Discord OAuth and guild selection live, i18n needs, test setup.
