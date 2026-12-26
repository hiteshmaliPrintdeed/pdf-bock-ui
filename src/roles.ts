// Content-role metadata shared by the canvas overlays, inspector, fields list
// and comparison view. Keeps a single source of truth for role labels, the
// accessible color each role paints with, and which roles are editable fields.
import type { ContentRole, DetectedBlock } from "./api";

export interface RoleMeta {
  label: string;
  /** Strong, accessible color used for borders / text. */
  color: string;
  /** Faint fill used behind a selected overlay / badge. */
  soft: string;
  /** Legend bucket this role belongs to. */
  bucket: "text" | "image" | "brand" | "review" | "muted";
}

// green = editable text, blue = editable image, purple = logo/brand locked,
// orange = manual review, slate = static text, grey = shadow/decoration/background.
const GREEN = { color: "#2b8a3e", soft: "#e6f5ea" };
const BLUE = { color: "#2f5fd0", soft: "#eaf0fc" };
const PURPLE = { color: "#7c3aed", soft: "#f1ebfd" };
const ORANGE = { color: "#b4791f", soft: "#fdf3e2" };
const SLATE = { color: "#475569", soft: "#eef1f6" };
const GREY = { color: "#6b7280", soft: "#f1f1f1" };

/** Shown when a block's cleanup failed — overrides the role color. */
export const RED = { color: "#d23b3b", soft: "#fdeceb" };

export const ROLE_META: Record<ContentRole, RoleMeta> = {
  dynamic_text: { label: "Editable text", ...GREEN, bucket: "text" },
  dynamic_image: { label: "Editable image", ...BLUE, bucket: "image" },
  static_text: { label: "Static text", ...SLATE, bucket: "muted" },
  brand_wordmark: { label: "Brand wordmark", ...PURPLE, bucket: "brand" },
  logo: { label: "Logo", ...PURPLE, bucket: "brand" },
  text_shadow: { label: "Text shadow", ...GREY, bucket: "muted" },
  decoration: { label: "Decoration", ...GREY, bucket: "muted" },
  background: { label: "Background", ...GREY, bucket: "muted" },
  manual_review: { label: "Manual review", ...ORANGE, bucket: "review" },
};

/** Roles drawn with a lock affordance and not exposed as editable fields. */
export function isLockedRole(role: ContentRole): boolean {
  return role === "logo" || role === "brand_wordmark";
}

/** Roles hidden from the default editable-fields list (locked art + decoration). */
export function isHiddenRole(role: ContentRole): boolean {
  return (
    role === "logo" ||
    role === "brand_wordmark" ||
    role === "text_shadow" ||
    role === "decoration" ||
    role === "background"
  );
}

/** True when the source cleanup/repair failed for this block. */
export function cleanupFailed(b: Pick<DetectedBlock, "cleanup">): boolean {
  return b.cleanup === "flag";
}

export interface RolePaint {
  color: string;
  soft: string;
  /** legend key for grouping */
  key: "cleanup" | "review" | ContentRole;
}

/**
 * Resolve the overlay color for a block, applying precedence:
 * failed cleanup (red) → requires review / manual_review (orange) → role color.
 */
export function blockPaint(
  b: Pick<DetectedBlock, "content_role" | "cleanup" | "requires_review">,
): RolePaint {
  if (cleanupFailed(b)) return { ...RED, key: "cleanup" };
  if (b.requires_review || b.content_role === "manual_review") {
    return { ...ROLE_META.manual_review, key: "review" };
  }
  const meta = ROLE_META[b.content_role] ?? ROLE_META.static_text;
  return { color: meta.color, soft: meta.soft, key: b.content_role };
}

/** Legend entries drawn under the canvas toolbar. */
export const ROLE_LEGEND: { label: string; color: string }[] = [
  { label: "Editable text", color: GREEN.color },
  { label: "Editable image", color: BLUE.color },
  { label: "Logo / brand", color: PURPLE.color },
  { label: "Needs review", color: ORANGE.color },
  { label: "Shadow / decor", color: GREY.color },
  { label: "Cleanup failed", color: RED.color },
];
