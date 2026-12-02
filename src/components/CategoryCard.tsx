import { useRef, useState } from "react";
import { useActiveStore } from "../state/tabs";
import { useShallow } from "zustand/react/shallow";
import type { Category, Lang, LibraryItem } from "../model/types";
import { t } from "../i18n";
import { activityMatchesQuery, itemMatchesQuery } from "../search/contentSearch";
import { resizeImage } from "../utils/resizeImage";
import {
  useHoverTarget,
  isExactHover,
  isCategoryAncestorHover,
  isItemAncestorHover,
  useAutoExpandForScrollRequest,
  useScrollIntoViewOnRequest,
} from "../state/hoverTarget";

/** Category-level drag handling is owned by ContentTab (it sees every
 *  card, not just one), so CategoryCard only renders the handle and
 *  forwards its events — the same split used for items within the card. */
export interface CategoryDragProps {
  isDragging: boolean;
  isDragOver: boolean;
  onHandleDragStart: () => void;
  onDragOver: () => void;
  onDrop: () => void;
  onDragEnd: () => void;
}

interface IndexDragProps {
  isDragging: boolean;
  isDragOver: boolean;
  onHandleDragStart: () => void;
  onDragOver: () => void;
  onDrop: () => void;
  onDragEnd: () => void;
}

/** Rough one-line budget for a bullet at the CV's default font size and
 *  page width (706px content width ÷ ~6.3px average character width for
 *  a 12.5–13px sans body font) — a nudge toward scannable, single-line
 *  bullets rather than a precise per-layout measurement, since the exact
 *  wrap point also depends on the chosen font, density and struct. */
const ACTIVITY_SOFT_LIMIT = 110;

function ActivityEditor({
  itemId,
  index,
  lang,
  dragProps,
  searchQuery,
}: {
  itemId: string;
  index: number;
  lang: Lang;
  dragProps: IndexDragProps;
  /** Pre-trimmed, lowercased search text from the Content tab's search
   *  bar, or "" when not searching — a matching activity is shown
   *  expanded even if isCollapsed, so the hit is actually visible. */
  searchQuery: string;
}) {
  const activity = useActiveStore((s) => s.items[itemId]?.activities[index]);
  const removeActivity = useActiveStore((s) => s.removeActivity);
  const setActivity = useActiveStore((s) => s.setActivity);
  const toggleActivityCollapsed = useActiveStore((s) => s.toggleActivityCollapsed);
  const hoverTarget = useHoverTarget();
  const rowRef = useRef<HTMLDivElement>(null);
  const T = t(lang);

  const isThisActivity = (target: Parameters<typeof isExactHover>[0]) =>
    isExactHover(target, "activity", { itemId, activityIndex: index });
  useAutoExpandForScrollRequest(
    (target) => isThisActivity(target),
    !!activity?.isCollapsed,
    () => toggleActivityCollapsed(itemId, index),
  );
  useScrollIntoViewOnRequest(rowRef, (target) => isThisActivity(target));

  if (!activity) return null;

  const matchesSearch = !!searchQuery && activityMatchesQuery(activity, lang, searchQuery);
  const showCollapsed = activity.isCollapsed && !matchesSearch;
  // Lit even while collapsed (see .collapsed-label below) — so this exact
  // activity is findable in the editor without first having to guess
  // which row to expand.
  const isHovered = isExactHover(hoverTarget, "activity", { itemId, activityIndex: index });

  const rowClass =
    "activity-row" +
    (showCollapsed ? " activity-row--collapsed" : "") +
    (dragProps.isDragging ? " dragging" : "") +
    (dragProps.isDragOver ? " drag-over" : "") +
    (isHovered ? " hover-exact" : "");

  if (showCollapsed) {
    return (
      <div
        ref={rowRef}
        className={rowClass}
        onDragOver={(e) => {
          e.preventDefault();
          dragProps.onDragOver();
        }}
        onDrop={(e) => {
          e.preventDefault();
          dragProps.onDrop();
        }}
      >
        <span
          className="drag-handle drag-handle--small"
          draggable
          onDragStart={dragProps.onHandleDragStart}
          onDragEnd={dragProps.onDragEnd}
        >
          ⠿
        </span>
        <button type="button" className="icon-btn" onClick={() => toggleActivityCollapsed(itemId, index)} title={T.expand}>
          ▸
        </button>
        <span className="collapsed-label">{activity[lang]}</span>
      </div>
    );
  }

  const length = activity[lang].length;
  const overLimit = length > ACTIVITY_SOFT_LIMIT;

  return (
    <div
      ref={rowRef}
      className={rowClass}
      onDragOver={(e) => {
        e.preventDefault();
        dragProps.onDragOver();
      }}
      onDrop={(e) => {
        e.preventDefault();
        dragProps.onDrop();
      }}
    >
      <span
        className="drag-handle drag-handle--small"
        draggable
        onDragStart={dragProps.onHandleDragStart}
        onDragEnd={dragProps.onDragEnd}
      >
        ⠿
      </span>
      <button type="button" className="icon-btn" onClick={() => toggleActivityCollapsed(itemId, index)} title={T.collapse}>
        ▾
      </button>
      <input className="field" value={activity[lang]} onChange={(e) => setActivity(itemId, index, lang, e.target.value)} />
      <span className={"char-counter" + (overLimit ? " char-counter--over" : "")} title={T.charCounterHint}>
        {length}/{ACTIVITY_SOFT_LIMIT}
      </span>
      <button type="button" className="icon-btn" onClick={() => removeActivity(itemId, index)}>
        ×
      </button>
    </div>
  );
}

