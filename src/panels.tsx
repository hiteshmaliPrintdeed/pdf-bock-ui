// The five section panels that fill the left column.
import { useRef, useState, type ReactNode } from "react";
import {
  RotateCw, Type, Image as ImageIcon, X,
  Plus, CircleCheck, Clock, Package, FileText, Database, ChevronRight, Upload, Download,
  FilePlus2, FlaskConical, ListChecks, Link2, Layers, StickyNote, Webhook, ArrowRightCircle,
  AlertTriangle, Loader2, ScanText,
} from "lucide-react";
import {
  Button, IconButton, Checkbox, Toggle, Select, SearchInput, Card, SectionLabel, Badge, cn,
} from "./ui";
import {
  FIELDS, LEFT_OUT, CARD, PREP_SUMMARY, NOT_READY, FILE_PREFLIGHT, REVIEWERS_SEE, FONTS_USED, type Field,
} from "./mock";
import { useDoc } from "./store";
import { issueText } from "./issues";

function PanelHead({ title, count, actions }: { title: string; count?: string; actions?: ReactNode }) {
  return (
    <div className="flex items-center gap-2 px-3 h-10 border-b border-[var(--border-hair)]">
      <span className="font-bold text-[14px]">{title}</span>
      {count && <span className="text-[var(--faint)] text-[12px]">{count}</span>}
      <div className="ml-auto flex items-center gap-0.5">{actions}</div>
    </div>
  );
}

function Scroll({ children }: { children: ReactNode }) {
  return <div className="flex-1 min-h-0 overflow-y-auto">{children}</div>;
}

/* ── Fields ───────────────────────────────────────────────────────────── */
function FieldRow({ field, selected, onSelect, onToggleExport }: { field: Field; selected: boolean; onSelect: () => void; onToggleExport?: (v: boolean) => void }) {
  return (
    <div
      onClick={onSelect}
      className={cn(
        "group flex items-center gap-2 pl-3 pr-2 h-9 pointer-coarse:h-12 cursor-pointer border-l-2",
        selected ? "bg-[var(--accent-soft)] border-[var(--accent)]" : "border-transparent hover:bg-[var(--surface-2)]",
      )}
    >
      {/* finger-sized hit area around the small checkbox on touch screens */}
      <span onClick={(e) => e.stopPropagation()} className="flex items-center pointer-coarse:justify-center pointer-coarse:min-w-11 pointer-coarse:min-h-11 pointer-coarse:-ml-3">
        <Checkbox checked={field.exported} title="Export to OPS" onChange={onToggleExport} />
      </span>
      <span className="relative flex items-center text-[var(--muted)]">
        {field.kind === "image" ? <ImageIcon size={15} /> : <Type size={15} />}
        {field.issues > 0 && <span className="absolute -top-0.5 -right-0.5 h-1.5 w-1.5 rounded-full bg-[var(--danger)]" />}
      </span>
      <span className="font-[var(--mono)] text-[13px] bg-[var(--surface-2)] border border-[var(--border-hair)] rounded-[2px] px-1.5 py-0.5 truncate" style={{ fontFamily: "var(--mono)" }}>
        {field.name}
      </span>
      {field.role ? (
        <span
          className="inline-flex items-center gap-1 shrink-0 text-[10.5px] font-semibold"
          style={{ color: field.roleColor ?? "var(--muted)" }}
          title={`${field.roleLabel ?? field.role}${field.roleConfidence != null ? ` · ${Math.round(field.roleConfidence * 100)}%` : ""}`}
        >
          <span className="h-2 w-2 rounded-[2px]" style={{ background: field.roleColor ?? "var(--muted)" }} />
          {field.roleConfidence != null ? `${Math.round(field.roleConfidence * 100)}%` : ""}
        </span>
      ) : null}
      <span className="ml-auto text-[12px] text-[var(--faint)]">{field.kindLabel}</span>
    </div>
  );
}

