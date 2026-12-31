// Starting a document: the two choices (start from scratch / upload a file) shown by the + and Open
// buttons and on the empty canvas, and the "Start from scratch" setup dialog. The dialog converts the
// trim size and bleed to points once and checks the same bounds as POST /documents/blank.
import { useEffect, useState, type ReactNode } from "react";
import { FilePlus, Upload, X, ArrowLeftRight, Loader2 } from "lucide-react";
import { Button, IconButton, Input, Select, SegmentedControl, Sheet, cn } from "./ui";
import { useBreakpoint } from "./layout";
import { useDoc } from "./store";
import { PT_PER_IN, PT_PER_MM } from "./geometry";

/* ── the two choices ──────────────────────────────────────────────────── */
function ChoiceButton({ icon, title, text, onClick, large }: {
  icon: ReactNode; title: string; text: string; onClick: () => void; large?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex items-start gap-3 text-left rounded-[var(--radius-card)] border border-[var(--border)] bg-white hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors",
        large ? "p-4 w-[240px]" : "p-3 w-full",
      )}
    >
      <span className="mt-0.5 h-8 w-8 shrink-0 rounded-[var(--radius-control)] bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">{icon}</span>
      <span className="flex flex-col gap-0.5 min-w-0">
        <span className="font-semibold text-[13px] text-[var(--text)]">{title}</span>
        <span className="text-[11.5px] text-[var(--muted)] leading-snug">{text}</span>
      </span>
    </button>
  );
}

/** Start from scratch / Upload a file. `onUpload` opens the caller's (always mounted) file input. */
export function StartChoices({ onScratch, onUpload, large }: { onScratch: () => void; onUpload: () => void; large?: boolean }) {
  return (
    <div className={cn("flex gap-2", large ? "flex-row flex-wrap justify-center" : "flex-col")}>
      <ChoiceButton
        large={large}
        icon={<FilePlus size={17} />}
        title="Start from scratch"
        text="A blank page of the size you choose. Add blocks to it."
        onClick={onScratch}
      />
      <ChoiceButton
        large={large}
        icon={<Upload size={17} />}
        title="Upload a file"
        text="Detect blocks in a PDF, AI or IDML file, or an InDesign package (.zip)."
        onClick={onUpload}
      />
    </div>
  );
}

/** Popover under the + / Open buttons (a bottom sheet on a phone). Closes on an outside click or Escape. */
export function StartMenu({ open, onClose, onUpload }: { open: boolean; onClose: () => void; onUpload: () => void }) {
  const { setNewDocOpen } = useDoc();
  const phone = useBreakpoint() === "phone";
  useEffect(() => {
    if (!open || phone) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, phone]);
  if (phone) {
    return (
      <Sheet open={open} onClose={onClose} title="New document" className="z-50">
        <div className="p-3 overflow-y-auto">
          <StartChoices
            onScratch={() => { onClose(); setNewDocOpen(true); }}
            onUpload={() => { onClose(); onUpload(); }}
          />
        </div>
      </Sheet>
    );
  }
  if (!open) return null;
  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} />
      <div className="absolute left-0 top-full mt-1 z-50 w-[280px] p-2 bg-white border border-[var(--border)] rounded-[var(--radius-card)] shadow-[var(--shadow-float)]">
        <StartChoices
          onScratch={() => { onClose(); setNewDocOpen(true); }}
          onUpload={() => { onClose(); onUpload(); }}
        />
      </div>
    </>
  );
}

/* ── New document dialog ──────────────────────────────────────────────── */
type Unit = "in" | "mm";

const PRESETS: { id: string; label: string; w: number; h: number }[] = [
  { id: "business", label: "Business card (3.5 × 2 in)", w: 3.5 * PT_PER_IN, h: 2 * PT_PER_IN },
  { id: "postcard", label: "Postcard (6 × 4 in)", w: 6 * PT_PER_IN, h: 4 * PT_PER_IN },
  { id: "letter", label: "Letter (8.5 × 11 in)", w: 8.5 * PT_PER_IN, h: 11 * PT_PER_IN },
  { id: "a4", label: "A4 (210 × 297 mm)", w: 210 * PT_PER_MM, h: 297 * PT_PER_MM },
  { id: "a5", label: "A5 (148 × 210 mm)", w: 148 * PT_PER_MM, h: 210 * PT_PER_MM },
];

// Bounds of POST /documents/blank (points).
const SIDE_MIN_PT = 36;
const SIDE_MAX_PT = 3600;
const BLEED_MAX_PT = 36;
const PAGES_MAX = 20;
const NAME_MAX = 80;
const EPS = 1e-6;

const perUnit = (u: Unit) => (u === "in" ? PT_PER_IN : PT_PER_MM);
const fromPt = (pt: number, u: Unit) => String(Math.round((pt / perUnit(u)) * (u === "in" ? 1000 : 10)) / (u === "in" ? 1000 : 10));
const toPt = (s: string, u: Unit) => (s.trim() === "" ? NaN : Number(s) * perUnit(u));

function Row({ label, error, children }: { label: string; error?: string | null; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--faint)]">{label}</span>
      {children}
      {error ? <span className="text-[11px] text-[var(--danger)]">{error}</span> : null}
    </label>
  );
}

