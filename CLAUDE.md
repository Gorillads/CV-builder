# CV-builder project notes for Claude

## Tailoring a CV to a job posting

When the user asks to tailor their CV to a job posting ("adapt my CV for
this job", "help me apply to this", etc.), use the tools in `mcp-server/`
to drive a real running copy of the app, rather than editing JSON by hand
yourself — they give you an actual screenshot of the rendered result, not
a guess. See `mcp-server/README.md` for the full tool reference.

This project runs in fresh, ephemeral containers (a new cloud session has
none of this installed yet), so before using the tools, make the session
itself ready:

1. Check whether `mcp-server/node_modules` exists. If not: `cd mcp-server
   && npm install && npx playwright install chromium` (one-time per fresh
   container).
2. Check whether the app's dev server is already running (e.g. `curl -s
   localhost:5188/CV-builder/`). If not, start it in the background from
   the repo root: `npm run dev -- --port 5188`.
3. If the `cv-builder` MCP tools (`load_preset`, `get_cv_json`,
   `set_cv_json`, `screenshot_preview`, `export_pdf`, `close_session`) still aren't
   showing up as available tools after the above — e.g. because they were
   installed too late for this session's MCP connections to pick up —
   don't block on it. Drive the same flow directly with a short Playwright
   script instead: `window.__cvBuilderAutomation.getState()` /
   `.setState(data)` for reading/writing the document's content (see
   `src/devAutomation.ts`), and a screenshot of `.cv-page` filtered to
   exclude `.cv-measure-hidden`/`.cv-appendix` for the visual check (see
   `mcp-server/src/server.mjs` for the exact selectors and logic to copy).

Then follow this loop:

- Read the user's existing content first (never invent experience — only
  select, reorder, and reword what's already in their library).
- Editing scope is narrow — treat this as a hard boundary, not a
  guideline. You may only ever:
  - **Select and reorder** — turn categories/items/activities on or off,
    and reorder them (including the chronological sort below).
  - **Lightly reword** exactly two things: the profile blurb, and an
    item's own activity/bullet text — to foreground relevance to the
    posting, truthfully, without changing what it actually claims.
  Everything else is off-limits, with no exception for "it would help
  the application": **never add a new item to any category** (a
  competency, certification, course/subject, language, education entry,
  tool, interest — anything), and **never rewrite the text of** a
  category whose content is factual/fixed rather than descriptive —
  Nøglekompetencer, Certificeringer, Kurser/Fag (Udvalgte fag/Alle fag),
  Sprog, Uddannelse, Værktøjer og software, and anything else of that
  same kind. For those, selecting which existing entries to show (and in
  which order) is the only lever you have. If the posting calls for a
  skill that genuinely isn't anywhere in the user's library, say so and
  ask — don't add it yourself, however small it seems.
- Within every category, order items reverse-chronologically — most
  recent or still-ongoing first — using each item's `meta` field (the
  year/date range shown next to its heading), never the order they
  happen to sit in in the library. For a range like "2022-2025", sort by
  its end year; an ongoing role (open-ended, or ending later/this year
  than everything else) sorts first. Don't assume the library's stored
  order is already chronological — check it for every category you
  include, not just the ones you reordered by relevance.
- Write the change back.
- Take a screenshot and actually look at it — check for overflow, empty
  sections, and column balance specifically: on a sidebar/two-column
  struct, compare how far down the page each column's content actually
  reaches. A sidebar that ends noticeably higher than the main column
  (its background still reaches the bottom — the tint is flex-stretched
  independent of content — but the *text* visibly stops short) reads as
  unfinished, even though nothing is overflowing. Fix it by moving a
  short, list-like category that's currently headed for the appendix
  into the sidebar instead (not a `two-col` category — those assume the
  full page width), or by including more of an already-present sidebar
  category's items if some were trimmed for brevity rather than space
  (e.g. more chips under Nøglekompetencer/Interesser) — not by leaving it
  short. Re-screenshot after adjusting and compare again.
- Once it looks right, use `export_pdf` to hand back a real PDF alongside
  the tailored JSON, rather than leaving the user to print it themselves.
- Tell the user it's ready for them to review themselves in the app; never
  claim to have submitted or sent anything on their behalf.

## Tailoring from a plain chat with no tool access

If this conversation has no way to run the MCP tools or a browser at all
(a normal claude.ai chat, not a project-connected session) but has been
given the user's CV JSON and a job posting, use
[`CV_LAYOUT_SIZING.md`](CV_LAYOUT_SIZING.md) to estimate layout by
arithmetic instead — it gives measured font-size tables, line-height/
character-width constants, and a worked formula for whether a selection
of content fits one page. It's an approximation (see its own Limitations
section), not a substitute for actually looking at the render — say so
to the user, and hand back the tailored JSON for them to paste into the
app's "Importér JSON" button themselves.
