import { useMemo, useRef, useState, type AriaAttributes, type CSSProperties, type KeyboardEvent } from "react";
import { CaretDown, Check, MagnifyingGlass, Plus, Sparkle, X } from "@phosphor-icons/react";
import {
  filterNodeMotionKindActions,
  getAvailableNodeMotionCategories,
  getNodeMotionCategoryLabelKey,
  getNodeMotionKindAction,
  groupNodeMotionKindActions,
  NODE_MOTION_KIND_ACTIONS,
  type NodeMotionCategory,
  type NodeMotionKind,
  type NodeMotionKindAction
} from "@ek-aiot/3d-editor-core";
import { Popover, PopoverContent, PopoverTrigger, getPortalTheme } from "./ui/Popover";
import { NodeMotionPreviewSvg } from "./NodeMotionPreviewSvg";
import type { InspectorI18n } from "./inspector-i18n";

interface NodeMotionCatalogProps {
  actions: readonly NodeMotionKindAction[];
  mode: "add" | "select";
  selectedKind?: NodeMotionKind;
  disabled?: boolean;
  listboxLabel?: string;
  compactColumns?: boolean;
  autoFocusSearch?: boolean;
  i18n: InspectorI18n;
  onSelect(kind: NodeMotionKind): void;
}

function NodeMotionCatalog({
  actions,
  mode,
  selectedKind,
  disabled,
  listboxLabel,
  compactColumns,
  autoFocusSearch,
  i18n,
  onSelect
}: NodeMotionCatalogProps) {
  const [category, setCategory] = useState<NodeMotionCategory | "all">("all");
  const [query, setQuery] = useState("");
  const categories = useMemo(() => getAvailableNodeMotionCategories(actions), [actions]);
  const effectiveCategory = category !== "all" && !categories.includes(category) ? "all" : category;
  const filtered = useMemo(
    () => filterNodeMotionKindActions(actions, {
      category: effectiveCategory,
      query,
      translate: (key) => i18n.t(key as Parameters<InspectorI18n["t"]>[0])
    }),
    [actions, effectiveCategory, query, i18n]
  );
  const showGrouped = effectiveCategory === "all" && query.trim().length === 0;
  const groups = useMemo(
    () => (showGrouped ? groupNodeMotionKindActions(filtered) : []),
    [showGrouped, filtered]
  );

  function renderCard(action: NodeMotionKindAction) {
    const isSelected = mode === "select" && action.kind === selectedKind;
    const title = i18n.t(action.titleKey);
    const description = i18n.t(action.descriptionKey);
    if (mode === "select") {
      function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect(action.kind);
        }
      }
      return (
        <button
          key={action.kind}
          type="button"
          role="option"
          aria-selected={isSelected}
          data-ek-value={action.kind}
          data-motion-kind={action.kind}
          data-selected={isSelected ? "true" : undefined}
          disabled={disabled}
          className="ek-motion-card"
          onClick={() => onSelect(action.kind)}
          onKeyDown={handleKeyDown}
        >
          <span className="ek-motion-card__stage">
            <NodeMotionPreviewSvg kind={action.kind} size="card" />
            {isSelected ? (
              <span className="ek-motion-card__check" aria-hidden="true">
                <Check size={12} weight="bold" />
              </span>
            ) : null}
          </span>
          <span className="ek-motion-card__body">
            <strong className="ek-motion-card__title">{title}</strong>
            <span className="ek-motion-card__desc">{description}</span>
          </span>
        </button>
      );
    }
    return (
      <button
        key={action.kind}
        type="button"
        aria-label={i18n.t(action.addKey)}
        data-motion-kind={action.kind}
        disabled={disabled}
        className="ek-motion-card"
        onClick={() => onSelect(action.kind)}
      >
        <span className="ek-motion-card__stage">
          <NodeMotionPreviewSvg kind={action.kind} size="card" />
        </span>
        <span className="ek-motion-card__body">
          <strong className="ek-motion-card__title">{title}</strong>
          <span className="ek-motion-card__desc">{description}</span>
        </span>
      </button>
    );
  }

  return (
    <div className={compactColumns ? "ek-motion-catalog ek-motion-catalog--inline" : "ek-motion-catalog"}>
      <div className="ek-motion-catalog__controls">
        <div className="ek-motion-search">
          <MagnifyingGlass className="ek-motion-search__icon" size={14} aria-hidden="true" />
          <input
            type="search"
            autoFocus={autoFocusSearch}
            disabled={disabled}
            value={query}
            aria-label={i18n.t("inspector.motion.pickerSearchLabel")}
            placeholder={i18n.t("inspector.motion.pickerSearchPlaceholder")}
            className="ek-motion-search__input"
            onChange={(event) => setQuery(event.target.value)}
          />
          {query.length > 0 ? (
            <button
              type="button"
              className="ek-motion-search__clear"
              aria-label={i18n.t("inspector.motion.pickerClearSearch")}
              onClick={() => setQuery("")}
            >
              <X size={12} aria-hidden="true" />
            </button>
          ) : null}
        </div>
        {categories.length > 1 ? (
          <div className="ek-motion-categories" role="tablist" aria-label={i18n.t("inspector.motion.pickerTitle")}>
            <button
              type="button"
              role="tab"
              aria-selected={effectiveCategory === "all"}
              disabled={disabled}
              className="ek-motion-category-pill"
              onClick={() => setCategory("all")}
            >
              <span>{i18n.t("inspector.motion.pickerCategoryAll")}</span>
              <span className="ek-motion-category-pill__count" aria-hidden="true">{actions.length}</span>
            </button>
            {categories.map((cat) => {
              const count = actions.filter((action) => action.category === cat).length;
              return (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={effectiveCategory === cat}
                  disabled={disabled}
                  className="ek-motion-category-pill"
                  onClick={() => setCategory(cat)}
                >
                  <span>{i18n.t(getNodeMotionCategoryLabelKey(cat))}</span>
                  <span className="ek-motion-category-pill__count" aria-hidden="true">{count}</span>
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      <div
        className="ek-motion-catalog__body"
        role={mode === "select" ? "listbox" : undefined}
        aria-label={mode === "select" ? listboxLabel : undefined}
      >
        {filtered.length === 0 ? (
          <div className="ek-motion-catalog__empty">
            <p>{i18n.t("inspector.motion.pickerNoResults")}</p>
            <button
              type="button"
              className="ek-motion-catalog__reset"
              onClick={() => {
                setCategory("all");
                setQuery("");
              }}
            >
              {i18n.t("inspector.motion.pickerResetFilters")}
            </button>
          </div>
        ) : showGrouped ? (
          <div className="ek-motion-groups">
            {groups.map((group) => (
              <section key={group.category} className="ek-motion-group" data-motion-category={group.category}>
                <header className="ek-motion-group__header">
                  <span>{i18n.t(group.labelKey)}</span>
                  <span className="ek-motion-group__count">{group.actions.length}</span>
                </header>
                <div className="ek-motion-grid">
                  {group.actions.map(renderCard)}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <div className="ek-motion-grid">
            {filtered.map(renderCard)}
          </div>
        )}
      </div>
    </div>
  );
}

export interface NodeMotionAddPickerProps {
  actions: readonly NodeMotionKindAction[];
  variant: "inline" | "popover";
  disabled?: boolean;
  i18n: InspectorI18n;
  onAdd(kind: NodeMotionKind): void;
}

function resolvePopoverPlacement(
  trigger: HTMLElement | null,
  fallback: "top" | "bottom"
): { side: "left" | "top" | "bottom"; sideOffset: number } {
  if (!trigger) return { side: fallback, sideOffset: 10 };
  const rect = trigger.getBoundingClientRect();
  const inspectorRect = trigger.closest(".ek-inspector")?.getBoundingClientRect();
  const leftClearance = inspectorRect ? inspectorRect.left : rect.left;
  if (leftClearance >= 340) {
    const offset = inspectorRect ? Math.max(10, Math.round(rect.left - inspectorRect.left) + 12) : 12;
    return { side: "left", sideOffset: offset };
  }
  return { side: fallback, sideOffset: 8 };
}

export function NodeMotionAddPicker({ actions, variant, disabled, i18n, onAdd }: NodeMotionAddPickerProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const openedAtRef = useRef(0);
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState<CSSProperties>({});
  const [placement, setPlacement] = useState<{ side: "left" | "top" | "bottom"; sideOffset: number }>({
    side: "left",
    sideOffset: 12
  });

  function handleOpenChange(next: boolean) {
    if (next) {
      openedAtRef.current = Date.now();
      setTheme(getPortalTheme(triggerRef.current));
      setPlacement(resolvePopoverPlacement(triggerRef.current, "top"));
    }
    setOpen(next);
  }

  function handlePick(kind: NodeMotionKind) {
    onAdd(kind);
    setOpen(false);
  }

  if (variant === "inline") {
    return (
      <div className="ek-motion-inline-picker">
        <header className="ek-motion-inline-picker__header">
          <div className="ek-motion-inline-picker__title-row">
            <Sparkle size={14} weight="fill" className="ek-motion-inline-picker__sparkle" aria-hidden="true" />
            <h2>{i18n.t("inspector.motion.pickerEmptyTitle")}</h2>
          </div>
          <p className="ek-motion-inline-picker__subtitle">{i18n.t("inspector.motion.pickerSubtitle")}</p>
        </header>
        <NodeMotionCatalog
          actions={actions}
          mode="add"
          disabled={disabled}
          compactColumns
          i18n={i18n}
          onSelect={onAdd}
        />
      </div>
    );
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          ref={triggerRef}
          type="button"
          disabled={disabled}
          className="ek-motion-add-trigger"
          aria-expanded={open}
        >
          <Plus size={14} weight="bold" aria-hidden="true" />
          <span>{i18n.t("inspector.motion.addMotion")}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        side={placement.side}
        align={placement.side === "left" ? "end" : "center"}
        sideOffset={placement.sideOffset}
        collisionPadding={12}
        style={theme}
        className="ek-motion-picker-popover"
        onFocusOutside={(event) => {
          if (Date.now() - openedAtRef.current < 100) event.preventDefault();
        }}
      >
        <header className="ek-motion-picker-popover__header">
          <div>
            <h3>{i18n.t("inspector.motion.pickerTitle")}</h3>
            <p>{i18n.t("inspector.motion.pickerSubtitle")}</p>
          </div>
          <button
            type="button"
            className="ek-motion-picker-popover__close"
            aria-label={i18n.t("inspector.motion.pickerClose")}
            onClick={() => setOpen(false)}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </header>
        <NodeMotionCatalog
          actions={actions}
          mode="add"
          disabled={disabled}
          autoFocusSearch
          i18n={i18n}
          onSelect={handlePick}
        />
      </PopoverContent>
    </Popover>
  );
}

export interface NodeMotionKindSelectProps extends AriaAttributes {
  value: NodeMotionKind;
  allowedKinds: readonly NodeMotionKind[];
  disabled?: boolean;
  i18n: InspectorI18n;
  onCommit(kind: NodeMotionKind): boolean;
}

export function NodeMotionKindSelect({
  value,
  allowedKinds,
  disabled,
  i18n,
  onCommit,
  ...aria
}: NodeMotionKindSelectProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const openedAtRef = useRef(0);
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState<CSSProperties>({});
  const [placement, setPlacement] = useState<{ side: "left" | "top" | "bottom"; sideOffset: number }>({
    side: "left",
    sideOffset: 12
  });

  const actions = useMemo(() => {
    const allowedSet = new Set<NodeMotionKind>(allowedKinds);
    return NODE_MOTION_KIND_ACTIONS.filter((action) => allowedSet.has(action.kind));
  }, [allowedKinds]);
  const activeAction = getNodeMotionKindAction(value);

  function handleOpenChange(next: boolean) {
    if (next) {
      openedAtRef.current = Date.now();
      setTheme(getPortalTheme(triggerRef.current));
      setPlacement(resolvePopoverPlacement(triggerRef.current, "bottom"));
    }
    setOpen(next);
  }

  function handleSelect(nextKind: NodeMotionKind) {
    if (nextKind === value || onCommit(nextKind)) {
      setOpen(false);
    }
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          ref={triggerRef}
          type="button"
          data-ek-searchable=""
          disabled={disabled}
          role="combobox"
          aria-haspopup="listbox"
          aria-expanded={open}
          className="ek-motion-kind-trigger"
          {...aria}
        >
          <NodeMotionPreviewSvg kind={value} size="compact" />
          <span className="ek-motion-kind-trigger__label">{i18n.t(activeAction.titleKey)}</span>
          <CaretDown className="ek-motion-kind-trigger__caret" size={14} aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        side={placement.side}
        align={placement.side === "left" ? "start" : "center"}
        sideOffset={placement.sideOffset}
        collisionPadding={12}
        style={theme}
        className="ek-motion-picker-popover"
        onFocusOutside={(event) => {
          if (Date.now() - openedAtRef.current < 100) event.preventDefault();
        }}
      >
        <header className="ek-motion-picker-popover__header">
          <div>
            <h3>{i18n.t("inspector.motion.pickerSwitchTitle")}</h3>
            <p>{i18n.t("inspector.motion.pickerSwitchSubtitle")}</p>
          </div>
          <button
            type="button"
            className="ek-motion-picker-popover__close"
            aria-label={i18n.t("inspector.motion.pickerClose")}
            onClick={() => setOpen(false)}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </header>
        <NodeMotionCatalog
          actions={actions}
          mode="select"
          selectedKind={value}
          disabled={disabled}
          listboxLabel={aria["aria-label"]}
          autoFocusSearch
          i18n={i18n}
          onSelect={handleSelect}
        />
      </PopoverContent>
    </Popover>
  );
}
