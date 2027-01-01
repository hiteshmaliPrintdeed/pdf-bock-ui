// Live backend client for the PDF Block Builder API.
// Replaces the static mock: upload -> ingest -> poll -> blocks -> export.
// The browser PUTs the file straight to the presigned MinIO/S3 URL, then the
// worker ingests, detects blocks and renders previews.

export const API_BASE =
  ((import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_BASE) ??
  "http://localhost:8070";

/* ── backend contract types (mirror src/pdfblock/contracts.py) ─────────── */
export interface Rect {
  x: number; // PDF points, top-left origin
  y: number;
  w: number;
  h: number;
}

export interface Color {
  space: "cmyk" | "rgb" | "gray" | "spot";
  values: number[]; // 0..1 per channel
  spot_name?: string | null;
}

/** Content-role classification assigned by the detector (or set by staff). */
export type ContentRole =
  | "dynamic_text"
  | "dynamic_image"
  | "static_text"
  | "brand_wordmark"
  | "logo"
  | "text_shadow"
  | "decoration"
  | "background"
  | "manual_review";

/** All roles, in the order shown in the reclassify dropdown. */
export const CONTENT_ROLES: ContentRole[] = [
  "dynamic_text",
  "dynamic_image",
  "static_text",
  "brand_wordmark",
  "logo",
  "text_shadow",
  "decoration",
  "background",
  "manual_review",
];

export interface DetectedBlock {
  id: string;
  name: string;
  kind: "text" | "image";
  page: number;
  rect: Rect;
  /** Where the field was printed in the artwork; stays put when the field is moved. */
  origin_rect?: Rect | null;
  text?: string | null;
  font?: string | null;
  size?: number | null;
  color?: Color | null;
  align: "left" | "center" | "right" | "justify";
  fitting: "asis" | "shrink" | "cutoff";
  rotation?: number;
  exported: boolean;
  confidence: number;
  source?: string | null;
  issues: string[];
  cleanup?: string | null;
  // ── content-role classification (added with the before/after feature) ──
  content_role: ContentRole;
  role_confidence: number;
  protected: boolean;
  editable: boolean;
  detected_role: ContentRole;
  role_overridden: boolean;
  requires_review: boolean;
  review_reasons: string[];
  // ── text shadow (mirror contracts.TextShadow; absent on older documents) ──
  shadow?: TextShadow | null;
  shadow_of?: string | null; // on a text_shadow block: the parent text block's id
}

/** Drop shadow under a text block's text. Offsets in PDF points, +x right, +y down. */
export interface TextShadow {
  enabled: boolean;
  color: Color;
  offset_x: number;
  offset_y: number;
  opacity: number; // 0..1 (approximated in the opaque OPS shadow)
  source: "detected" | "manual";
  confidence: number; // < 0.8 ⇒ a disabled suggestion awaiting review
  /** Softness in pt; editor preview only (OPS prints the shadow sharp). Missing on older documents ⇒ 0. */
  blur?: number;
  /** Where a detected shadow's values came from. */
  source_detail?: "illustrator" | "measured" | "ops" | null;
}

/** Turn a backend Color (0..1 channels) into a CSS color string. */
export function colorToCss(c?: Color | null): string {
  if (!c || !c.values || c.values.length === 0) return "#1f2937";
  const v = c.values;
  const to255 = (n: number) => Math.round(Math.max(0, Math.min(1, n)) * 255);
  if (c.space === "rgb" || c.space === "spot") {
    if (v.length >= 3) return `rgb(${to255(v[0])}, ${to255(v[1])}, ${to255(v[2])})`;
  }
  if (c.space === "gray" && v.length >= 1) {
    const g = to255(v[0]);
    return `rgb(${g}, ${g}, ${g})`;
  }
  if (c.space === "cmyk" && v.length >= 4) {
    const [cc, m, y, k] = v;
    return `rgb(${to255((1 - cc) * (1 - k))}, ${to255((1 - m) * (1 - k))}, ${to255((1 - y) * (1 - k))})`;
  }
  return "#1f2937";
}

export interface PreviewUrl {
  page: number;
  url: string;
  width_px: number;
  height_px: number;
}

export interface PageBox {
  page: number;
  width_pt: number;
  height_pt: number;
  // PDF boxes, [llx, lly, urx, ury] bottom-left origin (absent in mock mode / older responses)
  media?: number[] | null;
  trim?: number[] | null;
  bleed?: number[] | null;
}

/**
 * A font the server must supply in full for every editable text block that uses
 * it. Grouped by a normalized identity (`key`, an opaque `family__style` slug —
 * pass it verbatim to the assign endpoint). Added with the font-upload feature;
 * absent on an older backend / in mock mode, so callers treat it as optional.
 */
export interface FontRequirement {
  key: string;
  display_name: string;
  block_ids: string[];
  required_chars: string;
  status: "satisfied" | "missing" | "invalid";
  source: "embedded_full" | "library" | "uploaded" | "none";
  font_id?: string | null;
  reasons: string[];
}

/** One row of the stored-font library validation report (`GET /fonts/validate`). */
export interface FontValidation {
  id: string;
  family: string;
  valid: boolean;
  reasons: string[];
}

export interface DocumentView {
  id: string;
  filename: string;
  kind: "pdf" | "ai" | "idml";
  origin?: "upload" | "scratch";
  status: "uploaded" | "ingesting" | "detecting" | "ready" | "failed";
  page_count: number;
  pages: PageBox[];
  /** Pages with a picture whose text can be read on request (missing on older documents: unknown). */
  picture_pages?: number[] | null;
  blocks: DetectedBlock[];
  warnings: string[];
  error?: string | null;
  preview_urls: PreviewUrl[];
  // ── font requirements (added with the font-upload feature; optional so an
  //    older backend response and the static mock both stay valid) ──
  font_requirements?: FontRequirement[];
  fonts_ready?: boolean;
  // ── IDML only: the exported PDF used as the artwork, and linked pictures nobody supplied ──
  artwork_pdf_key?: string | null;
  missing_links?: string[];
}

export interface FontAsset {
  id: string;
  family: string;
  style: string;
  postscript_name: string;
  source: string;
  glyph_count: number;
  units_per_em: number;
  // ── stored-font validation (optional; filled by register / validate) ──
  valid?: boolean;
  validation_reasons?: string[];
  validated_at?: string | null;
}

export interface ExportJob {
  id: string;
  document_id: string;
  status: "queued" | "running" | "ready" | "failed" | "blocked";
  error?: string | null;
  download_url?: string | null;
  blocked?: ExportBlockedBlock[];
}

/* ── low-level helpers ─────────────────────────────────────────────────── */
async function jget<T>(path: string): Promise<T> {
  const r = await fetch(API_BASE + path);
  if (!r.ok) throw new Error(`GET ${path} -> ${r.status}`);
  return r.json() as Promise<T>;
}

async function jpost<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(API_BASE + path, {
    method: "POST",
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw new Error(`POST ${path} -> ${r.status}`);
  return r.json() as Promise<T>;
}

async function jput<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(API_BASE + path, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`PUT ${path} -> ${r.status}`);
  return r.json() as Promise<T>;
}

async function jpatch<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(API_BASE + path, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`PATCH ${path} -> ${r.status}`);
  return r.json() as Promise<T>;
}

