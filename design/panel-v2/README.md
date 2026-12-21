# Sakutina panel — design export

- `AGENTS.md`: the UI/UX design system (read first).
- `tokens.css`: design tokens (light, dark, client tints, Dev accent via `.app.dev`).
- `templates/*.dc.html`: every page as a mockup (desktop, plus `*Mobile` wrappers that import it with `mobile="1"`). They are mockups to translate into React, not code to ship.
- `templates/_runtime/`, `templates/assets/`: what the mockups load (renderer, pictures, the animation libraries of the landing page).
- `canvas.json`: board layout (page groups, positions, sizes).

To look at a mockup, serve `templates/` over HTTP and open the file, for example `python3 -m http.server --directory design/panel-v2/templates 8765` then `http://127.0.0.1:8765/Main.dc.html`.

The `<style>` block of a mockup holds the exact CSS values; its `data-dc-script` block holds the copy, the states and the behaviour.
