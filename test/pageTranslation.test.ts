import { translateReadingBlock } from "../src/modules/pageTranslation";
import type { ReadingBlock } from "../src/modules/pdfReadingTypes";

describe("PDF translation request boundaries", function () {
  it("keeps a supplementary character and a one-character CJK tail translatable across the chunk limit", async function () {
    const prefix = "文".repeat(1199);
    const sent: string[] = [];
    const result = await translateReadingBlock(
      { kind: "body", text: prefix + "𠀀", translate: true, origins: [] },
      "zh-CN",
      "ko-KR",
      async (raw) => {
        sent.push(raw);
        return raw === "𠀀" ? "끝" : "본문";
      },
    );
    assert.deepEqual(sent, [prefix, "𠀀"]);
    assert.equal(result.text, "본문 끝");
  });

  it("retains an equation-only tail locally and restores its source span after translation", async function () {
    const prefix = "a".repeat(1198);
    const block: ReadingBlock = {
      kind: "body",
      text: `${prefix} x².`,
      translate: true,
      origins: [],
      inlineMath: [{ start: 1199, end: 1201, page: 2, rect: [12, 24, 30, 40] }],
    };
    const sent: string[] = [];
    const result = await translateReadingBlock(
      block,
      "en",
      "ko",
      async (raw) => {
        sent.push(raw);
        return "식";
      },
    );
    assert.deepEqual(sent, [prefix]);
    assert.equal(result.text, "식 x².");
    assert.deepEqual(result.inlineMath, [
      { start: 2, end: 4, page: 2, rect: [12, 24, 30, 40] },
    ]);
  });
});