/** Banner surfaced when the last export returned HTTP 409 (blocks need review). */
function ExportBlockedBanner({ onSelect }: { onSelect: (id: string) => void }) {
  const { doc, exportBlocked, clearExportBlocked, fontsBlocking, setInspectorTab } = useDoc();
  if (!exportBlocked) return null;
  return (
    <div className="m-3 mb-0 flex flex-col gap-1.5 rounded-[var(--radius-card)] border border-[#f3c6c3] bg-[#fdeceb] p-2.5">
      <div className="flex items-start gap-2">
        <AlertTriangle size={15} className="text-[var(--danger)] mt-0.5 shrink-0" />
        <div className="flex-1 text-[12.5px] font-semibold text-[var(--danger)]">{exportBlocked.error}</div>
        <IconButton title="Dismiss" className="h-5 w-5 -mt-0.5" onClick={clearExportBlocked}><X size={13} /></IconButton>
      </div>
      <div className="flex flex-col gap-1.5">
        {exportBlocked.blocked.map((b) => (
          <button
            key={b.block_id}
            // a missing picture or font is listed here too, and has no block to select
            disabled={!doc?.blocks.some((x) => x.id === b.block_id)}
            onClick={() => onSelect(b.block_id)}
            className="text-left rounded-[var(--radius-control)] border border-[#f3c6c3] bg-white px-2 py-1.5 enabled:hover:bg-[#fff6f5]"
          >
            <div className="text-[12px] font-semibold" style={{ fontFamily: "var(--mono)" }}>{b.name}</div>
            {b.reasons.map((r, i) => (
              <div key={i} className="text-[11.5px] text-[var(--muted)] leading-snug">• {issueText(r)}</div>
            ))}
          </button>
        ))}
      </div>
      {fontsBlocking.length > 0 && (
        <div className="flex flex-col gap-1.5 border-t border-[#f3c6c3] pt-1.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--danger)]">
            <Type size={12} /> Missing fonts
          </div>
          {fontsBlocking.map((r) => (
            <div key={r.key} className="rounded-[var(--radius-control)] border border-[#f3c6c3] bg-white px-2 py-1.5">
              <div className="text-[12px] font-semibold" style={{ fontFamily: "var(--mono)" }}>{r.display_name}</div>
              {r.reasons.map((reason, i) => (
                <div key={i} className="text-[11.5px] text-[var(--muted)] leading-snug">• {issueText(reason)}</div>
              ))}
            </div>
          ))}
          <Button variant="default" size="sm" className="self-start" onClick={() => setInspectorTab("fonts")}>
            <Type size={13} /> Review fonts
          </Button>
        </div>
      )}
    </div>
  );
}

/**
 * What an IDML file can't show on its own: the pictures it only links to (they block Generate) and other
 * notes from reading it. The PDF exported from InDesign supplies all of it.
 */
