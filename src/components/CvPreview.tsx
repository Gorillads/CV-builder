import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { useActiveStore } from "../state/tabs";
import { useShallow } from "zustand/react/shallow";
import type { CSSProperties, ReactNode } from "react";
import type { Category, Lang, LibraryItem } from "../model/types";
import { t } from "../i18n";
import {
  FONTS,
  SCHEMES,
  HEAD_SIZES,
  HEADING_SIZES,
  TEXT_SIZES,
  ELEMENT_TEXT_SIZES,
  CONTACT_SIZES,
  HEADING3_SIZES,
  UNDERHEADING_SIZES,
  ACTIVITY_SIZES,
  CHIP_SIZES,
  BODY_TEXT_SIZES,
  LOGO_SIZES,
  SECTION_GAPS,
  ENTRY_GAPS,
  PHOTO_SIZES,
  PHOTO_SHAPES,
  SIDEBAR_WIDTHS,
  isInSidebar,
  byId,
  resolveSizePx,
  clampStep,
  defaultVariant,
  defaultActivityStyle,
  DEFAULT_PAGE_BG,
  resolveBoxColor,
  deriveChipTrio,
} from "../data/designTokens";
import { usePageOverflow, pxToMm, type PageOverflow } from "../hooks/usePageOverflow";
import { hoverTargetProps } from "../state/hoverTarget";

/** A4 content box (1123px tall, 40px vertical padding) — the fixed
 *  geometry both the pagination hook and the overflow-detecting Page
 *  component measure against. */
const PAGE_HEIGHT = 1123;
/** Matches .cv-page's CSS width — used only as the zoom viewport's initial
 *  size guess, before its first real measurement lands (see ZoomViewport). */
const PAGE_WIDTH = 794;
const PAGE_VERTICAL_PADDING = 80;
/** The footer is positioned absolutely (see .cv-footer in App.css) and sits
 *  near the page's bottom edge, mostly inside the page's own 40px bottom
 *  padding — it does not occupy normal document flow. So content only needs
 *  to yield the small gap between the footer's top edge and where content
 *  would naturally end anyway (measured ~10.5px), not the footer's full
 *  ~46px distance from the true page bottom. A small safety margin is added
 *  on top of the measured value. */
const FOOTER_HEIGHT = 16;
/** A continuation ("Bilag") page's title costs extra height on top of the
 *  page's own padding. */
const APPENDIX_TITLE_HEIGHT = 46;
/** offsetHeight doesn't include an element's own trailing margin (it
 *  collapses out of the measured box), so this approximates the CSS
 *  margin-bottom of `.cv-header` for budgeting purposes — a fixed value,
 *  since (unlike .cv-section's own margin, see SECTION_GAPS/sectionGap
 *  below) nothing makes the header's own bottom margin configurable. */
const HEADER_GAP = 24;

/** index here is the activity's position in item.activities (its stable
 *  identity, see ActivityChecklist in TailorTab.tsx) — not its position in
 *  this filtered/selected list, which an entry's own hover target needs to
 *  match the right checkbox/row back in the editor. */
function selectedActivityTexts(
  selectedActivities: Record<string, number[]>,
  item: LibraryItem,
  lang: Lang,
): { index: number; text: string }[] {
  const indices = selectedActivities[item.id] ?? item.activities.map((_, i) => i);
  return indices
    .map((i) => ({ index: i, activity: item.activities[i] }))
    .filter((a): a is { index: number; activity: NonNullable<typeof a.activity> } => !!a.activity)
    .map(({ index, activity }) => ({ index, text: activity[lang] || activity.da }));
}

/** Shrinks a wrapped "chips" pill (see .cv-aside .cv-tag in App.css) down
 *  to the width of its own longest wrapped line, instead of leaving it
 *  stretched out to the sidebar's max-width cap. CSS's own shrink-to-fit
 *  sizing can't do this on its own: once a chip's unwrapped width exceeds
 *  that cap, `width: auto` and `width: fit-content` alike just resolve to
 *  the cap itself, regardless of how much shorter the actual wrapped
 *  lines end up being — there's no declarative way to ask for "the width
 *  the already-wrapped content needs." So this measures it directly: it
 *  reflows the element a handful of times (binary search) to find the
 *  narrowest width that still wraps onto the same number of lines as the
 *  capped width does, then fixes the chip at that width.
 *
 *  A chip that already fits on one line under the cap is left alone
 *  entirely (that's already its tightest fit). Safe to call repeatedly —
 *  it always re-measures from a clean (uncapped, unforced) state first,
 *  so re-running it after a resize never compounds a previous shrink. */
function tightenWrappedTag(el: HTMLSpanElement) {
  const prevWidth = el.style.width;
  const prevMaxWidth = el.style.maxWidth;
  const prevWhiteSpace = el.style.whiteSpace;

  el.style.width = "";
  el.style.maxWidth = "none";
  el.style.whiteSpace = "nowrap";
  const oneLineWidth = el.offsetWidth;
  el.style.whiteSpace = prevWhiteSpace;

  el.style.maxWidth = prevMaxWidth;
  const capWidth = el.offsetWidth;
  const targetHeight = el.offsetHeight;

  if (oneLineWidth <= capWidth) {
    el.style.width = prevWidth;
    return;
  }

  el.style.width = "min-content";
  let lo = el.offsetWidth;
  let hi = capWidth;
  let best = capWidth;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    el.style.width = `${mid}px`;
    if (el.offsetHeight <= targetHeight) {
      best = mid;
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }
  el.style.width = `${best}px`;
}

