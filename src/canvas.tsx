// Center canvas: toolbar, artwork stage (live preview or mock), field overlays,
// floating field toolbar, page tabs + legend.
import {
  Eye, SquareDashed, Scissors, Minus, Plus, Maximize2, Scan, Columns2, Square,
  Database, Type as TypeIcon, AlignCenter, Expand, Lock, Combine, Trash2, EyeOff, Settings2,
  AlertTriangle,
} from "lucide-react";
import { IconButton, Select, cn } from "./ui";
import { FIELDS, CARD, type Field } from "./mock";
import { ROLE_LEGEND } from "./roles";
import { useDoc } from "./store";

function CanvasToolbar() {
  return (
    <div className="flex items-center gap-1 h-9 px-2 bg-white border border-[var(--border)] rounded-[var(--radius-control)] shadow-[var(--shadow-card)]">
      <button className="flex items-center gap-1.5 h-7 px-2 rounded-[var(--radius-control)] text-[var(--muted)] hover:bg-black/5">
        <Settings2 size={15} /> <span className="font-semibold">Display</span>
      </button>
      <div className="mx-0.5 h-5 w-px bg-[var(--border-soft)]" />
      <IconButton title="Toggle block overlays" active><Eye size={16} /></IconButton>
      <IconButton title="Toggle PDF trim & bleed boxes"><SquareDashed size={16} /></IconButton>
      <IconButton title="Toggle source cleanup preview"><Scissors size={16} /></IconButton>
      <div className="mx-0.5 h-5 w-px bg-[var(--border-soft)]" />
      <Select value="preset:0.125" className="w-28">
        <option value="off">Safe: Off</option>
        <option value="preset:0.125">Safe: 0.125&quot;</option>
        <option value="preset:0.25">Safe: 0.25&quot;</option>
        <option value="preset:0.375">Safe: 0.375&quot;</option>
        <option value="custom">Custom…</option>
      </Select>
      <div className="mx-0.5 h-5 w-px bg-[var(--border-soft)]" />
      <IconButton title="Zoom out"><Minus size={16} /></IconButton>
      <button className="h-7 px-2 rounded-[var(--radius-control)] text-[12px] font-semibold text-[var(--muted)] hover:bg-black/5">Fit</button>
      <IconButton title="Zoom in"><Plus size={16} /></IconButton>
      <IconButton title="Fit page to viewport"><Maximize2 size={16} /></IconButton>
      <div className="mx-0.5 h-5 w-px bg-[var(--border-soft)]" />
      <IconButton title="Single page view" active><Square size={15} /></IconButton>
      <IconButton title="Side-by-side page view"><Columns2 size={16} /></IconButton>
      <div className="mx-0.5 h-5 w-px bg-[var(--border-soft)]" />
      <button className="flex items-center gap-1.5 h-7 px-2 rounded-[var(--radius-control)] text-[var(--muted)] hover:bg-black/5">
        <Database size={15} /> <span className="font-semibold">Data preview</span>
      </button>
    </div>
  );
}

/* Static mock of the Acura business-card artwork. */
function CardArtwork() {
  return (
    <div className="absolute inset-0 overflow-hidden">
      {/* faint waving-flag background */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(105deg,#e9eef7 0%,#f4f6fb 38%,#fbf2f2 70%,#f7eaea 100%)",
        }}
      />
      <div className="absolute left-0 top-0 h-[55%] w-[46%] opacity-20"
        style={{ background: "repeating-linear-gradient(#c62b2b 0 10px,#fff 10px 20px)" }} />
      <div className="absolute left-0 top-0 h-[30%] w-[26%] bg-[#1b3b8b] opacity-25" />
      {/* content */}
      <div className="absolute left-[35%] top-[14%] right-[11%] text-[#b01f24] font-extrabold tracking-tight leading-none"
        style={{ fontSize: "clamp(14px,2.4vw,30px)" }}>
        FIRST CLASS MOTORS
      </div>
      <div className="absolute left-[35%] top-[25%] right-[11%] text-[#b01f24] font-semibold" style={{ fontSize: "clamp(8px,1.1vw,13px)" }}>
        100 Main Street • Columbia, KY 42728
      </div>
      <div className="absolute left-[30%] top-[40%] text-[#333] font-black tracking-widest" style={{ fontSize: "clamp(12px,1.8vw,22px)" }}>
        ACURA
      </div>
      <div className="absolute left-[63%] top-[50%] text-[#2a2a2a] font-bold" style={{ fontSize: "clamp(9px,1.3vw,16px)" }}>Name Here</div>
      <div className="absolute left-[63%] top-[59%] text-[#555] italic" style={{ fontSize: "clamp(8px,1vw,12px)" }}>Title Here</div>
      <div className="absolute left-[7%] top-[64%] text-[#2a2a2a] font-semibold" style={{ fontSize: "clamp(8px,1vw,12px)" }}>P: 123 456 7890</div>
      <div className="absolute left-[7%] top-[72%] text-[#2a2a2a] font-semibold" style={{ fontSize: "clamp(8px,1vw,12px)" }}>F: 123 456 7895</div>
      <div className="absolute left-[7%] top-[80%] text-[#2a2a2a] font-semibold" style={{ fontSize: "clamp(8px,1vw,12px)" }}>C: 000 000 0000</div>
      <div className="absolute left-[55%] top-[72%] text-[#1b3b8b] font-semibold" style={{ fontSize: "clamp(8px,1vw,12px)" }}>www.firstclasscolor.com</div>
      <div className="absolute left-[55%] top-[80%] text-[#1b3b8b] font-semibold" style={{ fontSize: "clamp(8px,1vw,12px)" }}>name@firstclasscolor.com</div>
    </div>
  );
}