/** Same fallback chain TailorTab's item checklist uses, so an item's
 *  collapsed label matches what you'd recognize it by there too. */
function itemLabel(text: { head: string; desc: string }, fallback: string): string {
  const desc = text.desc.trim();
  return text.head || (desc.length > 40 ? `${desc.slice(0, 40)}…` : desc) || fallback;
}

function ItemEditor({
  itemId,
  lang,
  dragProps,
  searchQuery,
}: {
  itemId: string;
  lang: Lang;
  dragProps: CategoryDragProps;
  /** See ActivityEditor — CategoryCard only renders an ItemEditor at all
   *  while searching if this item matched, so a non-empty query here is
   *  reason enough to force it open. */
  searchQuery: string;
}) {
  const item = useActiveStore((s) => s.items[itemId]);
  const setItemField = useActiveStore((s) => s.setItemField);
  const setItemLogo = useActiveStore((s) => s.setItemLogo);
  const deleteItem = useActiveStore((s) => s.deleteItem);
  const addActivity = useActiveStore((s) => s.addActivity);
  const reorderActivity = useActiveStore((s) => s.reorderActivity);
  const toggleItemCollapsed = useActiveStore((s) => s.toggleItemCollapsed);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const logoFileInput = useRef<HTMLInputElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLInputElement>(null);
  const metaRef = useRef<HTMLInputElement>(null);
  const logoRowRef = useRef<HTMLDivElement>(null);
  const commentRef = useRef<HTMLInputElement>(null);
  const descRef = useRef<HTMLTextAreaElement>(null);
  const hoverTarget = useHoverTarget();
  useAutoExpandForScrollRequest((target) => isItemAncestorHover(target, itemId), !!item?.isCollapsed, () =>
    toggleItemCollapsed(itemId),
  );
  useScrollIntoViewOnRequest(headRef, (target) => isExactHover(target, ["entryHeading", "chip"], { itemId }));
  useScrollIntoViewOnRequest(metaRef, (target) => isExactHover(target, "entryMeta", { itemId }));
  useScrollIntoViewOnRequest(logoRowRef, (target) => isExactHover(target, "logo", { itemId }));
  useScrollIntoViewOnRequest(commentRef, (target) => isExactHover(target, "entryComment", { itemId }));
  useScrollIntoViewOnRequest(descRef, (target) => isExactHover(target, "entryDesc", { itemId }));
  const T = t(lang);

  if (!item) return null;
  const text = item[lang];

  const handleDelete = () => {
    if (window.confirm(T.confirmDeleteItem(text.head || "?"))) deleteItem(itemId);
  };

  const handleLogoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    resizeImage(file, 200).then((logo) => setItemLogo(itemId, logo)).catch(() => window.alert(T.jsonImportError));
  };

  const showCollapsed = item.isCollapsed && !searchQuery;
  // A lighter "it's in here" ring — lit even while collapsed, regardless
  // of which of this item's own fields (heading, meta, an activity, ...)
  // is the actual hover target, so the card is findable without already
  // knowing which one to look inside.
  const isAncestorHovered = isItemAncestorHover(hoverTarget, itemId);

  const cardClass =
    "item-card" +
    (showCollapsed ? " item-card--collapsed" : "") +
    (dragProps.isDragging ? " dragging" : "") +
    (dragProps.isDragOver ? " drag-over" : "") +
    (isAncestorHovered ? " hover-ancestor" : "");

  if (showCollapsed) {
    return (
      <div
        ref={cardRef}
        className={cardClass}
        onDragOver={(e) => {
          e.preventDefault();
          dragProps.onDragOver();
        }}
        onDrop={(e) => {
          e.preventDefault();
          dragProps.onDrop();
        }}
      >
        <span
          className="drag-handle"
          draggable
          onDragStart={dragProps.onHandleDragStart}
          onDragEnd={dragProps.onDragEnd}
          title={T.dragToReorder}
        >
          ⠿
        </span>
        <button type="button" className="icon-btn" onClick={() => toggleItemCollapsed(itemId)} title={T.expand}>
          ▸
        </button>
        <span className="collapsed-label">{itemLabel(text, T.custom)}</span>
      </div>
    );
  }

  return (
    <div
      ref={cardRef}
      className={cardClass}
      onDragOver={(e) => {
        e.preventDefault();
        dragProps.onDragOver();
      }}
      onDrop={(e) => {
        e.preventDefault();
        dragProps.onDrop();
      }}
    >
      <div className="item-card-row">
        <div className="item-card-row-left">
          <span
            className="drag-handle"
            draggable
            onDragStart={dragProps.onHandleDragStart}
            onDragEnd={dragProps.onDragEnd}
            title={T.dragToReorder}
          >
            ⠿
          </span>
          <button type="button" className="icon-btn" onClick={() => toggleItemCollapsed(itemId)} title={T.collapse}>
            ▾
          </button>
        </div>
        <button type="button" className="link-btn danger" onClick={handleDelete}>
          {T.deleteItem}
        </button>
      </div>

      <div className="item-card-grid">
        <input
          ref={headRef}
          className={"field" + (isExactHover(hoverTarget, ["entryHeading", "chip"], { itemId }) ? " hover-exact" : "")}
          placeholder={T.heading}
          value={text.head}
          onChange={(e) => setItemField(itemId, lang, "head", e.target.value)}
        />
        <input
          ref={metaRef}
          className={"field" + (isExactHover(hoverTarget, "entryMeta", { itemId }) ? " hover-exact" : "")}
          placeholder={T.yearSource}
          value={text.meta}
          onChange={(e) => setItemField(itemId, lang, "meta", e.target.value)}
        />
      </div>
      <div
        ref={logoRowRef}
        className={"photo-upload-row" + (isExactHover(hoverTarget, "logo", { itemId }) ? " hover-exact" : "")}
      >
        {item.logo && <img src={item.logo} alt="" className="logo-thumb" />}
        <button type="button" className="btn" onClick={() => logoFileInput.current?.click()}>
          {item.logo ? T.changeLogo : T.chooseLogo}
        </button>
        {item.logo && (
          <button type="button" className="link-btn danger" onClick={() => setItemLogo(itemId, "")}>
            {T.removeLogo}
          </button>
        )}
      </div>
      <input ref={logoFileInput} type="file" accept="image/*" hidden onChange={handleLogoFile} />
      <input
        ref={commentRef}
        className={"field item-comment" + (isExactHover(hoverTarget, "entryComment", { itemId }) ? " hover-exact" : "")}
        placeholder={T.commentPlaceholder}
        title={T.comment}
        value={text.comment}
        onChange={(e) => setItemField(itemId, lang, "comment", e.target.value)}
      />
      <textarea
        ref={descRef}
        className={"field" + (isExactHover(hoverTarget, "entryDesc", { itemId }) ? " hover-exact" : "")}
        placeholder={T.description}
        rows={2}
        value={text.desc}
        onChange={(e) => setItemField(itemId, lang, "desc", e.target.value)}
      />
      <div className="activities">
        <div className="activities-label">{T.activities}</div>
        {item.activities.map((_, i) => (
          <ActivityEditor
            key={i}
            itemId={itemId}
            index={i}
            lang={lang}
            searchQuery={searchQuery}
            dragProps={{
              isDragging: draggedIndex === i,
              isDragOver: dragOverIndex === i && draggedIndex !== i,
              onHandleDragStart: () => setDraggedIndex(i),
              onDragOver: () => setDragOverIndex(i),
              onDrop: () => {
                if (draggedIndex !== null && draggedIndex !== i) reorderActivity(itemId, draggedIndex, i);
                setDraggedIndex(null);
                setDragOverIndex(null);
              },
              onDragEnd: () => {
                setDraggedIndex(null);
                setDragOverIndex(null);
              },
            }}
          />
        ))}
        <button type="button" className="link-btn" onClick={() => addActivity(itemId, "", "")}>
          + {T.addActivity}
        </button>
      </div>
    </div>
  );
}

