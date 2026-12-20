# Sakutina panel — design export
- AGENTS.md: full UI/UX design system (read first; rename to CLAUDE.md if needed).
- templates/: every page as a .dc.html component (desktop + *Mobile wrappers).
- canvas.json: board layout (page groups, positions, sizes).
- generators/: Python/CSS/JS used to generate the Dev pages (edit these, not the generated pages).

## React migration
Start with `AGENTS.md`, section "MIGRATION BRIEF". `tokens.css` is the single source of truth for design tokens (light, dark, Dev accent via `.app.dev`). `templates/*.dc.html` are mockups to translate, not code to ship.
