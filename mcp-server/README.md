# CV-builder MCP server

Lets an AI agent tailor a CV to a specific job posting against a **real,
running copy of the app** — it reads and writes the actual document state
and can see a screenshot of the rendered result, instead of editing a JSON
file blind and hoping the layout works out.

## Setup

```bash
cd mcp-server
npm install
npx playwright install chromium   # one-time browser download
```

Then, in another terminal, start the app's dev server (from the repo root):

```bash
npm run dev -- --port 5188
```

The MCP server drives that running instance — it doesn't start the dev
server itself, so you can leave it open and keep using the app by hand
alongside the agent.

## Registering it with an MCP client

Claude Code:

```bash
claude mcp add cv-builder -- node /absolute/path/to/CV-builder/mcp-server/src/server.mjs
```

Claude Desktop (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "cv-builder": {
      "command": "node",
      "args": ["/absolute/path/to/CV-builder/mcp-server/src/server.mjs"]
    }
  }
}
```

If the dev server runs on a different port or host, set `CV_BUILDER_URL`
(default `http://localhost:5188/CV-builder/`) in the `env` block of either
config.

## Tools

- **`load_preset`** — clears the tab and loads one of the three built-in
  presets (Klassisk/Moderne/Kunstnerisk) as a starting point.
- **`new_tab`** — opens a new, blank tab and makes it active. Every other
  tool below acts on whichever tab is currently active, so call this
  before drafting a separate document (e.g. a cover letter) rather than
  overwriting the open CV — the app supports several tabs side by side
  for exactly this.
- **`get_cv_json`** — reads the full current (active tab's) document as
  JSON (same shape as the app's own "Export JSON").
- **`set_cv_json`** — writes content/selection/design changes to the
  active tab (same shape as "Import JSON", but edits the open tab in
  place instead of opening a new one).
- **`screenshot_preview`** — a PNG of the actual rendered CV right now, so
  the agent can check real layout (overflow, empty sections, balance)
  instead of assuming the JSON edit looked the way it intended.
- **`export_pdf`** — generates a real PDF (same as the app's own "Print /
  Save as PDF" button, including its pagination-settle wait) and writes
  it to a path you give. Use this once you're happy with the result, to
  get the final file alongside the tailored JSON rather than just a
  preview.
- **`close_session`** — closes the browser when done.

A typical agent loop: `load_preset` → `get_cv_json` (read your real
content) → tailor the selection/wording against the job posting →
`set_cv_json` → `screenshot_preview` → look at it, adjust, repeat →
`export_pdf` once it's right → `close_session`.

To also draft a cover letter in the same app (a separate tab via
`new_tab`, not the CV tab), see the repo's `CLAUDE.md` for the exact
structure and the convention it follows.

## How it talks to the app

`set_cv_json`/`get_cv_json` call `window.__cvBuilderAutomation`, a small
hook installed only in dev builds (see `src/devAutomation.ts` in the main
app — `import.meta.env.DEV`-gated, so it's dead-code-eliminated from
production and never ships to real users). It exists because the app's own
JSON-import UI opens a new tab and shows a confirm dialog, which doesn't
suit a tight automated edit→look→edit loop — this instead edits the
currently open tab directly.

## Known limitation

The screenshot captures the exact on-screen region of the CV page,
including the zoom/measurement overlay the editor draws in the corner
("100%", remaining-space indicator) since those are visually on top of it.
It doesn't affect judging layout, but don't mistake it for part of the CV
design itself.
