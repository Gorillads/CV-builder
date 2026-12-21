# CV layout sizing reference

A way to estimate, by arithmetic alone (no browser, no screenshot), whether
a CV's content will fit the page — for use in a plain chat that has the
CV's JSON (same shape as `get_cv_json`/"Export JSON") but no tool access.

Every number below comes from one of two sources: constants read directly
out of the app's own source (`src/components/CvPreview.tsx`'s pagination
logic — `PAGE_HEIGHT`, `PAGE_VERTICAL_PADDING`, `FOOTER_HEIGHT`,
`APPENDIX_TITLE_HEIGHT`, `HEADER_GAP`), or measurements taken directly
against the running app with Playwright (computed styles, canvas text
metrics) where no source constant exists (typography). **An earlier
version of this doc estimated total content height but didn't model how
the app actually paginates — whole categories tipping onto an appendix
page as atomic units, and each appendix page losing extra space to its
own heading — which under-predicted how many appendix pages a real
over-budget selection needed. See "Pagination" below for the corrected
model.**

## Page geometry

- Page box: **794 × 1123 px** (A4 at 96dpi). `PAGE_WIDTH` / `PAGE_HEIGHT`.
- Padding: **40px top/bottom, 44px left/right** (`PAGE_VERTICAL_PADDING`
  = 80, the top+bottom total).
- Usable content box: **706px wide × 1043px tall** (1123 − 80).
- If the footer is enabled (`design.footer` truthy), it's absolutely
  positioned near the bottom (not part of normal flow), so it only costs
  the small gap between its own top edge and where content would
  naturally end — **16px** (`FOOTER_HEIGHT`), not the more intuitive
  "reserve its full visual height" guess. Budget **1027px** instead of
  1043px when a footer is on.
- **Sidebar/two-column layouts** (`design.struct` = `sidebar` or `two`)
  split the 706px content width between columns according to
  `design.sidebarWidth`'s percentage (e.g. the default ~33% sidebar
  measured as 255px sidebar / 493px main, with a small gutter between).
  Both columns compete for the *same* page-1 height budget in parallel
  (see Pagination) — whichever column runs out of room first is what
  determines page-1 overflow, not a shared pool split between them.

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

## Estimating one category's height

For the "standard" entry variant (the common case — condensed variants
like `chips`/`line`/`inline` pack tighter, skip the stacked blocks below).
The app always measures and budgets in whole **categories** — an entire
category either fits or it doesn't; it's never split mid-category onto a
different page. So estimate each category as one block first:

```
categoryHeight = sectionHeadingLine + 8px margin
if category has a blurb: categoryHeight += wrapped lines × bodyTextSize line height + ~4px
for each selected item in the category:
  itemHeight = max(entryHeadingLine, entryMetaLine)   # same row
  if item has a comment: itemHeight += wrapped lines × (bodyTextSize×0.92) line height + ~1px
  if item has a description: itemHeight += wrapped lines × bodyTextSize line height + ~4px
  for each selected activity: itemHeight += wrapped lines × activitySize line height + ~1px
  itemHeight += entryGap
  categoryHeight += itemHeight

categoryCost = categoryHeight + sectionGap   # 0 for an empty category
```

Header block height (name + applied title + contact), separately:

```
headerHeight = nameLine + appliedTitleLine + contactLine + 24px   # HEADER_GAP
```

## Display variants — the real lever for making a category smaller

Every category has its own `design.variant[categoryId]` (or the default,
`"standard"`, if unset) independent of the page's own structure. When a
selection doesn't fit, **changing a category's variant usually buys back
more space than trimming its items does** — but the variants differ a lot
in how much they actually save, and it's not always the ~50% a "two
columns" option sounds like it should give. Measured against the same
real content (4 entries, each with a title, a short tag, a 1–2 line
description, and 4 short inline keywords — a typical "subjects/courses"
category):

| Variant | Measured height (4 entries) | What it keeps |
|---|---|---|
| `standard` / `rows` | 297px | Everything: title, tag, full description, activities |
| `two-col` | 258px (full content) / 98px (title+tag only, no description) | Same content as standard, laid out 2 entries per row |
| `line` | 120px | Title + year/tag only — no description, no activities |
| `chips` | 84px | Title only, as a pill |
| `inline` | 71px | Title only, comma-separated on one line |