function TagsBlock({
  items,
  lang,
  variant,
  categoryId,
}: {
  items: LibraryItem[];
  lang: Lang;
  variant: string;
  categoryId: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const tagRefs = useRef<Map<string, HTMLSpanElement>>(new Map());
  const lastWidthRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const tightenAll = () => {
      tagRefs.current.forEach((el) => tightenWrappedTag(el));
    };
    tightenAll();

    // Only react to width changes (sidebar resize, zoom, window resize) —
    // tightening a chip changes the container's height, and re-running on
    // that would be a no-op loop, not a real reason to re-measure.
    const ro = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (width == null || width === lastWidthRef.current) return;
      lastWidthRef.current = width;
      tightenAll();
    });
    ro.observe(container);
    return () => ro.disconnect();
  }, [items, lang, variant]);

  if (variant === "inline") {
    return (
      <p className="cv-tags-inline" {...hoverTargetProps({ kind: "tagsInline", categoryId })}>
        {items.map((it) => it[lang].head).filter(Boolean).join(" · ")}
      </p>
    );
  }
  return (
    <div className="cv-tags" ref={containerRef}>
      {items.map((it) => (
        <span
          className="cv-tag"
          key={it.id}
          ref={(el) => {
            if (el) tagRefs.current.set(it.id, el);
            else tagRefs.current.delete(it.id);
          }}
          {...hoverTargetProps({ kind: "chip", categoryId, itemId: it.id })}
        >
          {it[lang].head}
        </span>
      ))}
    </div>
  );
}

function EntryBlock({
  item,
  lang,
  variant,
  activityStyles,
  selectedActivities,
  categoryId,
}: {
  item: LibraryItem;
  lang: Lang;
  variant: string;
  activityStyles: Record<string, string>;
  selectedActivities: Record<string, number[]>;
  categoryId: string;
}) {
  const text = item[lang];
  const showLogo = !!item.logo && item.logoVisible;
  // "auto" (the default) just inherits --cv-logo-size from the global
  // control via App.css — only an explicit per-item override needs an
  // inline style, which takes precedence over that CSS var.
  const logoOverridePx =
    item.logoSize && item.logoSize !== "auto" ? LOGO_SIZES[clampStep(Number(item.logoSize))] : undefined;
  // The frame reserves exactly the logo's own width (so it still pushes
  // neighbouring flex items, like the year, over by the right amount)
  // but a fixed height of just one text line — a logo taller than that
  // overflows the frame purely visually (guaranteed by overflow: visible
  // never growing an ancestor's box) instead of depending on a negative
  // margin to cancel its extra height back out after the fact. That
  // cancellation is only ever an approximation, and a real difference
  // between it and the actual rendered line height showed up as a gap
  // appearing under the heading in an exported PDF that wasn't there in
  // the on-screen preview, once a logo was both large and taller than
  // the approximation assumed.
  const logoEl = showLogo && (
    <span
      className="cv-entry-logo-frame"
      style={logoOverridePx ? { width: logoOverridePx } : undefined}
      {...hoverTargetProps({ kind: "logo", categoryId, itemId: item.id })}
    >
      <img
        className="cv-entry-logo"
        src={item.logo}
        alt=""
        style={logoOverridePx ? { width: logoOverridePx, height: logoOverridePx } : undefined}
      />
    </span>
  );

  if (variant === "line") {
    return (
      <div className="cv-entry cv-entry--line">
        <span className="cv-entry-line-head" {...hoverTargetProps({ kind: "entryHeading", categoryId, itemId: item.id })}>
          {text.head}
          {logoEl}
        </span>
        {text.meta && (
          <span className="cv-entry-line-meta" {...hoverTargetProps({ kind: "entryMeta", categoryId, itemId: item.id })}>
            {text.meta}
          </span>
        )}
      </div>
    );
  }

  const acts = selectedActivityTexts(selectedActivities, item, lang);
  const showHead = text.head || (variant !== "rows" && text.meta);
  const activityStyle = activityStyles[item.id] ?? defaultActivityStyle();

  return (
    <div className={"cv-entry" + (variant === "rows" ? " cv-entry--rows" : "")}>
      {variant === "rows" && (
        <div className="cv-entry-meta-col" {...hoverTargetProps({ kind: "entryMeta", categoryId, itemId: item.id })}>
          {text.meta}
        </div>
      )}
      <div className="cv-entry-body">
        {showHead && (
          <div className="cv-entry-head">
            <span className="cv-entry-head-title">
              <strong {...hoverTargetProps({ kind: "entryHeading", categoryId, itemId: item.id })}>{text.head}</strong>
              {logoEl}
            </span>
            {variant !== "rows" && text.meta && (
              <span className="cv-entry-meta" {...hoverTargetProps({ kind: "entryMeta", categoryId, itemId: item.id })}>
                {text.meta}
              </span>
            )}
          </div>
        )}
        {text.comment && (
          <p className="cv-entry-comment" {...hoverTargetProps({ kind: "entryComment", categoryId, itemId: item.id })}>
            {text.comment}
          </p>
        )}
        {text.desc && (
          <p className="cv-entry-desc" {...hoverTargetProps({ kind: "entryDesc", categoryId, itemId: item.id })}>
            {text.desc}
          </p>
        )}
        {acts.length > 0 &&
          (activityStyle === "inline" ? (
            <p className="cv-entry-acts-inline">
              {acts.map(({ index, text: actText }, i) => (
                <span key={index}>
                  {i > 0 && " · "}
                  <span {...hoverTargetProps({ kind: "activity", categoryId, itemId: item.id, activityIndex: index })}>
                    {actText}
                  </span>
                </span>
              ))}
            </p>
          ) : (
            <ul className="cv-entry-acts">
              {acts.map(({ index, text: actText }) => (
                <li key={index} {...hoverTargetProps({ kind: "activity", categoryId, itemId: item.id, activityIndex: index })}>
                  {actText}
                </li>
              ))}
            </ul>
          ))}
      </div>
    </div>
  );
}

