// What the server's short issue and reason tags mean. Shared by the fields list, inspector and fonts panel.
const TEXT: Record<string, string> = {
  artwork_beneath: "Other artwork was hidden behind this picture. It shows around a customer's picture that is smaller or partly transparent.",
  cleanup_review: "The old artwork could not be removed here. Switch the field off, or upload a clean background.",
  ocr: "Read from a picture. Check the spelling.",
  outlined_text_review: "This text is drawn as shapes and could not be removed safely.",
  no_font_file: "The PDF has no complete copy of this font that can be used.",
  subset_only: "The PDF contains only some letters of this font.",
  cff_not_extractable: "The font inside the PDF cannot be reused.",
  no_library_match: "It is not in your font library. Upload it or pick a stored font.",
  library_font_invalid: "The stored font file is damaged or cannot be used.",
  library_coverage_gap: "The stored font lacks some of the letters used here.",
};

/** Plain words for a tag; anything unknown is shown as the server sent it. */
export const issueText = (tag: string): string => TEXT[tag] ?? tag;
