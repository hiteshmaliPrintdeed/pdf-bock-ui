// Live document state: upload a file, poll the backend, map DetectedBlock[] to
// the UI's Field shape, drive block edits + export. When no document is loaded
// the UI falls back to the static mock so the shell still demos.
import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode,
} from "react";
import {
  uploadDocument, waitForDocument, getDocument, saveBlocks, startExport, waitForExport,
  reclassifyBlock, resetBlock, colorToCss,
  resolveFonts as apiResolveFonts, assignFont as apiAssignFont, createFont, registerFont, listFonts,
  type DocumentView, type DetectedBlock, type BlockRolePatch, type ExportBlockedPayload,
  type FontRequirement, type FontAsset, type PreviewVariant,
} from "./api";
import { ROLE_META, blockPaint, isLockedRole, isHiddenRole } from "./roles";
import type { Field } from "./mock";

export type PageView = "single" | "split";
const HISTORY_LIMIT = 50;

type DocPhase = "idle" | "uploading" | "processing" | "ready" | "failed";
type ExportPhase = "idle" | "running" | "ready" | "failed";
export type InspectorTab = "field" | "cleanup" | "preview" | "fonts";

function blockToField(
  b: DetectedBlock,
  page: { width_pt: number; height_pt: number } | undefined,
  badge: number,
  fontReq?: FontRequirement,
): Field {
  const pw = page?.width_pt || 1;
  const ph = page?.height_pt || 1;
  const paint = blockPaint(b);
  const meta = ROLE_META[b.content_role];
  return {
    id: b.id,
    name: b.name,
    kind: b.kind === "image" ? "image" : "textline",
    kindLabel: b.kind === "image" ? "Picture" : "Text line",
    value: b.text ?? "",
    exported: b.exported,
    issues: b.issues.length,
    badge,
    box: {
      x: (b.rect.x / pw) * 100,
      y: (b.rect.y / ph) * 100,
      w: (b.rect.w / pw) * 100,
      h: (b.rect.h / ph) * 100,
    },
    rectPt: { x: b.rect.x, y: b.rect.y, w: b.rect.w, h: b.rect.h },
    font: b.font,
    size: b.size,
    align: b.align,
    fitting: b.fitting,
    color: colorToCss(b.color),
    confidence: b.confidence,
    page: b.page,
    issueList: b.issues,
    // content-role classification
    role: b.content_role,
    roleLabel: meta?.label ?? b.content_role,
    roleColor: paint.color,
    roleSoft: paint.soft,
    roleConfidence: b.role_confidence,
    detectedRole: b.detected_role,
    roleOverridden: b.role_overridden,
    requiresReview: b.requires_review,
    reviewReasons: b.review_reasons ?? [],
    protectedBlock: b.protected,
    editable: b.editable,
    locked: isLockedRole(b.content_role) || b.protected,
    hiddenRole: isHiddenRole(b.content_role),
    cleanup: b.cleanup,
    fontStatus: fontReq?.status,
    fontReasons: fontReq?.reasons,
  };
}

export interface DocStore {
  phase: DocPhase;
  doc: DocumentView | null;
  error: string | null;
  page: number;
  setPage: (p: number) => void;
  fields: Field[]; // for the current page
  allFields: Field[];
  preview: { url: string; width_px: number; height_px: number } | null;
  selectedId: string | null;
  setSelectedId: (id: string | null) => void;
  upload: (file: File) => Promise<void>;
  updateField: (id: string, patch: Partial<DetectedBlock>) => void;
  reclassify: (id: string, patch: BlockRolePatch) => Promise<void>;
  resetRole: (id: string) => Promise<void>;
  refresh: () => Promise<void>;
  roleBusyId: string | null;
  save: () => Promise<void>;
  saving: boolean;
  exportPhase: ExportPhase;
  exportUrl: string | null;
  exportBlocked: ExportBlockedPayload | null;
  clearExportBlocked: () => void;
  doExport: () => Promise<void>;
  compareOpen: boolean;
  setCompareOpen: (v: boolean) => void;
  // ── fonts ──
  fontRequirements: FontRequirement[];
  fontLibrary: FontAsset[];
  fontsReady: boolean;
  fontsBlocking: FontRequirement[];
  fontBusy: string | null;
  resolveFonts: () => Promise<void>;
  assignFont: (reqKey: string, fontId: string) => Promise<void>;
  uploadFont: (file: File, reqKey?: string) => Promise<void>;
  // ── inspector tab (lifted so the banner / block chips can jump to Fonts) ──
  inspectorTab: InspectorTab;
  setInspectorTab: (t: InspectorTab) => void;
  // ── block geometry editing (move / resize / size / align / fitting) ──
  /** During a drag, call `updateField({ rect })` live; on release call this with the pre-drag blocks. */
  commitGeometry: (before: DetectedBlock[]) => void;
  /** Snapshot → patch one block → persist (single-shot edits: size, align, fitting, place, numeric). */
  applyFieldEdit: (id: string, patch: Partial<DetectedBlock>) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  // ── canvas view state ──
  zoom: number;
  setZoom: (z: number) => void;
  showOverlays: boolean;
  setShowOverlays: (v: boolean) => void;
  previewVariant: PreviewVariant;
  setPreviewVariant: (v: PreviewVariant) => void;
  safeMarginIn: number | null;
  setSafeMarginIn: (v: number | null) => void;
  pageView: PageView;
  setPageView: (v: PageView) => void;
}