/* ── documents ─────────────────────────────────────────────────────────── */
interface CreateDocResp {
  document_id: string;
  upload: { method: string; url: string };
}

/** Upload a file and kick ingest. Returns the new document id. */
export async function uploadDocument(file: File): Promise<string> {
  const created = await jpost<CreateDocResp>("/documents", { filename: file.name });
  const put = await fetch(created.upload.url, { method: "PUT", body: file });
  if (!put.ok) throw new Error(`upload PUT -> ${put.status}`);
  await jpost<DocumentView>(`/documents/${created.document_id}/ingested`);
  return created.document_id;
}

/** A blank document's setup. Width/height are the TRIM size; the server adds `bleed_pt` on every side. */
export interface BlankDocumentSpec {
  name: string;      // 1–80 chars
  width_pt: number;  // 36–3600
  height_pt: number; // 36–3600
  pages: number;     // 1–20
  bleed_pt: number;  // 0–36
}

/** Create a blank (scratch) document. The server enqueues normal processing; poll with waitForDocument. */
export function createBlankDocument(spec: BlankDocumentSpec): Promise<DocumentView> {
  return jpost<DocumentView>("/documents/blank", spec);
}

export function getDocument(id: string): Promise<DocumentView> {
  return jget<DocumentView>(`/documents/${id}`);
}