function FloatingFieldToolbar({ field }: { field: Field }) {
  return (
    <div className="absolute -top-11 left-1/2 -translate-x-1/2 z-20 flex items-center gap-0.5 h-9 px-1.5 bg-white border border-[var(--border)] rounded-[var(--radius-control)] shadow-[var(--shadow-float)] whitespace-nowrap">
      <button className="h-7 px-2 text-[12px] font-semibold rounded-[1px] hover:bg-black/5 flex items-center gap-1 max-w-[220px] truncate">
        <TypeIcon size={13} /> {field.font ?? "HelveticaLTStd-BoldCond"}
      </button>
      <div className="mx-0.5 h-5 w-px bg-[var(--border-soft)]" />
      <IconButton title="Decrease size" className="h-6 w-6"><Minus size={14} /></IconButton>
      <span className="text-[12px] font-semibold tabular-nums px-1">{field.size != null ? field.size.toFixed(1) : "15"}</span>
      <IconButton title="Increase size" className="h-6 w-6"><Plus size={14} /></IconButton>
      <div className="mx-0.5 h-5 w-px bg-[var(--border-soft)]" />
      <IconButton title="Cycle alignment" className="h-6 w-6"><AlignCenter size={15} /></IconButton>
      <IconButton title="Expand to safe zone" className="h-6 w-6"><Expand size={15} /></IconButton>
      <IconButton title="Lock position" className="h-6 w-6"><Lock size={14} /></IconButton>
      <IconButton title="Convert to virtual block" className="h-6 w-6"><Combine size={15} /></IconButton>
      <IconButton title="Delete block" className="h-6 w-6"><Trash2 size={14} /></IconButton>
      <div className="mx-0.5 h-5 w-px bg-[var(--border-soft)]" />
      <IconButton title="Hide toolbar" className="h-6 w-6"><EyeOff size={14} /></IconButton>
    </div>
  );
}

function RoleLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 h-auto px-2.5 py-1.5 bg-white border border-[var(--border)] rounded-[var(--radius-control)] shadow-[var(--shadow-card)] text-[11px] text-[var(--muted)]">
      {ROLE_LEGEND.map((l) => (
        <span key={l.label} className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[2px]" style={{ background: l.color }} />
          {l.label}
        </span>
      ))}
    </div>
  );
}

function FieldOverlay({ field, selected, onSelect }: { field: Field; selected: boolean; onSelect: () => void }) {
  // Role color (live mode) with a backward-compatible accent fallback (mock mode).
  const color = field.roleColor ?? "var(--accent)";
  const soft = field.roleSoft ?? "var(--accent-soft)";
  const locked = !!field.locked;
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      title={field.roleLabel ? `${field.roleLabel}${field.roleConfidence != null ? ` · ${Math.round(field.roleConfidence * 100)}%` : ""}` : undefined}
      className={cn(
        "absolute group",
        locked ? "cursor-default" : "cursor-pointer",
        selected ? "z-10" : "z-0",
      )}
      style={{ left: `${field.box.x}%`, top: `${field.box.y}%`, width: `${field.box.w}%`, height: `${field.box.h}%` }}
    >
      <span
        className="absolute inset-0 rounded-[1px]"
        style={{
          borderColor: color,
          borderWidth: selected ? 2 : 1,
          // locked art gets a solid border; everything else dashes until hovered/selected.
          borderStyle: selected || locked ? "solid" : "dashed",
          background: selected ? soft : "transparent",
          opacity: selected || locked ? 1 : 0.7,
        }}
      />
      {/* lock affordance for logo / brand / protected artwork */}
      {locked && (
        <span
          className="absolute -top-1.5 -left-1.5 h-4 w-4 rounded-full text-white flex items-center justify-center shadow"
          style={{ background: color }}
          title="Locked artwork — preserved, not an editable field"
        >
          <Lock size={10} />
        </span>
      )}
      {/* preflight badge */}
      <span className="absolute -top-1.5 -right-1.5 h-4 min-w-4 px-1 rounded-full bg-[var(--danger)] text-white text-[9px] font-bold flex items-center justify-center shadow">
        {field.badge}
      </span>
      {/* font-readiness marker for a text block whose required font is not satisfied */}
      {!locked && (field.fontStatus === "missing" || field.fontStatus === "invalid") && (
        <span
          className="absolute -bottom-1.5 -left-1.5 h-4 w-4 rounded-full text-white flex items-center justify-center shadow"
          style={{ background: field.fontStatus === "invalid" ? "#d23b3b" : "#b4791f" }}
          title={`Font ${field.fontStatus}${(field.fontReasons?.length ?? 0) > 0 ? ` — ${field.fontReasons!.join("; ")}` : ""}`}
        >
          <AlertTriangle size={10} />
        </span>
      )}
      {selected && !locked && (
        <>
          {["-left-1 -top-1", "-right-1 -top-1", "-left-1 -bottom-1", "-right-1 -bottom-1"].map((p) => (
            <span key={p} className={cn("absolute h-2 w-2 bg-white rounded-[1px]", p)} style={{ border: `1px solid ${color}` }} />
          ))}
          <FloatingFieldToolbar field={field} />
        </>
      )}
    </div>
  );
}