Takeaways:

- **`two-col` is not a flat 50% saving.** It lays out entries two per row
  (grid columns ≈ 342px wide each, with a 20px gutter — so a 706px-wide
  category becomes two ~342px columns), and a row's height is set by its
  *taller* entry. Measured on the same 4 entries: with descriptions, it
  only went from 297px to 258px (13%); with the descriptions/activities
  stripped out (title+tag only), it went from 127px to 98px (23%) — the
  **narrower column makes text wrap onto more lines**, which eats most of
  the row-halving savings whenever entries carry real body text. It's
  worth using when entries are short; it's not a rescue for entries with
  real descriptions.
- **`line`/`chips`/`inline` save far more** (60-75% here), because they
  drop the description and activities entirely, not just the layout. For
  an appendix ("Bilag") category specifically — where the point is just
  "I also have this, in case it's relevant" rather than full detail —
  switching a dense, description-heavy category to `line` or `chips`
  is usually the single most effective way to make an over-budget
  selection fit, well before cutting content.
- Re-estimate `itemHeight` for the variant actually in use: `line` is
  roughly one `entryHeadingLine` per entry with no description/activity
  terms at all; `chips`/`inline` have no per-entry line-height math at
  all — budget them from the measured per-entry figures above, scaled by
  your actual title lengths, rather than the standard-variant formula.

## Pagination (how the app actually fills pages — model this, don't just sum)

**Page 1 budget:**

```
page1Budget = 1123 - 80 - (footerEnabled ? 16 : 0) - headerHeight
```

**Single-column structs** (`single`/`marked`/`banded`): walk the "on"
categories in order, adding each one's `categoryCost` to a running total.
The **first** category always goes on page 1 regardless of its own size
(even if it alone exceeds the budget). Keep adding categories while the
running total stays ≤ `page1Budget`. The moment one doesn't fit, it *and
every category after it* overflow to the appendix — this is a prefix
cutoff, not a search for the best-fitting remainder.