/** Poll until the document reaches a terminal state (ready/failed). */
export async function waitForDocument(
  id: string,
  onTick?: (d: DocumentView) => void,
  timeoutMs = 120_000,
): Promise<DocumentView> {
  const start = Date.now();
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const d = await getDocument(id);
    onTick?.(d);
    if (d.status === "ready" || d.status === "failed") return d;
    if (Date.now() - start > timeoutMs) throw new Error("document processing timed out");
    await new Promise((r) => setTimeout(r, 700));
  }
}

export function saveBlocks(id: string, blocks: DetectedBlock[]): Promise<{ saved: number }> {
  return jput(`/documents/${id}/blocks`, { blocks });
}

/* ── block reclassification ────────────────────────────────────────────── */
export interface BlockRolePatch {
  content_role?: ContentRole;
  editable?: boolean;
  protected?: boolean;
}

/** PATCH a block's content role / editable / protected flags. Returns the updated document. */
export function reclassifyBlock(
  docId: string,
  blockId: string,
  patch: BlockRolePatch,
): Promise<DocumentView> {
  return jpatch<DocumentView>(`/documents/${docId}/blocks/${blockId}`, patch);
}

/** Reset a block back to its detected_role. Returns the updated document. */
export function resetBlock(docId: string, blockId: string): Promise<DocumentView> {
  return jpost<DocumentView>(`/documents/${docId}/blocks/${blockId}/reset`);
}

/**
 * Resolve a possible-shadow suggestion on a text block (`blockId` is the PARENT holding the suggestion):
 * "attach" promotes it to a real shadow (the copy becomes text_shadow and is erased by cleanup),
 * "dismiss" keeps the copy as artwork. Returns the updated document.
 */
export function resolveShadowSuggestion(
  docId: string,
  blockId: string,
  action: "attach" | "dismiss",
): Promise<DocumentView> {
  return jpost<DocumentView>(`/documents/${docId}/blocks/${blockId}/shadow`, { action });
}

/** How many fields an Illustrator file's texts matched, and how many shadows were set from it. */
export interface ShadowMatch {
  matched: number;
  updated: number;
}

/**
 * Upload the .ai file a PDF document was made from and copy its exact shadow settings onto the fields
 * lying where its texts are. Rejects with the server's reason (wrong page size, unreadable file…).
 */
export async function attachShadowSource(
  docId: string,
  file: File,
): Promise<DocumentView & { shadow_match: ShadowMatch }> {
  return attachFile(`/documents/${docId}/shadow-source`, file);
}

/**
 * Give an IDML document the PDF exported from InDesign as its artwork. The server then detects the fields
 * again (poll with waitForDocument). Rejects with the server's reason when the PDF isn't this document's.
 */
export function attachArtworkPdf(docId: string, file: File): Promise<DocumentView> {
  return attachFile(`/documents/${docId}/artwork-pdf`, file);
}

/**
 * Read the text inside the document's pictures. What is found is added as fields that are not exported;
 * existing fields stay as they are. Rejects with the server's reason.
 */
export function findPictureText(docId: string): Promise<DocumentView & { text_found: number }> {
  return postOrReason(`/documents/${docId}/find-text`);
}