const Ctx = createContext<DocStore | null>(null);

export function DocProvider({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<DocPhase>("idle");
  const [doc, setDoc] = useState<DocumentView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [exportPhase, setExportPhase] = useState<ExportPhase>("idle");
  const [exportUrl, setExportUrl] = useState<string | null>(null);
  const [exportBlocked, setExportBlocked] = useState<ExportBlockedPayload | null>(null);
  const [roleBusyId, setRoleBusyId] = useState<string | null>(null);
  const [compareOpen, setCompareOpen] = useState(false);
  const [fontBusy, setFontBusy] = useState<string | null>(null);
  const [fontLibrary, setFontLibrary] = useState<FontAsset[]>([]);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("field");
  // ── canvas view state ──
  const [zoom, setZoom] = useState(1);
  const [showOverlays, setShowOverlays] = useState(true);
  // Default to the cleaned substrate so the editor backdrop has no baked placeholder text — moving a
  // block then leaves no "shadow" of the old text. Falls back to original until the substrate is ready.
  const [previewVariant, setPreviewVariant] = useState<PreviewVariant>("cleaned");
  const [safeMarginIn, setSafeMarginIn] = useState<number | null>(0.125);
  const [pageView, setPageView] = useState<PageView>("single");
  // ── undo/redo: snapshots of doc.blocks, newest last ──
  const [history, setHistory] = useState<DetectedBlock[][]>([]);
  const [future, setFuture] = useState<DetectedBlock[][]>([]);
  // Freshest doc / history for actions that must read the latest state outside React's async updates,
  // and a monotonic save id so a slow older PUT can't flip UI state over a newer save.
  const docRef = useRef<DocumentView | null>(null);
  const historyRef = useRef<DetectedBlock[][]>([]);
  const futureRef = useRef<DetectedBlock[][]>([]);
  const saveSeqRef = useRef(0);
  useEffect(() => { docRef.current = doc; }, [doc]);
  useEffect(() => { historyRef.current = history; }, [history]);
  useEffect(() => { futureRef.current = future; }, [future]);
  // Load the stored font library once so the block toolbar's font picker has options to choose from.
  useEffect(() => {
    let alive = true;
    listFonts().then((fs) => alive && setFontLibrary(fs)).catch(() => {});
    return () => { alive = false; };
  }, []);

  const upload = useCallback(async (file: File) => {
    setError(null);
    setExportPhase("idle");
    setExportUrl(null);
    setExportBlocked(null);
    setPhase("uploading");
    setDoc(null);
    setSelectedId(null);
    setPage(0);
    setHistory([]);
    setFuture([]);
    setPreviewVariant("cleaned");
    try {
      const id = await uploadDocument(file);
      setPhase("processing");
      const ready = await waitForDocument(id, (d) => setDoc(d));
      setDoc(ready);
      if (ready.status === "failed") {
        setPhase("failed");
        setError(ready.error ?? "processing failed");
        return;
      }
      setPhase("ready");
      setSelectedId(ready.blocks[0]?.id ?? null);
    } catch (e) {
      setPhase("failed");
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  const updateField = useCallback((id: string, patch: Partial<DetectedBlock>) => {
    setDoc((prev) => {
      if (!prev) return prev;
      return { ...prev, blocks: prev.blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)) };
    });
  }, []);

  // Reclassify a block's content role (and/or editable/protected). The PATCH
  // returns the whole updated document, so we swap it in wholesale.
  const reclassify = useCallback(async (id: string, patch: BlockRolePatch) => {
    if (!doc) return;
    setRoleBusyId(id);
    try {
      const updated = await reclassifyBlock(doc.id, id, patch);
      setDoc(updated);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setRoleBusyId(null);
    }
  }, [doc]);

  // Reset a block back to its detected_role.
  const resetRole = useCallback(async (id: string) => {
    if (!doc) return;
    setRoleBusyId(id);
    try {
      const updated = await resetBlock(doc.id, id);
      setDoc(updated);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setRoleBusyId(null);
    }
  }, [doc]);

  // Re-fetch the document from the server, discarding unsaved local edits (Undo).
  const refresh = useCallback(async () => {
    if (!doc) return;
    try {
      const fresh = await getDocument(doc.id);
      setDoc(fresh);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [doc]);

  const clearExportBlocked = useCallback(() => setExportBlocked(null), []);

  // Persist a block list with a monotonic save id: PUT replaces all blocks (latest-wins), and a stale
  // completed save (a newer edit already fired) must not own the saving/error UI.
  const persistBlocks = useCallback(async (blocks: DetectedBlock[]) => {
    const cur = docRef.current;
    if (!cur) return;
    const seq = ++saveSeqRef.current;
    setSaving(true);
    try {
      await saveBlocks(cur.id, blocks);
    } catch (e) {
      if (seq === saveSeqRef.current) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (seq === saveSeqRef.current) setSaving(false);
    }
  }, []);

  const save = useCallback(async () => {
    if (docRef.current) await persistBlocks(docRef.current.blocks);
  }, [persistBlocks]);

  // Push the pre-edit blocks onto the undo stack and drop the redo stack.
  const snapshot = useCallback((before: DetectedBlock[]) => {
    setHistory((h) => [...h, before].slice(-HISTORY_LIMIT));
    setFuture([]);
  }, []);

  // Drag/resize: the overlay already mutated rect live via updateField; on release snapshot the
  // pre-drag blocks and persist the current (final) geometry.
  const commitGeometry = useCallback((before: DetectedBlock[]) => {
    snapshot(before);
    if (docRef.current) void persistBlocks(docRef.current.blocks);
  }, [snapshot, persistBlocks]);

  // Single-shot edit (size, align, fitting, place, numeric X/Y/W/H): snapshot → patch → persist.
  const applyFieldEdit = useCallback((id: string, patch: Partial<DetectedBlock>) => {
    const cur = docRef.current;
    if (!cur) return;
    snapshot(cur.blocks);
    const blocks = cur.blocks.map((b) => (b.id === id ? { ...b, ...patch } : b));
    setDoc({ ...cur, blocks });
    void persistBlocks(blocks);
  }, [snapshot, persistBlocks]);

  const undo = useCallback(() => {
    const cur = docRef.current;
    const h = historyRef.current;
    if (!cur || h.length === 0) return;
    const prevBlocks = h[h.length - 1];
    setHistory(h.slice(0, -1));
    setFuture([cur.blocks, ...futureRef.current].slice(0, HISTORY_LIMIT));
    setDoc({ ...cur, blocks: prevBlocks });
    void persistBlocks(prevBlocks);
  }, [persistBlocks]);

  const redo = useCallback(() => {
    const cur = docRef.current;
    const f = futureRef.current;
    if (!cur || f.length === 0) return;
    const nextBlocks = f[0];
    setFuture(f.slice(1));
    setHistory([...historyRef.current, cur.blocks].slice(-HISTORY_LIMIT));
    setDoc({ ...cur, blocks: nextBlocks });
    void persistBlocks(nextBlocks);
  }, [persistBlocks]);

  // Switch page; clear a selection that lives on another page (per-page selection validity).
  const setPageSafe = useCallback((p: number) => {
    setPage(p);
    const cur = docRef.current;
    if (cur && selectedId) {
      const b = cur.blocks.find((x) => x.id === selectedId);
      if (b && b.page !== p) setSelectedId(null);
    }
  }, [selectedId]);

  // Global Undo/Redo keyboard shortcuts (ignored while typing in a field).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if (k === "y") { e.preventDefault(); redo(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);

  const doExport = useCallback(async () => {
    if (!doc) return;
    setExportPhase("running");
    setExportUrl(null);
    setExportBlocked(null);
    try {
      await saveBlocks(doc.id, doc.blocks); // persist edits before exporting
      const res = await startExport(doc.id);
      if (!res.ok) {
        // 409: blocks still need review — surface the blocked payload.
        setExportBlocked(res.blocked);
        setExportPhase("failed");
        setError(res.blocked.error);
        return;
      }
      const job = await waitForExport(res.job_id);
      if (job.status === "ready" && job.download_url) {
        setExportPhase("ready");
        setExportUrl(job.download_url);
      } else {
        setExportPhase("failed");
        setError(job.error ?? "export failed");
      }
    } catch (e) {
      setExportPhase("failed");
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [doc]);

  // Re-run font resolution against the current library; swap in the updated doc.
  const resolveFonts = useCallback(async () => {
    if (!doc) return;
    setFontBusy("resolve");
    try {
      const updated = await apiResolveFonts(doc.id);
      setDoc(updated);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setFontBusy(null);
    }
  }, [doc]);

  // Staff override: bind a library/uploaded font to a requirement.
  const assignFont = useCallback(async (reqKey: string, fontId: string) => {
    if (!doc) return;
    setFontBusy(reqKey);
    try {
      const updated = await apiAssignFont(doc.id, reqKey, fontId);
      setDoc(updated);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setFontBusy(null);
    }
  }, [doc]);

  // Upload a full font via the presigned S3 flow, then auto-resolve requirements.
  const uploadFont = useCallback(async (file: File, reqKey?: string) => {
    if (!doc) return;
    setFontBusy(reqKey ?? "upload");
    try {
      const created = await createFont(file.name);
      const put = await fetch(created.upload.url, { method: "PUT", body: file });
      if (!put.ok) throw new Error(`font upload PUT -> ${put.status}`);
      await registerFont(created.font_id);
      const updated = await apiResolveFonts(doc.id);
      setDoc(updated);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setFontBusy(null);
    }
  }, [doc]);

  const fontRequirements = useMemo(() => doc?.font_requirements ?? [], [doc]);
  const fontsReady = useMemo(() => (doc ? (doc.fonts_ready ?? true) : true), [doc]);
  const fontsBlocking = useMemo(
    () => fontRequirements.filter((r) => r.status !== "satisfied"),
    [fontRequirements],
  );

  const allFields = useMemo(() => {
    if (!doc) return [];
    // Map each block id to the requirement that owns it, for per-block font status.
    const reqByBlock = new Map<string, FontRequirement>();
    for (const req of doc.font_requirements ?? []) {
      for (const bid of req.block_ids) reqByBlock.set(bid, req);
    }
    return doc.blocks.map((b, i) => blockToField(b, doc.pages[b.page], i + 1, reqByBlock.get(b.id)));
  }, [doc]);

  const fields = useMemo(() => allFields.filter((f) => f.page === page), [allFields, page]);

  const preview = useMemo(() => {
    if (!doc) return null;
    const pv = doc.preview_urls.find((p) => p.page === page);
    return pv ? { url: pv.url, width_px: pv.width_px, height_px: pv.height_px } : null;
  }, [doc, page]);

  const value: DocStore = {
    phase, doc, error, page, setPage: setPageSafe, fields, allFields, preview,
    selectedId, setSelectedId, upload, updateField,
    reclassify, resetRole, refresh, roleBusyId, save, saving,
    exportPhase, exportUrl, exportBlocked, clearExportBlocked, doExport,
    compareOpen, setCompareOpen,
    fontRequirements, fontLibrary, fontsReady, fontsBlocking, fontBusy,
    resolveFonts, assignFont, uploadFont,
    inspectorTab, setInspectorTab,
    commitGeometry, applyFieldEdit, undo, redo,
    canUndo: history.length > 0, canRedo: future.length > 0,
    zoom, setZoom, showOverlays, setShowOverlays,
    previewVariant, setPreviewVariant, safeMarginIn, setSafeMarginIn,
    pageView, setPageView,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useDoc(): DocStore {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useDoc must be used within DocProvider");
  return ctx;
}