**Sidebar/two-column structs** (`sidebar`/`two`): run the exact same
prefix-fit independently for the main column's categories and the
sidebar/second column's categories, each against its own full
`page1Budget` (not a split budget — they're parallel columns, each with
the whole page's height available). Combine whatever overflowed from
either column, back in original document order, for the next step.

**Appendix ("Bilag") pages:** every category that overflowed page 1 goes
through the same prefix-fit logic, but against a *smaller*, appendix-only
budget — and starts a new appendix page, rather than stopping, whenever
the current one is full:

```
appendixBudget = 1123 - 80 - 46 - (footerEnabled ? 16 : 0)   # APPENDIX_TITLE_HEIGHT = 46
```

Walk the overflowed categories in order: keep adding each one's
`categoryCost` to the current appendix page while the running total stays
≤ `appendixBudget`. The moment one doesn't fit, **start a new appendix
page** with that category (it still always gets placed, even if it alone
exceeds the budget) and keep going. Repeat until every overflowed category
has a page. One important detail: a category that overflowed from a
*narrow* sidebar/second column renders at the **full 706px width** once
it's on an appendix page (appendix is always one single flowing column) —
re-estimate its height at that wider width for this step, since it will
wrap to fewer lines there than it did in the narrow column.

**Total page count = 1 + however many appendix pages that packing
produces.** If you want everything on one page, every category must fit
within `page1Budget` alone — there is no partial credit for "almost
fits," and don't assume a modest overage only costs a few extra lines on
an existing page: whole categories move, so being even slightly over
budget can push a whole next category (and everything after it) onto a
new page.

## Column balance (sidebar/two-column structs)

Fitting is not the only goal — a sidebar/second column that ends well
short of the main column's height looks unfinished, even though nothing
overflows. The column's own background is flex-stretched to the full
page height independent of content (so there's no visible "hole"), but
the *text* stopping early is still visually obvious.

After running the page-1 prefix-fit for both columns (see Pagination),
compare their two running totals against each other, not just against
`page1Budget`. If one column's total is notably less than the other's
(as a rule of thumb, more than ~20% of the page's usable height, i.e.
~200px apart) — fix it by **moving a candidate category into the
shorter column**, preferring, in order:

1. A short, list-like category currently queued for the appendix
   (`standard`/`line`/`chips` variant, not `two-col` — that variant
   assumes the full page width and won't read well narrowed into a
   sidebar column).
2. More items within a category already in that column, if some were
   left out only for brevity rather than because they didn't fit (e.g.
   a trimmed chips list) — add them back rather than leaving the column
   short artificially.

Re-run the prefix-fit for the now-changed column (its categoryCost list
changed, so it may now claim a category that was previously budgeted for
the appendix, which in turn changes the appendix's own packing) before
treating the layout as final.

## Category order: fill page 1, don't crowd one appendix page

The prefix-fit in Pagination stops at the *first* category that
overflows, in whatever order you handed it the categories — it never
looks ahead for a better overall arrangement. That means the order you
choose is doing real work, not just expressing relevance:

- **Check how much of `page1Budget` your chosen order actually uses.**
  If there's a lot left over (more than ~15% of the budget unused) and a
  category placed later in your order would have fit in that remaining
  room, reorder to bring it forward instead of leaving page 1 looking
  sparse. A compact category (e.g. a `two-col` "Udvalgte fag", cheap per
  the Display variants table) is often a better fit to pull onto page 1
  than a taller one that merely happened to come first.
- **Don't let two substantial, similar categories both land on the same
  appendix page** (e.g. two different "subjects/courses" groupings) —
  recompute `appendixBudget`'s packing after any reorder above, and if
  they still end up together and it looks crowded, swap which category
  absorbs page 1's spare room so the appendix page they'd have shared
  only holds one of them.

Re-run both the page-1 and appendix prefix-fits after any such reorder —
moving one category changes what everything after it is budgeted
against.

## Worked examples (validated against the real app)

- **Content height formula:** a one-page selection (name/title/contact +
  Profile + Education + Experience, Roboto, default density) estimated
  at **741px** against an actual measured content height of **725px** —
  a 2.2% overestimate, safely inside the 1043px budget either way.
- **Pagination:** a sidebar-struct CV with Profile/Experience/Education in
  the main column and five sidebar categories, plus roughly a dozen
  overflow categories (further projects, studies, volunteer work, and two
  "subjects" groupings) real-world came out as 1 main page + **2**
  appendix pages — not 1, because the overflow content alone exceeded one
  appendix page's 981–997px budget (with/without a footer) once `APPENDIX_TITLE_HEIGHT` and
  per-category atomicity were accounted for. Summing all overflow content
  as one undifferentiated blob (the old approach) would have predicted it
  fit on a single appendix page.
- **Variant choice:** a 4-entry "subjects" category (title+tag+description
  +4 inline keywords each) measured at 297px as `standard`, 258px as
  `two-col`, and 120px as `line` — confirming that for an appendix
  category where full descriptions aren't essential, switching variant
  is a far bigger lever than `two-col` alone, and can be the difference
  between needing a second appendix page and not.

## Limitations

- Word-wrapping is estimated from average character width, not simulated
  letter-by-letter — unusually long individual words (URLs, long compound
  terms) can wrap a line earlier than the average predicts.
- The per-category formula above models the `standard`/`rows` variant;
  for `two-col`/`line`/`chips`/`inline` use the measured figures in
  "Display variants" instead, scaled by your actual entry count and
  title/description lengths rather than assumed as a flat fraction of
  the standard-variant estimate.
- The pagination model above is the app's real algorithm, not an
  approximation of it — but it still depends on your own height estimates
  per category being accurate, so its errors compound with the per-
  category formula's own ~2–5% margin. Near a page boundary, prefer
  trimming a category (or dropping it to a later appendix page on
  purpose) over assuming it'll just barely make it.
- For anything beyond "will this roughly fit," a project-connected
  session with the `mcp-server/` tools gives an exact answer via a real
  screenshot — treat this doc as the best available estimate for a plain
  chat with no tool access, not a replacement for actually looking.
