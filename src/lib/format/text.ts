const SMALL_WORDS = new Set(["of", "and", "the", "in", "at", "for", "on", "to"]);

/**
 * Formats lowercase or mixed-case names nicely in Title Case while preserving
 * explicit uppercase acronyms (e.g. "DPS", "CBSE", "ERP", "KV").
 */
export function toTitleCase(raw: string | null | undefined): string {
  if (!raw) return "";
  const cleaned = raw.trim().replace(/\s+/g, " ");
  if (!cleaned) return "";

  return cleaned
    .split(" ")
    .map((word, idx) => {
      if (!word) return word;
      // Preserve acronyms / initials like DPS, K.V., Sr.
      if (word.length >= 2 && word === word.toUpperCase() && /[A-Z]/.test(word)) {
        return word;
      }
      if (idx > 0 && SMALL_WORDS.has(word.toLowerCase())) {
        return word.toLowerCase();
      }
      // Handle hyphenated names like "Ram-Kumar"
      return word
        .split("-")
        .map((part) =>
          part ? part[0].toUpperCase() + part.slice(1).toLowerCase() : part
        )
        .join("-");
    })
    .join(" ");
}

export function getFirstNameTitleCase(raw: string | null | undefined): string {
  const formatted = toTitleCase(raw);
  if (!formatted) return "Admin";
  return formatted.split(" ")[0] || "Admin";
}
