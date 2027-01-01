// Static mock data for the PDF Block Builder UI shell.
// Nothing here is wired to a backend — it only feeds the presentation.
import type { ContentRole, Rect } from "./api";

export type SectionId = "fields" | "pdfprep" | "fileinfo" | "records" | "proof";
export type FieldKind = "textline" | "textflow" | "image";

export interface FieldBox {
  /** position/size as % of the artwork area */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Field {
  id: string;
  name: string;
  kind: FieldKind;
  kindLabel: string;
  value: string;
  exported: boolean;
  issues: number;
  badge: number; // number shown on the canvas overlay
  box: FieldBox;
  // Populated when driven by the live backend (undefined in static mock mode):
  font?: string | null;
  size?: number | null;
  align?: "left" | "center" | "right" | "justify";
  /** overflow behavior ("When long"): keep size / clip / shrink to fit */
  fitting?: "asis" | "cutoff" | "shrink";
  /** exact block rect in PDF points (live mode) for precise drag/resize math */
  rectPt?: Rect;
  color?: string;
  confidence?: number;
  page?: number;
  issueList?: string[];
  // ── content-role classification (live mode only) ──
  role?: ContentRole;
  roleLabel?: string;
  /** strong overlay color resolved from role + cleanup/review precedence */
  roleColor?: string;
  /** faint fill behind a selected overlay */
  roleSoft?: string;
  roleConfidence?: number;
  detectedRole?: ContentRole;
  roleOverridden?: boolean;
  requiresReview?: boolean;
  reviewReasons?: string[];
  /** artwork preserved, not an editable field */
  protectedBlock?: boolean;
  editable?: boolean;
  /** logo / brand — drawn locked, not selectable-to-edit */
  locked?: boolean;
  /** hidden from the default editable-fields list */
  hiddenRole?: boolean;
  cleanup?: string | null;
  // ── font readiness for this block (live mode only; from font_requirements) ──
  fontStatus?: "satisfied" | "missing" | "invalid";
  fontReasons?: string[];
  // ── text shadow (live mode only) ──
  shadow?: FieldShadow | null;
  /** on a shadow copy block: the parent text block's id */
  shadowOf?: string | null;
  /** a confirmed absorbed shadow layer (roles.isShadowLayer): no overlay, badge or selection */
  shadowLayer?: boolean;
  /** on a picture found in the artwork: where it is printed (% of the page) */
  pictureBox?: FieldBox;
}

/** A text block's shadow, ready to paint: offsets in PDF points (multiply by px-per-pt). */
export interface FieldShadow {
  enabled: boolean;
  /** opaque CSS color of the shadow */
  color: string;
  /** CSS color with the opacity applied (rgba) */
  rgba: string;
  offsetX: number;
  offsetY: number;
  opacity: number;
  /** softness in pt (0 on older documents); editor preview only */
  blur: number;
  source: "detected" | "manual";
  /** where a detected shadow's values came from */
  sourceDetail: "illustrator" | "measured" | "ops" | null;
  confidence: number;
}

export const FIELDS: Field[] = [
  { id: "f1", name: "first_class_motors", kind: "textline", kindLabel: "Text line", value: "FIRST CLASS MOTORS", exported: true, issues: 1, badge: 9, box: { x: 35, y: 14, w: 54, h: 10 } },
  { id: "f2", name: "streetaddress", kind: "textline", kindLabel: "Text line", value: "100 Main Street • Columbia, KY 42728", exported: true, issues: 1, badge: 8, box: { x: 35, y: 25, w: 54, h: 6 } },
  { id: "f3", name: "name_here", kind: "textline", kindLabel: "Text line", value: "Name Here", exported: true, issues: 1, badge: 4, box: { x: 63, y: 50, w: 31, h: 8 } },
  { id: "f4", name: "title_here", kind: "textline", kindLabel: "Text line", value: "Title Here", exported: true, issues: 1, badge: 5, box: { x: 63, y: 59, w: 31, h: 6 } },
  { id: "f5", name: "p_123_456_7890", kind: "textline", kindLabel: "Text line", value: "P: 123 456 7890", exported: true, issues: 1, badge: 1, box: { x: 7, y: 64, w: 35, h: 6 } },
  { id: "f6", name: "f_123_456_7895", kind: "textline", kindLabel: "Text line", value: "F: 123 456 7895", exported: true, issues: 1, badge: 2, box: { x: 7, y: 72, w: 35, h: 6 } },
  { id: "f7", name: "website", kind: "textline", kindLabel: "Text line", value: "www.firstclasscolor.com", exported: true, issues: 1, badge: 6, box: { x: 55, y: 72, w: 40, h: 6 } },
  { id: "f8", name: "c_000_000_0000", kind: "textline", kindLabel: "Text line", value: "C: 000 000 0000", exported: true, issues: 2, badge: 3, box: { x: 7, y: 80, w: 35, h: 6 } },
  { id: "f9", name: "email", kind: "textline", kindLabel: "Text line", value: "name@firstclasscolor.com", exported: true, issues: 1, badge: 7, box: { x: 55, y: 80, w: 40, h: 6 } },
];

export const LEFT_OUT = [{ id: "im0", label: "im0", kind: "Picture" }];

export const SECTIONS: { id: SectionId; label: string }[] = [
  { id: "fields", label: "Fields" },
  { id: "pdfprep", label: "PDF prep" },
  { id: "fileinfo", label: "File info" },
  { id: "records", label: "Records" },
  { id: "proof", label: "Proof" },
];

export interface PresetGroup {
  label: string;
  options: { value: string; label: string }[];
}

export const PRESET_GROUPS: PresetGroup[] = [
  { label: "Person", options: [
    { value: "email", label: "Email (email)" },
    { value: "firstname", label: "First Name (firstname)" },
    { value: "contactJobTitle", label: "Job Title (contactJobTitle)" },
    { value: "lastname", label: "Last Name (lastname)" },
    { value: "phonenumber", label: "Phone Number (phonenumber)" },
    { value: "website", label: "Website (website)" },
  ] },
  { label: "Company", options: [
    { value: "companyEmail", label: "Company Email (companyEmail)" },
    { value: "companyFax", label: "Company Fax (companyFax)" },
    { value: "companyName", label: "Company Name (companyName)" },
    { value: "companyPhone", label: "Company Phone (companyPhone)" },
    { value: "companyWebsite", label: "Company Website (companyWebsite)" },
    { value: "departmentName", label: "Department (departmentName)" },
    { value: "companyLicense", label: "License / Registration No. (companyLicense)" },
    { value: "companyTagline", label: "Tagline / Slogan (companyTagline)" },
  ] },
  { label: "Address", options: [
    { value: "address2", label: "Address 2 (address2)" },
    { value: "city", label: "City (city)" },
    { value: "country", label: "Country (country)" },
    { value: "statecode", label: "State Code (statecode)" },
    { value: "statename", label: "State Name (statename)" },
    { value: "streetaddress", label: "Street Address (streetaddress)" },
    { value: "zipcode", label: "Zip Code (zipcode)" },
  ] },
  { label: "Combined", options: [
    { value: "cityStateZip", label: "City, State, Zip (cityStateZip)" },
    { value: "fullName", label: "Full Name (fullName)" },
    { value: "nameAndTitle", label: "Name | Job Title (nameAndTitle)" },
  ] },
  { label: "Images", options: [
    { value: "headshot", label: "Headshot / Portrait (headshot)" },
    { value: "hero_image", label: "Hero Image (hero_image)" },
    { value: "logo", label: "Logo Image (logo)" },
    { value: "qr_code", label: "QR Code Image (qr_code)" },
    { value: "qr_code_text", label: "QR Code Value (qr_code_text)" },
  ] },
  { label: "Saved", options: [{ value: "Addressmy2", label: "Addressmy2 (Addressmy2)" }] },
];

// PDF prep
export const PREP_SUMMARY = [
  { icon: "font", text: "10 fonts have no file" },
  { icon: "clock", text: "1 field may run late" },
  { icon: "box", text: "2 page boxes" },
];

// Not-ready list (13 items) shown in the PDF-prep right rail
export const NOT_READY: { id: string; name: string; msg: string; kind: "field" | "page" }[] = [
  { id: "n1", name: "c_000_000_0000", msg: "No font file for the requested font: HelveticaLTStd-BoldCond. Add it or pick a…", kind: "field" },
  { id: "n2", name: "c_000_000_0000", msg: "A 2.019-width block can't hold its longest value cleanly for this picker…", kind: "field" },
  { id: "n3", name: "email", msg: "No font file for the requested font: HelveticaLTStd-BoldCond. Add it or pick a…", kind: "field" },
  { id: "n4", name: "f_123_456_7895", msg: "No font file for the requested font: HelveticaLTStd-BoldCond. Add it or pick a…", kind: "field" },
  { id: "n5", name: "first_class_motors", msg: "No font file for the requested font: HelveticaLTStd-BoldCond. Add it or pick a…", kind: "field" },
  { id: "n6", name: "name_here", msg: "No font file for the requested font: HelveticaLTStd-BoldCond. Add it or pick a…", kind: "field" },
  { id: "n7", name: "p_123_456_7890", msg: "No font file for the requested font: HelveticaLTStd-BoldCond. Add it or pick a…", kind: "field" },
  { id: "n8", name: "streetaddress", msg: "No font file for the requested font: HelveticaLTStd-BoldCond. Add it or pick a…", kind: "field" },
  { id: "n9", name: "title_here", msg: "No font file for the requested font: HelveticaLTStd-BoldCond. Add it or pick a…", kind: "field" },
  { id: "n10", name: "website", msg: "No font file for the requested font: HelveticaLTStd-BoldCond. Add it or pick a…", kind: "field" },
  { id: "n11", name: "Page 1", msg: "BleedBox is not explicitly defined.", kind: "page" },
  { id: "n12", name: "Page 1", msg: "TrimBox is not explicitly defined.", kind: "page" },
  { id: "n13", name: "Page 1", msg: "Short, sourced, and watch-core customer values have not been tested.", kind: "page" },
];

// File-info preflight
export const FILE_PREFLIGHT = [
  { tone: "warn", text: "Font 'HelveticaLTStd-BoldCond' identity is not embedded in a subset.", action: "Replace Font" },
  { tone: "ok", text: "Detected a Photoshop text-clipping group (1 fix available)." },
  { tone: "ok", text: "Source art holds private editor metadata (removed on export)." },
];

export const REVIEWERS_SEE = [
  "Page 1: A font used in this artwork is only partially included; some characters may not display as designed.",
  "Page 2: This artwork has an item flagged for review before printing; ask the vendor for details.",
  "When these checks last ran, a font used in this template had no matching font file on file; it may need to be provided before this artwork can be finalized.",
];

export const PAGE_BOXES = [
  { name: "MediaBox", value: "3.625 × 2.125 in" },
  { name: "BleedBox", value: "—" },
  { name: "TrimBox", value: "—" },
  { name: "ArtBox", value: "3.625 × 2.125 in" },
  { name: "CropBox", value: "3.625 × 2.125 in" },
];

export const CARD = {
  file: "Acura_10.pdf",
  trim: "3.63 x 2.13 in",
  bleed: "5.63 x 2.13 in",
  dpi: "300 dpi",
  shown: "9 of 10",
  notReady: 13,
};

export const FONTS_USED = [{ name: "HelveticaLTStd-BoldCond", note: "Subset", ppi: "300 ppi" }];
