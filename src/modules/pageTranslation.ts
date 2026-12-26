import type { ReadingBlock } from "./pdfReadingTypes";

// Preserve joiners, directional marks and variation selectors inside words.
// A run made up only of invisible glyphs is not translatable content.
const visibleText = /[^\s\p{Cc}\p{Cs}\p{Cf}\p{Default_Ignorable_Code_Point}]/u;

export function pdfRunText(text: string): string {
  return visibleText.test(text)
    ? text.replace(/[\p{Cc}\p{Cs}\u200B]/gu, " ")
    : "";
}

// Malformed content from an otherwise successful request can be local to a
// paragraph. Transport, authentication and cancellation errors must stop work.
export class InvalidTranslation extends Error {}

function* chunks(text: string, marker: string) {
  const limit = 1200;
  let remaining = text.trim();
  while (remaining.length > limit) {
    const window = remaining.slice(0, limit);
    const sentence = Array.from(window.matchAll(/[.!?]["'”’\])]*\s+/g))
      .filter((match) => match.index! > 400)
      .at(-1);
    let cut = sentence
      ? sentence.index! + sentence[0].length
      : window.lastIndexOf(" ");
    if (cut < 1) cut = limit;
    const tokenStart = remaining.lastIndexOf(marker, cut - 1);
    if (tokenStart >= 0 && remaining.indexOf("]", tokenStart) >= cut)
      cut = tokenStart || remaining.indexOf("]", tokenStart) + 1;
    // encodeURIComponent rejects either half of a split supplementary character.
    if (/[\uD800-\uDBFF]/.test(remaining[cut - 1])) --cut;
    yield remaining.slice(0, cut).trim();
    remaining = remaining.slice(cut).trimStart();
  }
  if (remaining) yield remaining;
}

const abstractLabels: Record<string, string> = {
  ko: "초록",
  en: "Abstract",
  ja: "要旨",
  zh: "摘要",
  fr: "Résumé",
  de: "Zusammenfassung",
  es: "Resumen",
};

/** Publish a block only after every chunk and inline equation is accounted for. */
export async function translateReadingBlock(
  block: ReadingBlock,
  langfrom: string,
  langto: string,
  request: (raw: string) => Promise<string>,
): Promise<ReadingBlock> {
  if (!block.translate) return block;
  const target = langto.split(/[-_]/)[0];
  if (block.kind === "abstract" && /^Abstract[.:]?$/i.test(block.text.trim()))
    return { ...block, text: abstractLabels[target] || block.text };

  let prefix = "MATH";
  while (block.text.includes(`[${prefix}_`)) prefix = `X${prefix}`;
  const marker = `[${prefix}_`;
  const protectedMath = (block.inlineMath || []).map((span, index) => ({
    span,
    token: `${marker}${index}]`,
    text: block.text.slice(span.start, span.end),
  }));
  let input = "",
    from = 0;
  for (const math of protectedMath) {
    input += block.text.slice(from, math.span.start) + math.token;
    from = math.span.end;
  }
  input += block.text.slice(from);
  const tokens = new RegExp(`\\[${prefix}_\\d+\\]`, "g");
  const prose = (text: string) =>
    text.replace(tokens, "").replace(/\p{Default_Ignorable_Code_Point}/gu, "");
  // Keep numeric table rows in the normal translation flow. Only bypass
  // isolated symbols and math, including a token-only tail of a long chunk.
  const hasContent = (text: string) =>
    text.includes(marker)
      ? /\p{L}/u.test(prose(text))
      : /[\p{L}\p{N}]/u.test(prose(text));
  if (!hasContent(input)) return block;
  const translations: string[] = [];
  for (const raw of chunks(input, marker)) {
    if (!hasContent(raw)) {
      translations.push(raw);
      continue;
    }
    const result = await request(raw);
    if (!visibleText.test(prose(result))) {
      if (/\p{L}/u.test(prose(raw)))
        throw new InvalidTranslation(
          "The provider returned an empty translation.",
        );
      translations.push(raw);
      continue;
    }
    if (
      langfrom.split(/[-_]/)[0] !== target &&
      ["body", "abstract", "footnote"].includes(block.kind) &&
      (raw.match(/\p{Ll}{3,}/gu) || []).length >= 12 &&
      /[.!?:;]/.test(raw) &&
      result.replace(/\s+/g, " ").trim() === raw.replace(/\s+/g, " ").trim()
    )
      throw new InvalidTranslation(
        "The provider returned the original prose unchanged. No replacement was saved; check the source/target languages and retry Translate.",
      );
    translations.push(result.replace(/\s*\n\s*/g, " ").trim());
  }
  const translated = translations.join(" ");
  if (!protectedMath.length) return { ...block, text: translated };

  const restoredMath: NonNullable<ReadingBlock["inlineMath"]> = [];
  const seen = new Set<string>();
  let offsetDelta = 0;
  // The provider may reorder markers. Restore by output position, never by
  // replacing text inside an expression we already put back.
  const text = translated.replace(tokens, (token, offset: number) => {
    const math = protectedMath[Number(token.slice(marker.length, -1))];
    if (!math || math.token !== token || seen.has(token))
      throw new InvalidTranslation(
        "The provider changed or duplicated an inline equation marker. No replacement was saved.",
      );
    seen.add(token);
    const start = offset + offsetDelta;
    offsetDelta += math.text.length - token.length;
    restoredMath.push({ ...math.span, start, end: start + math.text.length });
    return math.text;
  });
  if (seen.size !== protectedMath.length || text.includes(marker))
    throw new InvalidTranslation(
      "The provider changed or omitted an inline equation marker. No replacement was saved; retry Translate or choose another provider.",
    );
  return { ...block, text, inlineMath: restoredMath };
}
