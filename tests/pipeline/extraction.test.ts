import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("officeparser", async () => {
  const actual = await vi.importActual<typeof import("officeparser")>("officeparser");
  return {
    ...actual,
    OfficeParser: { parseOffice: vi.fn() },
  };
});

import { OfficeErrorType, OfficeParser } from "officeparser";

import { CHUNK_SIZE } from "../../src/constants/limits";

import { extractDocument } from "../../src/pipeline/extraction";

function mockAst({ type = "pdf", chunks = [] as any[], content = [] as any[], attachments = [] as any[] } = {}) {
  return {
    type,
    content,
    attachments,
    to: vi.fn().mockResolvedValue({ value: chunks }),
  };
}

describe("extractDocument", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should throw error when file path is missing", async () => {
    await expect(extractDocument("", ".pdf")).rejects.toThrow("Valid file path is required.");
  });

  it("should throw error for unsupported file type", async () => {
    await expect(extractDocument("test.xyz", ".xyz")).rejects.toThrow("Unsupported file type.");
  });

  it("should extract structured chunks and drop blank ones", async () => {
    const ast = mockAst({
      type: "pdf",
      chunks: [
        { text: "Real content from page one.", metadata: { pageNumber: 1, closestHeading: "Introduction", isTableChunk: false } },
        { text: "  ", metadata: { pageNumber: 2 } },
      ],
    });

    vi.mocked(OfficeParser.parseOffice).mockResolvedValue(ast as any);

    const chunks = await extractDocument("test.pdf", ".pdf");

    expect(chunks).toEqual([
      { text: "Real content from page one.", metadata: { pageNumber: 1, closestHeading: "Introduction", isTableChunk: false } },
    ]);
    expect(ast.to).toHaveBeenCalledWith(
      "chunks",
      expect.objectContaining({ chunksConfig: expect.objectContaining({ strategy: "document-structure", splitBy: "page" }) })
    );
  });

  it("should split PPTX documents by slide", async () => {
    const ast = mockAst({ type: "pptx", chunks: [{ text: "Slide one.", metadata: { slideNumber: 1 } }] });
    vi.mocked(OfficeParser.parseOffice).mockResolvedValue(ast as any);

    await extractDocument("test.pptx", ".pptx");

    expect(ast.to).toHaveBeenCalledWith(
      "chunks",
      expect.objectContaining({ chunksConfig: expect.objectContaining({ splitBy: "slide" }) })
    );
  });

  it("should split XLSX documents by sheet", async () => {
    const ast = mockAst({ type: "xlsx", chunks: [{ text: "Revenue data.", metadata: { sheetName: "Q3" } }] });
    vi.mocked(OfficeParser.parseOffice).mockResolvedValue(ast as any);

    await extractDocument("test.xlsx", ".xlsx");

    expect(ast.to).toHaveBeenCalledWith(
      "chunks",
      expect.objectContaining({ chunksConfig: expect.objectContaining({ splitBy: "sheet" }) })
    );
  });

  it("should split DOCX documents by heading, since no splitBy is configured for docx", async () => {
    const ast = mockAst({ type: "docx", chunks: [{ text: "Body text.", metadata: { closestHeading: "Overview" } }] });
    vi.mocked(OfficeParser.parseOffice).mockResolvedValue(ast as any);

    await extractDocument("test.docx", ".docx");

    expect(ast.to).toHaveBeenCalledWith(
      "chunks",
      expect.objectContaining({ chunksConfig: expect.objectContaining({ splitBy: "heading" }) })
    );
  });

  it("should request attachment extraction and OCR from the parser", async () => {
    const ast = mockAst({ type: "pdf", chunks: [{ text: "Body text.", metadata: { pageNumber: 1 } }] });
    vi.mocked(OfficeParser.parseOffice).mockResolvedValue(ast as any);

    await extractDocument("test.pdf", ".pdf");

    expect(OfficeParser.parseOffice).toHaveBeenCalledWith(
      "test.pdf",
      expect.objectContaining({ extractAttachments: true, ocr: true })
    );
  });

  it("should skip attachment extraction and OCR for XLSX files", async () => {
    const ast = mockAst({ type: "xlsx", chunks: [{ text: "Revenue data.", metadata: { sheetName: "Q3" } }] });
    vi.mocked(OfficeParser.parseOffice).mockResolvedValue(ast as any);

    await extractDocument("test.xlsx", ".xlsx");

    expect(OfficeParser.parseOffice).toHaveBeenCalledWith(
      "test.xlsx",
      expect.objectContaining({ extractAttachments: false, ocr: false })
    );
  });

  it("should skip attachment extraction and OCR when skipOcr is requested, even for a PDF", async () => {
    const ast = mockAst({ type: "pdf", chunks: [{ text: "Body text.", metadata: { pageNumber: 1 } }] });
    vi.mocked(OfficeParser.parseOffice).mockResolvedValue(ast as any);

    await extractDocument("test.pdf", ".pdf", { skipOcr: true });

    expect(OfficeParser.parseOffice).toHaveBeenCalledWith(
      "test.pdf",
      expect.objectContaining({ extractAttachments: false, ocr: false })
    );
  });

  it("should turn an OCR'd image into its own chunk, carrying the nearest page/heading context", async () => {
    const ast = mockAst({
      type: "pdf",
      chunks: [{ text: "Body text.", metadata: { pageNumber: 1 } }],
      attachments: [
        { type: "image", mimeType: "image/png", data: "base64", name: "image1.png", extension: "png", ocrText: "Revenue: $1.2M" },
      ],
      content: [
        {
          type: "page",
          metadata: { pageNumber: 1 },
          children: [
            { type: "heading", text: "Financials", metadata: { level: 1 } },
            { type: "image", metadata: { attachmentName: "image1.png" } },
          ],
        },
      ],
    });
    vi.mocked(OfficeParser.parseOffice).mockResolvedValue(ast as any);

    const chunks = await extractDocument("test.pdf", ".pdf");

    expect(chunks).toContainEqual({
      text: "Revenue: $1.2M",
      metadata: { sourceType: "pdf", pageNumber: 1, closestHeading: "Financials" },
    });
  });

  it("should turn chart data into a text summary chunk", async () => {
    const ast = mockAst({
      type: "pptx",
      chunks: [{ text: "Slide one.", metadata: { slideNumber: 1 } }],
      attachments: [
        {
          type: "chart",
          mimeType: "application/vnd.oasis.opendocument.chart",
          data: "base64",
          name: "chart1.xml",
          extension: "xml",
          chartData: {
            title: "Sales Growth",
            dataSets: [{ name: "2024", values: ["10", "20", "30"], pointLabels: [] }],
            labels: ["Jan", "Feb", "Mar"],
            rawTexts: [],
          },
        },
      ],
      content: [
        {
          type: "slide",
          metadata: { slideNumber: 1 },
          children: [{ type: "chart", metadata: { attachmentName: "chart1.xml" } }],
        },
      ],
    });
    vi.mocked(OfficeParser.parseOffice).mockResolvedValue(ast as any);

    const chunks = await extractDocument("test.pptx", ".pptx");

    expect(chunks).toContainEqual({
      text: "Sales Growth\n2024: 10, 20, 30\nCategories: Jan, Feb, Mar",
      metadata: { sourceType: "pptx", slideNumber: 1 },
    });
  });

  it("should skip images and charts that have no extractable text", async () => {
    const ast = mockAst({
      type: "pdf",
      chunks: [{ text: "Body text.", metadata: { pageNumber: 1 } }],
      attachments: [
        { type: "image", mimeType: "image/png", data: "base64", name: "image1.png", extension: "png" },
        { type: "chart", mimeType: "application/vnd.oasis.opendocument.chart", data: "base64", name: "chart1.xml", extension: "xml" },
      ],
      content: [
        {
          type: "page",
          metadata: { pageNumber: 1 },
          children: [
            { type: "image", metadata: { attachmentName: "image1.png" } },
            { type: "chart", metadata: { attachmentName: "chart1.xml" } },
          ],
        },
      ],
    });
    vi.mocked(OfficeParser.parseOffice).mockResolvedValue(ast as any);

    const chunks = await extractDocument("test.pdf", ".pdf");

    expect(chunks).toEqual([{ text: "Body text.", metadata: { pageNumber: 1 } }]);
  });

  it("should request document-structure chunking with the configured chunk size and row-based table splitting", async () => {
    const ast = mockAst({ type: "pdf", chunks: [{ text: "Body text.", metadata: { pageNumber: 1 } }] });
    vi.mocked(OfficeParser.parseOffice).mockResolvedValue(ast as any);

    await extractDocument("test.pdf", ".pdf");

    expect(ast.to).toHaveBeenCalledWith("chunks", {
      chunksConfig: {
        strategy: "document-structure",
        splitBy: "page",
        maxChunkSize: CHUNK_SIZE,
        tableSplitStrategy: "row",
      },
    });
  });

  it("should pass table chunks through unchanged", async () => {
    const tableChunk = { text: "Header | Value\nRow | Data", metadata: { pageNumber: 1, isTableChunk: true } };
    const ast = mockAst({ type: "pdf", chunks: [tableChunk] });
    vi.mocked(OfficeParser.parseOffice).mockResolvedValue(ast as any);

    const chunks = await extractDocument("test.pdf", ".pdf");

    expect(chunks).toEqual([tableChunk]);
  });

  it("should return an empty array (not throw) for a blank document with no extractable text", async () => {
    vi.mocked(OfficeParser.parseOffice).mockResolvedValue(mockAst({ chunks: [] }) as any);

    const chunks = await extractDocument("test.pdf", ".pdf");

    expect(chunks).toEqual([]);
  });

  it("should throw a friendly error when the file is corrupted", async () => {
    vi.mocked(OfficeParser.parseOffice).mockRejectedValue({
      officeIssue: { code: OfficeErrorType.FILE_CORRUPTED },
    });

    await expect(extractDocument("test.pdf", ".pdf")).rejects.toThrow(
      "This file could not be read. It may be corrupted or in an unsupported format."
    );
  });

  it.each([OfficeErrorType.REQUIRED_PART_MISSING, OfficeErrorType.ZIP_NO_ENTRIES_FOUND, OfficeErrorType.ZIP_TRUNCATED, OfficeErrorType.EXTENSION_UNSUPPORTED])(
    "should throw the same generic unreadable-file error for office issue code %s",
    async (code) => {
      vi.mocked(OfficeParser.parseOffice).mockRejectedValue({ officeIssue: { code } });

      await expect(extractDocument("test.pdf", ".pdf")).rejects.toThrow(
        "This file could not be read. It may be corrupted or in an unsupported format."
      );
    }
  );

  it("should throw a friendly error for an unrecognized parse failure", async () => {
    vi.mocked(OfficeParser.parseOffice).mockRejectedValue(new Error("boom"));

    await expect(extractDocument("test.pdf", ".pdf")).rejects.toThrow(
      "This file could not be read. It may be corrupted or in an unsupported format."
    );
  });

  it("should fall back to the generic unreadable-file message when the office issue code is not a known one", async () => {
    vi.mocked(OfficeParser.parseOffice).mockRejectedValue({
      officeIssue: { code: OfficeErrorType.FILE_DOES_NOT_EXIST },
    });

    await expect(extractDocument("test.pdf", ".pdf")).rejects.toThrow(
      "This file could not be read. It may be corrupted or in an unsupported format."
    );
  });

  it("should give a specific password-protected message when the parser reports a password issue", async () => {
    vi.mocked(OfficeParser.parseOffice).mockRejectedValue(new Error("[OfficeParser]: No password given"));

    await expect(extractDocument("test.pdf", ".pdf")).rejects.toThrow(
      "This file is password-protected. Please remove the password and re-upload."
    );
  });
});
