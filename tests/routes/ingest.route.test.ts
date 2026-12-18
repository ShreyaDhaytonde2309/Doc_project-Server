import express from "express";
import fs from "fs";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/lib/hash", () => ({
  hashFile: vi.fn(),
}));
vi.mock("../../src/pipeline", () => ({
  processDocument: vi.fn(),
  extractDocument: vi.fn(),
}));
vi.mock("../../src/pipeline/vectorstore", () => ({
  storeChunks: vi.fn(),
}));
vi.mock("../../src/lib/documentStore", () => ({
  createDocument: vi.fn(),
  getDocumentById: vi.fn(),
  markDocumentProcessed: vi.fn(),
  markDocumentFailed: vi.fn(),
}));
vi.mock("../../src/lib/moderation", () => ({
  assertSafeContent: vi.fn(),
}));

import {
  createDocument,
  getDocumentById,
  markDocumentFailed,
  markDocumentProcessed,
} from "../../src/lib/documentStore";
import { hashFile } from "../../src/lib/hash";
import { assertSafeContent } from "../../src/lib/moderation";

import { extractDocument, processDocument } from "../../src/pipeline";
import { storeChunks } from "../../src/pipeline/vectorstore";

import errorHandler from "../../src/middleware/errorHandler";
import ingestRoute from "../../src/routes/ingest.route";

function createApp() {
  const app = express();
  app.use(express.json());
  app.use("/ingest", ingestRoute);
  app.use(errorHandler);
  return app;
}

function flushMicrotasks(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

describe("POST /ingest", () => {
  let app: express.Express;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    app = createApp();

    vi.mocked(hashFile).mockResolvedValue("hash123");
    vi.mocked(createDocument).mockImplementation((name: string) => ({ id: 1, name }));
    vi.mocked(extractDocument).mockResolvedValue([{ text: "content", metadata: {} } as any]);
  });

  it("should return 400 when no files are uploaded", async () => {
    const res = await request(app).post("/ingest");

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "No files uploaded. Please attach at least one document." });
  });

  it("should upload a single file successfully as pending", async () => {
    const res = await request(app)
      .post("/ingest")
      .attach("files", Buffer.from("%PDF-1.4 fake pdf content"), "test.pdf");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ uploaded: [{ id: 1, name: "test.pdf" }], failed: [] });
    expect(createDocument).toHaveBeenCalledWith("test.pdf", expect.any(String), expect.any(Number), "hash123");
  });

  it("should upload multiple files in one request", async () => {
    let counter = 0;
    vi.mocked(createDocument).mockImplementation((name: string) => ({ id: ++counter, name }));

    const res = await request(app)
      .post("/ingest")
      .attach("files", Buffer.from("a"), "a.pdf")
      .attach("files", Buffer.from("b"), "b.pdf");

    expect(res.status).toBe(200);
    expect(res.body.uploaded).toEqual([
      { id: 1, name: "a.pdf" },
      { id: 2, name: "b.pdf" },
    ]);
    expect(res.body.failed).toEqual([]);
  });

  it("should reject an unreadable (e.g. password-protected or corrupted) file at upload time instead of creating a document", async () => {
    const { AppError } = await import("../../src/lib/errors");
    vi.mocked(extractDocument).mockRejectedValue(
      new AppError(400, "This file could not be read. It may be corrupted, password-protected, or in an unsupported format.")
    );

    const res = await request(app)
      .post("/ingest")
      .attach("files", Buffer.from("%PDF-1.4"), "protected.pdf");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      uploaded: [],
      failed: [
        {
          originalName: "protected.pdf",
          error: "This file could not be read. It may be corrupted, password-protected, or in an unsupported format.",
        },
      ],
    });
    expect(createDocument).not.toHaveBeenCalled();
  });

  it("should not reject a readable file that simply has no extractable text", async () => {
    vi.mocked(extractDocument).mockResolvedValue([]);

    const res = await request(app)
      .post("/ingest")
      .attach("files", Buffer.from("%PDF-1.4"), "scanned.pdf");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ uploaded: [{ id: 1, name: "scanned.pdf" }], failed: [] });
  });

  it("should reject an unsupported file type without failing the whole batch", async () => {
    const res = await request(app)
      .post("/ingest")
      .attach("files", Buffer.from("data"), "malware.exe")
      .attach("files", Buffer.from("%PDF-1.4"), "ok.pdf");

    expect(res.status).toBe(200);
    expect(res.body.uploaded).toEqual([{ id: 1, name: "ok.pdf" }]);
    expect(res.body.failed).toEqual([{ originalName: "malware.exe", error: expect.stringContaining("Unsupported file type.") }]);
  });

  it("should sanitize path separators out of the document name", async () => {
    const res = await request(app)
      .post("/ingest")
      .attach("files", Buffer.from("%PDF-1.4"), "sub/evil.pdf");

    expect(res.status).toBe(200);
    expect(createDocument).toHaveBeenCalledWith("evil.pdf", expect.any(String), expect.any(Number), "hash123");
  });

  it("should clean up temporary upload files after processing", async () => {
    const unlinkSpy = vi.spyOn(fs, "unlink");

    await request(app).post("/ingest").attach("files", Buffer.from("%PDF-1.4"), "test.pdf");

    expect(unlinkSpy).toHaveBeenCalled();
    const [cleanedPath] = unlinkSpy.mock.calls[0];
    expect(cleanedPath).toContain("tmp-uploads");
  });

  it("should automatically start background processing for an uploaded document, with no separate call needed", async () => {
    vi.mocked(getDocumentById).mockReturnValue({
      id: 1,
      name: "test.pdf",
      status: "pending",
      filePath: "/tmp/test.pdf",
      contentHash: "hash123",
    });
    vi.mocked(processDocument).mockResolvedValue([{ text: "content", metadata: {} } as any]);
    vi.mocked(storeChunks).mockResolvedValue(true);
    vi.mocked(assertSafeContent).mockResolvedValue(undefined);

    await request(app).post("/ingest").attach("files", Buffer.from("%PDF-1.4"), "test.pdf");
    await flushMicrotasks();

    expect(storeChunks).toHaveBeenCalledWith(expect.any(Array), { documentName: "test.pdf", contentHash: "hash123" });
    expect(markDocumentProcessed).toHaveBeenCalledWith(1, 1);
  });
});