function EntryList({
  items,
  lang,
  variant,
  activityStyles,
  selectedActivities,
  categoryId,
}: {
  items: LibraryItem[];
  lang: Lang;
  variant: string;
  activityStyles: Record<string, string>;
  selectedActivities: Record<string, number[]>;
  categoryId: string;
}) {
  return (
    <>
      {items.map((it) => (
        <EntryBlock
          key={it.id}
          item={it}
          lang={lang}
          variant={variant}
          activityStyles={activityStyles}
          selectedActivities={selectedActivities}
          categoryId={categoryId}
        />
      ))}
    </>
  );
}

function SectionBlock({
  category,
  lang,
  variant,
  activityStyles,
}: {
  category: Category;
  lang: Lang;
  variant: string;
  activityStyles: Record<string, string>;
}) {
  const items = useActiveStore(
    useShallow((s) => {
      const selected = new Set(s.selectedItems[category.id] ?? []);
      const ids = s.itemOrder[category.id] ?? [];
      return ids
        .filter((id) => selected.has(id))
        .map((id) => s.items[id])
        .filter((it): it is LibraryItem => !!it);
    }),
  );
  const selectedActivities = useActiveStore((s) => s.selectedActivities);
  if (!items.length && !category.blurb[lang]) return null;

  // "chips"/"inline" are compact, name-only display choices available to
  // any category; every other variant renders the full entry shape (name,
  // year/source, description, activities) — the same for every category.
  const usePillRendering = variant === "chips" || variant === "inline";

  return (
    <section className="cv-section">
      <h3 {...hoverTargetProps({ kind: "sectionHeading", categoryId: category.id })}>{category.title[lang]}</h3>
      {category.blurb[lang] && (
        <p className="cv-blurb" {...hoverTargetProps({ kind: "blurb", categoryId: category.id })}>
          {category.blurb[lang]}
        </p>
      )}
      {usePillRendering ? (
        <TagsBlock items={items} lang={lang} variant={variant} categoryId={category.id} />
      ) : variant === "two-col" ? (
        <div className="cv-entries-grid">
          <EntryList
            items={items}
            lang={lang}
            variant="standard"
            activityStyles={activityStyles}
            selectedActivities={selectedActivities}
            categoryId={category.id}
          />
        </div>
      ) : (
        <EntryList
          items={items}
          lang={lang}
          variant={variant}
          activityStyles={activityStyles}
          selectedActivities={selectedActivities}
          categoryId={category.id}
        />
      )}
    </section>
  );
}

function SectionFlow({
  ids,
  categories,
  variants,
  activityStyles,
  lang,
}: {
  ids: string[];
  categories: Record<string, Category>;
  variants: Record<string, string>;
  activityStyles: Record<string, string>;
  lang: Lang;
}) {
  return (
    <>
      {ids.map((id) => {
        const cat = categories[id];
        // The pagination result can briefly hold an id from before a
        // category was deleted (it's recomputed in an effect, one render
        // after the id disappears from `categories`) — skip it rather than
        // crash on that transient frame.
        if (!cat) return null;
        return (
          <SectionBlock
            key={id}
            category={cat}
            lang={lang}
            variant={variants[id] ?? defaultVariant()}
            activityStyles={activityStyles}
          />
        );
      })}
    </>
  );
}

function HeaderBlock({
  name,
  appliedTitle,
  contactParts,
  headKind,
  photoUrl,
  photoSizePx,
  photoPosition,
  photoShape,
}: {
  name: string;
  appliedTitle: string;
  /** Each of header.fields, already resolved to the active language —
   *  see AppState.header.fields. */
  contactParts: string[];
  headKind: string;
  photoUrl: string;
  photoSizePx: number;
  photoPosition: string;
  photoShape: string;
}) {
  const nameEl = (
    <h1 {...hoverTargetProps({ kind: "name" })}>{name || "—"}</h1>
  );
  const titleEl = appliedTitle ? (
    <p className="cv-applied-title" {...hoverTargetProps({ kind: "appliedTitle" })}>
      {appliedTitle}
    </p>
  ) : null;
  const contactEl = (
    <p className="cv-contact" {...hoverTargetProps({ kind: "contact" })}>
      {contactParts.filter(Boolean).join(" · ")}
    </p>
  );

  if (!photoUrl) {
    return (
      <header className={`cv-header head-${headKind}`}>
        {nameEl}
        {titleEl}
        {contactEl}
      </header>
    );
  }

  const photoClass = `cv-header-photo cv-header-photo--${photoShape}`;
  const photoEl = (
    <img
      className={photoClass}
      src={photoUrl}
      alt=""
      style={{ width: photoSizePx, height: photoSizePx }}
    />
  );
  const headerClass = `cv-header head-${headKind} has-photo photo-position-${photoPosition}`;

  // name/title/contact are always grouped into .cv-header-text so they act
  // as a single flex item beside (or below) the photo — for head-inline,
  // which normally lays them out as direct flex children of .cv-header
  // itself (its own "low line" row, see App.css), that same row layout
  // moves onto .cv-header-text instead (see the .head-inline.has-photo
  // rule in App.css), so it keeps working unchanged by whatever direction
  // .cv-header itself now flexes in for the photo.
  return (
    <header className={headerClass}>
      {photoPosition !== "right" && photoEl}
      <div className="cv-header-text">
        {nameEl}
        {titleEl}
        {contactEl}
      </div>
      {photoPosition === "right" && photoEl}
    </header>
  );
}

