import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import { getSceneTimelines, type MessageDescriptor, type Problem } from "@ek-aiot/3d-editor-core";
import type { WorkbenchMessageKey } from "../i18n/workbench-i18n";
import type { ResolvedWorkbenchContext } from "../hooks/use-workbench";
import { WorkbenchIcon } from "./WorkbenchIcon";
import { CommandMenu, type CommandMenuCommand } from "./ui/command-menu-list";
import { MENU_ITEM } from "./ui/command-menu-item";
import { registerCommandLayer } from "./ui/command-layer";

export interface WorkbenchToolbarProps {
  context: ResolvedWorkbenchContext;
  onProjectProblems(problems: Problem[]): void;
  showLocaleSwitcher?: boolean;
  localeSwitcherDisabled?: boolean;
  presentationMode?: boolean;
  onTogglePresentationMode?(): void;
  timelineOpen?: boolean;
  onToggleTimeline?(): void;
}

type ProjectActionStatus = {
  tone: "neutral" | "success" | "warning" | "error";
  message?: MessageDescriptor;
};

const ACCEPT_PROJECT_PACKAGE = ".ek3d,application/octet-stream";

export function WorkbenchToolbar({
  context,
  onProjectProblems,
  showLocaleSwitcher = true,
  localeSwitcherDisabled = false,
  presentationMode = false,
  onTogglePresentationMode,
  timelineOpen = false,
  onToggleTimeline
}: WorkbenchToolbarProps) {
  const id = useId();
  const menuId = `${id}-project-menu`;
  const layerId = `${id}-project-menu-layer`;
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  /** The locale `<select>` is one Tab stop in a menu, so the always-visible switch carries it too. */
  const localeSelectId = `${id}-locale`;
  const menuOpenRef = useRef(false);
  menuOpenRef.current = menuOpen;
  /** Set when the trigger opens the menu, so the panel can take focus as soon as it exists. */
  const enteringMenuRef = useRef(false);
  /** Whether the open menu was entered from the keyboard, which decides where focus lands. */
  const keyboardEntryRef = useRef(false);
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  /** Closes the menu and, unless focus is being handed elsewhere, returns it to the trigger. */
  function closeMenu(options: { restore?: boolean } = {}) {
    const restore = options.restore ?? true;
    const panel = menuOpenRef.current ? document.getElementById(menuId) : null;
    const leaving = panel?.contains(document.activeElement) ? document.activeElement as HTMLElement : null;
    setMenuOpen(false);
    if (restore) triggerRef.current?.focus();
    else if (leaving) leaving.blur();
  }
  useEffect(() => {
    if (!menuOpen || !enteringMenuRef.current) return;
    enteringMenuRef.current = false;
    if (!keyboardEntryRef.current) return;
    const first = [...(document.getElementById(menuId)?.querySelectorAll<HTMLButtonElement>(MENU_ITEM) ?? [])]
      .find((item) => item.getAttribute("aria-disabled") !== "true");
    first?.focus();
  }, [menuOpen]);
  useEffect(() => {
    if (!menuOpen) return;
    // The application menu is the top-most layer while it is open: Escape closes it and hands
    // focus back to its trigger before the workbench sees the key.
    return registerCommandLayer((event) => {
      if (event.key !== "Escape") return false;
      event.preventDefault();
      closeMenu();
      return true;
    }, { join: layerId });
  }, [menuOpen]);
  useEffect(() => {
    if (!menuOpen) return;
    // A press anywhere outside the panel dismisses the menu without stealing focus on its way out.
    const dismiss = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (document.getElementById(menuId)?.contains(target) || triggerRef.current?.contains(target)) return;
      closeMenu({ restore: false });
    };
    document.addEventListener("pointerdown", dismiss, true);
    return () => document.removeEventListener("pointerdown", dismiss, true);
  }, [menuOpen]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [projectStatus, setProjectStatus] = useState<ProjectActionStatus>({
    tone: "neutral"
  });
  const t = context.i18n.t;
  const nextLocale = context.i18n.locale === "en" ? "zh-CN" : "en";
  const projectStatusLabel = projectStatus.message
    ? t(projectStatus.message)
    : t(context.model.project.statusLabelDescriptor ?? {
        key: "workbench.project.status.partial.label",
        fallback: context.model.project.statusLabel
      });

  function reportFailure(error: unknown, operation: "open" | "export") {
    const message: MessageDescriptor = {
      key: operation === "open" ? "reactWorkbench.toolbar.status.openFailed.message" : "reactWorkbench.toolbar.status.exportFailed.message",
      fallback: operation === "open" ? "Project open failed" : "Project export failed"
    };
    setProjectStatus({ tone: "error", message });
    onProjectProblems([{
      id: `react:project-${operation}-failed`, code: `project-${operation}-failed`, severity: "error",
      source: "command", target: { kind: "scene", sceneId: context.snapshot.scene.id },
      message: error instanceof Error ? error.message : String(error), recoverability: "user-action",
      display: { title: message.fallback, titleDescriptor: message }
    }]);
  }

  async function onOpenProject(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file || busyRef.current) {
      return;
    }

    busyRef.current = true;
    setBusy(true);
    setProjectStatus({ tone: "neutral", message: { key: "reactWorkbench.toolbar.status.opening", fallback: "Opening project..." } });
    closeMenu();
    try {
      const packageBytes = new Uint8Array(await file.arrayBuffer());
      const result = context.importProject(packageBytes);
      onProjectProblems(result.problems);
      if (result.ok) {
        if (result.outcome.kind === "config-error") {
          setProjectStatus({
            tone: "error",
            message: {
              key: "reactWorkbench.toolbar.status.openConfigInvalid.message",
              fallback: "Project data configuration is damaged ({problemCount} broken references)",
              values: { problemCount: result.outcome.problems.length }
            }
          });
          return;
        }
        setProjectStatus({
          tone: result.manifest?.completeness === "partial" || result.problems.length ? "warning" : "success",
          message: {
            key: result.manifest?.completeness === "partial" ? "reactWorkbench.toolbar.status.openedPartial" : result.problems.length ? "reactWorkbench.toolbar.status.openedWarnings" : "reactWorkbench.toolbar.status.opened.message",
            fallback: "Opened {fileName}",
            values: { fileName: file.name }
          }
        });
        // A restored configuration can need host credentials before preview works.
        if (result.outcome.kind === "reconnect") {
          setProjectStatus({
            tone: "warning",
            message: {
              key: "reactWorkbench.toolbar.status.openedReconnect.message",
              fallback: "Reconnect required to preview data ({credentialCount} credentials missing)",
              values: { credentialCount: result.outcome.missingCredentialCount, fileName: file.name }
            }
          });
        }
      } else if (result.outcome.kind === "config-error") {
        // Durable references are broken: report repairable damage rather than a bad file.
        setProjectStatus({
          tone: "error",
          message: {
            key: "reactWorkbench.toolbar.status.openConfigInvalid.message",
            fallback: "Project data configuration is damaged ({problemCount} broken references)",
            values: { problemCount: result.outcome.problems.length }
          }
        });
      } else {
        setProjectStatus(errorProjectStatus(
          result.problems[0]?.display?.titleDescriptor,
          "reactWorkbench.toolbar.status.openFailed.message",
          "Project open failed"
        ));
      }
    } catch (error) {
      reportFailure(error, "open");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function exportProject(partial: boolean) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setProjectStatus({ tone: "neutral", message: { key: "reactWorkbench.toolbar.status.exporting", fallback: "Exporting project..." } });
    closeMenu();
    try {
      const result = context.exportProject({ partial });
      onProjectProblems(result.problems);
      if (!result.packageBytes) {
        setProjectStatus(errorProjectStatus(result.problems[0]?.display?.titleDescriptor,
          "reactWorkbench.toolbar.status.exportFailed.message", "Project export failed"));
        return;
      }
      const packageBytes = await result.packageBytes;
      downloadPackage(packageBytes, `${context.model.project.sceneName || "scene"}.ek3d`);
      const incomplete = result.manifest?.completeness === "partial";
      setProjectStatus({
        tone: incomplete || result.problems.length ? "warning" : "success",
        message: {
          key: incomplete ? "reactWorkbench.toolbar.status.exportedPartial.message"
            : result.problems.length ? "reactWorkbench.toolbar.status.exportedWarnings" : "reactWorkbench.toolbar.status.exported.message",
          fallback: "Exported project",
          values: { problemCount: result.problems.length }
        }
      });
    } catch (error) {
      reportFailure(error, "export");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function command(
    key: string,
    label: WorkbenchMessageKey,
    title: WorkbenchMessageKey,
    icon: Parameters<typeof WorkbenchIcon>[0]["name"],
    run: () => void,
    running: boolean
  ): CommandMenuCommand {
    return {
      key,
      label: t(label),
      title: t(title),
      icon: <WorkbenchIcon name={icon} />,
      kind: "action",
      disabled: running,
      disabledReason: running ? t("reactWorkbench.toolbar.project.saving") : undefined,
      onClick: run
    };
  }

  const projectCommands: CommandMenuCommand[] = [
    command("open", "reactWorkbench.toolbar.project.open.label", "reactWorkbench.toolbar.project.open.title", "open", () => fileInputRef.current?.click(), busy),
    command("export", "reactWorkbench.toolbar.project.export.label", "reactWorkbench.toolbar.project.export.title", "export", () => void exportProject(false), busy),
    command("export-partial", "reactWorkbench.toolbar.project.exportPartial.label", "reactWorkbench.toolbar.project.exportPartial.title", "export-partial", () => void exportProject(true), busy)
  ];

  return (
    <div ref={rootRef} className="ek-workbench__default-toolbar" aria-label={t("reactWorkbench.toolbar.controls.label")}>
      <button
        ref={triggerRef}
        type="button"
        className="ek-workbench__command-button"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        title={t("reactWorkbench.toolbar.project.label")}
        aria-controls={menuOpen ? `${menuId}-list` : undefined}
        onClick={(event) => {
          if (menuOpen) {
            closeMenu();
            return;
          }
          setMenuOpen(true);
          // Creating the panel happens later, so this request is answered when it next reports entry.
          enteringMenuRef.current = true;
          // `detail` is zero for a click the browser synthesises from the keyboard.
          keyboardEntryRef.current = event.detail === 0;
        }}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown" || menuOpen) return;
          event.preventDefault();
          setMenuOpen(true);
          enteringMenuRef.current = true;
          keyboardEntryRef.current = true;
        }}
      >
        <WorkbenchIcon name="open" />
        {t("reactWorkbench.toolbar.project.menu")}
      </button>
      {menuOpen ? (
        <div
          id={menuId}
          className="ek-workbench__project-menu"
          data-state="open"
          onKeyDown={(event) => {
            // The list inside the panel already claims Escape and Tab; this covers the panel
            // itself so the keys behave the same wherever focus sits in the menu.
            if (event.defaultPrevented) return;
            if (event.key === "Escape") {
              event.preventDefault();
              closeMenu();
            } else if (event.key === "Tab") {
              closeMenu({ restore: false });
            }
          }}
          onBlur={(event) => {
            const next = event.relatedTarget;
            if (!(next instanceof Node) || event.currentTarget.contains(next)) return;
            setMenuOpen(false);
          }}
        >
          <CommandMenu
            group={{ key: "project", label: t("reactWorkbench.toolbar.project.label"), kind: "action", commands: projectCommands }}
            listId={`${menuId}-list`}
            idPrefix={menuId}
            onActivate={() => closeMenu()}
            onEscape={() => closeMenu()}
            onTab={() => closeMenu({ restore: false })}
          />
        </div>
      ) : null}
      <input
        ref={fileInputRef}
        className="ek-workbench__file-input"
        type="file"
        aria-label={t("reactWorkbench.toolbar.project.open.title")}
        disabled={busy}
        accept={ACCEPT_PROJECT_PACKAGE}
        onChange={onOpenProject}
      />
      <span role="status" aria-live="polite" className="ek-workbench__toolbar-status" data-tone={projectStatus.tone}>
        <span className="ek-workbench__toolbar-status-label">{t("reactWorkbench.toolbar.status.label")}</span>
        {projectStatusLabel}
      </span>
      {!presentationMode ? (
        <button
          type="button"
          className={`ek-workbench__command-button${timelineOpen ? " ek-workbench__command-button--primary" : ""}`}
          aria-pressed={timelineOpen}
          onClick={() => onToggleTimeline?.()}
        >
          {t("reactWorkbench.toolbar.timeline.toggle")}
        </button>
      ) : (
        getSceneTimelines(context.snapshot).map((timeline) => (
          <button
            key={timeline.id}
            type="button"
            className="ek-workbench__command-button"
            disabled={!context.runtime}
            onClick={() => context.runtime?.triggerPresentationTimeline?.(timeline.id)}
          >
            {t("reactWorkbench.toolbar.presentation.playTimeline", { name: timeline.name })}
          </button>
        ))
      )}
      <button
        type="button"
        className={`ek-workbench__command-button${presentationMode ? " ek-workbench__command-button--primary" : ""}`}
        aria-pressed={presentationMode}
        onClick={() => onTogglePresentationMode?.()}
      >
        {t(presentationMode ? "reactWorkbench.toolbar.presentation.exit" : "reactWorkbench.toolbar.presentation.enter")}
      </button>
      {showLocaleSwitcher ? (
        <label className="ek-workbench__locale-switcher" htmlFor={localeSelectId}>
          <span>{t("reactWorkbench.toolbar.locale.switch.label")}</span>
          <select
            id={localeSelectId}
            aria-label={t("reactWorkbench.toolbar.locale.switch.label")}
            title={t("reactWorkbench.toolbar.locale.switch.title")}
            value={context.i18n.locale}
            disabled={localeSwitcherDisabled}
            onChange={(event) => context.i18n.setLocale(event.target.value as typeof context.i18n.locale)}
          >
            {context.i18n.supportedLocales.map((locale) => (
              <option key={locale} value={locale}>
                {context.i18n.localeLabel(locale)}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {showLocaleSwitcher ? (
        <button
          type="button"
          className="ek-workbench__command-button"
          lang={nextLocale}
          title={t("reactWorkbench.toolbar.locale.switch.title")}
          disabled={localeSwitcherDisabled}
          onClick={() => context.i18n.setLocale(nextLocale)}
        >
          {context.i18n.localeLabel(nextLocale)}
        </button>
      ) : null}
    </div>
  );
}

function downloadPackage(packageBytes: Uint8Array, filename: string): void {
  if (
    typeof document === "undefined" ||
    typeof URL === "undefined" ||
    typeof URL.createObjectURL !== "function" ||
    typeof Blob === "undefined"
  ) {
    return;
  }

  const payload = new ArrayBuffer(packageBytes.byteLength);
  new Uint8Array(payload).set(packageBytes);
  const blob = new Blob([payload], { type: "application/octet-stream" });
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = sanitizeFilename(filename);
  anchor.rel = "noopener";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  if (typeof URL.revokeObjectURL === "function") {
    URL.revokeObjectURL(objectUrl);
  }
}

function sanitizeFilename(value: string): string {
  const trimmed = value.trim().replace(/[/\\?%*:|"<>]/g, "-");
  return trimmed.endsWith(".ek3d") ? trimmed : `${trimmed || "scene"}.ek3d`;
}

function errorProjectStatus(
  detail: MessageDescriptor | undefined,
  key: WorkbenchMessageKey,
  fallback: string
): ProjectActionStatus {
  if (detail) {
    return {
      tone: "error",
      message: detail
    };
  }
  return {
    tone: "error",
    message: { key, fallback }
  };
}
