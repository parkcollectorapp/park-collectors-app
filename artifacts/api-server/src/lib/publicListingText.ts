/** Removes contact details and external links from public seller-written listing text. */
export function publicListingText(value: unknown): string {
  return String(value ?? "")
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[email hidden]")
    .replace(/\b(?:https?:\/\/|www\.)[^\s]+/gi, "[link hidden]")
    .replace(/(?:\+?1[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}/g, "[phone hidden]");
}
