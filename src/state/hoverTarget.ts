import { useEffect, useRef } from "react";
import { create } from "zustand";

/** Every distinct kind of text/content the CV preview renders, each tied
 *  to exactly one pair of Design-tab controls (a size field and/or a color
 *  field — see DENSITY_FIELDS/THEME_FIELDS below) and, for anything below
 *  category level, back to the item/activity that produced it. Used by
 *  CvPreview to say what's under the mouse, and by ContentTab/TailorTab/
 *  DesignTab to light up whatever corresponds to it — see
 *  useIsHovered/useIsAncestorHovered below. */
export type HoverKind =
  | "name"
  | "appliedTitle"
  | "contact"
  | "sectionHeading"
  | "blurb"
  | "entryHeading"
  | "entryMeta"
  | "entryComment"
  | "entryDesc"
  | "activity"
  | "chip"
  | "logo"
  | "tagsInline";

export interface HoverTarget {
  kind: HoverKind;
  categoryId?: string;
  itemId?: string;
  activityIndex?: number;
}

/** The Design tab's "auto, unless pinned" size field(s) that a given kind
 *  of preview content is sized by — see HEADING3_SIZES etc. in
 *  designTokens.ts, each field named exactly as design.<field>. */
export const DENSITY_FIELDS: Partial<Record<HoverKind, string[]>> = {
  name: ["headSize"],
  appliedTitle: ["contactSize"],
  contact: ["contactSize"],
  sectionHeading: ["headingSize"],
  blurb: ["bodyTextSize"],
  entryHeading: ["heading3Size"],
  entryMeta: ["underheadingSize"],
  entryComment: ["elementTextSize"],
  entryDesc: ["elementTextSize"],
  activity: ["activitySize"],
  chip: ["chipSize"],
  logo: ["logoSize"],
  // The "Én linje" (inline) variant (see .cv-tags-inline in App.css) has
  // no font-size rule of its own — it just inherits .cv-page's base size,
  // which is exactly what the general "Tekststørrelse" control sets.
  tagsInline: ["textSize"],
};

/** The Theme tab's color field for a given kind — logo has none (it isn't
 *  colored by Theme at all). */
export const THEME_FIELDS: Partial<Record<HoverKind, string[]>> = {
  name: ["heading1Color"],
  appliedTitle: ["contactColor"],
  contact: ["contactColor"],
  sectionHeading: ["heading2Color"],
  blurb: ["bodyTextColor"],
  entryHeading: ["heading3Color"],
  entryMeta: ["underheadingColor"],
  entryComment: ["elementTextColor"],
  entryDesc: ["elementTextColor"],
  activity: ["activityColor"],
  chip: ["chipColor"],
  // Same reasoning as DENSITY_FIELDS.tagsInline above — no color rule of
  // its own, so it inherits .cv-page's body-text fallback.
  tagsInline: ["bodyTextColor"],
};

/** A double-click's "take me there" request — a fresh token each time
 *  (rather than just the target) so double-clicking the *same* element
 *  twice in a row still re-triggers the scroll, even though the target
 *  itself hasn't changed. */
export interface ScrollRequest {
  token: number;
  target: HoverTarget;
}

interface HoverTargetStore {
  target: HoverTarget | null;
  setTarget: (target: HoverTarget | null) => void;
  scrollRequest: ScrollRequest | null;
  requestScrollTo: (target: HoverTarget) => void;
}

let scrollTokenSeq = 0;

/** Deliberately a plain, unpersisted store rather than part of
 *  state/store.ts (AppState) — this is purely transient cross-pane UI
 *  state (what the mouse is over right now, and the last "scroll to this"
 *  request), never saved, and shared by every open document tab rather
 *  than scoped to one, since only one document's editor + preview pane is
 *  ever visible at a time anyway. */
export const useHoverTargetStore = create<HoverTargetStore>((set) => ({
  target: null,
  setTarget: (target) => set({ target }),
  scrollRequest: null,
  requestScrollTo: (target) => set({ scrollRequest: { token: ++scrollTokenSeq, target } }),
}));

export function useHoverTarget(): HoverTarget | null {
  return useHoverTargetStore((s) => s.target);
}

/** The most recent double-click "scroll to this" request — see
 *  hoverTargetProps below (which fires it) and useScrollToTarget (which
 *  consumes it). */
export function useScrollRequest(): ScrollRequest | null {
  return useHoverTargetStore((s) => s.scrollRequest);
}

/** Whether the given hover target is *the* literal source of some editor
 *  control — one or more kinds (an item's own heading doubles as both
 *  "entryHeading", in a standard entry, and "chip", in the chips variant,
 *  so a control that applies to either accepts both), plus whichever of
 *  categoryId/itemId/activityIndex are relevant narrow it further. Omit an
 *  id field entirely for a control that isn't scoped to one (e.g. a
 *  Design-tab slider, which only cares about kind). */
export function isExactHover(
  target: HoverTarget | null,
  kind: HoverKind | HoverKind[],
  ids: { categoryId?: string; itemId?: string; activityIndex?: number } = {},
): boolean {
  if (!target) return false;
  const kinds = Array.isArray(kind) ? kind : [kind];
  if (!kinds.includes(target.kind)) return false;
  if (ids.categoryId !== undefined && target.categoryId !== ids.categoryId) return false;
  if (ids.itemId !== undefined && target.itemId !== ids.itemId) return false;
  if (ids.activityIndex !== undefined && target.activityIndex !== ids.activityIndex) return false;
  return true;
}

