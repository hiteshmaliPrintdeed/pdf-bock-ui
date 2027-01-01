// Fonts tab (right inspector): one row per FontRequirement with a status chip,
// the blocks that use it (click to select on the canvas), reasons, and — for a
// missing / invalid font — an Upload button (presigned S3 flow -> auto-resolve)
// and an assign-from-library dropdown. Below, the stored-font library with a
// Validate action that reports integrity + glyph coverage per font.
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  CheckCircle2, AlertTriangle, XCircle, Upload, Loader2, ShieldCheck, Type, FileText,
} from "lucide-react";
import { Button, Card, SectionLabel, Badge, Select, cn } from "./ui";
import {
  listFonts, validateLibrary,
  type FontAsset, type FontRequirement, type FontValidation,
} from "./api";
import { useDoc } from "./store";
import { issueText } from "./issues";

type Status = FontRequirement["status"];

/** Status → chip meta, mirroring the app's role-color conventions. */
const FONT_STATUS: Record<Status, { label: string; tone: "ok" | "warn" | "danger"; color: string; Icon: typeof CheckCircle2 }> = {
  satisfied: { label: "Satisfied", tone: "ok", color: "#2b8a3e", Icon: CheckCircle2 },
  missing: { label: "Missing", tone: "warn", color: "#b4791f", Icon: AlertTriangle },
  invalid: { label: "Invalid", tone: "danger", color: "#d23b3b", Icon: XCircle },
};

function StatusChip({ status }: { status: Status }) {
  const m = FONT_STATUS[status];
  return (
    <Badge tone={m.tone}>
      <m.Icon size={11} /> {m.label}
    </Badge>
  );
}

function Placeholder({ icon: Icon, title, text }: { icon: typeof Type; title: string; text: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 text-center p-8 text-[var(--muted)] h-full">
      <Icon size={28} className="text-[var(--faint)]" />
      <div className="font-semibold">{title}</div>
      <div className="text-[12px] text-[var(--faint)] max-w-[220px]">{text}</div>
    </div>
  );
}

/** A single font requirement card. */
function RequirementCard({ req }: { req: FontRequirement }) {
  const { doc, assignFont, uploadFont, fontBusy, setPage, setSelectedId } = useDoc();
  const fileRef = useRef<HTMLInputElement>(null);
  const [library, setLibrary] = useState<FontAsset[]>([]);
  const busy = fontBusy === req.key;
  const needsFont = req.status !== "satisfied";

  // Lazily load the library the first time a requirement needs an assign dropdown.
  useEffect(() => {
    if (!needsFont) return;
    let alive = true;
    listFonts().then((fs) => alive && setLibrary(fs)).catch(() => {});
    return () => { alive = false; };
  }, [needsFont]);

  const onPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) void uploadFont(f, req.key);
    e.target.value = "";
  };

  const selectBlock = (blockId: string) => {
    const b = doc?.blocks.find((x) => x.id === blockId);
    if (b) { setPage(b.page); setSelectedId(b.id); }
  };

  return (
    <Card className="p-3 flex flex-col gap-2.5">
      <div className="flex items-center gap-2">
        {busy ? <Loader2 size={14} className="animate-spin text-[var(--faint)]" /> : <StatusChip status={req.status} />}
        <span className="font-semibold text-[13px] truncate" style={{ fontFamily: "var(--mono)" }} title={req.display_name}>
          {req.display_name}
        </span>
      </div>

      {req.block_ids.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-[var(--faint)]">Used by</span>
          {req.block_ids.map((bid) => {
            const b = doc?.blocks.find((x) => x.id === bid);
            return (
              <button
                key={bid}
                onClick={() => selectBlock(bid)}
                className="inline-flex items-center gap-1 h-6 pointer-coarse:h-11 px-2 rounded-full bg-[var(--surface-2)] border border-[var(--border-soft)] text-[11.5px] hover:bg-[#eee]"
                style={{ fontFamily: "var(--mono)" }}
                title="Select this block on the canvas"
              >
                <Type size={11} /> {b?.name ?? bid}
              </button>
            );
          })}
        </div>
      )}

      {req.reasons.length > 0 && (
        <div className="flex flex-col gap-0.5">
          {req.reasons.map((r, i) => (
            <div key={i} className="text-[11.5px] text-[var(--muted)] leading-snug">• {issueText(r)}</div>
          ))}
        </div>
      )}

      {needsFont && (
        <div className="flex flex-col gap-2 border-t border-[var(--border-hair)] pt-2.5">
          <input ref={fileRef} type="file" accept=".ttf,.otf,.woff,.woff2" className="hidden" onChange={onPick} />
          <Button variant="default" className="w-full" disabled={busy} onClick={() => fileRef.current?.click()}>
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} Upload font
          </Button>
          <div>
            <SectionLabel className="mb-1">Or assign from library</SectionLabel>
            <Select
              value=""
              onChange={(v) => v && void assignFont(req.key, v)}
            >
              <option value="">Pick a stored font…</option>
              {library.map((f) => (
                <option key={f.id} value={f.id}>{f.family}{f.style ? ` · ${f.style}` : ""}</option>
              ))}
            </Select>
          </div>
        </div>
      )}
    </Card>
  );
}

