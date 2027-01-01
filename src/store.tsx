// Live document state: upload a file, poll the backend, map DetectedBlock[] to
// the UI's Field shape, drive block edits + export. When no document is loaded
// the UI falls back to the static mock so the shell still demos.
import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode,
} from "react";
import {
  uploadDocument, waitForDocument, getDocument, saveBlocks, startExport, waitForExport,
  reclassifyBlock, resetBlock, colorToCss, createBlankDocument, resolveShadowSuggestion, attachShadowSource,
  attachArtworkPdf, findPictureText,
  resolveFonts as apiResolveFonts, assignFont as apiAssignFont, createFont, registerFont, listFonts,
  type DocumentView, type DetectedBlock, type BlockRolePatch, type ExportBlockedPayload,
  type FontRequirement, type FontAsset, type PreviewVariant, type BlankDocumentSpec,
  type TextShadow, type PageBox, type Color, type Rect,
} from "./api";
import { ROLE_META, blockPaint, isLockedRole, isHiddenRole, shadowLayerIds } from "./roles";
import { clampRect, safeRect, trimRectPt, MIN_DIM_PT } from "./geometry";
import type { Field, FieldShadow } from "./mock";

/** Shadow a block gets when none was set before: black, 1pt right/down, 50% opacity. */
export const DEFAULT_SHADOW: TextShadow = {
  enabled: true,
  color: { space: "rgb", values: [0, 0, 0] },
  offset_x: 1,
  offset_y: 1,
  opacity: 0.5,
  blur: 0,
  source: "manual",
  source_detail: null,
  confidence: 1,
};