function IdmlArtworkBanner() {
  const { doc, attachArtwork, attachingArtwork, artworkError, canUndo } = useDoc();
  const fileRef = useRef<HTMLInputElement>(null);
  if (!doc || doc.kind !== "idml" || doc.status !== "ready") return null;
  const missing = doc.missing_links ?? [];
  const notes = doc.warnings ?? [];
  if (missing.length === 0 && notes.length === 0) return null;
  const onPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // so the same file can be picked again
    if (!file) return;
    if (canUndo && !window.confirm("The fields are detected again from the PDF, so your edits will be lost. Continue?")) return;
    void attachArtwork(file);
  };
  return (
    <div className="m-3 mb-0 flex flex-col gap-1.5 rounded-[var(--radius-card)] border border-[#f0dcae] bg-[#fdf3e2] p-2.5 text-[12px] text-[#8a6316]">
      {missing.length > 0 ? (
        <>
          <div className="flex items-start gap-2 text-[12.5px] font-semibold">
            <AlertTriangle size={15} className="mt-0.5 shrink-0" />
            {missing.length === 1 ? "1 picture is missing" : `${missing.length} pictures are missing`}
          </div>
          <ul className="max-h-28 overflow-y-auto">
            {missing.map((name) => (
              <li key={name} className="break-all" style={{ fontFamily: "var(--mono)" }}>{name}</li>
            ))}
          </ul>
          <div className="leading-snug">
            An IDML file only links to its pictures. Attach the PDF exported from InDesign, or upload the package
            folder as a .zip. You can't generate until then.
          </div>
        </>
      ) : null}
      {notes.length > 0 ? (
        <details open={missing.length === 0}>
          <summary className="cursor-pointer font-semibold">{notes.length} note{notes.length === 1 ? "" : "s"} about this file</summary>
          <ul className="mt-1 max-h-40 list-disc overflow-y-auto pl-4 leading-snug">
            {notes.map((n) => <li key={n} className="break-words">{n}</li>)}
          </ul>
        </details>
      ) : null}
      {doc.artwork_pdf_key ? null : (
        <>
          <input ref={fileRef} type="file" accept=".pdf" className="hidden" onChange={onPick} />
          <Button className="self-start" variant="default" size="sm" disabled={attachingArtwork} onClick={() => fileRef.current?.click()}>
            {attachingArtwork ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />} Attach PDF
          </Button>
        </>
      )}
      <div role="status" className="leading-snug text-[var(--danger)] empty:hidden">{attachingArtwork ? null : artworkError}</div>
    </div>
  );
}

/**
 * Text that is part of a picture is not a field. This says so when a page has no other text, and reads the
 * pictures' text when asked to.
 */
function PictureTextBanner() {
  const { doc, fields, page, findText, findingText, findTextNote } = useDoc();
  if (!doc || doc.kind === "idml" || doc.origin === "scratch" || doc.status !== "ready") return null;
  if (doc.picture_pages && !doc.picture_pages.includes(page)) return null;
  const noText = !fields.some((f) => f.kind !== "image");
  return (
    <div className={cn(
      "m-3 mb-0 flex flex-col gap-1.5 rounded-[var(--radius-card)] border p-2.5 text-[12px] leading-snug",
      noText ? "border-[#f0dcae] bg-[#fdf3e2] text-[#8a6316]" : "border-[var(--border-hair)] bg-[var(--surface-2)] text-[var(--muted)]",
    )}>
      {noText ? (
        <div className="flex items-start gap-2">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" />
          This page has no live text. Any words you see are part of a picture.
        </div>
      ) : null}
      <Button
        className="self-start" variant="default" size="sm" disabled={findingText}
        title="Reads the words inside pictures and adds them as fields that are switched off"
        onClick={() => void findText()}
      >
        {findingText ? <Loader2 size={13} className="animate-spin" /> : <ScanText size={13} />} Find text in picture
      </Button>
      <div role="status" className={cn("empty:hidden", findTextNote && !findTextNote.ok && !noText ? "text-[var(--muted)]" : "")}>
        {findingText ? "Reading the pictures…" : findTextNote?.text}
      </div>
    </div>
  );
}

