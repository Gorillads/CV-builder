# CV layout sizing reference

A way to estimate, by arithmetic alone (no browser, no screenshot), whether
a CV's content will fit the page — for use in a plain chat that has the
CV's JSON (same shape as `get_cv_json`/"Export JSON") but no tool access.

Every number below was measured directly against the running app (not
guessed from the CSS), using Playwright to read real computed styles and
canvas text metrics, and cross-checked against the app's own rendered
output: a worked estimate for a real one-page CV came out within ~2% of
the actual measured content height. Treat this as a solid approximation
for "does this comfortably fit," not a pixel-exact simulation — see
Limitations at the end.

## Page geometry

- Page box: **794 × 1123 px** (A4 at 96dpi).
- Padding: **40px top/bottom, 44px left/right.**
- Usable content box: **706px wide × 1043px tall.**
- If the footer is enabled (`design.footer` truthy), it's absolutely
  positioned near the bottom (not part of normal flow) — reserve an extra
  **~50px** off the bottom of the usable height for it, i.e. budget
  **993px** instead of 1043px when estimating fit.
- **Sidebar/two-column layouts** (`design.struct` = `sidebar` or `two`)
  split the 706px content width between columns according to
  `design.sidebarWidth`'s percentage (e.g. the default ~33% sidebar
  measured as 255px sidebar / 493px main, with a small gutter between).
  Estimate each column's content independently against the same 1043px
  (or 993px with footer) height budget — whichever column is taller
  determines whether the page overflows.

## Universal constants

- **Line height = font-size-px × 1.45**, for every text element on the
  page — this one ratio holds regardless of element kind, weight, or
  chosen font (confirmed by direct measurement across all six built-in
  fonts).
- **Average character width ≈ font-size-px × a font-specific ratio**
  (measured via canvas `measureText` on a representative English/Danish
  sample, `"the quick brown fox jumps over a lazy dog æøå 0123456789"`):

  | `design.font` | Body ratio | Heading/bold ratio |
  |---|---|---|
  | `industry` (Barlow/Barlow Condensed — condensed, noticeably narrower) | 0.45 | 0.38 |
  | `plex` (IBM Plex Sans) | 0.48 | 0.50 |
  | `aptos` | 0.44 | 0.46 |
  | `roboto` | 0.48 | 0.48 |
  | `lato` | 0.47 | 0.47 |
  | `public` (Public Sans) | 0.50 | 0.51 |

  Characters per line ≈ `columnWidthPx / (fontSizePx × ratio)`. Lines for
  a given text ≈ `ceil(characterCount / charactersPerLine)` (minimum 1).

## Font-size tables (px, indexed 0–9 by density/override step)

Each `design.<field>` value is either `"auto"` (use `design.density`'s
step) or an explicit step 0–9 into its own table:

| Field | Table | Sizes (step 0→9) |
|---|---|---|
| `headSize` (name) | HEAD_SIZES | 18, 20, 22, 24, 27, 29, 31, 33, 35, 38 |
| `headingSize` (section heading) | HEADING_SIZES | 9, 10, 11.25, 12, 12.5, 13, 13.75, 14.5, 15.5, 17 |
| `contactSize` (applied title/contact line) | CONTACT_SIZES | 9.5, 10, 10.5, 11.5, 12.5, 13, 13.5, 14.5, 15.5, 16.5 |
| `heading3Size` (entry heading) | HEADING3_SIZES | 10, 11, 11.5, 12, 13, 13.5, 14, 14.5, 15, 16 |
| `underheadingSize` (entry meta) | UNDERHEADING_SIZES | 8.5, 9, 9.5, 10.5, 11.5, 12, 12.5, 13.5, 14.5, 15.5 |
| `bodyTextSize` (blurb/comment/description) | BODY_TEXT_SIZES | 9.5, 10, 10.5, 11.5, 12.5, 13, 13.5, 14.5, 15.5, 16.5 |
| `activitySize` (bullet lines) | ACTIVITY_SIZES | 9.5, 10, 10.5, 11.5, 12.5, 13, 13.5, 14.5, 15.5, 16.5 |
| `chipSize` | CHIP_SIZES | 8.5, 9, 9.5, 10.5, 11.5, 12, 12.5, 13.5, 14.5, 15.5 |
| `textSize` (general fallback) | TEXT_SIZES | 10, 11, 11.5, 12, 13, 13.5, 14, 14.5, 15, 16 |
| `logoSize` | LOGO_SIZES | 16, 20, 24, 28, 32, 37, 42, 46, 51, 56 |

The applied-title line renders about 1.12× the resolved `contactSize`
(semi-bold, slightly larger than the plain contact line beneath it).

## Spacing tables (px, same 0–9 step convention)

| Field | Sizes (step 0→9) |
|---|---|
| `sectionGap` (margin after each category section) | 8.4, 10.8, 13.2, 15.6, 18, 20.4, 22.8, 25.2, 27.6, 30 |
| `entryGap` (margin after each item/entry) | 4.2, 5.4, 6.6, 7.8, 9, 10.2, 11.4, 12.6, 13.8, 15 |

## Estimating one document's total height

For the "standard" entry variant (the common case — condensed variants
like `chips`/`line`/`inline` pack tighter, skip the stacked blocks below):

```
total = nameLine + appliedTitleLine + contactLine
for each "on" category, in order:
  total += sectionHeadingLine + 8px margin
  if category has a blurb: total += wrapped lines × bodyTextSize line height + ~4px
  for each selected item in the category:
    itemHeight = max(entryHeadingLine, entryMetaLine)   # same row
    if item has a comment: itemHeight += wrapped lines × (bodyTextSize×0.92) line height + ~1px
    if item has a description: itemHeight += wrapped lines × bodyTextSize line height + ~4px
    for each selected activity: itemHeight += wrapped lines × activitySize line height + ~1px
    itemHeight += entryGap
    total += itemHeight
  total += sectionGap
```

Compare `total` against the usable content height (1043px, or 993px with
a footer). Comfortably under → fits on one page. Close to or over the
limit → trim content or lower a density/size step before assuming it's
fine.

## Worked example (validated against the real app)

A one-page selection (name/title/contact + Profile + Education +
Experience, Roboto, default density) estimated at **741px** against an
actual measured content height of **725px** — a 2.2% overestimate, safely
inside the 1043px budget either way.

## Limitations

- This estimates **total content height**, not the app's exact pagination
  algorithm — it doesn't simulate which items the app would push onto a
  second page or an appendix ("Bilag") page if the total is over budget.
  If your estimate is close to the limit, treat it as "trim a bit more,"
  not as a guarantee of exactly where it would break.
- Word-wrapping is estimated from average character width, not simulated
  letter-by-letter — unusually long individual words (URLs, long compound
  terms) can wrap a line earlier than the average predicts.
- Condensed display variants (chips/line/inline) aren't modeled here;
  they're visually denser than this formula assumes.
- For anything beyond "will this roughly fit," a project-connected
  session with the `mcp-server/` tools gives an exact answer via a real
  screenshot — treat this doc as the best available estimate for a plain
  chat with no tool access, not a replacement for actually looking.
