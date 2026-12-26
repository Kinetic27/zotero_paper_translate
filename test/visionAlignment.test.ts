import { alignTranscription } from "../src/modules/visionAlignment";
import type { ReadingBlock } from "../src/modules/pdfReadingTypes";

function paragraph(text: string, y?: number): ReadingBlock {
  return {
    kind: "body",
    translate: true,
    text,
    origins: [
      {
        page: 2,
        start: 0,
        end: text.length,
        ...(y === undefined ? {} : { rects: [[12, y, 250, y + 12]] }),
      },
    ],
  };
}

describe("Image paragraph alignment", function () {
  it("links OCR to actual lines across column reordering, punctuation and OCR errors without assigning repeated labels", function () {
    const local = {
      page: 2,
      blocks: [
        paragraph("Repeated label", 720),
        paragraph("The efﬁcient multi-stage estimator converges", 692),
        paragraph("under these conditions.", 675),
        paragraph("Repeated label", 500),
        paragraph("Different text on the right side.", 473),
      ],
    };
    const source = {
      page: 2,
      blocks: [
        paragraph("Different text on the right side!", 280),
        paragraph("Repeated label"),
        paragraph(
          "The efficient multistage estimat0r converges under these conditions.",
          300,
        ),
        paragraph("No evidence for this paragraph.", 320),
      ],
    };
    const { blocks } = alignTranscription(source, local);
    assert.deepEqual(
      blocks.map((block) =>
        block.origins.flatMap((o) => o.rects?.map((r) => r[1]) || []),
      ),
      [[473], [], [692, 675], [320]],
    );
    assert.include(blocks[2].text, "estimat0r");
  });
});