export function CanvasStage({ selectedId, onSelect }: { selectedId: string | null; onSelect: (id: string) => void }) {
  const { doc, fields, preview, page, phase, error } = useDoc();
  const live = !!doc;
  const list = live ? fields : FIELDS;
  const pageBox = doc?.pages[page];
  const ratio = pageBox && pageBox.height_pt ? pageBox.width_pt / pageBox.height_pt : 3.63 / 2.13;

  return (
    <div className="flex-1 min-h-0 flex flex-col items-center justify-start overflow-auto bg-[var(--bg-app)] p-4 gap-3">
      <CanvasToolbar />
      {live ? <RoleLegend /> : null}
      {phase === "processing" || phase === "uploading" ? (
        <div className="text-[13px] text-[var(--muted)] mt-6">
          {phase === "uploading" ? "Uploading…" : "Detecting blocks…"}
        </div>
      ) : null}
      {phase === "failed" && error ? (
        <div className="text-[13px] text-[var(--danger)] mt-6 max-w-[480px] text-center">{error}</div>
      ) : null}
      {/* card */}
      <div
        className="relative shadow-[0_6px_24px_rgba(0,0,0,0.18)] bg-white"
        style={{ width: "min(640px,78%)", aspectRatio: `${ratio}` }}
      >
        {live ? (
          preview ? (
            <img src={preview.url} alt="artwork preview" className="absolute inset-0 h-full w-full object-contain" />
          ) : (
            <div className="absolute inset-0 bg-[var(--surface-2)]" />
          )
        ) : (
          <CardArtwork />
        )}
        {list.map((f) => (
          <FieldOverlay key={f.id} field={f} selected={f.id === selectedId} onSelect={() => onSelect(f.id)} />
        ))}
      </div>
    </div>
  );
}

const PT_PER_IN = 72;
function fmtSize(wPt?: number, hPt?: number): string {
  if (!wPt || !hPt) return CARD.trim;
  return `${(wPt / PT_PER_IN).toFixed(2)} × ${(hPt / PT_PER_IN).toFixed(2)} in`;
}

export function CanvasFooter() {
  const { doc, page, setPage } = useDoc();
  const pages = doc?.pages ?? [];
  const count = doc ? doc.page_count : 1;

  return (
    <div className="flex items-center h-9 px-3 bg-white border-t border-[var(--border)] gap-2 text-[12px] overflow-x-auto">
      {doc ? (
        Array.from({ length: count }).map((_, i) => (
          <button
            key={i}
            onClick={() => setPage(i)}
            className={cn(
              "flex items-center gap-1.5 h-6 px-2 rounded-[var(--radius-control)] shrink-0",
              i === page ? "bg-[var(--accent-soft)] text-[var(--accent)] font-semibold" : "text-[var(--muted)] hover:bg-black/5",
            )}
          >
            <Square size={12} /> Page {i + 1}
            <span className="text-[var(--faint)]">({fmtSize(pages[i]?.width_pt, pages[i]?.height_pt)})</span>
          </button>
        ))
      ) : (
        <button className="flex items-center gap-1.5 h-6 px-2 rounded-[var(--radius-control)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold">
          <Square size={12} /> Page 1 <span className="text-[var(--faint)]">({CARD.trim})</span>
        </button>
      )}
      <IconButton title="Show page thumbnails" className="h-6 w-6 shrink-0"><Scan size={14} /></IconButton>
      <div className="ml-auto flex items-center gap-3 text-[var(--muted)] shrink-0">
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#e36a6a]" /> Bleed</span>
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#5b8def]" /> Trim</span>
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#3fb27f]" /> Safe</span>
      </div>
    </div>
  );
}