/** The "Start from scratch" setup: a centred dialog, or a bottom sheet on a phone. */
export function NewDocumentDialog() {
  const { newDocOpen, setNewDocOpen, createBlank, phase } = useDoc();
  const phone = useBreakpoint() === "phone";
  const [name, setName] = useState("Untitled");
  const [preset, setPreset] = useState("business");
  const [unit, setUnit] = useState<Unit>("in");
  const [w, setW] = useState(fromPt(PRESETS[0].w, "in"));
  const [h, setH] = useState(fromPt(PRESETS[0].h, "in"));
  const [pages, setPages] = useState("1");
  const [bleed, setBleed] = useState("0.125");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!newDocOpen || phone) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setNewDocOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [newDocOpen, setNewDocOpen, phone]);

  // The sheet stays mounted when closed; the desktop dialog only exists while open.
  if (!newDocOpen && !phone) return null;

  const changeUnit = (u: Unit) => {
    if (u === unit) return;
    const conv = (s: string) => { const pt = toPt(s, unit); return Number.isNaN(pt) ? s : fromPt(pt, u); };
    setW(conv(w));
    setH(conv(h));
    setBleed(conv(bleed));
    setUnit(u);
  };
  const choosePreset = (id: string) => {
    setPreset(id);
    const p = PRESETS.find((x) => x.id === id);
    if (p) { setW(fromPt(p.w, unit)); setH(fromPt(p.h, unit)); }
  };
  const swap = () => { setW(h); setH(w); };

  const wPt = toPt(w, unit);
  const hPt = toPt(h, unit);
  const bleedPtVal = toPt(bleed, unit);
  const pageCount = Number(pages);
  const sideErr = (pt: number) =>
    Number.isNaN(pt) || pt < SIDE_MIN_PT - EPS || pt > SIDE_MAX_PT + EPS
      ? `Between ${fromPt(SIDE_MIN_PT, unit)} and ${fromPt(SIDE_MAX_PT, unit)} ${unit}`
      : null;
  const errors = {
    name: name.trim().length < 1 || name.trim().length > NAME_MAX ? `1–${NAME_MAX} characters` : null,
    w: sideErr(wPt),
    h: sideErr(hPt),
    pages: !Number.isInteger(pageCount) || pageCount < 1 || pageCount > PAGES_MAX ? `A whole number from 1 to ${PAGES_MAX}` : null,
    bleed: Number.isNaN(bleedPtVal) || bleedPtVal < -EPS || bleedPtVal > BLEED_MAX_PT + EPS
      ? `Between 0 and ${fromPt(BLEED_MAX_PT, unit)} ${unit}`
      : null,
  };
  const valid = !Object.values(errors).some(Boolean);
  const busy = submitting || phase === "uploading" || phase === "processing";

  const create = async () => {
    if (!valid || busy) return;
    setSubmitting(true);
    setNewDocOpen(false);
    try {
      await createBlank({
        name: name.trim(),
        width_pt: Math.round(wPt * 100) / 100,
        height_pt: Math.round(hPt * 100) / 100,
        pages: pageCount,
        bleed_pt: Math.round(Math.max(0, bleedPtVal) * 100) / 100,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const form = (
    <form
      className="flex flex-col gap-3 p-3"
      onSubmit={(e) => { e.preventDefault(); void create(); }}
    >
      <Row label="Name" error={errors.name}>
        <Input value={name} maxLength={NAME_MAX} onChange={(e) => setName(e.target.value)} autoFocus={!phone} />
      </Row>
      <Row label="Size">
        <Select value={preset} onChange={choosePreset} className="w-full">
          {PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          <option value="custom">Custom</option>
        </Select>
      </Row>
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <Row label={`Width (${unit})`} error={errors.w}>
            <Input type="number" step="any" value={w} disabled={preset !== "custom"} onChange={(e) => setW(e.target.value)} className="text-right disabled:opacity-60" />
          </Row>
        </div>
        <IconButton type="button" title="Swap orientation" className="mb-0.5" onClick={swap}><ArrowLeftRight size={15} /></IconButton>
        <div className="flex-1">
          <Row label={`Height (${unit})`} error={errors.h}>
            <Input type="number" step="any" value={h} disabled={preset !== "custom"} onChange={(e) => setH(e.target.value)} className="text-right disabled:opacity-60" />
          </Row>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--faint)]">Units</span>
        <SegmentedControl
          value={unit}
          onChange={changeUnit}
          options={[{ value: "in", label: "in" }, { value: "mm", label: "mm" }]}
        />
        <span className="ml-auto text-[11px] text-[var(--faint)]">Width and height are the trim size.</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Row label="Pages" error={errors.pages}>
          <Input type="number" min={1} max={PAGES_MAX} step={1} value={pages} onChange={(e) => setPages(e.target.value)} className="text-right" />
        </Row>
        <Row label={`Bleed (${unit})`} error={errors.bleed}>
          <Input type="number" min={0} step="any" value={bleed} onChange={(e) => setBleed(e.target.value)} className="text-right" />
        </Row>
      </div>
      <div className="flex items-center justify-end gap-2 pt-1">
        <Button type="button" variant="ghost" onClick={() => setNewDocOpen(false)}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={!valid || busy}>
          {busy ? <Loader2 size={14} className="animate-spin" /> : <FilePlus size={14} />} Create
        </Button>
      </div>
    </form>
  );

  if (phone) {
    return (
      <Sheet open={newDocOpen} onClose={() => setNewDocOpen(false)} title="Start from scratch" className="z-50">
        <div className="overflow-y-auto">{form}</div>
      </Sheet>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={() => setNewDocOpen(false)}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Start from scratch"
        onClick={(e) => e.stopPropagation()}
        className="w-[420px] max-w-[92vw] bg-white rounded-[var(--radius-card)] border border-[var(--border)] shadow-[var(--shadow-float)] flex flex-col"
      >
        <div className="flex items-center gap-2 h-11 px-3 border-b border-[var(--border-hair)]">
          <FilePlus size={16} className="text-[var(--accent)]" />
          <span className="font-bold text-[14px]">Start from scratch</span>
          <IconButton title="Close" className="ml-auto" onClick={() => setNewDocOpen(false)}><X size={16} /></IconButton>
        </div>
        {form}
      </div>
    </div>
  );
}
