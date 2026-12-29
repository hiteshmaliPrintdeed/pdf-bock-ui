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
import { clampRect, MIN_DIM_PT } from "./geometry";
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
  // ── multi-selection (Ctrl+Alt+click adds; Ctrl+A selects the page's editable blocks) ──
  selectedIds: string[];
  toggleSelect: (id: string) => void;
  selectAll: () => void;
  clearSelection: () => void;
  /** Snapshot once → transform the whole blocks array → persist once (batch align / arrange). */
  applyBatchEdit: (fn: (blocks: DetectedBlock[]) => DetectedBlock[]) => void;
  // ── add / duplicate / paste / delete blocks ──
  addBlock: () => void;
  duplicateBlock: (id: string) => void;
  copySelected: () => void;
  pasteClipboard: () => void;
  deleteBlocks: (ids: string[]) => void;
  /** Upload a font file into the library (validated), refresh the library, return the stored asset. */
  uploadLibraryFont: (file: File) => Promise<FontAsset | null>;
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
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const clipboardRef = useRef<DetectedBlock[]>([]);
  // Replace the whole selection with a single (or no) block; keeps selectedId + selectedIds in sync.
  const selectOne = useCallback((id: string | null) => {
    setSelectedId(id);
    setSelectedIds(id ? [id] : []);
  }, []);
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
  const pageRef = useRef(0);
  const selectedIdsRef = useRef<string[]>([]);
  const saveSeqRef = useRef(0);
  useEffect(() => { docRef.current = doc; }, [doc]);
  useEffect(() => { pageRef.current = page; }, [page]);
  useEffect(() => { selectedIdsRef.current = selectedIds; }, [selectedIds]);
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
    selectOne(null);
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
      selectOne(ready.blocks[0]?.id ?? null);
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
    const next = { ...cur, blocks };
    docRef.current = next; // keep ref current so a rapid follow-up edit doesn't read a stale doc
    setDoc(next);
    void persistBlocks(blocks);
  }, [snapshot, persistBlocks]);

  // Batch edit (multi-align / arrange): snapshot once, transform the whole array, persist once — so N
  // blocks change in a single undo entry.
  const applyBatchEdit = useCallback((fn: (blocks: DetectedBlock[]) => DetectedBlock[]) => {
    const cur = docRef.current;
    if (!cur) return;
    snapshot(cur.blocks);
    const blocks = fn(cur.blocks);
    const next = { ...cur, blocks };
    docRef.current = next;
    setDoc(next);
    void persistBlocks(blocks);
  }, [snapshot, persistBlocks]);

  // ── multi-selection helpers ───────────────────────────────────────────────
  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((ids) => {
      const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
      setSelectedId(next.length ? next[next.length - 1] : null);
      return next;
    });
  }, []);

  const selectAll = useCallback(() => {
    const cur = docRef.current;
    if (!cur) return;
    const ids = cur.blocks
      .filter((b) => b.page === pageRef.current
        && !isLockedRole(b.content_role) && !isHiddenRole(b.content_role) && !b.protected)
      .map((b) => b.id);
    setSelectedIds(ids);
    setSelectedId(ids.length ? ids[ids.length - 1] : null);
  }, []);

  const clearSelection = useCallback(() => selectOne(null), [selectOne]);

  // ── add / duplicate / paste / delete ──────────────────────────────────────
  // A fresh editable text block cloned from `src` (copy/paste) or defaulted (add). New id, no
  // text_class (backend cleanup skips it — it has no baked placeholder art behind it).
  const makeBlock = useCallback((names: Set<string>, pageIdx: number, pageW: number, pageH: number,
                                 src?: DetectedBlock): DetectedBlock => {
    const uniqueName = (base: string) => {
      const clean = (base || "field").replace(/[^A-Za-z0-9_]/g, "_");
      if (!names.has(clean)) return clean;
      if (!names.has(`${clean}_copy`)) return `${clean}_copy`;
      for (let i = 2; ; i++) if (!names.has(`${clean}_copy_${i}`)) return `${clean}_copy_${i}`;
    };
    const name = uniqueName(src ? src.name : "new_field");
    names.add(name);
    const rawRect = src
      ? { x: src.rect.x + 10, y: src.rect.y + 10, w: src.rect.w, h: src.rect.h }
      : { x: pageW / 2 - 90, y: pageH / 2 - 12, w: 180, h: Math.max(MIN_DIM_PT, 24) };
    const rect = clampRect(rawRect, pageW || rawRect.w, pageH || rawRect.h);
    return {
      id: crypto.randomUUID(),
      name,
      kind: src?.kind ?? "text",
      page: pageIdx,
      rect,
      text: src?.text ?? "",
      font: src?.font ?? null,
      size: src?.size ?? 12,
      color: src?.color ?? null,
      align: src?.align ?? "left",
      fitting: src?.fitting ?? "asis",
      rotation: src?.rotation ?? 0,
      exported: true,
      confidence: 1,
      source: "vector",
      issues: [],
      cleanup: null,
      content_role: "dynamic_text",
      role_confidence: 1,
      protected: false,
      editable: true,
      detected_role: "dynamic_text",
      role_overridden: false,
      requires_review: false,
      review_reasons: [],
    };
  }, []);

  const insertBlocks = useCallback((srcs: (DetectedBlock | undefined)[]) => {
    const cur = docRef.current;
    if (!cur) return;
    const pageIdx = pageRef.current;
    const pb = cur.pages[pageIdx];
    const names = new Set(cur.blocks.map((b) => b.name));
    const created = srcs.map((s) => makeBlock(names, pageIdx, pb?.width_pt ?? 0, pb?.height_pt ?? 0, s));
    if (created.length === 0) return;
    snapshot(cur.blocks);
    const blocks = [...cur.blocks, ...created];
    const next = { ...cur, blocks };
    docRef.current = next;
    setDoc(next);
    void persistBlocks(blocks);
    const last = created[created.length - 1].id;
    setSelectedIds(created.map((b) => b.id));
    setSelectedId(last);
  }, [makeBlock, snapshot, persistBlocks]);

  const addBlock = useCallback(() => insertBlocks([undefined]), [insertBlocks]);
  const duplicateBlock = useCallback((id: string) => {
    const cur = docRef.current;
    const src = cur?.blocks.find((b) => b.id === id);
    if (src) insertBlocks([src]);
  }, [insertBlocks]);
  const copySelected = useCallback(() => {
    const cur = docRef.current;
    if (!cur) return;
    const ids = new Set(selectedIdsRef.current);
    clipboardRef.current = cur.blocks.filter((b) => ids.has(b.id)).map((b) => ({ ...b }));
  }, []);
  const pasteClipboard = useCallback(() => {
    if (clipboardRef.current.length) insertBlocks(clipboardRef.current);
  }, [insertBlocks]);

  const deleteBlocks = useCallback((ids: string[]) => {
    const cur = docRef.current;
    if (!cur || ids.length === 0) return;
    const drop = new Set(ids);
    snapshot(cur.blocks);
    const blocks = cur.blocks.filter((b) => !drop.has(b.id));
    const next = { ...cur, blocks };
    docRef.current = next;
    setDoc(next);
    void persistBlocks(blocks);
    selectOne(null);
  }, [snapshot, persistBlocks, selectOne]);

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
    if (!cur) return;
    // Keep the selection confined to the visible page: drop any selected block that lives elsewhere,
    // so a batch move/align can never touch a block on another page (safeguard 7).
    const onPage = new Set(cur.blocks.filter((b) => b.page === p).map((b) => b.id));
    setSelectedIds((ids) => ids.filter((id) => onPage.has(id)));
    setSelectedId((id) => (id && onPage.has(id) ? id : null));
  }, []);

  // Global Undo/Redo keyboard shortcuts (ignored while typing in a field).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if (k === "y") { e.preventDefault(); redo(); }
      else if (k === "a") { if (docRef.current) { e.preventDefault(); selectAll(); } }
      else if (k === "c") { if (selectedIdsRef.current.length) { e.preventDefault(); copySelected(); } }
      else if (k === "v") { if (clipboardRef.current.length) { e.preventDefault(); pasteClipboard(); } }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo, selectAll, copySelected, pasteClipboard]);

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

  // Upload a font file into the library (for the block font picker). Validates format + size, gates on
  // the server's validation, refreshes the library, and returns the stored asset (or null on failure).
  const uploadLibraryFont = useCallback(async (file: File): Promise<FontAsset | null> => {
    const ok = /\.(ttf|otf)$/i.test(file.name);
    if (!ok) { setError("Font must be a .ttf or .otf file."); return null; }
    if (file.size > 5 * 1024 * 1024) { setError("Font file is too large (max 5 MB)."); return null; }
    setFontBusy("upload");
    try {
      const created = await createFont(file.name);
      const put = await fetch(created.upload.url, { method: "PUT", body: file });
      if (!put.ok) throw new Error(`font upload failed (${put.status})`);
      const asset = await registerFont(created.font_id);
      if (!asset.valid) {
        setError(`Font rejected: ${(asset.validation_reasons ?? ["invalid font"]).join("; ")}`);
        return null;
      }
      const lib = await listFonts();
      setFontLibrary(lib);
      if (docRef.current) { try { setDoc(await apiResolveFonts(docRef.current.id)); } catch { /* keep */ } }
      return asset;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return null;
    } finally {
      setFontBusy(null);
    }
  }, []);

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
    selectedId, setSelectedId: selectOne, upload, updateField,
    selectedIds, toggleSelect, selectAll, clearSelection, applyBatchEdit,
    addBlock, duplicateBlock, copySelected, pasteClipboard, deleteBlocks, uploadLibraryFont,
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
