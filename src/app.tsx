import { useEffect, useState } from "react";
import { TopBar, FileTabBar, IconRail, SectionTabs } from "./chrome";
import { CanvasStage, CanvasFooter } from "./canvas";
import { FieldsPanel, PdfPrepPanel, FileInfoPanel, RecordsPanel, ProofPanel } from "./panels";
import { Inspector } from "./inspector";
import { Compare } from "./compare";
import { Button, IconButton, Card, SectionLabel, Badge, Select, SegmentedControl } from "./ui";
import {
  FIELDS, NOT_READY, PAGE_BOXES, FONTS_USED, type SectionId,
} from "./mock";
import { useDoc } from "./store";
import {
  ArrowRightCircle, Share2, Send, FileSpreadsheet, Ruler, GitCompare, BadgeCheck, Download,
  PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen,
} from "lucide-react";

/* Thin always-visible strip that hides/shows the adjacent side panel. */
function Collapser({ open, onClick, side }: { open: boolean; onClick: () => void; side: "left" | "right" }) {
  const Icon = side === "left" ? (open ? PanelLeftClose : PanelLeftOpen) : (open ? PanelRightClose : PanelRightOpen);
  return (
    <button
      onClick={onClick}
      title={open ? "Hide panel" : "Show panel"}
      aria-label={open ? "Hide panel" : "Show panel"}
      className="shrink-0 w-5 flex items-center justify-center bg-[var(--surface-2)] border-x border-[var(--border)] text-[var(--muted)] hover:bg-black/5"
    >
      <Icon size={15} />
    </button>
  );
}

/* ── Right rails for the non-Fields sections ──────────────────────────── */
function RailHead({ title, count }: { title: string; count?: number | string }) {
  return (
    <div className="flex items-center gap-2 px-3 h-10 border-b border-[var(--border-hair)]">
      <span className="font-bold text-[14px]">{title}</span>
      {count !== undefined && <span className="ml-auto text-[var(--faint)] text-[12px]">{count}</span>}
    </div>
  );
}

function RightRail({ children, head }: { children: React.ReactNode; head: React.ReactNode }) {
  return (
    <aside className="w-[320px] shrink-0 bg-white border-l border-[var(--border)] flex flex-col">
      {head}
      <div className="flex-1 min-h-0 overflow-y-auto">{children}</div>
    </aside>
  );
}

function NotReadyRail() {
  return (
    <RightRail head={<RailHead title="Not ready" count={NOT_READY.length} />}>
      <div className="divide-y divide-[var(--border-hair)]">
        {NOT_READY.map((n) => (
          <div key={n.id} className="flex gap-2 px-3 py-2.5 hover:bg-[var(--surface-2)]">
            <span className="mt-1 h-2 w-2 rounded-full bg-[var(--danger)] shrink-0" />
            <div className="min-w-0">
              <div className="text-[12.5px] font-semibold" style={{ fontFamily: n.kind === "field" ? "var(--mono)" : undefined }}>{n.name}</div>
              <div className="text-[11.5px] text-[var(--muted)] leading-snug">{n.msg}</div>
              <button className="mt-1 text-[11.5px] font-semibold text-[var(--accent)] flex items-center gap-1">
                <ArrowRightCircle size={12} /> Open the field
              </button>
            </div>
          </div>
        ))}
      </div>
    </RightRail>
  );
}

function FileMetaRail() {
  return (
    <RightRail head={<RailHead title="Page 1" />}>
      <div className="p-3 flex flex-col gap-3">
        <div>
          <SectionLabel className="mb-1.5">Boxes</SectionLabel>
          <Card className="divide-y divide-[var(--border-hair)]">
            {PAGE_BOXES.map((b) => (
              <div key={b.name} className="flex items-center justify-between px-3 py-1.5 text-[12.5px]">
                <span className="text-[var(--muted)]">{b.name}</span>
                <span style={{ fontFamily: "var(--mono)" }}>{b.value}</span>
              </div>
            ))}
          </Card>
        </div>
        <div>
          <SectionLabel className="mb-1.5">Pictures</SectionLabel>
          <Card className="flex items-center justify-between px-3 py-2 text-[12.5px]">
            <span style={{ fontFamily: "var(--mono)" }}>p_image_001</span>
            <span className="text-[var(--muted)]">300 ppi</span>
          </Card>
        </div>
        <div>
          <SectionLabel className="mb-1.5">Fonts</SectionLabel>
          <Card className="px-3 py-2">
            {FONTS_USED.map((f) => (
              <div key={f.name} className="flex items-center justify-between text-[12.5px]">
                <span style={{ fontFamily: "var(--mono)" }}>{f.name}</span>
                <Badge tone="neutral">{f.note}</Badge>
              </div>
            ))}
          </Card>
        </div>
      </div>
    </RightRail>
  );
}