/** CSS rgba() for a backend color with an alpha applied. */
export function colorToRgba(c: Color | null | undefined, alpha: number): string {
  const css = colorToCss(c);
  const a = Math.max(0, Math.min(1, alpha));
  const m = css.match(/rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/i);
  if (m) return `rgba(${m[1]}, ${m[2]}, ${m[3]}, ${a})`;
  const n = parseInt(css.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

function shadowToField(s: TextShadow | null | undefined): FieldShadow | null {
  if (!s) return null;
  return {
    enabled: s.enabled,
    color: colorToCss(s.color),
    rgba: colorToRgba(s.color, s.opacity),
    offsetX: s.offset_x,
    offsetY: s.offset_y,
    opacity: s.opacity,
    blur: s.blur ?? 0,
    source: s.source,
    sourceDetail: s.source_detail ?? null,
    confidence: s.confidence,
  };
}

/** True when `b` holds an unreviewed medium-confidence shadow suggestion (a copy block still awaits review). */
export function hasShadowSuggestion(b: DetectedBlock, blocks: DetectedBlock[]): boolean {
  const s = b.shadow;
  if (!s || s.enabled || s.source !== "detected" || s.confidence >= 0.8) return false;
  return blocks.some((c) => c.shadow_of === b.id && c.requires_review && (c.review_reasons ?? []).includes("possible_shadow"));
}

/**
 * The font name a new block gets from a library font so the export font gate resolves it: the
 * PostScript name matches by identity; a bare family resolves to style "regular", so a non-regular
 * style is spelled `Family-Style`.
 */
export function libraryFontName(fa: FontAsset): string {
  return fa.postscript_name
    || (fa.style && fa.style.toLowerCase() !== "regular" ? `${fa.family}-${fa.style}` : fa.family);
}

/** Issue tag of a picture found in the artwork: it says what the block is, not that something is wrong. */
const PICTURE_TAG = "review_image";

/** What the cleaned backdrop depends on: which fields are taken out of the artwork, and what is protected. */
function cleanupKey(blocks: DetectedBlock[]): string {
  return blocks.map((b) => `${b.id}${b.exported ? "+" : "-"}${b.protected ? "p" : ""}`).sort().join();
}

/** Blocks a shadow may be applied to: unlocked, unprotected text. */
export function shadowable(b: DetectedBlock): boolean {
  return b.kind === "text" && !isLockedRole(b.content_role) && !b.protected;
}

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
  shadowLayer = false,
): Field {
  const pw = page?.width_pt || 1;
  const ph = page?.height_pt || 1;
  const paint = blockPaint(b);
  const meta = ROLE_META[b.content_role];
  const issues = b.issues.filter((i) => i !== PICTURE_TAG);
  const toBox = (r: Rect) => ({ x: (r.x / pw) * 100, y: (r.y / ph) * 100, w: (r.w / pw) * 100, h: (r.h / ph) * 100 });
  return {
    id: b.id,
    name: b.name,
    kind: b.kind === "image" ? "image" : "textline",
    kindLabel: b.kind === "image" ? "Picture" : "Text line",
    value: b.text ?? "",
    exported: b.exported,
    issues: issues.length,
    badge,
    box: toBox(b.rect),
    rectPt: { x: b.rect.x, y: b.rect.y, w: b.rect.w, h: b.rect.h },
    font: b.font,
    size: b.size,
    align: b.align,
    fitting: b.fitting,
    color: colorToCss(b.color),
    confidence: b.confidence,
    page: b.page,
    issueList: issues,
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
    shadow: b.kind === "text" ? shadowToField(b.shadow) : null,
    shadowOf: b.shadow_of ?? null,
    shadowLayer,
    pictureBox: b.issues.includes(PICTURE_TAG) ? toBox(b.origin_rect ?? b.rect) : undefined,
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
  /** Create a blank (scratch) document and load it exactly like an upload. */
  createBlank: (spec: BlankDocumentSpec) => Promise<void>;
  /** The "Start from scratch" setup dialog. */
  newDocOpen: boolean;
  setNewDocOpen: (v: boolean) => void;
  // ── text shadow ──
  /** Settings the shadow toggle re-applies (the last shadow set, or black 1pt/1pt 50%). */
  lastShadow: TextShadow;
  /** Set (or remove with null) the shadow on text blocks; one id = one undo entry, many = one batch entry. */
  applyShadow: (ids: string[], shadow: TextShadow | null) => void;
  /** Resolve a possible-shadow suggestion on its parent block via the backend; swaps in the updated doc. */
  resolveShadow: (parentId: string, action: "attach" | "dismiss") => Promise<void>;
  /** Copy the exact shadows of the .ai file this PDF was made from onto its fields (one undo entry). */
  matchShadows: (file: File) => Promise<void>;
  matchingShadows: boolean;
  /** Outcome of the last matchShadows on this document (null before one). */
  shadowMatchNote: { ok: boolean; text: string } | null;
  // ── IDML artwork ──
  /** Use the PDF exported from InDesign as this IDML's artwork. Fields are detected again: edits are lost. */
  attachArtwork: (file: File) => Promise<void>;
  attachingArtwork: boolean;
  /** Why the last PDF was not used on this document (null when none was refused). */
  artworkError: string | null;
  /** Read the text inside the document's pictures; it is added as fields that are not exported. */
  findText: () => Promise<void>;
  findingText: boolean;
  findTextNote: { ok: boolean; text: string } | null;
  /** Counts the saves that changed which fields are taken out of the artwork (the cleaned page is redrawn). */
  cleanupRev: number;
  /** Take over what the redrawn artwork showed: fields that could not be cleaned, notes about them. */
  syncCleanup: () => Promise<void>;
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
  /** Canvas gesture end: set the final rects of the blocks it moved, as one undo entry, and persist. */
  commitRects: (rects: ReadonlyMap<string, Rect>) => void;
  /** Snapshot → patch one block → persist (single-shot edits: size, align, fitting, place, numeric). */
  applyFieldEdit: (id: string, patch: Partial<DetectedBlock>) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  // ── canvas view state ──
  /** The user's zoom on top of fit-to-view: 1 = the page fits the canvas. */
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

  const [newDocOpen, setNewDocOpen] = useState(false);
  const [lastShadow, setLastShadow] = useState<TextShadow>(DEFAULT_SHADOW);
  const [matchingShadows, setMatchingShadows] = useState(false);
  const [shadowMatchNote, setShadowMatchNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [attachingArtwork, setAttachingArtwork] = useState(false);
  const [artworkError, setArtworkError] = useState<string | null>(null);
  const [findingText, setFindingText] = useState(false);
  const [findTextNote, setFindTextNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [cleanupRev, setCleanupRev] = useState(0);
  const fontLibraryRef = useRef<FontAsset[]>([]);
  const safeMarginRef = useRef<number | null>(0.125);
  useEffect(() => { fontLibraryRef.current = fontLibrary; }, [fontLibrary]);
  useEffect(() => { safeMarginRef.current = safeMarginIn; }, [safeMarginIn]);

  // Shared by upload and scratch creation: reset state, start the document (`start` resolves its id),
  // poll until ready, then select the first block (none on a blank page).
  const ingest = useCallback(async (start: () => Promise<string>) => {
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
    setInspectorTab("field");
    try {
      const id = await start();
      setPhase("processing");
      const ready = await waitForDocument(id, (d) => setDoc(d));
      setDoc(ready);
      if (ready.status === "failed") {
        setPhase("failed");
        setError(ready.error ?? "processing failed");
        return;
      }
      setPhase("ready");
      const layers = shadowLayerIds(ready.blocks);
      selectOne(ready.blocks.find((b) => !layers.has(b.id))?.id ?? null);
    } catch (e) {
      setPhase("failed");
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [selectOne]);

  const upload = useCallback((file: File) => ingest(() => uploadDocument(file)), [ingest]);

  const attachArtwork = useCallback(async (file: File) => {
    const id = docRef.current?.id;
    if (!id) return;
    setAttachingArtwork(true);
    setArtworkError(null);
    try {
      await attachArtworkPdf(id, file); // a PDF that doesn't match is refused here: the document stays as it is
      if (docRef.current?.id === id) await ingest(async () => id);
    } catch (e) {
      if (docRef.current?.id === id) setArtworkError(e instanceof Error ? e.message : String(e));
    } finally {
      setAttachingArtwork(false);
    }
  }, [ingest]);
  useEffect(() => { setArtworkError(null); setFindTextNote(null); }, [doc?.id]);

  const createBlank = useCallback(
    (spec: BlankDocumentSpec) => ingest(async () => (await createBlankDocument(spec)).id),
    [ingest],
  );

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
  const savedCleanup = useRef("");
  useEffect(() => { savedCleanup.current = cleanupKey(docRef.current?.blocks ?? []); }, [doc?.id, doc?.status]);
  const persistBlocks = useCallback(async (blocks: DetectedBlock[]) => {
    const cur = docRef.current;
    if (!cur) return;
    const seq = ++saveSeqRef.current;
    setSaving(true);
    try {
      await saveBlocks(cur.id, blocks);
      const key = cleanupKey(blocks);
      if (docRef.current?.id === cur.id && key !== savedCleanup.current) {
        savedCleanup.current = key;
        setCleanupRev((n) => n + 1);
      }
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

  // Canvas drag/resize: the gesture previewed in the DOM only, so the blocks are still the pre-drag
  // ones. Snapshot them, apply the final rects and persist: one undo entry for the whole gesture.
  const commitRects = useCallback((rects: ReadonlyMap<string, Rect>) => {
    const cur = docRef.current;
    if (!cur || rects.size === 0) return;
    // A drag that ends where it began (or is held at an edge) changes nothing: no undo entry.
    const same = (a: Rect, b: Rect) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
    if (cur.blocks.every((b) => !rects.has(b.id) || same(b.rect, rects.get(b.id)!))) return;
    snapshot(cur.blocks);
    const blocks = cur.blocks.map((b) => (rects.has(b.id) ? { ...b, rect: { ...rects.get(b.id)! } } : b));
    const next = { ...cur, blocks };
    docRef.current = next;
    setDoc(next);
    void persistBlocks(blocks);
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
    // Absorbed shadow layers are part of their parent's shadow, never a batch target: keep them as they were.
    const layers = shadowLayerIds(cur.blocks);
    const before = new Map(cur.blocks.map((b) => [b.id, b]));
    const blocks = fn(cur.blocks).map((b) => (layers.has(b.id) ? before.get(b.id) ?? b : b));
    const next = { ...cur, blocks };
    docRef.current = next;
    setDoc(next);
    void persistBlocks(blocks);
  }, [snapshot, persistBlocks]);

  // ── multi-selection helpers ───────────────────────────────────────────────
  const toggleSelect = useCallback((id: string) => {
    const cur = docRef.current;
    if (cur && shadowLayerIds(cur.blocks).has(id)) return;
    setSelectedIds((ids) => {
      const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
      setSelectedId(next.length ? next[next.length - 1] : null);
      return next;
    });
  }, []);

  const selectAll = useCallback(() => {
    const cur = docRef.current;
    if (!cur) return;
    const layers = shadowLayerIds(cur.blocks);
    const ids = cur.blocks
      .filter((b) => b.page === pageRef.current && !layers.has(b.id)
        && !isLockedRole(b.content_role) && !isHiddenRole(b.content_role) && !b.protected)
      .map((b) => b.id);
    setSelectedIds(ids);
    setSelectedId(ids.length ? ids[ids.length - 1] : null);
  }, []);

  const clearSelection = useCallback(() => selectOne(null), [selectOne]);

  // ── add / duplicate / paste / delete ──────────────────────────────────────
  // A fresh editable text block cloned from `src` (copy/paste) or defaulted (add). New id, no
  // text_class (backend cleanup skips it — it has no baked placeholder art behind it).
  // A defaulted block lands centered in the trim-safe area, in the first valid library font (one the
  // export font gate can satisfy — a scratch page has no source font to fall back on).
  const makeBlock = useCallback((names: Set<string>, pageIdx: number, pb: PageBox | undefined,
                                 src?: DetectedBlock): DetectedBlock => {
    const pageW = pb?.width_pt ?? 0;
    const pageH = pb?.height_pt ?? 0;
    const uniqueName = (base: string) => {
      const clean = (base || "field").replace(/[^A-Za-z0-9_]/g, "_");
      if (!names.has(clean)) return clean;
      if (!names.has(`${clean}_copy`)) return `${clean}_copy`;
      for (let i = 2; ; i++) if (!names.has(`${clean}_copy_${i}`)) return `${clean}_copy_${i}`;
    };
    const name = uniqueName(src ? src.name : "new_field");
    names.add(name);
    let rawRect: { x: number; y: number; w: number; h: number };
    if (src) {
      rawRect = { x: src.rect.x + 10, y: src.rect.y + 10, w: src.rect.w, h: src.rect.h };
    } else {
      const s = safeRect(pageW, pageH, safeMarginRef.current, trimRectPt(pb));
      const w = Math.max(MIN_DIM_PT, Math.min(180, s.w));
      const h = Math.max(MIN_DIM_PT, Math.min(24, s.h));
      rawRect = { x: s.x + (s.w - w) / 2, y: s.y + (s.h - h) / 2, w, h };
    }
    const rect = clampRect(rawRect, pageW || rawRect.w, pageH || rawRect.h);
    const libFont = fontLibraryRef.current.find((f) => f.valid !== false);
    const srcShadow = src?.kind === "text" && src.shadow?.enabled
      ? {
          ...src.shadow, color: { ...src.shadow.color, values: [...src.shadow.color.values] },
          blur: src.shadow.blur ?? 0, source: "manual" as const, source_detail: null, confidence: 1,
        }
      : null;
    return {
      id: crypto.randomUUID(),
      name,
      kind: src?.kind ?? "text",
      page: pageIdx,
      rect,
      text: src?.text ?? "",
      font: src ? (src.font ?? null) : (libFont ? libraryFontName(libFont) : null),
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
      shadow: srcShadow,
      shadow_of: null,
    };
  }, []);

  const insertBlocks = useCallback((srcs: (DetectedBlock | undefined)[]) => {
    const cur = docRef.current;
    if (!cur) return;
    const pageIdx = pageRef.current;
    const pb = cur.pages[pageIdx];
    const names = new Set(cur.blocks.map((b) => b.name));
    const created = srcs.map((s) => makeBlock(names, pageIdx, pb, s));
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

  const applyShadow = useCallback((ids: string[], shadow: TextShadow | null) => {
    const cur = docRef.current;
    if (!cur || ids.length === 0) return;
    const want = new Set(ids);
    const targets = cur.blocks.filter((b) => want.has(b.id) && shadowable(b));
    if (targets.length === 0) return;
    if (shadow?.enabled) setLastShadow({ ...shadow, blur: shadow.blur ?? 0, source: "manual", source_detail: null, confidence: 1 });
    if (targets.length === 1) {
      applyFieldEdit(targets[0].id, { shadow });
      return;
    }
    const tid = new Set(targets.map((b) => b.id));
    applyBatchEdit((bs) => bs.map((b) => (tid.has(b.id) ? { ...b, shadow: shadow ? { ...shadow } : null } : b)));
  }, [applyFieldEdit, applyBatchEdit]);

  const resolveShadow = useCallback(async (parentId: string, action: "attach" | "dismiss") => {
    const cur = docRef.current;
    if (!cur) return;
    setRoleBusyId(parentId);
    try {
      const updated = await resolveShadowSuggestion(cur.id, parentId, action);
      docRef.current = updated;
      setDoc(updated);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setRoleBusyId(null);
    }
  }, []);

  const matchShadows = useCallback(async (file: File) => {
    const cur = docRef.current;
    if (!cur) return;
    setMatchingShadows(true);
    setShadowMatchNote(null);
    try {
      await saveBlocks(cur.id, cur.blocks); // the server matches the stored blocks: send pending edits first
      const { shadow_match: m, ...updated } = await attachShadowSource(cur.id, file);
      const now = docRef.current;
      if (!now || now.id !== cur.id) return;
      if (m.updated > 0) {
        snapshot(now.blocks);
        const shadows = new Map(updated.blocks.map((b) => [b.id, b.shadow]));
        const blocks = now.blocks.map((b) => (shadows.has(b.id) ? { ...b, shadow: shadows.get(b.id) } : b));
        const next = { ...now, blocks };
        docRef.current = next;
        setDoc(next);
        // an edit made meanwhile was saved without these shadows (or not at all): store both
        if (now.blocks !== cur.blocks) void persistBlocks(blocks);
      }
      const n = (k: number, word: string) => `${k} ${word}${k === 1 ? "" : "s"}`;
      setShadowMatchNote({
        ok: m.matched > 0,
        text: m.matched > 0
          ? `${n(m.updated, "shadow")} updated, ${n(m.matched, "field")} matched.`
          : "No field lies where this file's texts are, so nothing changed.",
      });
    } catch (e) {
      setShadowMatchNote({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setMatchingShadows(false);
    }
  }, [snapshot, persistBlocks]);
  const findText = useCallback(async () => {
    const cur = docRef.current;
    if (!cur) return;
    setFindingText(true);
    setFindTextNote(null);
    try {
      await persistBlocks(cur.blocks); // the server compares with the stored fields: send pending edits first
      const view = await findPictureText(cur.id);
      const now = docRef.current;
      if (!now || now.id !== cur.id) return;
      const known = new Set(cur.blocks.map((b) => b.id));
      const added = view.blocks.filter((b) => !known.has(b.id));
      if (added.length > 0) {
        snapshot(now.blocks);
        const blocks = [...now.blocks, ...added];
        const next = { ...now, blocks };
        docRef.current = next;
        setDoc(next);
        await persistBlocks(blocks); // keeps an edit made meanwhile
      }
      setFindTextNote({
        ok: added.length > 0,
        text: added.length > 0
          ? `${added.length} text${added.length === 1 ? "" : "s"} found and listed under "Left out". Switch on what customers should edit, and check the spelling.`
          : "No other text was found in the pictures.",
      });
    } catch (e) {
      if (docRef.current?.id === cur.id) setFindTextNote({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setFindingText(false);
    }
  }, [snapshot, persistBlocks]);

  const syncCleanup = useCallback(async () => {
    const cur = docRef.current;
    if (!cur) return;
    try {
      const stored = new Map((await getDocument(cur.id)).blocks.map((b) => [b.id, b]));
      const now = docRef.current;
      if (!now || now.id !== cur.id) return;
      const next = {
        ...now,
        blocks: now.blocks.map((b) => {
          const s = stored.get(b.id);
          return s && s.exported === b.exported
            ? { ...b, cleanup: s.cleanup, requires_review: s.requires_review, review_reasons: s.review_reasons, issues: s.issues }
            : b;
        }),
      };
      docRef.current = next;
      setDoc(next);
    } catch { /* the page is shown either way; Generate checks again on the server */ }
  }, []);

  // the note belongs to the document it was made on
  useEffect(() => { setShadowMatchNote(null); }, [doc?.id]);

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
      } else if (job.status === "blocked") {
        const payload = { error: job.error ?? "Export blocked", blocked: job.blocked ?? [] };
        setExportBlocked(payload);
        setExportPhase("failed");
        setError(payload.error);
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
    // Badges number only the blocks drawn on the canvas: absorbed shadow layers get none (0).
    const layers = shadowLayerIds(doc.blocks);
    let badge = 0;
    return doc.blocks.map((b) => {
      const layer = layers.has(b.id);
      return blockToField(b, doc.pages[b.page], layer ? 0 : ++badge, reqByBlock.get(b.id), layer);
    });
  }, [doc]);

  // A block that became an absorbed shadow layer (or a stale id from before) can't stay selected.
  useEffect(() => {
    if (!doc) return;
    const layers = shadowLayerIds(doc.blocks);
    if (layers.size === 0) return;
    const keep = selectedIdsRef.current.filter((id) => !layers.has(id));
    setSelectedIds((ids) => (ids.some((id) => layers.has(id)) ? ids.filter((id) => !layers.has(id)) : ids));
    // Fall back to another still-selected block so the inspector doesn't go blank under a highlight.
    setSelectedId((id) => (id && layers.has(id) ? (keep[keep.length - 1] ?? null) : id));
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
    createBlank, newDocOpen, setNewDocOpen, lastShadow, applyShadow, resolveShadow,
    matchShadows, matchingShadows, shadowMatchNote,
    attachArtwork, attachingArtwork, artworkError, findText, findingText, findTextNote, cleanupRev, syncCleanup,
    selectedIds, toggleSelect, selectAll, clearSelection, applyBatchEdit,
    addBlock, duplicateBlock, copySelected, pasteClipboard, deleteBlocks, uploadLibraryFont,
    reclassify, resetRole, refresh, roleBusyId, save, saving,
    exportPhase, exportUrl, exportBlocked, clearExportBlocked, doExport,
    compareOpen, setCompareOpen,
    fontRequirements, fontLibrary, fontsReady, fontsBlocking, fontBusy,
    resolveFonts, assignFont, uploadFont,
    inspectorTab, setInspectorTab,
    commitGeometry, commitRects, applyFieldEdit, undo, redo,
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