describe("POST /ingest/process", () => {
  let app: express.Express;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    app = createApp();

    vi.mocked(processDocument).mockResolvedValue([{ text: "content", metadata: {} } as any]);
    vi.mocked(storeChunks).mockResolvedValue(true);
    vi.mocked(assertSafeContent).mockResolvedValue(undefined);
    vi.mocked(getDocumentById).mockImplementation((id: number) => ({
      id,
      name: "doc.pdf",
      status: "pending",
      filePath: "/tmp/doc.pdf",
      contentHash: "hash123",
    }));
  });

  it("should return 400 when documentIds is missing or empty", async () => {
    const res = await request(app).post("/ingest/process").send({ documentIds: [] });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "At least one document id is required." });
  });

  it("should return 400 when more than the batch limit is requested", async () => {
    const res = await request(app)
      .post("/ingest/process")
      .send({ documentIds: Array.from({ length: 11 }, (_, i) => i + 1) });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "You can process at most 10 documents at once." });
  });

  it("should return 400 when none of the requested documents are eligible", async () => {
    vi.mocked(getDocumentById).mockReturnValue({
      id: 1,
      name: "doc.pdf",
      status: "processed",
      filePath: "/tmp/doc.pdf",
      contentHash: "hash123",
    });

    const res = await request(app).post("/ingest/process").send({ documentIds: [1] });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "None of the selected documents can be processed right now." });
  });

  it("should accept eligible pending documents immediately without waiting for processing", async () => {
    const res = await request(app).post("/ingest/process").send({ documentIds: [1] });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ accepted: [1] });
  });

  it("should accept a previously failed document for reprocessing", async () => {
    vi.mocked(getDocumentById).mockReturnValue({
      id: 1,
      name: "doc.pdf",
      status: "failed",
      filePath: "/tmp/doc.pdf",
      contentHash: "hash123",
    });

    const res = await request(app).post("/ingest/process").send({ documentIds: [1] });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ accepted: [1] });
  });

  it("should process the document in the background and mark it processed", async () => {
    await request(app).post("/ingest/process").send({ documentIds: [1] });
    await flushMicrotasks();

    expect(storeChunks).toHaveBeenCalledWith(expect.any(Array), { documentName: "doc.pdf", contentHash: "hash123" });
    expect(markDocumentProcessed).toHaveBeenCalledWith(1, 1);
  });

  it("should mark the document failed instead of throwing when extraction yields no text", async () => {
    vi.mocked(processDocument).mockResolvedValue([]);

    await request(app).post("/ingest/process").send({ documentIds: [1] });
    await flushMicrotasks();

    expect(markDocumentFailed).toHaveBeenCalledWith(
      1,
      "No extractable text was found in this document (it may be scanned, blank, or image-only)."
    );
    expect(storeChunks).not.toHaveBeenCalled();
  });

  it("should mark the document failed when moderation rejects its content", async () => {
    vi.mocked(assertSafeContent).mockRejectedValue(
      new (await import("../../src/lib/errors")).AppError(400, "This document was rejected because it contains content flagged for: violence.")
    );

    await request(app).post("/ingest/process").send({ documentIds: [1] });
    await flushMicrotasks();

    expect(markDocumentFailed).toHaveBeenCalledWith(
      1,
      "This document was rejected because it contains content flagged for: violence."
    );
  });

  it("should mask an unexpected processing failure behind a generic message", async () => {
    vi.mocked(processDocument).mockRejectedValue(new Error("chunking exploded"));

    await request(app).post("/ingest/process").send({ documentIds: [1] });
    await flushMicrotasks();

    expect(markDocumentFailed).toHaveBeenCalledWith(1, "Failed to process this document. Please try again.");
  });
});