function BeforeItGoesOutRail() {
  return (
    <RightRail head={<RailHead title="Before it goes out" />}>
      <div className="p-3 flex flex-col gap-3">
        <Card className="p-3">
          <div className="text-[12.5px] text-[var(--muted)] mb-2">Not shared for approval yet</div>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="default"><Share2 size={14} /> Share for approval</Button>
            <Button variant="primary"><Send size={14} /> Let it go out</Button>
          </div>
        </Card>
        <Card className="p-3">
          <SectionLabel className="mb-2 flex items-center gap-1.5"><FileSpreadsheet size={13} /> Proof sheet</SectionLabel>
          <label className="text-[12px] text-[var(--muted)]">Sample size</label>
          <Select value="12" className="w-full mt-1 mb-2"><option value="12">12</option><option value="24">24</option></Select>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="default">Make the sheet</Button>
            <Button variant="subtle" disabled>Share</Button>
          </div>
        </Card>
        <Card className="p-3 flex items-center gap-2">
          <Ruler size={14} className="text-[var(--faint)]" />
          <span className="font-semibold">OnPrintShop sizes</span>
          <span className="ml-auto text-[11px] text-[var(--faint)]">Preview only</span>
        </Card>
        <Button variant="subtle" className="w-full">Preview the sizes</Button>
      </div>
    </RightRail>
  );
}

function VersionsRail() {
  return (
    <RightRail head={<RailHead title="Versions" />}>
      <div className="p-3 flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[11px] text-[var(--faint)] uppercase font-semibold">From</label>
            <Select value="v1" className="w-full mt-1"><option value="v1">v1 · initial</option></Select>
          </div>
          <div>
            <label className="text-[11px] text-[var(--faint)] uppercase font-semibold">To</label>
            <Select value="v2" className="w-full mt-1"><option value="v2">v2 · current</option></Select>
          </div>
        </div>
        <SegmentedControl
          value="overlay"
          options={[{ value: "overlay", label: "Overlay" }, { value: "pixel", label: "Pixel difference" }]}
        />
        <Button variant="default" className="w-full"><GitCompare size={14} /> Compare this page</Button>

        <div className="border-t border-[var(--border-hair)] pt-3">
          <SectionLabel className="mb-1.5">Decisions</SectionLabel>
          <div className="text-[12px] text-[var(--faint)]">No decisions recorded yet.</div>
        </div>

        <Card className="p-3">
          <SectionLabel className="mb-2 flex items-center gap-1.5"><BadgeCheck size={13} /> Certificate</SectionLabel>
          <label className="text-[12px] text-[var(--muted)]">Version</label>
          <Select value="v2" className="w-full mt-1 mb-2"><option value="v2">v2 · current</option></Select>
          <Button variant="subtle" className="w-full"><Download size={14} /> Download certificate</Button>
        </Card>

        <Button variant="primary" className="w-full">Publish to GraphX</Button>
      </div>
    </RightRail>
  );
}

/* ── App shell ────────────────────────────────────────────────────────── */
export function App() {
  const [section, setSection] = useState<SectionId>("fields");
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const { doc, allFields, selectedId, setSelectedId } = useDoc();
  const list = doc ? allFields : FIELDS;
  const selectedField = list.find((f) => f.id === selectedId) ?? null;
  // A new scratch document opens on the Fields section, where Add block and its hint live.
  const scratchId = doc?.origin === "scratch" ? doc.id : null;
  useEffect(() => {
    if (scratchId) { setSection("fields"); setRightOpen(true); }
  }, [scratchId]);

  const leftPanel =
    section === "fields" ? <FieldsPanel selectedId={selectedId} onSelect={setSelectedId} /> :
    section === "pdfprep" ? <PdfPrepPanel /> :
    section === "fileinfo" ? <FileInfoPanel /> :
    section === "records" ? <RecordsPanel /> :
    <ProofPanel />;

  const rightRail =
    section === "fields" ? <Inspector field={selectedField} /> :
    section === "pdfprep" ? <NotReadyRail /> :
    section === "fileinfo" ? <FileMetaRail /> :
    section === "records" ? <BeforeItGoesOutRail /> :
    <VersionsRail />;

  return (
    <div className="h-screen w-screen flex flex-col bg-[var(--bg-app)] text-[var(--text)] overflow-hidden">
      <TopBar />
      <FileTabBar />
      <div className="flex-1 min-h-0 flex">
        <IconRail />
        {/* left column: section tabs + panel (collapsible) */}
        {leftOpen && (
          <div className="w-[380px] shrink-0 flex flex-col border-r border-[var(--border)] bg-white">
            <SectionTabs active={section} onChange={setSection} />
            <div className="flex-1 min-h-0">{leftPanel}</div>
          </div>
        )}
        <Collapser side="left" open={leftOpen} onClick={() => setLeftOpen((v) => !v)} />
        {/* center */}
        <div className="flex-1 min-w-0 flex flex-col bg-[var(--bg-app)]">
          <CanvasStage />
          <CanvasFooter />
        </div>
        {/* right (collapsible) */}
        <Collapser side="right" open={rightOpen} onClick={() => setRightOpen((v) => !v)} />
        {rightOpen && rightRail}
      </div>
      <Compare />
    </div>
  );
}
