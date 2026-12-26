// Global chrome: top app bar, file tab bar, left tool rail, section tabs.
import { useRef } from "react";
import {
  Stamp, FileText, Store, Settings2, ChevronsUpDown, ChevronDown, Plus, X, Folder,
  Undo2, Redo2, Clock, ClipboardCheck, ScanEye, Download, MousePointer2, Type, Image as ImageIcon,
  QrCode, Ruler, Hand, Rows3, Wrench, Info, Database, HelpCircle, Loader2, Upload, GitCompare,
} from "lucide-react";
import { Button, IconButton, cn } from "./ui";
import { SECTIONS, CARD, type SectionId } from "./mock";
import { useDoc } from "./store";

function GraphXLogo() {
  return (
    <div className="flex items-center gap-1.5 pr-1">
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

export function TopBar() {
  return (
    <div className="flex items-center h-11 px-2 bg-[var(--bg-app)] border-b border-[var(--border)] gap-1">
      <GraphXLogo />
      <button className="flex items-center gap-1.5 h-8 px-2 rounded-[var(--radius-control)] text-[var(--muted)] hover:bg-black/5">
        <Stamp size={16} />
        <span className="font-semibold">PressProof</span>
      </button>
      <button className="flex items-center gap-1.5 h-8 px-2 rounded-[var(--radius-control)] text-[var(--accent)] border-b-2 border-[var(--accent)] font-semibold">
        <FileText size={16} />
        <span>PDF Block</span>
      </button>

      <div className="mx-2 flex items-center gap-2 h-8 px-2.5 bg-white border border-[var(--border)] rounded-[var(--radius-control)]">
        <Store size={15} className="text-[var(--muted)]" />
        <span className="font-semibold">Personal Workspace</span>
        <ChevronsUpDown size={14} className="text-[var(--faint)]" />
      </div>

      <div className="ml-auto flex items-center gap-1">
        <IconButton title="Settings"><Settings2 size={16} /></IconButton>
        <Button variant="ghost" size="sm">Advanced</Button>
        <IconButton title="Collapse top bar"><ChevronDown size={16} /></IconButton>
      </div>
    </div>
  );
}

export function FileTabBar() {
  const { doc, phase, allFields, upload, doExport, exportPhase, exportUrl, setCompareOpen } = useDoc();
  const fileRef = useRef<HTMLInputElement>(null);
  const busy = phase === "uploading" || phase === "processing";

  const notReady = doc
    ? allFields.filter((f) => f.issues > 0 || (f.confidence ?? 1) < 0.7).length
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

  return (
    <div className="flex items-center h-10 px-2 bg-white border-b border-[var(--border)] gap-1">
      <input ref={fileRef} type="file" accept=".pdf,.ai,.idml" className="hidden" onChange={onPick} />

      <div className="flex items-center gap-1.5 h-7 pl-2 pr-1.5 bg-[var(--accent-soft)] border border-[var(--accent-border)] rounded-[var(--radius-control)] max-w-[260px]">
        <FileText size={14} className="text-[var(--accent)] shrink-0" />
        <span className="font-semibold text-[12.5px] truncate">{doc?.filename ?? CARD.file}</span>
        <IconButton title="Close" className="h-5 w-5"><X size={13} /></IconButton>
      </div>
      <IconButton title="Open a file" onClick={() => fileRef.current?.click()}><Plus size={16} /></IconButton>

      <div className="mx-1 h-5 w-px bg-[var(--border-soft)]" />
      <Button variant="ghost" size="sm" onClick={() => fileRef.current?.click()}><Folder size={15} /> Open</Button>
      <IconButton title="Undo"><Undo2 size={15} /></IconButton>
      <IconButton title="Redo"><Redo2 size={15} /></IconButton>

      <div className="mx-1 h-5 w-px bg-[var(--border-soft)]" />
      <div className="flex items-center gap-1.5 text-[var(--muted)] px-1.5">
        <span className="relative flex items-center">
          {busy ? <Loader2 size={15} className="animate-spin" /> : <Clock size={15} />}
          {!busy && <span className={cn("absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full border border-white", phase === "failed" ? "bg-[var(--danger)]" : "bg-[var(--ok)]")} />}
        </span>
        <span className="font-semibold">{statusLabel}</span>
      </div>
      <button className="flex items-center gap-1 h-7 px-2 rounded-[var(--radius-control)] text-[var(--muted)] hover:bg-black/5" title="Blocks needing review">
        <ClipboardCheck size={15} className={notReady ? "text-[var(--danger)]" : "text-[var(--ok)]"} />
        <span className="font-bold">{notReady}</span>
      </button>

      <div className="ml-auto flex items-center gap-1.5">
        {exportPhase === "ready" && exportUrl ? (
          <a href={exportUrl} download className="inline-flex items-center gap-1.5 h-8 px-3 text-[12.5px] font-semibold rounded-[var(--radius-control)] bg-[#e9f7ec] text-[#2b8a3e] border border-[#c3e6cb] hover:brightness-105">
            <Download size={15} /> Download OPS zip
          </a>
        ) : null}
        <Button variant="default" size="md" disabled={!doc} onClick={() => setCompareOpen(true)}><GitCompare size={15} /> Compare</Button>
        <Button variant="default" size="md"><ScanEye size={15} /> Proof</Button>
        <Button
          variant="primary"
          size="md"
          disabled={!doc || busy || exporting}
          onClick={() => void doExport()}
        >
          {exporting ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
          {exporting ? "Generating…" : "Generate"}
        </Button>
      </div>
    </div>
  );
}

const RAIL_TOOLS = [
  { icon: MousePointer2, title: "Pick", active: true },
  { icon: Type, title: "Text field" },
  { icon: ImageIcon, title: "Picture field" },
  { icon: QrCode, title: "Combine fields" },
  { icon: Ruler, title: "Guide" },
  { icon: Hand, title: "Hand" },
];

export function IconRail() {
  return (
    <div className="flex flex-col items-center gap-1 py-2 w-11 bg-[var(--bg-app)] border-r border-[var(--border)]">
      {RAIL_TOOLS.map((t) => (
        <IconButton key={t.title} title={t.title} active={t.active} className="h-8 w-8">
          <t.icon size={17} />
        </IconButton>
      ))}
      <div className="mt-auto flex flex-col items-center gap-1">
        <IconButton title="Undo" className="h-8 w-8"><Undo2 size={16} /></IconButton>
        <IconButton title="Redo" className="h-8 w-8"><Redo2 size={16} /></IconButton>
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
    <div className="flex items-center h-11 px-1.5 border-b border-[var(--border)] bg-white gap-0.5">
      {SECTIONS.map((s) => {
        const Icon = SECTION_ICONS[s.id];
        const on = s.id === active;
        return (
          <button
            key={s.id}
            onClick={() => onChange(s.id)}
            title={s.label}
            className={cn(
              "flex-1 flex items-center justify-center h-9 rounded-[var(--radius-control)] relative transition-colors",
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