/** POST that rejects with the server's own explanation when it has one. */
async function postOrReason<T>(url: string, body?: unknown): Promise<T> {
  const r = await fetch(API_BASE + url, {
    method: "POST",
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (r.ok) return r.json() as Promise<T>;
  const detail = await r.json().then((d: { detail?: unknown }) => d.detail).catch(() => null);
  throw new Error(typeof detail === "string" ? detail : `POST ${url} -> ${r.status}`);
}

/** Two-step attachment: reserve an upload at `path`, PUT the file, then register it. */
async function attachFile<R>(path: string, file: File): Promise<R> {
  const created = await postOrReason<{ upload: { url: string } }>(path, { filename: file.name });
  const put = await fetch(created.upload.url, { method: "PUT", body: file });
  if (!put.ok) throw new Error(`upload PUT -> ${put.status}`);
  return postOrReason<R>(`${path}/registered`);
}

/* ── preview ───────────────────────────────────────────────────────────── */
export type PreviewVariant = "original" | "cleaned" | "personalized";

/** Build a page-preview URL. Omitting `variant` keeps the current/default behavior. */
export function previewUrl(docId: string, page: number, variant?: PreviewVariant): string {
  const q = new URLSearchParams({ page: String(page) });
  if (variant) q.set("variant", variant);
  return `${API_BASE}/documents/${docId}/preview?${q.toString()}`;
}

/* ── export ────────────────────────────────────────────────────────────── */
export interface ExportBlockedBlock {
  block_id: string;
  name: string;
  reasons: string[];
}

export interface ExportBlockedPayload {
  error: string;
  blocked: ExportBlockedBlock[];
}

export type ExportResult =
  | { ok: true; job_id: string }
  | { ok: false; blocked: ExportBlockedPayload };

/**
 * Kick an export. On success resolves `{ ok: true, job_id }`. When the backend
 * refuses with HTTP 409 (blocks still need review) it resolves
 * `{ ok: false, blocked }` rather than throwing, so the UI can surface it.
 */
export async function startExport(id: string): Promise<ExportResult> {
  const r = await fetch(API_BASE + `/documents/${id}/export`, { method: "POST" });
  if (r.status === 409) {
    // FastAPI nests the payload under `detail`; tolerate a flat body too.
    const body = (await r.json()) as { detail?: ExportBlockedPayload } & Partial<ExportBlockedPayload>;
    const blocked = (body.detail ?? (body as ExportBlockedPayload));
    return { ok: false, blocked };
  }
  if (!r.ok) throw new Error(`POST /documents/${id}/export -> ${r.status}`);
  const { job_id } = (await r.json()) as { job_id: string };
  return { ok: true, job_id };
}

export function getExport(jobId: string): Promise<ExportJob> {
  return jget<ExportJob>(`/exports/${jobId}`);
}

export async function waitForExport(jobId: string, timeoutMs = 120_000): Promise<ExportJob> {
  const start = Date.now();
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const j = await getExport(jobId);
    if (j.status === "ready" || j.status === "failed" || j.status === "blocked") return j;
    if (Date.now() - start > timeoutMs) throw new Error("export timed out");
    await new Promise((r) => setTimeout(r, 700));
  }
}

/* ── fonts ─────────────────────────────────────────────────────────────── */
export function listFonts(): Promise<FontAsset[]> {
  return jget<FontAsset[]>("/fonts");
}

interface CreateFontResp {
  font_id: string;
  upload: { method: string; url: string };
}

/** Reserve a library slot + presigned S3 PUT for a font filename. */
export function createFont(filename: string): Promise<CreateFontResp> {
  return jpost<CreateFontResp>("/fonts", { filename });
}

/** Finalize an uploaded font: server validates + stores it, returns the asset. */
export function registerFont(fontId: string): Promise<FontAsset> {
  return jpost<FontAsset>(`/fonts/${fontId}/registered`);
}

/** Convenience: full presigned upload (create -> PUT bytes -> register). */
export async function uploadFont(file: File): Promise<FontAsset> {
  const created = await createFont(file.name);
  const put = await fetch(created.upload.url, { method: "PUT", body: file });
  if (!put.ok) throw new Error(`font upload PUT -> ${put.status}`);
  return registerFont(created.font_id);
}

/* ── document font requirements ────────────────────────────────────────── */
/** Current font requirements + readiness for a document. */
export function getDocumentFonts(
  docId: string,
): Promise<{ font_requirements: FontRequirement[]; fonts_ready: boolean }> {
  return jget(`/documents/${docId}/fonts`);
}

/** Re-run font resolution against the current library. Returns the updated document. */
export function resolveFonts(docId: string): Promise<DocumentView> {
  return jpost<DocumentView>(`/documents/${docId}/fonts/resolve`);
}

/**
 * Staff override: bind a library/uploaded font to a requirement. `reqKey` is the
 * opaque FontRequirement.key — passed verbatim (URL-encoded) in the path.
 * Returns the updated document.
 */
export function assignFont(docId: string, reqKey: string, fontId: string): Promise<DocumentView> {
  return jpost<DocumentView>(`/documents/${docId}/fonts/${encodeURIComponent(reqKey)}/assign`, {
    font_id: fontId,
  });
}

/** Validate every stored library font in S3 (integrity + coverage). */
export function validateLibrary(): Promise<FontValidation[]> {
  return jget<FontValidation[]>("/fonts/validate");
}
