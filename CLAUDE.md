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
3. If the `cv-builder` MCP tools (`load_preset`, `new_tab`, `get_cv_json`,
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
- Category order decides what lands on page 1 versus the appendix (see
  CV_LAYOUT_SIZING.md's Pagination section — it's a prefix-fit, not a
  search for the best overall arrangement), so choose it deliberately
  for how the *pages* turn out, not just by relevance ranking or
  incidental document order:
  - **Fill page 1 before giving up on it.** If a chosen order leaves
    page 1 noticeably short of its budget (a visibly empty lower
    portion, not just a small margin) while a category placed later
    would have fit in that remaining room, reorder to pull it forward
    instead of leaving the gap — a shorter, denser category (e.g. a
    `two-col` "Udvalgte fag") is often a better fit to bring onto page 1
    than a taller one that happened to come first.
  - **Don't let two substantial, similar categories (e.g. two different
    "subjects/courses" categories) both land on the same appendix
    page** just because that's the order they overflowed in — that page
    reads as overcrowded even when it's technically within budget. If
    pulling one of them onto page 1 (per the point above) isn't enough
    to avoid it, reorder so a lighter category absorbs page 1's spare
    room instead, pushing the heavier one to the appendix alone.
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
  short. Also check page 1's bottom and the appendix pages against the
  two category-order points above — a screenshot showing a half-empty
  page 1 or a crowded appendix page means go back and reorder, not just
  note it and move on. Re-screenshot after adjusting and compare again.
- Once it looks right, use `export_pdf` to hand back a real PDF alongside
  the tailored JSON, rather than leaving the user to print it themselves.
- Tell the user it's ready for them to review themselves in the app; never
  claim to have submitted or sent anything on their behalf.

## Writing a cover letter in the same app

If the user also wants a cover letter ("ansøgning") for the job, it's a
genuinely different artifact from the CV — drafted prose, not assembled
from fixed library content — so the narrow "select/reorder/light-reword
only" boundary above is specifically about the CV tab and doesn't apply
here. Produce it in two steps, and don't skip the first:

1. **Draft the letter as plain text in the chat first**, and let the user
   read it and ask for changes before anything touches the app. Base it
   truthfully on the user's real background (from their CV content and
   whatever else they've told you) and the job posting; write it in the
   same language as the posting; focus on what the applicant can
   contribute to this employer specifically, not a repeat of the CV.
2. **Once the user is happy with the text, insert it into the app as its
   own tab** — never overwrite the open CV tab. This matches a
   convention the app already supports and names in its own source
   (`TabBar.tsx`: "one kept as reference while another is drafted as a
   cover letter"):
   - Call `new_tab` first (every other tool always acts on whichever tab
     is currently active).
   - Read the CV tab's own `get_cv_json` beforehand (before switching) so
     you can reuse its `header.fields` (contact info) and `design` block
     (font/color scheme) for visual consistency between the two
     documents — but don't carry every field over as-is:
     - `design.struct` → `"single"` (a letter needs no sidebar).
     - `design.headKind` → `"center"` (a letter's heading reads better
       centered than left-aligned, which is normally the CV's own
       default).
     - Raise `design.density` a step or two above the CV's own value,
       **and reset every individual size field that the CV had pinned to
       an explicit step** (`headSize`, `textSize`, `elementTextSize`,
       `bodyTextSize`, `contactSize`, etc. — anything not already
       `"auto"`) back to `"auto"`, so they actually follow the raised
       density instead of silently keeping the CV's own fine-tuned, much
       smaller sizes. A letter has far less content than a full CV on
       one page, so it should read larger and fill the page, not inherit
       settings tuned for a dense multi-section document.
   - Set `header.name` to the application's own type in the letter's
     language — `"Ansøgning"` for a normal application, `"Uopfordret
     ansøgning"` for an unsolicited one, etc. — not a fixed string. This
     is both the page's own H1 and the tab's label in the tab bar, so
     it's how the two tabs stay visually distinguishable from each
     other.
   - Set `appliedTitle` to `"{full name} - {a short, job-specific
     subtitle}"`.
   - One custom category: `title` = `"{job title}, {company}"`, `blurb`
     = the date.
   - One item under that category: `head`/`meta`/`comment` all empty,
     `desc` = the full letter body (`\n\n` between paragraphs,
     truthfully the text the user already approved — don't improvise a
     new version while assembling the JSON), `activities: []`.
   - `screenshot_preview` to confirm it actually reads as one clean page
     (not spilling onto a second page, not oddly short), then
     `export_pdf` if the user wants a PDF of it too.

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
