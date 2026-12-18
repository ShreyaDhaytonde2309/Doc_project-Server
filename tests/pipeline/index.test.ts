import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/pipeline/extraction", () => ({
  extractDocument: vi.fn(),
}));

vi.mock("../../src/pipeline/chunking", () => ({
  chunkStructuredContent: vi.fn(),
}));

import { chunkStructuredContent } from "../../src/pipeline/chunking";
import { extractDocument } from "../../src/pipeline/extraction";
import { processDocument } from "../../src/pipeline/index";

describe("processDocument", () => {
  beforeEach(() => {
    vi.mocked(extractDocument).mockReset();
    vi.mocked(chunkStructuredContent).mockReset();
  });

  it("should call extractDocument with the given file path and extension", async () => {
    const structuredContent = { pages: [] } as any;
    vi.mocked(extractDocument).mockResolvedValue(structuredContent);
    vi.mocked(chunkStructuredContent).mockResolvedValue([]);

    await processDocument("test.pdf", ".pdf");

    expect(extractDocument).toHaveBeenCalledWith("test.pdf", ".pdf");
  });

  it("should pass the extracted content into chunkStructuredContent", async () => {
    const structuredContent = { pages: ["some content"] } as any;
    vi.mocked(extractDocument).mockResolvedValue(structuredContent);
    vi.mocked(chunkStructuredContent).mockResolvedValue([]);

    await processDocument("test.docx", ".docx");

    expect(chunkStructuredContent).toHaveBeenCalledWith(structuredContent);
  });

  it("should return the chunks produced by chunkStructuredContent", async () => {
    const chunks = [{ text: "chunk one" }, { text: "chunk two" }] as any;
    vi.mocked(extractDocument).mockResolvedValue({ pages: [] } as any);
    vi.mocked(chunkStructuredContent).mockResolvedValue(chunks);

    const result = await processDocument("test.txt", ".txt");

    expect(result).toBe(chunks);
  });
});
