// Live document state: upload a file, poll the backend, map DetectedBlock[] to
// the UI's Field shape, drive block edits + export. When no document is loaded
// the UI falls back to the static mock so the shell still demos.
import {
  createContext, useCallback, useContext, useMemo, useState, type ReactNode,
} from "react";
import {
  uploadDocument, waitForDocument, getDocument, saveBlocks, startExport, waitForExport,
  reclassifyBlock, resetBlock, colorToCss,
  resolveFonts as apiResolveFonts, assignFont as apiAssignFont, createFont, registerFont,
  type DocumentView, type DetectedBlock, type BlockRolePatch, type ExportBlockedPayload,
  type FontRequirement,
} from "./api";
import { ROLE_META, blockPaint, isLockedRole, isHiddenRole } from "./roles";
import type { Field } from "./mock";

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
    font: b.font,
    size: b.size,
    align: b.align,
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
  fontsReady: boolean;
  fontsBlocking: FontRequirement[];
  fontBusy: string | null;
  resolveFonts: () => Promise<void>;
  assignFont: (reqKey: string, fontId: string) => Promise<void>;
  uploadFont: (file: File, reqKey?: string) => Promise<void>;
  // ── inspector tab (lifted so the banner / block chips can jump to Fonts) ──
  inspectorTab: InspectorTab;
  setInspectorTab: (t: InspectorTab) => void;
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
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("field");

  const upload = useCallback(async (file: File) => {
    setError(null);
    setExportPhase("idle");
    setExportUrl(null);
    setExportBlocked(null);
    setPhase("uploading");
    setDoc(null);
    setSelectedId(null);
    setPage(0);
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

  const save = useCallback(async () => {
    if (!doc) return;
    setSaving(true);
    try {
      await saveBlocks(doc.id, doc.blocks);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }, [doc]);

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
    phase, doc, error, page, setPage, fields, allFields, preview,
    selectedId, setSelectedId, upload, updateField,
    reclassify, resetRole, refresh, roleBusyId, save, saving,
    exportPhase, exportUrl, exportBlocked, clearExportBlocked, doExport,
    compareOpen, setCompareOpen,
    fontRequirements, fontsReady, fontsBlocking, fontBusy,
    resolveFonts, assignFont, uploadFont,
    inspectorTab, setInspectorTab,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useDoc(): DocStore {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useDoc must be used within DocProvider");
  return ctx;
}
