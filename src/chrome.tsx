// Global chrome: top app bar, file tab bar, left tool rail, section tabs, the phone's bottom bar.
import { useCallback, useRef, useState, type ReactNode } from "react";
import {
  Stamp, FileText, Store, Settings2, ChevronsUpDown, ChevronDown, Plus, Folder,
  Undo2, Redo2, Clock, ClipboardCheck, ScanEye, Download, MousePointer2,
  Rows3, Wrench, Info, Database, HelpCircle, Loader2, Upload, GitCompare, FilePlus,
  SlidersHorizontal, LayoutGrid, SquarePlus,
} from "lucide-react";
import { Button, IconButton, MenuButton, MenuItem, MoreMenu, cn } from "./ui";
import { SECTIONS, CARD, type SectionId } from "./mock";
import { useDoc } from "./store";
import { StartMenu, NewDocumentDialog } from "./newdoc";
import { MEASURE_ROW_CLASS, useBreakpoint, useCoarsePointer, useToolbarOverflow, type OverflowItem } from "./layout";

function GraphXLogo() {
  return (
    <div className="flex items-center gap-1.5 pr-1 shrink-0">
      <svg width="22" height="22" viewBox="0 0 48 48" aria-hidden className="shrink-0">
        <defs>
          <linearGradient id="gx" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#8b5cf6" />
            <stop offset="1" stopColor="#2f5fd0" />
          </linearGradient>
        </defs>
        <path d="M10 8 L24 24 L10 40 M38 8 L24 24 L38 40" fill="none" stroke="url(#gx)" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

/** The app's top bar (≥ 640 px; on a phone its items live in the file bar's More menu). Below
 * 1024 px the app switch and the workspace picker drop to icons and Advanced moves into More. */
export function TopBar() {
  const compact = useBreakpoint() === "tablet";
  return (
    <div className="flex items-center min-h-11 px-2 bg-[var(--bg-app)] border-b border-[var(--border)] gap-1">
      <GraphXLogo />
      <button
        title={compact ? "PressProof" : undefined}
        aria-label={compact ? "PressProof" : undefined}
        className="flex items-center justify-center gap-1.5 h-8 min-h-[var(--target)] min-w-[var(--target)] px-2 rounded-[var(--radius-control)] text-[var(--muted)] hover:bg-black/5"
      >
        <Stamp size={16} />
        {compact ? null : <span className="font-semibold">PressProof</span>}
      </button>
      <button
        aria-current="page"
        title={compact ? "PDF Block" : undefined}
        aria-label={compact ? "PDF Block" : undefined}
        className="flex items-center justify-center gap-1.5 h-8 min-h-[var(--target)] min-w-[var(--target)] px-2 rounded-[var(--radius-control)] text-[var(--accent)] border-b-2 border-[var(--accent)] font-semibold"
      >
        <FileText size={16} />
        {compact ? null : <span>PDF Block</span>}
      </button>

      {compact ? (
        <IconButton title="Personal Workspace" className="mx-1"><Store size={15} /></IconButton>
      ) : (
        <div className="mx-2 flex items-center gap-2 h-8 px-2.5 bg-white border border-[var(--border)] rounded-[var(--radius-control)]">
          <Store size={15} className="text-[var(--muted)]" />
          <span className="font-semibold">Personal Workspace</span>
          <ChevronsUpDown size={14} className="text-[var(--faint)]" />
        </div>
      )}

      <div className="ml-auto flex items-center gap-1">
        <IconButton title="Settings"><Settings2 size={16} /></IconButton>
        {compact ? (
          <MoreMenu>
            <MenuItem icon={<SlidersHorizontal size={15} />}>Advanced</MenuItem>
          </MoreMenu>
        ) : (
          <Button variant="ghost" size="sm">Advanced</Button>
        )}
        <IconButton title="Collapse top bar"><ChevronDown size={16} /></IconButton>
      </div>
    </div>
  );
}

// React 18's types don't know `inert`; the measuring copy must stay out of focus and the a11y tree.
const INERT = { inert: "" } as Record<string, string>;

/* The file bar's movable items. Higher priority stays longer; Generate and the Download link sit
 * outside the overflow list, so they never move into More. */
const FILE_BAR_ITEMS: OverflowItem[] = [
  { id: "new", priority: 6 },
  { id: "open", priority: 1 },
  { id: "history", priority: 2 },
  { id: "status", priority: 7 },
  { id: "statusText", priority: 3 },
  { id: "review", priority: 5 },
  { id: "compare", priority: 4 },
];

/** The file bar. On a phone it also carries the top bar (logo, and the app switch, workspace,
 * Settings and Advanced in its More menu), so the two make one compact row. */
export function FileTabBar() {
  const { doc, phase, allFields, upload, doExport, exportPhase, exportUrl, setCompareOpen, undo, redo, canUndo, canRedo, setNewDocOpen } = useDoc();
  const bp = useBreakpoint();
  const coarse = useCoarsePointer();
  const merged = bp === "phone";
  const fileRef = useRef<HTMLInputElement>(null);
  // Which button's start menu (Start from scratch / Upload a file) is open, if any.
  const [menu, setMenu] = useState<"plus" | "open" | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  const pickFile = useCallback(() => fileRef.current?.click(), []);
  const busy = phase === "uploading" || phase === "processing";
  // On a phone the More button is always there (it holds the top bar), outside the measured row.
  const { containerRef, measureRef, hidden, isHidden } = useToolbarOverflow(FILE_BAR_ITEMS, {
    moreWidth: merged ? 0 : coarse ? 44 : 28,
  });

  const notReady = doc
    ? allFields.filter((f) => !f.shadowLayer && (f.issues > 0 || (f.confidence ?? 1) < 0.7)).length
    : CARD.notReady;

  const onPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) void upload(f);
    e.target.value = ""; // allow re-selecting the same file
  };

  const statusLabel =
    phase === "uploading" ? "Uploading…" :
    phase === "processing" ? "Detecting…" :
    phase === "failed" ? "Failed" :
    doc ? "Ready" : "No file";

  const exporting = exportPhase === "running";
  const download = exportPhase === "ready" && exportUrl ? exportUrl : null;
  const tall = "min-h-[var(--target)]";

  // `live` is false for the hidden measuring copy: same size, no menus.
  const item = (id: string, live: boolean): ReactNode => {
    switch (id) {
      case "new":
        return (
          <div className="relative">
            <IconButton title="New document" aria-expanded={live ? menu === "plus" : undefined} active={menu === "plus"} onClick={() => setMenu(menu === "plus" ? null : "plus")}><Plus size={16} /></IconButton>
            {live ? <StartMenu open={menu === "plus"} onClose={closeMenu} onUpload={pickFile} /> : null}
          </div>
        );
      case "open":
        return (
          <div className="flex items-center gap-1">
            <div className="mx-1 h-5 w-px bg-[var(--border-soft)]" />
            <div className="relative">
              <Button variant="ghost" size="sm" className={tall} aria-expanded={live ? menu === "open" : undefined} onClick={() => setMenu(menu === "open" ? null : "open")}><Folder size={15} /> Open</Button>
              {live ? <StartMenu open={menu === "open"} onClose={closeMenu} onUpload={pickFile} /> : null}
            </div>
          </div>
        );
      case "history":
        return (
          <div className="flex items-center gap-1">
            <IconButton title="Undo" disabled={!canUndo} onClick={undo}><Undo2 size={15} /></IconButton>
            <IconButton title="Redo" disabled={!canRedo} onClick={redo}><Redo2 size={15} /></IconButton>
          </div>
        );
      case "status":
        return (
          <div className="flex items-center gap-1 text-[var(--muted)]">
            <div className="mx-1 h-5 w-px bg-[var(--border-soft)]" />
            <span className="relative flex items-center pl-1.5" title={isHidden("statusText") ? statusLabel : undefined}>
              {busy ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <Clock size={15} aria-hidden />}
              {!busy && <span className={cn("absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full border border-white", phase === "failed" ? "bg-[var(--danger)]" : "bg-[var(--ok)]")} />}
              {isHidden("statusText") ? <span className="sr-only">{statusLabel}</span> : null}
            </span>
          </div>
        );
      case "statusText":
        return <span className="pl-0.5 pr-1.5 font-semibold text-[var(--muted)] whitespace-nowrap">{statusLabel}</span>;
      case "review":
        return (
          <button className={cn("flex items-center gap-1 h-7 px-2 rounded-[var(--radius-control)] text-[var(--muted)] hover:bg-black/5", tall)} title="Blocks needing review" aria-label={`${notReady} blocks needing review`}>
            <ClipboardCheck size={15} className={notReady ? "text-[var(--danger)]" : "text-[var(--ok)]"} />
            <span className="font-bold">{notReady}</span>
          </button>
        );
      case "compare":
        return (
          <Button variant="default" size="md" className={tall} disabled={!doc} onClick={() => setCompareOpen(true)}>
            <GitCompare size={15} /> Compare
          </Button>
        );
      default:
        return null;
    }
  };

  // Download sits with the right-hand group; the group's first visible member pushes it right.
  const rightLead = !isHidden("compare") ? "compare" : "more";

  const moreItems = (
    <>
      {isHidden("new") || isHidden("open") ? (
        <>
          <MenuItem icon={<FilePlus size={15} />} onClick={() => setNewDocOpen(true)}>Start from scratch</MenuItem>
          <MenuItem icon={<Upload size={15} />} onClick={pickFile}>Upload a file</MenuItem>
        </>
      ) : null}
      {isHidden("history") ? (
        <>
          <MenuItem icon={<Undo2 size={15} />} disabled={!canUndo} onClick={undo}>Undo</MenuItem>
          <MenuItem icon={<Redo2 size={15} />} disabled={!canRedo} onClick={redo}>Redo</MenuItem>
        </>
      ) : null}
      {isHidden("statusText") ? <MenuItem icon={<Clock size={15} />} disabled>Status: {statusLabel}</MenuItem> : null}
      {isHidden("review") ? (
        <MenuItem icon={<ClipboardCheck size={15} />}>{notReady} blocks needing review</MenuItem>
      ) : null}
      {isHidden("compare") ? (
        <MenuItem icon={<GitCompare size={15} />} disabled={!doc} onClick={() => setCompareOpen(true)}>Compare</MenuItem>
      ) : null}
      {merged ? (
        <>
          {hidden.size > 0 ? <div role="separator" className="my-1 h-px bg-[var(--border-hair)]" /> : null}
          <MenuItem icon={<Stamp size={15} />}>PressProof</MenuItem>
          <MenuItem icon={<FileText size={15} />} aria-current="page" className="text-[var(--accent)]">PDF Block</MenuItem>
          <MenuItem icon={<Store size={15} />}>Personal Workspace</MenuItem>
          <MenuItem icon={<Settings2 size={15} />}>Settings</MenuItem>
          <MenuItem icon={<SlidersHorizontal size={15} />}>Advanced</MenuItem>
        </>
      ) : null}
    </>
  );

  return (
    <div className="relative flex items-center min-h-10 px-2 bg-white border-b border-[var(--border)] gap-1">
      <input ref={fileRef} type="file" accept=".pdf,.ai,.idml,.zip" className="hidden" onChange={onPick} />
      {merged ? <GraphXLogo /> : null}

      <div className="flex items-center gap-1.5 h-7 pl-2 pr-1.5 min-w-0 bg-[var(--accent-soft)] border border-[var(--accent-border)] rounded-[var(--radius-control)] max-w-[110px] sm:max-w-[180px] lg:max-w-[200px] xl:max-w-[260px]">
        <FileText size={14} className="text-[var(--accent)] shrink-0" />
        <span className="font-semibold text-[12.5px] truncate" title={doc?.filename ?? CARD.file}>{doc?.filename ?? CARD.file}</span>
      </div>

      {/* Hidden copy of every movable item at its natural width, for the overflow measurement. */}
      <div className="absolute left-0 top-0 h-0 w-0 overflow-hidden" aria-hidden {...INERT}>
        <div ref={measureRef} className={MEASURE_ROW_CLASS}>
          {FILE_BAR_ITEMS.map((it) => (
            <div key={it.id} data-overflow-id={it.id} className="flex items-center">{item(it.id, false)}</div>
          ))}
        </div>
      </div>

      <div ref={containerRef} className="flex-1 min-w-0 flex items-center gap-1">
        {FILE_BAR_ITEMS.filter((it) => !isHidden(it.id)).map((it) => (
          <div key={it.id} className={cn("flex items-center shrink-0", it.id === rightLead && "ml-auto")}>{item(it.id, true)}</div>
        ))}
        {!merged && hidden.size > 0 ? <MoreMenu className={rightLead === "more" ? "ml-auto" : undefined}>{moreItems}</MoreMenu> : null}
      </div>

      <div className="flex items-center gap-1.5 shrink-0 ml-0.5">
        {merged ? <MoreMenu>{moreItems}</MoreMenu> : null}
        {download ? (
          <a
            href={download}
            download
            title={merged ? "Download OPS zip" : undefined}
            aria-label={merged ? "Download OPS zip" : undefined}
            className={cn("inline-flex items-center justify-center gap-1.5 h-8 min-w-[var(--target)] text-[12.5px] font-semibold rounded-[var(--radius-control)] bg-[#e9f7ec] text-[#2b8a3e] border border-[#c3e6cb] hover:brightness-105", tall, merged ? "px-2" : "px-3")}
          >
            <Download size={15} />{merged ? null : " Download OPS zip"}
          </a>
        ) : null}
        <Button
          variant="primary"
          size="md"
          className={tall}
          disabled={!doc || busy || exporting}
          onClick={() => void doExport()}
        >
          {exporting ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
          {exporting ? "Generating…" : "Generate"}
        </Button>
      </div>
      <NewDocumentDialog />
    </div>
  );
}

export function IconRail() {
  const { undo, redo, canUndo, canRedo } = useDoc();
  return (
    <div className="flex flex-col items-center gap-1 py-2 w-11 bg-[var(--bg-app)] border-r border-[var(--border)]">
      <IconButton title="Pick" active className="h-8 w-8"><MousePointer2 size={17} /></IconButton>
      <div className="mt-auto flex flex-col items-center gap-1">
        <IconButton title="Undo" disabled={!canUndo} onClick={undo} className="h-8 w-8"><Undo2 size={16} /></IconButton>
        <IconButton title="Redo" disabled={!canRedo} onClick={redo} className="h-8 w-8"><Redo2 size={16} /></IconButton>
      </div>
    </div>
  );
}

const SECTION_ICONS: Record<SectionId, typeof Rows3> = {
  fields: Rows3,
  pdfprep: Wrench,
  fileinfo: Info,
  records: Database,
  proof: ScanEye,
};

export function SectionTabs({ active, onChange }: { active: SectionId; onChange: (s: SectionId) => void }) {
  return (
    <div className="flex items-center min-h-11 px-1.5 border-b border-[var(--border)] bg-white gap-0.5">
      {SECTIONS.map((s) => {
        const Icon = SECTION_ICONS[s.id];
        const on = s.id === active;
        return (
          <button
            key={s.id}
            onClick={() => onChange(s.id)}
            title={s.label}
            aria-label={s.label}
            aria-pressed={on}
            className={cn(
              "flex-1 flex items-center justify-center h-9 min-h-[var(--target)] rounded-[var(--radius-control)] relative transition-colors",
              on ? "text-[var(--accent)]" : "text-[var(--muted)] hover:bg-black/5",
            )}
          >
            <Icon size={18} />
            {on && <span className="absolute -bottom-px left-2 right-2 h-0.5 bg-[var(--accent)] rounded-full" />}
          </button>
        );
      })}
      <div className="ml-1 flex items-center">
        <IconButton title="Help & Setup Guide"><HelpCircle size={16} /></IconButton>
      </div>
    </div>
  );
}

/* ── Phone bottom bar ─────────────────────────────────────────────────────
 * Below 640 px the side panels are bottom sheets; this bar opens them, switches section and adds a
 * block. 56 px tall plus the bottom safe area. */
const BAR_BUTTON =
  "flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 min-h-14 px-1 text-[11px] font-semibold rounded-[var(--radius-control)] text-[var(--muted)] hover:bg-black/5 disabled:opacity-40 aria-expanded:text-[var(--accent)] aria-expanded:bg-[var(--accent-soft)]";

export function PhoneBottomBar({
  section, onSection, leftOpen, rightOpen, onLeft, onRight, leftId, rightId, rightLabel,
}: {
  section: SectionId;
  onSection: (s: SectionId) => void;
  leftOpen: boolean;
  rightOpen: boolean;
  onLeft: () => void;
  onRight: () => void;
  leftId: string;
  rightId: string;
  rightLabel: string;
}) {
  const { doc, addBlock } = useDoc();
  const current = SECTIONS.find((s) => s.id === section) ?? SECTIONS[0];
  const CurrentIcon = SECTION_ICONS[current.id];
  return (
    <nav aria-label="Panels" className="shrink-0 flex items-stretch gap-1 px-1 bg-white border-t border-[var(--border)] pb-[env(safe-area-inset-bottom)]">
      <button type="button" className={BAR_BUTTON} aria-expanded={leftOpen} aria-controls={leftId} onClick={onLeft}>
        <CurrentIcon size={18} aria-hidden />
        <span className="truncate max-w-full">{current.label}</span>
      </button>
      <MenuButton
        title="Sections"
        side="top"
        align="left"
        className="flex-1 min-w-0 flex"
        buttonClassName={BAR_BUTTON}
        icon={<LayoutGrid size={18} aria-hidden />}
        label={<span className="truncate max-w-full">Sections</span>}
      >
        {SECTIONS.map((s) => {
          const Icon = SECTION_ICONS[s.id];
          return (
            <MenuItem
              key={s.id}
              icon={<Icon size={15} />}
              aria-current={s.id === section ? "true" : undefined}
              className={s.id === section ? "text-[var(--accent)]" : undefined}
              onClick={() => onSection(s.id)}
            >
              {s.label}
            </MenuItem>
          );
        })}
      </MenuButton>
      <button type="button" className={BAR_BUTTON} aria-expanded={rightOpen} aria-controls={rightId} onClick={onRight}>
        <SlidersHorizontal size={18} aria-hidden />
        <span className="truncate max-w-full">{rightLabel}</span>
      </button>
      <button type="button" className={BAR_BUTTON} disabled={!doc} onClick={addBlock}>
        <SquarePlus size={18} aria-hidden />
        <span className="truncate max-w-full">Add block</span>
      </button>
    </nav>
  );
}