export function FieldsPanel({ selectedId, onSelect }: { selectedId: string | null; onSelect: (id: string) => void }) {
  const { doc, fields, page, applyFieldEdit } = useDoc();
  const [showAll, setShowAll] = useState(false);
  const [query, setQuery] = useState("");
  const live = !!doc;
  // Hide locked art / shadow / decoration from the editable list unless "Show all". Absorbed shadow
  // layers are part of their parent's shadow and never listed (roles.isShadowLayer).
  const listable = fields.filter((f) => !f.shadowLayer);
  const hiddenCount = live ? listable.filter((f) => f.hiddenRole).length : 0;
  const base = live ? (showAll ? listable : listable.filter((f) => !f.hiddenRole)) : FIELDS;
  const q = query.trim().toLowerCase();
  const found = q ? base.filter((f) => f.name.toLowerCase().includes(q)) : base;
  // Blocks not exported to OPS stay part of the artwork: listed apart, and can be switched back on there.
  const list = live ? found.filter((f) => f.exported) : found;
  const leftOut = live ? found.filter((f) => !f.exported) : [];
  const pageLabel = live ? `${list.length} on page ${page + 1}` : CARD.shown;
  return (
    <div className="@container flex flex-col h-full min-w-0">
      <PanelHead title="Fields" count={pageLabel} />
      <ExportBlockedBanner onSelect={onSelect} />
      <IdmlArtworkBanner />
      <PictureTextBanner />
      <div className="p-3 flex flex-col gap-2.5 border-b border-[var(--border-hair)]">
        <SearchInput placeholder="Find a field" value={query} onChange={setQuery} />
        {live && hiddenCount > 0 ? (
          <label className="flex items-center gap-2 text-[12px] text-[var(--muted)]">
            <Toggle on={showAll} onChange={setShowAll} label="Show locked and decorative blocks" />
            Show locked &amp; decorative blocks
            <Badge tone="neutral" className="ml-auto">{hiddenCount} hidden</Badge>
          </label>
        ) : null}
      </div>
      <Scroll>
        <div className="flex items-center gap-2 px-3 h-8 bg-[var(--surface-2)] text-[12px] text-[var(--muted)] font-semibold sticky top-0">
          <FileText size={13} /> Page {live ? page + 1 : 1}
          <span className="ml-auto text-[var(--faint)] font-normal">{list.length} field{list.length === 1 ? "" : "s"}</span>
        </div>
        {list.length === 0 && live ? (
          <div className="px-3 py-4 text-[12px] text-[var(--faint)]">{leftOut.length > 0 ? "No exported blocks on this page." : "No blocks on this page."}</div>
        ) : null}
        {list.map((f) => (
          <FieldRow
            key={f.id}
            field={f}
            selected={f.id === selectedId}
            onSelect={() => onSelect(f.id)}
            onToggleExport={live ? (v) => applyFieldEdit(f.id, { exported: v }) : undefined}
          />
        ))}

        {!live || leftOut.length > 0 ? (
          <div className="flex items-center gap-2 px-3 h-8 bg-[var(--surface-2)] text-[12px] text-[var(--muted)] font-semibold mt-1">
            Left out <Badge tone="neutral">{live ? leftOut.length : LEFT_OUT.length}</Badge>
          </div>
        ) : null}
        {leftOut.map((f) => (
          <FieldRow
            key={f.id}
            field={f}
            selected={f.id === selectedId}
            onSelect={() => onSelect(f.id)}
            onToggleExport={(v) => applyFieldEdit(f.id, { exported: v })}
          />
        ))}
        {(live ? [] : LEFT_OUT).map((o) => (
          <div key={o.id} className="flex items-center gap-2 pl-3 pr-2 h-9 hover:bg-[var(--surface-2)]">
            <ImageIcon size={15} className="text-[var(--faint)]" />
            <span style={{ fontFamily: "var(--mono)" }} className="text-[13px] text-[var(--muted)]">{o.label}</span>
          </div>
        ))}
      </Scroll>
    </div>
  );
}