/** Stored-font library with a Validate action. */
function LibrarySection() {
  const [library, setLibrary] = useState<FontAsset[]>([]);
  const [validations, setValidations] = useState<Record<string, FontValidation>>({});
  const [validating, setValidating] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    listFonts().then((fs) => alive && setLibrary(fs)).catch((e) => alive && setErr(String(e)));
    return () => { alive = false; };
  }, []);

  const validate = async () => {
    setValidating(true);
    setErr(null);
    try {
      const rows = await validateLibrary();
      const map: Record<string, FontValidation> = {};
      for (const r of rows) map[r.id] = r;
      setValidations(map);
      // refresh the list in case validation changed stored flags
      setLibrary(await listFonts());
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setValidating(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <SectionLabel className="flex items-center gap-1.5"><ShieldCheck size={13} /> Font library</SectionLabel>
        <Badge tone="neutral">{library.length}</Badge>
        <Button variant="subtle" size="sm" className="ml-auto" disabled={validating} onClick={() => void validate()}>
          {validating ? <Loader2 size={13} className="animate-spin" /> : <ShieldCheck size={13} />} Validate
        </Button>
      </div>
      {err && <div className="text-[11.5px] text-[var(--danger)]">{err}</div>}
      {library.length === 0 ? (
        <div className="text-[12px] text-[var(--faint)]">No stored fonts yet. Upload one above.</div>
      ) : (
        <div className="flex flex-col gap-1.5">
          {library.map((f) => {
            const v = validations[f.id];
            const valid = v ? v.valid : f.valid;
            return (
              <Card key={f.id} className="p-2.5 flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-[12.5px] truncate" style={{ fontFamily: "var(--mono)" }} title={f.postscript_name}>
                    {f.family}{f.style ? ` · ${f.style}` : ""}
                  </span>
                  {valid === true && <Badge tone="ok" className="ml-auto"><CheckCircle2 size={11} /> Valid</Badge>}
                  {valid === false && <Badge tone="danger" className="ml-auto"><XCircle size={11} /> Invalid</Badge>}
                </div>
                <div className="text-[11px] text-[var(--faint)]">{f.glyph_count} glyphs · {f.units_per_em} upm</div>
                {(v?.reasons ?? f.validation_reasons ?? []).map((r, i) => (
                  <div key={i} className="text-[11.5px] text-[var(--danger)] leading-snug">• {issueText(r)}</div>
                ))}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function FontsTab() {
  const { doc, fontRequirements, fontsReady, fontBusy, resolveFonts } = useDoc();

  if (!doc) {
    return (
      <Placeholder
        icon={Type}
        title="Fonts"
        text="Load a document to see which fonts OnPrintShop needs for its editable text blocks."
      />
    );
  }

  const header: ReactNode = (
    <div className="flex items-center gap-2">
      <SectionLabel className="flex items-center gap-1.5"><FileText size={13} /> Required fonts</SectionLabel>
      <Badge tone="neutral">{fontRequirements.length}</Badge>
      {fontsReady
        ? <Badge tone="ok" className="ml-auto"><CheckCircle2 size={11} /> All ready</Badge>
        : <Badge tone="warn" className="ml-auto"><AlertTriangle size={11} /> Export blocked</Badge>}
    </div>
  );

  return (
    <div className="flex flex-col gap-4 p-3">
      {header}
      {fontRequirements.length === 0 ? (
        <div className="text-[12px] text-[var(--faint)]">No font requirements detected for this document.</div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {fontRequirements.map((req) => <RequirementCard key={req.key} req={req} />)}
        </div>
      )}
      <Button
        variant="subtle"
        className={cn("w-full")}
        disabled={fontBusy === "resolve"}
        onClick={() => void resolveFonts()}
      >
        {fontBusy === "resolve" ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />} Re-check fonts
      </Button>

      <div className="border-t border-[var(--border-hair)] pt-3">
        <LibrarySection />
      </div>
    </div>
  );
}
