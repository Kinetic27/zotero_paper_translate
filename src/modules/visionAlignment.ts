import type { ReadingBlock, ReadingPage, TextOrigin } from "./pdfReadingTypes";

// Join fragmented words, ligatures and punctuation variants without relying
// on the model and PDF.js agreeing on line, column or paragraph order.
function normalized(text: string) {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
}

const width = 6;
function anchors(text: string, visit: (key: string, offset: number) => void) {
  if (text.length < 3) return;
  for (let i = 0; i <= Math.max(0, text.length - width); ++i)
    visit(text.slice(i, i + width), i);
}

type Line = { block: ReadingBlock; origin: TextOrigin; text: string };

/** Prefer actual text-layer positions over approximate image boxes. */
export function alignTranscription(
  transcribed: ReadingPage,
  local: ReadingPage,
): ReadingPage {
  if (transcribed.page !== local.page) return transcribed;
  const index = new Map<string, Line | null>();
  for (const block of local.blocks) {
    for (const origin of block.origins) {
      if (!origin.rects?.length || origin.page !== transcribed.page) continue;
      const text = normalized(block.text.slice(origin.start, origin.end));
      const line = { block, origin, text };
      anchors(text, (key) => {
        const previous = index.get(key);
        if (previous !== line)
          index.set(key, previous === undefined ? line : null);
      });
    }
  }
  if (!index.size) return transcribed;
  const blocks = transcribed.blocks.map((block) => {
    const text = normalized(block.text);
    const hits = new Map<Line, { coverage: number; end: number }>();
    anchors(text, (key, offset) => {
      const line = index.get(key);
      if (!line) return;
      const hit = hits.get(line) ?? { coverage: 0, end: 0 };
      const end = offset + key.length;
      hit.coverage += end - Math.max(offset, hit.end);
      hit.end = end;
      hits.set(line, hit);
    });
    const origins: TextOrigin[] = [];
    let coverage = 0;
    let first: ReadingBlock | undefined;
    for (const [line, hit] of hits) {
      // Require evidence from most of the shorter fragment. A single shared
      // technical term must not light up an unrelated paragraph.
      const shorter = Math.min(line.text.length, text.length);
      if (
        hit.coverage < shorter * 0.5 ||
        (hit.coverage < 10 && line.text !== text)
      )
        continue;
      coverage += hit.coverage;
      origins.push(line.origin);
      first ??= line.block;
    }
    if (!first || coverage < text.length * 0.45) return block;
    return {
      ...block,
      origins,
      ...(block.kind === "body"
        ? {
            kind: first.kind,
            startsIndented: first.startsIndented,
            runningCandidate: first.runningCandidate,
          }
        : {}),
    };
  });
  return { page: transcribed.page, blocks };
}