function sameIds(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

interface PaginationResult {
  page1Main: string[];
  page1Aside: string[];
  overflowChunks: string[][];
}

function samePagination(a: PaginationResult, b: PaginationResult): boolean {
  return (
    sameIds(a.page1Main, b.page1Main) &&
    sameIds(a.page1Aside, b.page1Aside) &&
    a.overflowChunks.length === b.overflowChunks.length &&
    a.overflowChunks.every((chunk, i) => sameIds(chunk, b.overflowChunks[i]))
  );
}

/** A category whose SectionBlock renders null (no items and no blurb —
 *  see SectionBlock in CvPreview) never produces a real .cv-section box at
 *  all, so it has no height and no margin-bottom in the live page either
 *  — it should cost nothing here. Charging it sectionGap anyway (as if it
 *  were about to render) silently ate budget that real content further
 *  down could have used instead, the same way an unpaid toll booth still
 *  backs up traffic if everyone stops to check for one. */
function itemCost(id: string, heights: Map<string, number>, sectionGap: number): number {
  const h = heights.get(id) ?? 0;
  return h === 0 ? 0 : h + sectionGap;
}

/** Takes the leading ids that fit within `budget` (always at least one,
 *  even if it alone overflows) and returns the rest, stopping at the
 *  first id that doesn't fit — a true reading-order-preserving prefix
 *  split, not general bin-packing: an id can never end up in `fit` after
 *  an earlier one has already overflowed, even if it happens to be cheap
 *  (this used to keep scanning past an overflowing id instead of
 *  stopping, so a later, empty category — see itemCost above — could
 *  slip into `fit` while a real one right before it sat in `overflow`).
 *  `sectionGap` is the real, currently-resolved .cv-section margin-bottom
 *  (see sectionGap in CvPreview below) — using a stale/fixed value here
 *  would over- or under-budget every category by the difference, throwing
 *  off exactly how much actually fits on page 1. */
function splitPrefix(
  ids: string[],
  heights: Map<string, number>,
  budget: number,
  sectionGap: number,
): { fit: string[]; overflow: string[] } {
  const fit: string[] = [];
  const overflow: string[] = [];
  let used = 0;
  let stopped = false;
  ids.forEach((id) => {
    if (stopped) {
      overflow.push(id);
      return;
    }
    const cost = itemCost(id, heights, sectionGap);
    if (fit.length === 0 || used + cost <= budget) {
      fit.push(id);
      used += cost;
    } else {
      overflow.push(id);
      stopped = true;
    }
  });
  return { fit, overflow };
}

/** Packs a list of ids into page-sized chunks by greedily filling pages in
 *  order, same algorithm as the old fixed appendix packer. See splitPrefix
 *  above for why sectionGap is passed in rather than a fixed constant, and
 *  itemCost above for why an empty category costs nothing. */
function chunkByBudget(ids: string[], heights: Map<string, number>, budget: number, sectionGap: number): string[][] {
  const result: string[][] = [];
  let current: string[] = [];
  let used = 0;
  ids.forEach((id) => {
    const h = itemCost(id, heights, sectionGap);
    if (current.length && used + h > budget) {
      result.push(current);
      current = [];
      used = 0;
    }
    current.push(id);
    used += h;
  });
  if (current.length) result.push(current);
  return result;
}

/** Automatic pagination: measures the header and every active category's
 *  real rendered height via a hidden off-screen twin (single fixed column
 *  width regardless of struct — a measured height is safe to reuse for a
 *  narrower column too, since text only wraps to more lines, never fewer),
 *  then decides how much fits on page 1 and greedily flows the rest onto
 *  continuation "Bilag" pages. For the sidebar and two-column structs, main
 *  and the second column are simultaneous columns rather than stacked, so
 *  each gets its own independent prefix-fit against the same page-1
 *  budget; their combined overflow is re-sequenced back into `activeIds`'
 *  original order before being chunked into continuation pages. Returns no
 *  continuation pages at all when everything already fits on page 1. */
function usePagination(
  activeIds: string[],
  mainIds: string[],
  asideIds: string[],
  splitColumns: boolean,
  variants: Record<string, string>,
  lang: Lang,
  footerEnabled: boolean,
  sectionGap: number,
): { result: PaginationResult; measureRef: RefObject<HTMLDivElement | null> } {
  const measureRef = useRef<HTMLDivElement>(null);
  const [result, setResult] = useState<PaginationResult>(() => ({
    page1Main: mainIds,
    page1Aside: asideIds,
    overflowChunks: [],
  }));

  useEffect(() => {
    const container = measureRef.current;
    if (!container || activeIds.length === 0) {
      setResult((prev) => {
        const next: PaginationResult = { page1Main: mainIds, page1Aside: asideIds, overflowChunks: [] };
        return samePagination(prev, next) ? prev : next;
      });
      return;
    }

    const appendixBudget = PAGE_HEIGHT - PAGE_VERTICAL_PADDING - APPENDIX_TITLE_HEIGHT - (footerEnabled ? FOOTER_HEIGHT : 0);

    const measure = () => {
      const heights = new Map<string, number>();
      activeIds.forEach((id) => {
        const el = container.querySelector<HTMLElement>(`[data-measure-id="${CSS.escape(id)}"]`);
        if (el) heights.set(id, el.offsetHeight);
      });
      // A category bound for the narrow sidebar/two-column width on page 1
      // (see renderMeasureItems above) renders at the FULL page width once
      // it overflows to a continuation page — OverflowPages always uses a
      // single flowing .cv-flow column, regardless of the main struct. Text
      // wraps to fewer lines at that wider width, so reusing the
      // column-width heights above to budget the appendix overestimates
      // how tall an overflowing category will actually be there, splitting
      // it onto its own page even when the true (wider) rendering would
      // have left room to share one with its neighbor. flowHeights
      // measures every category at that same full width instead, purely
      // for the appendix chunker below.
      // Structs without columns (single/marked/banded) already measure
      // page-1 content at the full flow width above, so there's no
      // separate data-measure-flow-id twin for them (see renderMeasureFlowItems
      // below) — heights doubles as flowHeights there.
      const flowHeights = splitColumns ? new Map<string, number>() : heights;
      if (splitColumns) {
        activeIds.forEach((id) => {
          const el = container.querySelector<HTMLElement>(`[data-measure-flow-id="${CSS.escape(id)}"]`);
          if (el) flowHeights.set(id, el.offsetHeight);
        });
      }
      const headerEl = container.querySelector<HTMLElement>('[data-measure-id="__header__"]');
      const headerHeight = (headerEl?.offsetHeight ?? 0) + HEADER_GAP;
      const page1Budget = PAGE_HEIGHT - PAGE_VERTICAL_PADDING - (footerEnabled ? FOOTER_HEIGHT : 0) - headerHeight;

      let page1Main: string[];
      let page1Aside: string[];
      let overflowSet: Set<string>;

      if (splitColumns) {
        const mainSplit = splitPrefix(mainIds, heights, page1Budget, sectionGap);
        const asideSplit = splitPrefix(asideIds, heights, page1Budget, sectionGap);
        page1Main = mainSplit.fit;
        page1Aside = asideSplit.fit;
        overflowSet = new Set([...mainSplit.overflow, ...asideSplit.overflow]);
      } else {
        const split = splitPrefix(mainIds, heights, page1Budget, sectionGap);
        page1Main = split.fit;
        page1Aside = [];
        overflowSet = new Set(split.overflow);
      }

      const overflow = activeIds.filter((id) => overflowSet.has(id));
      const overflowChunks = overflow.length ? chunkByBudget(overflow, flowHeights, appendixBudget, sectionGap) : [];
      const next: PaginationResult = { page1Main, page1Aside, overflowChunks };
      setResult((prev) => (samePagination(prev, next) ? prev : next));
    };

    // Content edits (new/removed items, longer text) resize the measured
    // elements without changing the id lists themselves, so re-pagination
    // has to react to the actual DOM rather than a React dependency array.
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(container);
    Array.from(container.children).forEach((child) => ro.observe(child));
    const mo = new MutationObserver(measure);
    mo.observe(container, { childList: true, subtree: true, characterData: true });

    return () => {
      ro.disconnect();
      mo.disconnect();
    };
    // Re-attach observers whenever the visible set, columns, its formats,
    // language, the page budget (footer), or the section gap changes; the
    // observers alone handle content edits within an already-observed
    // category.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIds.join("|"), mainIds.join("|"), asideIds.join("|"), splitColumns, JSON.stringify(variants), lang, footerEnabled, sectionGap]);

  return { result, measureRef };
}

function OverflowPages({
  chunks,
  categories,
  variants,
  activityStyles,
  lang,
  pageClass,
  footerEnabled,
  footerRevision,
}: {
  chunks: string[][];
  categories: Record<string, Category>;
  variants: Record<string, string>;
  activityStyles: Record<string, string>;
  lang: Lang;
  pageClass: string;
  footerEnabled: boolean;
  footerRevision: string;
}) {
  const T = t(lang);
  return (
    <>
      {chunks.map((chunkIds, i) => (
        <Page
          key={i}
          className={`${pageClass} cv-appendix`}
          lang={lang}
          footer={{
            enabled: footerEnabled,
            label: T.footerAppendixLabel,
            pageNumberLabel: T.pageLabel(2 + i),
            revision: footerRevision,
          }}
        >
          <h2>
            {T.appendix}
            {i > 0 ? ` (${i + 1})` : ""}
          </h2>
          <div className="cv-flow">
            <SectionFlow
              ids={chunkIds}
              categories={categories}
              variants={variants}
              activityStyles={activityStyles}
              lang={lang}
            />
          </div>
        </Page>
      ))}
    </>
  );
}

interface FooterInfo {
  enabled: boolean;
  label: string;
  pageNumberLabel: string;
  revision: string;
}

/** One printed sheet: measures its own content against the fixed A4 box
 *  (see usePageOverflow) and surfaces a warning below it when the CV
 *  won't actually fit on one page. `onOverflowChange` lets a parent
 *  mirror this page's status somewhere else on screen — used for the
 *  main page's status pill pinned in the toolbar, which stays visible
 *  without scrolling all the way down to this page's own bottom edge. */
function Page({
  className,
  children,
  lang,
  footer,
  onOverflowChange,
}: {
  className: string;
  children: ReactNode;
  lang: Lang;
  footer: FooterInfo;
  onOverflowChange?: (overflow: PageOverflow) => void;
}) {
  const T = t(lang);
  const [ref, overflow] = usePageOverflow<HTMLDivElement>();

  useEffect(() => {
    onOverflowChange?.(overflow);
  }, [overflow, onOverflowChange]);

  return (
    <>
      <div ref={ref} className={className + (overflow.overflowing ? " cv-page--overflow" : "")}>
        {children}
        {footer.enabled && (
          <footer className="cv-footer">
            <span>
              {footer.label} · {footer.pageNumberLabel}
            </span>
            {footer.revision && <span>{footer.revision}</span>}
          </footer>
        )}
      </div>
      {overflow.overflowing ? (
        <div className="page-overflow-warning">⚠ {T.pageOverflow(overflow.overflowPx)}</div>
      ) : (
        <div className="page-space-remaining">{T.spaceRemaining(pxToMm(overflow.remainingPx))}</div>
      )}
    </>
  );
}

/** Visually scales its children (the real, unscaled pages) for the zoom
 *  control, while keeping the space it occupies in the surrounding layout
 *  sized to match — otherwise a `transform: scale` alone would either
 *  leave dead space below the shrunk pages (zoomed out) or need its own
 *  scrollbar for the part that grew past its box (zoomed in). Measures its
 *  own natural (pre-transform) size via ResizeObserver, the same pattern
 *  already used by the pagination/overflow hooks above, so it stays
 *  correct for however many pages and indicator lines are actually
 *  rendered rather than a hand-computed guess. */
function ZoomViewport({ zoom, children }: { zoom: number; children: ReactNode }) {
  const frameRef = useRef<HTMLDivElement>(null);
  // Height guess includes headroom for the space-remaining/overflow line
  // below the page, so the viewport doesn't clip it for the one frame
  // before the real measurement below lands.
  const [size, setSize] = useState({ width: PAGE_WIDTH, height: PAGE_HEIGHT + 60 });

  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const measure = () => {
      const width = el.offsetWidth;
      const height = el.offsetHeight;
      setSize((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  });

  return (
    <div className="cv-zoom-viewport" style={{ width: size.width * zoom, height: size.height * zoom }}>
      <div ref={frameRef} className="cv-zoom-frame" style={{ transform: `scale(${zoom})` }}>
        {children}
      </div>
    </div>
  );
}

export function CvPreview({
  lang,
  onMainPageStatus,
  onPaginationChange,
  zoom = 1,
}: {
  lang: Lang;
  /** Reports the main (first) page's overflow/remaining-space status on
   *  every measurement, so a caller can show it somewhere always-visible
   *  (e.g. pinned in the toolbar) instead of only below the page itself. */
  onMainPageStatus?: (overflow: PageOverflow) => void;
  /** Fires every time usePagination actually settles on a *different*
   *  page split than before (never on a no-op remeasure — see
   *  samePagination) — e.g. after a font finishes loading and a category
   *  that measured too tall with the fallback font shrinks back onto page
   *  1. A caller that needs the final, settled split (printing to PDF,
   *  which bakes in whatever's on screen at that instant) should watch
   *  this rather than assume pagination is done once content is rendered
   *  at all. */
  onPaginationChange?: () => void;
  /** On-screen display scale, purely visual — pagination and overflow
   *  measurement always happen against the real (unscaled) page size. */
  zoom?: number;
}) {
  const T = t(lang);
  const order = useActiveStore((s) => s.order);
  const categories = useActiveStore((s) => s.categories);
  const on = useActiveStore((s) => s.on);
  const variant = useActiveStore((s) => s.variant);
  const activityStyle = useActiveStore((s) => s.activityStyle);
  const sidebarPlacement = useActiveStore((s) => s.sidebarPlacement);
  const header = useActiveStore((s) => s.header);
  const appliedTitle = useActiveStore((s) => s.appliedTitle);
  const design = useActiveStore((s) => s.design);

  const activeIds = order.filter((id) => categories[id] && !categories[id].isHidden && on[id]);

  const font = byId(FONTS, design.font);
  const scheme = byId(SCHEMES, design.scheme);
  const densityStep = clampStep(Number(design.density));
  const headSizePx = resolveSizePx(HEAD_SIZES, design.headSize, densityStep);
  const headingSizePx = resolveSizePx(HEADING_SIZES, design.headingSize, densityStep);
  const textSizePx = resolveSizePx(TEXT_SIZES, design.textSize, densityStep);
  const elementTextSizePx = resolveSizePx(ELEMENT_TEXT_SIZES, design.elementTextSize, densityStep);
  const contactSizePx = resolveSizePx(CONTACT_SIZES, design.contactSize, densityStep);
  const heading3SizePx = resolveSizePx(HEADING3_SIZES, design.heading3Size, densityStep);
  const underheadingSizePx = resolveSizePx(UNDERHEADING_SIZES, design.underheadingSize, densityStep);
  const activitySizePx = resolveSizePx(ACTIVITY_SIZES, design.activitySize, densityStep);
  const chipSizePx = resolveSizePx(CHIP_SIZES, design.chipSize, densityStep);
  const bodyTextSizePx = resolveSizePx(BODY_TEXT_SIZES, design.bodyTextSize, densityStep);
  const logoSizePx = resolveSizePx(LOGO_SIZES, design.logoSize, densityStep);
  const sectionGap = resolveSizePx(SECTION_GAPS, design.sectionGap, densityStep);
  const entryGap = resolveSizePx(ENTRY_GAPS, design.entryGap, densityStep);
  const photoSizePx = PHOTO_SIZES[clampStep(Number(design.photoSize))];
  const contactParts = header.fields.map((f) => f.value[lang]);
  // byId falls back to PHOTO_SHAPES[0] ("circle") for a missing/unknown id
  // — needed here since a JSON backup imported from before this field
  // existed (see commitJsonImport in state/store.ts) skips the persist
  // middleware's migrate pipeline entirely, landing design.photoShape as
  // undefined rather than going through migratePhotoControls.
  const photoShapeId = byId(PHOTO_SHAPES, design.photoShape).id;
  const sidebarWidthPct = SIDEBAR_WIDTHS.find((w) => w.id === design.sidebarWidth)?.pct ?? 33;

  // Each Theme sub-control (see DesignTab's ThemeGroup) is either "auto" —
  // follow the overall scheme, reproducing exactly what every document
  // rendered before these existed — or a literal CSS color, picked from a
  // theme-preset swatch or the free color picker, that overrides just that
  // one slot. A JSON backup imported from before these fields existed (see
  // commitJsonImport in state/store.ts) skips the persist migrate pipeline
  // entirely, so `|| "auto"` guards against boxColor etc. landing as
  // undefined rather than the string "auto".
  const boxColorField = design.boxColor || "auto";
  const chipColorField = design.chipColor || "auto";
  const bgColorField = design.bgColor || "auto";

  // "auto" page background follows the scheme when it sets its own (see
  // ColorScheme.textOverride in designTokens.ts) — every other scheme
  // leaves it unset and falls back to the same flat off-white as always.
  const pageBg = bgColorField === "auto" ? (scheme.textOverride?.pageBg ?? DEFAULT_PAGE_BG) : bgColorField;
  const boxBg = boxColorField === "auto" ? resolveBoxColor(scheme.accent, pageBg) : boxColorField;
  const chipTrio =
    chipColorField === "auto"
      ? { bg: scheme.chipBg, border: scheme.chipBorder, fg: scheme.chipFg }
      : deriveChipTrio(chipColorField);

  // The eight text-color sub-controls (see DesignTab's ThemeGroup) each
  // either follow the overall theme ("auto") or pin one literal color.
  // Unlike box/chip above, "auto" mostly doesn't resolve to a single
  // computed value here: each CSS rule that reads one of these variables
  // supplies its own fallback (e.g.
  // ".cv-section h3 { color: var(--cv-h2, var(--cv-accent)); }" vs
  // ".cv-appendix h2 { color: var(--cv-h2, var(--cv-accent-soft)); }" —
  // same control, different auto-default per element, see App.css), so the
  // variable is simply omitted from this object while "auto", letting each
  // rule's own fallback take over. The exception is heading1/heading3/
  // elementText/activity/contact/bodyText for a scheme with its own
  // textOverride: those buckets' own CSS fallbacks are flat literals
  // (never scheme-reactive, since no scheme before "Sort"/"Mørk" ever
  // needed anything but the standard dark-grey body text), so without an
  // explicit override here they'd stay that same grey regardless of which
  // scheme is picked — a scheme's `textOverride.strongText`/`softText`
  // (see designTokens.ts) is set here instead, overriding that literal
  // fallback for exactly those. Once a field holds a user-picked literal
  // color (from a theme-preset swatch or the free picker) it always wins
  // over either.
  const textColorVars: CSSProperties = {};
  const setTextColorVar = (cssVar: string, field: string, schemeFallback?: string) => {
    const value = (design as unknown as Record<string, string>)[field] || "auto";
    const resolved = value !== "auto" ? value : schemeFallback;
    if (resolved) (textColorVars as Record<string, string>)[cssVar] = resolved;
  };
  setTextColorVar("--cv-h1", "heading1Color", scheme.textOverride?.strongText);
  setTextColorVar("--cv-h2", "heading2Color");
  setTextColorVar("--cv-h3", "heading3Color", scheme.textOverride?.strongText);
  setTextColorVar("--cv-underheading", "underheadingColor");
  setTextColorVar("--cv-element-text", "elementTextColor", scheme.textOverride?.softText);
  setTextColorVar("--cv-activity", "activityColor", scheme.textOverride?.softText);
  setTextColorVar("--cv-contact", "contactColor", scheme.textOverride?.softText);
  setTextColorVar("--cv-body-text", "bodyTextColor", scheme.textOverride?.softText);

  const themeStyle = {
    "--cv-head": font.head,
    "--cv-body": font.body,
    "--cv-name-size": `${headSizePx}px`,
    "--cv-heading-size": `${headingSizePx}px`,
    "--cv-text-size": `${textSizePx}px`,
    "--cv-element-text-size": `${elementTextSizePx}px`,
    "--cv-contact-size": `${contactSizePx}px`,
    "--cv-h3-size": `${heading3SizePx}px`,
    "--cv-underheading-size": `${underheadingSizePx}px`,
    "--cv-activity-size": `${activitySizePx}px`,
    "--cv-chip-size": `${chipSizePx}px`,
    "--cv-body-text-size": `${bodyTextSizePx}px`,
    "--cv-logo-size": `${logoSizePx}px`,
    "--cv-sidebar-width": `${sidebarWidthPct}%`,
    "--cv-section-gap": `${sectionGap}px`,
    "--cv-entry-gap": `${entryGap}px`,
    "--cv-accent": scheme.accent,
    "--cv-accent-soft": scheme.soft,
    "--cv-line": scheme.line,
    "--cv-page-bg": pageBg,
    "--cv-box-bg": boxBg,
    "--cv-chip-border": chipTrio.border,
    "--cv-chip-bg": chipTrio.bg,
    "--cv-chip-fg": chipTrio.fg,
    ...textColorVars,
  } as CSSProperties;

  const isSidebar = design.struct === "sidebar";
  const isTwo = design.struct === "two";
  // "sidebar" and "two" both split content into two simultaneous columns
  // (see isInSidebar/sidebarPlacement) rather than one flowing column —
  // they differ only in how those columns are styled (a fixed-width tinted
  // aside vs two equal-width columns), not in which categories go where.
  const hasColumns = isSidebar || isTwo;
  const sidebarIds = hasColumns ? activeIds.filter((id) => isInSidebar(id, sidebarPlacement)) : [];
  const mainIds = hasColumns ? activeIds.filter((id) => !isInSidebar(id, sidebarPlacement)) : activeIds;
  const pageClass = `cv-page struct-${design.struct}`;
  const sidebarClass = `cv-grid-sidebar side-${design.sidebarSide}`;

  const { result, measureRef } = usePagination(
    activeIds,
    mainIds,
    sidebarIds,
    hasColumns,
    variant,
    lang,
    design.footer.enabled,
    sectionGap,
  );

  // Only fires on an actual split change (see samePagination inside
  // usePagination) — a dependency-array effect, not something wired into
  // the hook's own setResult, so it still fires on the very first settled
  // result too (mount is itself "a change" from no result at all).
  useEffect(() => {
    onPaginationChange?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result]);

  // Wraps each id's SectionBlock with the data-measure-id the pagination
  // hook reads offsetHeight from. Pulled out so the hidden measurement
  // twin below can nest these in the same .cv-main/.cv-aside/.cv-col
  // column wrappers the real Page uses (see JSX below) — a category
  // bound for the narrow sidebar/two-column width needs to be measured
  // at that width, not the full single-column width, or text that would
  // wrap to more lines in the narrower column silently overflows the
  // page once it's actually rendered there.
  const renderMeasureItems = (ids: string[]) =>
    ids.map((id) => (
      <div key={id} data-measure-id={id}>
        <SectionBlock
          category={categories[id]}
          lang={lang}
          variant={variant[id] ?? defaultVariant()}
          activityStyles={activityStyle}
        />
      </div>
    ));

  // Same as renderMeasureItems, but always at the full single-column width
  // — a continuation ("Bilag") page always renders every category in one
  // plain .cv-flow column (see OverflowPages), even one that would sit in
  // the narrower sidebar/two-column width on page 1. Measuring every
  // category at that eventual appendix width too (in addition to its
  // page-1 column width above) lets usePagination budget the appendix
  // against how tall it will actually be there, not how tall it would be
  // in a column it may never end up in.
  const renderMeasureFlowItems = (ids: string[]) =>
    ids.map((id) => (
      <div key={id} data-measure-flow-id={id}>
        <SectionBlock
          category={categories[id]}
          lang={lang}
          variant={variant[id] ?? defaultVariant()}
          activityStyles={activityStyle}
        />
      </div>
    ));

  return (
    <div className="cv-preview" style={themeStyle} id="cv-print-area">
      <div ref={measureRef} className={`${pageClass} cv-measure-hidden`} aria-hidden="true">
        <div data-measure-id="__header__">
          <HeaderBlock
            name={header.name}
            appliedTitle={appliedTitle[lang]}
            contactParts={contactParts}
            headKind={design.headKind}
            photoUrl={header.photo}
            photoSizePx={photoSizePx}
            photoPosition={design.photoPosition}
            photoShape={photoShapeId}
          />
        </div>
        {hasColumns ? (
          isSidebar ? (
            <div className={sidebarClass}>
              <div className="cv-main">{renderMeasureItems(mainIds)}</div>
              <aside className="cv-aside">{renderMeasureItems(sidebarIds)}</aside>
            </div>
          ) : (
            <div className="cv-grid-two">
              <div className="cv-col">{renderMeasureItems(mainIds)}</div>
              <div className="cv-col">{renderMeasureItems(sidebarIds)}</div>
            </div>
          )
        ) : (
          renderMeasureItems(activeIds)
        )}
        {hasColumns && renderMeasureFlowItems(activeIds)}
      </div>
      <ZoomViewport zoom={zoom}>
        <Page
          className={pageClass}
          lang={lang}
          footer={{
            enabled: design.footer.enabled,
            label: T.footerCvLabel,
            pageNumberLabel: T.pageLabel(1),
            revision: design.footer.revision,
          }}
          onOverflowChange={onMainPageStatus}
        >
          <HeaderBlock
            name={header.name}
            appliedTitle={appliedTitle[lang]}
            contactParts={contactParts}
            headKind={design.headKind}
            photoUrl={header.photo}
            photoSizePx={photoSizePx}
            photoPosition={design.photoPosition}
            photoShape={photoShapeId}
          />
          {isSidebar ? (
            <div className={sidebarClass}>
              <div className="cv-main">
                <SectionFlow
                  ids={result.page1Main}
                  categories={categories}
                  variants={variant}
                  activityStyles={activityStyle}
                  lang={lang}
                />
              </div>
              <aside className="cv-aside">
                <div className="cv-sidebar-fill" />
                <SectionFlow
                  ids={result.page1Aside}
                  categories={categories}
                  variants={variant}
                  activityStyles={activityStyle}
                  lang={lang}
                />
              </aside>
            </div>
          ) : isTwo ? (
            <div className="cv-grid-two">
              <div className="cv-col">
                <SectionFlow
                  ids={result.page1Main}
                  categories={categories}
                  variants={variant}
                  activityStyles={activityStyle}
                  lang={lang}
                />
              </div>
              <div className="cv-col">
                <SectionFlow
                  ids={result.page1Aside}
                  categories={categories}
                  variants={variant}
                  activityStyles={activityStyle}
                  lang={lang}
                />
              </div>
            </div>
          ) : (
            <div className="cv-flow">
              <SectionFlow
                ids={result.page1Main}
                categories={categories}
                variants={variant}
                activityStyles={activityStyle}
                lang={lang}
              />
            </div>
          )}
        </Page>
        {result.overflowChunks.length > 0 && (
          <OverflowPages
            chunks={result.overflowChunks}
            categories={categories}
            variants={variant}
            activityStyles={activityStyle}
            lang={lang}
            pageClass={pageClass}
            footerEnabled={design.footer.enabled}
            footerRevision={design.footer.revision}
          />
        )}
      </ZoomViewport>
    </div>
  );
}