/* ── PDF prep ─────────────────────────────────────────────────────────── */
const PREP_ICON = { font: Type, clock: Clock, box: Package } as const;
export function PdfPrepPanel() {
  return (
    <div className="@container flex flex-col h-full min-w-0">
      <PanelHead title="PDF prep" />
      <Scroll>
        <div className="p-3 flex flex-col gap-3">
          <Card className="p-3">
            <div className="flex items-center gap-2">
              <CircleCheck size={16} className="text-[var(--ok)]" />
              <span className="font-semibold">Ready to generate</span>
              <Badge tone="danger" className="ml-auto">{CARD.notReady} not ready</Badge>
            </div>
            <div className="mt-2.5 flex flex-col gap-1.5">
              {PREP_SUMMARY.map((s) => {
                const Icon = PREP_ICON[s.icon as keyof typeof PREP_ICON];
                return (
                  <div key={s.text} className="flex items-center gap-2 text-[var(--muted)]">
                    <Icon size={14} className="text-[var(--faint)]" /> {s.text}
                  </div>
                );
              })}
            </div>
            <Button variant="subtle" className="w-full mt-3"><RotateCw size={14} /> Check again</Button>
          </Card>

          <Card className="p-3">
            <SectionLabel className="mb-2 flex items-center gap-1.5"><Package size={13} /> Page boxes</SectionLabel>
            <label className="text-[12px] text-[var(--muted)]">Pages</label>
            <Select value="this" className="w-full mt-1 mb-2"><option value="this">This page</option><option value="all">All pages</option></Select>
            <label className="text-[12px] text-[var(--muted)]">Crop to</label>
            <Select value="none" className="w-full mt-1 mb-2"><option value="none">No crop</option><option value="trim">Trim</option></Select>
            <div className="grid grid-cols-1 @min-[240px]:grid-cols-2 gap-2 my-2">
              {["Remove Crop", "Remove Bleed", "Remove Trim", "Remove Art"].map((l) => (
                <label key={l} className="flex items-center gap-2 text-[12px] text-[var(--muted)]">
                  <Checkbox checked={false} /> {l}
                </label>
              ))}
            </div>
            <Button variant="default" className="w-full mt-1"><CircleCheck size={14} /> Apply</Button>
          </Card>

          <Card className="p-3 flex items-center gap-2">
            <Type size={15} className="text-[var(--faint)]" />
            <span className="font-semibold">Fonts</span>
            <Badge tone="neutral" className="ml-1">75</Badge>
            <Button variant="subtle" size="sm" className="ml-auto"><RotateCw size={13} /> Check fonts</Button>
          </Card>

          <button className="flex items-center gap-2 px-3 h-10 bg-white border border-[var(--border)] rounded-[var(--radius-card)] hover:bg-[var(--surface-2)]">
            <FlaskConical size={15} className="text-[var(--faint)]" />
            <span className="font-semibold">Auto-configure</span>
            <ChevronRight size={16} className="ml-auto text-[var(--faint)]" />
          </button>
        </div>
      </Scroll>
    </div>
  );
}