export function CategoryCard({
  category,
  lang,
  dragProps,
  searchQuery = "",
}: {
  category: Category;
  lang: Lang;
  /** Optional so CategoryCard still renders sensibly if ever used without
   *  a drag-capable parent; ContentTab always supplies it. */
  dragProps?: CategoryDragProps;
  /** Pre-trimmed, lowercased text from the Content tab's search bar. Only
   *  categories that already matched (see ContentTab) get rendered while
   *  this is set, so its mere presence here means "expand and show only
   *  the elements that matched too" rather than needing a fresh check. */
  searchQuery?: string;
}) {
  const T = t(lang);
  const itemOrder = useActiveStore(useShallow((s) => s.itemOrder[category.id] ?? []));
  const items = useActiveStore((s) => s.items);
  const setCategoryTitle = useActiveStore((s) => s.setCategoryTitle);
  const setCategoryBlurb = useActiveStore((s) => s.setCategoryBlurb);
  const toggleCategoryCollapsed = useActiveStore((s) => s.toggleCategoryCollapsed);
  const deleteCategory = useActiveStore((s) => s.deleteCategory);
  const duplicateCategory = useActiveStore((s) => s.duplicateCategory);
  const addItem = useActiveStore((s) => s.addItem);
  const reorderItem = useActiveStore((s) => s.reorderItem);
  const [draggedItemId, setDraggedItemId] = useState<string | null>(null);
  const [dragOverItemId, setDragOverItemId] = useState<string | null>(null);
  const hoverTarget = useHoverTarget();
  const cardRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const blurbRef = useRef<HTMLTextAreaElement>(null);
  useAutoExpandForScrollRequest(
    (target) => isCategoryAncestorHover(target, category.id),
    !!category.isCollapsed,
    () => toggleCategoryCollapsed(category.id),
  );
  useScrollIntoViewOnRequest(titleRef, (target) => isExactHover(target, "sectionHeading", { categoryId: category.id }));
  useScrollIntoViewOnRequest(blurbRef, (target) => isExactHover(target, "blurb", { categoryId: category.id }));

  const handleDelete = () => {
    if (window.confirm(T.confirmDeleteCategory(category.title[lang]))) deleteCategory(category.id);
  };

  const visibleItemIds = searchQuery
    ? itemOrder.filter((id) => {
        const it: LibraryItem | undefined = items[id];
        return it && itemMatchesQuery(it, lang, searchQuery);
      })
    : itemOrder;

  const showCollapsed = category.isCollapsed && !searchQuery;
  // Lit even while collapsed, same reasoning as item-card's own ancestor
  // ring above — see isItemAncestorHover.
  const isAncestorHovered = isCategoryAncestorHover(hoverTarget, category.id);

  const cardClass =
    "category-card" +
    (showCollapsed ? " category-card--collapsed" : "") +
    (dragProps?.isDragging ? " dragging" : "") +
    (dragProps?.isDragOver ? " drag-over" : "") +
    (isAncestorHovered ? " hover-ancestor" : "");

  if (showCollapsed) {
    return (
      <div
        ref={cardRef}
        className={cardClass}
        onDragOver={(e) => {
          if (!dragProps) return;
          e.preventDefault();
          dragProps.onDragOver();
        }}
        onDrop={(e) => {
          if (!dragProps) return;
          e.preventDefault();
          dragProps.onDrop();
        }}
      >
        {dragProps && (
          <span
            className="drag-handle"
            draggable
            onDragStart={dragProps.onHandleDragStart}
            onDragEnd={dragProps.onDragEnd}
            title={T.dragToReorder}
          >
            ⠿
          </span>
        )}
        <button type="button" className="icon-btn" onClick={() => toggleCategoryCollapsed(category.id)} title={T.expand}>
          ▸
        </button>
        <span className="collapsed-label">{category.title[lang]}</span>
      </div>
    );
  }

  return (
    <div
      ref={cardRef}
      className={cardClass}
      onDragOver={(e) => {
        if (!dragProps) return;
        e.preventDefault();
        dragProps.onDragOver();
      }}
      onDrop={(e) => {
        if (!dragProps) return;
        e.preventDefault();
        dragProps.onDrop();
      }}
    >
      <div className="category-card-header">
        {dragProps && (
          <span
            className="drag-handle"
            draggable
            onDragStart={dragProps.onHandleDragStart}
            onDragEnd={dragProps.onDragEnd}
            title={T.dragToReorder}
          >
            ⠿
          </span>
        )}
        <button type="button" className="icon-btn" onClick={() => toggleCategoryCollapsed(category.id)} title={T.collapse}>
          ▾
        </button>
        <input
          ref={titleRef}
          className={
            "field category-title" +
            (isExactHover(hoverTarget, "sectionHeading", { categoryId: category.id }) ? " hover-exact" : "")
          }
          value={category.title[lang]}
          onChange={(e) => setCategoryTitle(category.id, lang, e.target.value)}
        />
        {category.isCustom && <span className="badge">{T.custom}</span>}
        <button type="button" className="link-btn" onClick={() => duplicateCategory(category.id)}>
          {T.duplicateCategory}
        </button>
        <button type="button" className="link-btn danger" onClick={handleDelete}>
          {T.deleteCategory}
        </button>
      </div>
      <textarea
        ref={blurbRef}
        className={"field" + (isExactHover(hoverTarget, "blurb", { categoryId: category.id }) ? " hover-exact" : "")}
        placeholder={T.blurb}
        rows={2}
        value={category.blurb[lang]}
        onChange={(e) => setCategoryBlurb(category.id, lang, e.target.value)}
      />
      <div className="item-list">
        {visibleItemIds.map((id) => (
          <ItemEditor
            key={id}
            itemId={id}
            lang={lang}
            searchQuery={searchQuery}
            dragProps={{
              isDragging: draggedItemId === id,
              isDragOver: dragOverItemId === id && draggedItemId !== id,
              onHandleDragStart: () => setDraggedItemId(id),
              onDragOver: () => setDragOverItemId(id),
              onDrop: () => {
                if (draggedItemId && draggedItemId !== id) reorderItem(category.id, draggedItemId, id);
                setDraggedItemId(null);
                setDragOverItemId(null);
              },
              onDragEnd: () => {
                setDraggedItemId(null);
                setDragOverItemId(null);
              },
            }}
          />
        ))}
        <button type="button" className="link-btn" onClick={() => addItem(category.id)}>
          + {T.addElement}
        </button>
      </div>
    </div>
  );
}
