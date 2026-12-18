import { describe, expect, it } from "vitest";

import { chunkStructuredContent } from "../../src/pipeline/chunking";

describe("chunkStructuredContent", () => {
  it("should map a text chunk with its page and heading metadata", async () => {
    const chunks = await chunkStructuredContent([
      { text: "Some paragraph content.", metadata: { pageNumber: 1, closestHeading: "Introduction", isTableChunk: false } } as any,
    ]);

    expect(chunks).toEqual([{ text: "Some paragraph content.", metadata: { page: 1, heading: "Introduction", isTable: false } }]);
  });

  it("should keep a table chunk whole instead of splitting it", async () => {
    const tableText = "Header1 | Header2\nRow1 | Row2";

    const chunks = await chunkStructuredContent([{ text: tableText, metadata: { pageNumber: 3, isTableChunk: true } } as any]);

    expect(chunks).toEqual([{ text: tableText, metadata: { page: 3, heading: null, isTable: true } }]);
  });

  it("should report the sheet name as the page for a spreadsheet chunk", async () => {
    const chunks = await chunkStructuredContent([{ text: "Revenue data.", metadata: { sheetName: "Q3 Revenue" } } as any]);

    expect(chunks).toEqual([{ text: "Revenue data.", metadata: { page: "Q3 Revenue", heading: null, isTable: false } }]);
  });

  it("should report the slide number as the page for a presentation chunk", async () => {
    const chunks = await chunkStructuredContent([{ text: "Slide content.", metadata: { slideNumber: 2 } } as any]);

    expect(chunks).toEqual([{ text: "Slide content.", metadata: { page: 2, heading: null, isTable: false } }]);
  });

  it("should split an oversized text chunk into multiple smaller chunks that keep the same page", async () => {
    const longText = "Sentence number here. ".repeat(100);

    const chunks = await chunkStructuredContent([{ text: longText, metadata: { pageNumber: 1 } } as any]);

    expect(chunks.length).toBeGreaterThan(1);
    chunks.forEach((chunk) => expect(chunk.metadata.page).toBe(1));
  });

  it("should return an empty array for empty input", async () => {
    const chunks = await chunkStructuredContent([]);

    expect(chunks).toEqual([]);
  });

  describe("groupByHeading", () => {
    it("should merge consecutive text chunks that share the same heading into one passage", async () => {
      const chunks = await chunkStructuredContent([
        { text: "Field: Name", metadata: { pageNumber: 1, closestHeading: "Form", isTableChunk: false } },
        { text: "Field: Address", metadata: { pageNumber: 1, closestHeading: "Form", isTableChunk: false } },
        { text: "Field: Phone", metadata: { pageNumber: 1, closestHeading: "Form", isTableChunk: false } },
      ] as any);

      expect(chunks).toEqual([
        { text: "Field: Name\nField: Address\nField: Phone", metadata: { page: 1, heading: "Form", isTable: false } },
      ]);
    });

    it("should not merge consecutive text chunks with different headings", async () => {
      const chunks = await chunkStructuredContent([
        { text: "Intro paragraph.", metadata: { pageNumber: 1, closestHeading: "Introduction", isTableChunk: false } },
        { text: "Summary paragraph.", metadata: { pageNumber: 1, closestHeading: "Summary", isTableChunk: false } },
      ] as any);

      expect(chunks).toEqual([
        { text: "Intro paragraph.", metadata: { page: 1, heading: "Introduction", isTable: false } },
        { text: "Summary paragraph.", metadata: { page: 1, heading: "Summary", isTable: false } },
      ]);
    });

    it("should start a new group when the heading changes, even if an earlier group had the same heading", async () => {
      const chunks = await chunkStructuredContent([
        { text: "First A section.", metadata: { pageNumber: 1, closestHeading: "A", isTableChunk: false } },
        { text: "B section text.", metadata: { pageNumber: 1, closestHeading: "B", isTableChunk: false } },
        { text: "Second A section.", metadata: { pageNumber: 2, closestHeading: "A", isTableChunk: false } },
      ] as any);

      expect(chunks).toEqual([
        { text: "First A section.", metadata: { page: 1, heading: "A", isTable: false } },
        { text: "B section text.", metadata: { page: 1, heading: "B", isTable: false } },
        { text: "Second A section.", metadata: { page: 2, heading: "A", isTable: false } },
      ]);
    });

    it("should merge consecutive chunks that have no heading at all", async () => {
      const chunks = await chunkStructuredContent([
        { text: "Line one.", metadata: { pageNumber: 1, isTableChunk: false } },
        { text: "Line two.", metadata: { pageNumber: 1, isTableChunk: false } },
      ] as any);

      expect(chunks).toEqual([{ text: "Line one.\nLine two.", metadata: { page: 1, heading: null, isTable: false } }]);
    });

    it("should not merge same-heading chunks across a page break, so each keeps its own page", async () => {
      const chunks = await chunkStructuredContent([
        { text: "Row one.", metadata: { pageNumber: 1, closestHeading: "Details", isTableChunk: false } },
        { text: "Row two.", metadata: { pageNumber: 2, closestHeading: "Details", isTableChunk: false } },
      ] as any);

      expect(chunks).toEqual([
        { text: "Row one.", metadata: { page: 1, heading: "Details", isTable: false } },
        { text: "Row two.", metadata: { page: 2, heading: "Details", isTable: false } },
      ]);
    });

    it("should not let a table chunk in between break the merge of same-heading text chunks", async () => {
      const chunks = await chunkStructuredContent([
        { text: "Detail A.", metadata: { pageNumber: 1, closestHeading: "Details", isTableChunk: false } },
        { text: "Header | Value\nRow | Data", metadata: { pageNumber: 1, isTableChunk: true } },
        { text: "Detail B.", metadata: { pageNumber: 1, closestHeading: "Details", isTableChunk: false } },
      ] as any);

      expect(chunks).toEqual([
        { text: "Detail A.\nDetail B.", metadata: { page: 1, heading: "Details", isTable: false } },
        { text: "Header | Value\nRow | Data", metadata: { page: 1, heading: null, isTable: true } },
      ]);
    });
  });
});