/** Whether the hovered element lives *inside* this category — true for
 *  any kind, so a category card/row lights up (at the lighter "ancestor"
 *  weight) no matter which of its own items/fields is actually hovered,
 *  making it findable even while collapsed. */
export function isCategoryAncestorHover(target: HoverTarget | null, categoryId: string): boolean {
  return !!target && target.categoryId === categoryId;
}

/** Same as isCategoryAncestorHover, one level down — true while anything
 *  belonging to this specific item (its heading, meta, an activity, its
 *  logo, ...) is hovered. */
export function isItemAncestorHover(target: HoverTarget | null, itemId: string): boolean {
  return !!target && target.itemId === itemId;
}

/** Whether the hovered element's kind is sized by this Density field —
 *  for the DesignTab sliders, which (unlike the editor's own rows) are
 *  global and never scoped to a particular category/item. */
export function isDensityFieldHovered(target: HoverTarget | null, field: string): boolean {
  if (!target) return false;
  return (DENSITY_FIELDS[target.kind] ?? []).includes(field);
}

/** Same as isDensityFieldHovered, for the Theme tab's color fields. */
export function isThemeFieldHovered(target: HoverTarget | null, field: string): boolean {
  if (!target) return false;
  return (THEME_FIELDS[target.kind] ?? []).includes(field);
}

/** Spreadable onMouseEnter/onMouseLeave props for a hoverable preview
 *  element — sets the shared target on enter, clears it on leave. Every
 *  hoverable element in CvPreview is a leaf or near-leaf in the DOM (no
 *  hoverable element is nested inside another one), so an unconditional
 *  clear on leave never fights a sibling's own enter/leave pair. */
export function hoverTargetProps(target: HoverTarget) {
  const { setTarget, requestScrollTo } = useHoverTargetStore.getState();
  return {
    onMouseEnter: () => setTarget(target),
    onMouseLeave: () => setTarget(null),
    /** Double-clicking a preview element scrolls the currently-active
     *  editor tab to whatever controls it (see useScrollToTarget below),
     *  expanding a collapsed category/item/"Avanceret" section along the
     *  way if that's where it's hiding — a deliberate double-click is
     *  explicit "take me there" intent, unlike the passive hover
     *  highlight, which never expands or switches anything on its own. */
    onDoubleClick: () => requestScrollTo(target),
  };
}

/** Watches for a double-click "scroll to this" request (see
 *  hoverTargetProps above) and, whenever one is still hiding inside this
 *  collapsed category/item/activity row, expands it — calling `expand()`
 *  (e.g. toggleCategoryCollapsed) exactly once per request token, guarded
 *  by `isCollapsed` read directly off this render's own props/state.
 *  Deliberately a single writer per collapsible level: a *second* place in
 *  the same tree also calling toggleX from a stale same-render snapshot of
 *  isCollapsed would race it and flip it straight back — see
 *  useScrollIntoViewOnRequest below, which only ever reads state, never
 *  writes it, for exactly this reason. `matches` is the *ancestor*
 *  condition (e.g. isItemAncestorHover) — any kind belonging to this
 *  level, not one specific field within it.
 *
 *  The per-token ref guard also covers a freshly-mounted row that React
 *  mounts twice back to back (StrictMode in development; a discarded and
 *  retried render in concurrent mode) — without it, two mount-time effect
 *  runs would call a *toggle* action twice and cancel each other out,
 *  leaving the row collapsed again right after "expanding" it. */
export function useAutoExpandForScrollRequest(
  matches: (target: HoverTarget) => boolean,
  isCollapsed: boolean,
  expand: () => void,
) {
  const scrollRequest = useScrollRequest();
  const handledTokenRef = useRef<number | null>(null);
  useEffect(() => {
    if (!scrollRequest || !isCollapsed || !matches(scrollRequest.target)) return;
    if (handledTokenRef.current === scrollRequest.token) return;
    handledTokenRef.current = scrollRequest.token;
    expand();
    // matches/expand are freshly-created closures every render (reading
    // current categoryId/itemId props) — see useAutoExpandForScrollRequest's
    // own doc comment for why only scrollRequest/isCollapsed should gate it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrollRequest, isCollapsed]);
}

/** Scrolls elRef.current into view the moment a scroll request's target
 *  is *exactly* this one field (e.g. isExactHover(target, "entryMeta",
 *  {itemId})) — read-only with respect to collapse state, so any number
 *  of these can coexist safely alongside the one
 *  useAutoExpandForScrollRequest call that actually owns expanding this
 *  level. Relies on that other hook having already run (in an earlier
 *  commit, once the ancestor's own isCollapsed flips) by the time this
 *  element actually exists to scroll to — collapsed content that hasn't
 *  mounted yet just means elRef.current is still null, a harmless no-op
 *  until the next render after it expands. */
export function useScrollIntoViewOnRequest(elRef: { current: HTMLElement | null }, matches: (target: HoverTarget) => boolean) {
  const scrollRequest = useScrollRequest();
  useEffect(() => {
    if (!scrollRequest || !matches(scrollRequest.target)) return;
    elRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrollRequest]);
}