/* ── File info ────────────────────────────────────────────────────────── */
const TONE_ICON = { warn: Clock, ok: CircleCheck } as const;
export function FileInfoPanel() {
  return (
    <div className="@container flex flex-col h-full min-w-0">
      <PanelHead title="File info" />
      <Scroll>
        <div className="p-3 flex flex-col gap-3">
          <Card className="p-3">
            <div className="flex items-center gap-2 mb-2">
              <FileText size={16} className="text-[var(--accent)]" />
              <span className="font-semibold">{CARD.file}</span>
            </div>
            {[["Kept until", "Jan 23"], ["Pages", "1"], ["Size", CARD.trim]].map(([k, v]) => (
              <div key={k} className="flex items-center justify-between py-0.5 text-[12.5px]">
                <span className="text-[var(--muted)]">{k}</span>
                <span style={{ fontFamily: k === "Size" ? "var(--mono)" : undefined }}>{v}</span>
              </div>
            ))}
          </Card>

          <div>
            <SectionLabel className="mb-2 flex items-center gap-1.5"><ListChecks size={13} /> Preflight <Badge tone="warn">3 warnings</Badge></SectionLabel>
            <div className="flex flex-col gap-2">
              {FILE_PREFLIGHT.map((p, i) => {
                const Icon = TONE_ICON[p.tone as keyof typeof TONE_ICON];
                return (
                  <Card key={i} className="p-2.5">
                    <div className="flex gap-2">
                      <Icon size={15} className={p.tone === "warn" ? "text-[var(--warn)] mt-0.5" : "text-[var(--ok)] mt-0.5"} />
                      <div className="flex-1">
                        <div className="text-[12.5px] text-[var(--muted)]">{p.text}</div>
                        {p.action && <Button variant="subtle" size="sm" className="mt-2">{p.action}</Button>}
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          </div>

          <div>
            <SectionLabel className="mb-2">Reviewers see</SectionLabel>
            <div className="flex flex-col gap-2">
              {REVIEWERS_SEE.map((r, i) => (
                <div key={i} className="flex gap-2 text-[12px] text-[var(--muted)] leading-snug">
                  <span className="mt-1 h-1.5 w-1.5 rounded-full bg-[var(--faint)] shrink-0" /> {r}
                </div>
              ))}
            </div>
          </div>
        </div>
      </Scroll>
    </div>
  );
}

/* ── Records ──────────────────────────────────────────────────────────── */
export function RecordsPanel() {
  return (
    <div className="@container flex flex-col h-full min-w-0">
      <PanelHead title="Records" />
      <Scroll>
        <div className="p-3 flex flex-col gap-3">
          <Card className="p-3">
            <SectionLabel className="mb-2 flex items-center gap-1.5"><Database size={13} /> Records</SectionLabel>
            <Button variant="default" className="w-full mb-2"><Upload size={14} /> Upload a list</Button>
            <Button variant="subtle" className="w-full" disabled><FilePlus2 size={14} /> Add changes only</Button>
          </Card>
          <Card className="p-3">
            <SectionLabel className="mb-2 flex items-center gap-1.5"><ListChecks size={13} /> Check</SectionLabel>
            <label className="flex items-center gap-2 text-[12.5px] text-[var(--muted)]">
              <Toggle on={false} /> Include flagged records
            </label>
          </Card>
          <Card className="p-3">
            <SectionLabel className="mb-2 flex items-center gap-1.5"><Package size={13} /> Make</SectionLabel>
            <Button variant="primary" className="w-full mb-2"><CircleCheck size={14} /> Make all</Button>
            <Button variant="subtle" className="w-full mb-2" disabled>Make changes only</Button>
            <Button variant="subtle" className="w-full" disabled><Download size={14} /> Download ZIP</Button>
          </Card>
        </div>
      </Scroll>
    </div>
  );
}

/* ── Proof ────────────────────────────────────────────────────────────── */
function ProofGroup({ icon: Icon, title, toggle }: { icon: typeof Link2; title: string; toggle?: boolean }) {
  return (
    <div className="flex items-center gap-2 px-3 h-11 bg-white border border-[var(--border)] rounded-[var(--radius-card)]">
      <Icon size={15} className="text-[var(--faint)]" />
      <span className="font-semibold">{title}</span>
      {toggle ? <Toggle on className="ml-auto" /> : <IconButton title={`Add ${title}`} className="ml-auto"><Plus size={16} /></IconButton>}
    </div>
  );
}
export function ProofPanel() {
  return (
    <div className="@container flex flex-col h-full min-w-0">
      <PanelHead title="Proof" />
      <Scroll>
        <div className="p-3 flex flex-col gap-2.5">
          <ProofGroup icon={Link2} title="Proof links" />
          <ProofGroup icon={Layers} title="Stages" />
          <div className="flex items-center gap-2 px-3 h-11 bg-white border border-[var(--border)] rounded-[var(--radius-card)]">
            <StickyNote size={15} className="text-[var(--faint)]" />
            <span className="font-semibold">Notes</span>
            <span className="ml-2 text-[12px] text-[var(--muted)]">Open notes only</span>
            <Toggle on className="ml-auto" />
          </div>
          <ProofGroup icon={Webhook} title="Webhooks" />
        </div>
      </Scroll>
    </div>
  );
}

/* unused imports kept intentionally minimal */
export const _icons = { ArrowRightCircle };
