import express from "express";
import fs from "fs";
import os from "os";
import path from "path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/lib/documentStore", () => ({
  listDocuments: vi.fn(),
  getDocumentFilePath: vi.fn(),
  getDocumentVersion: vi.fn(),
  removeDocumentVersion: vi.fn(),
}));
vi.mock("../../src/pipeline/vectorstore", () => ({
  deleteDocumentChunks: vi.fn(),
}));
vi.mock("../../src/middleware/auth", () => ({
  requireAdmin: (req: any, res: any, next: any) => next(),
}));

import { getDocumentFilePath, getDocumentVersion, listDocuments, removeDocumentVersion } from "../../src/lib/documentStore";

import { deleteDocumentChunks } from "../../src/pipeline/vectorstore";

import errorHandler from "../../src/middleware/errorHandler";
import documentsRoute from "../../src/routes/documents.route";

function createApp() {
  const app = express();
  app.use(express.json());
  app.use("/documents", documentsRoute);
  app.use(errorHandler);
  return app;
}

describe("documents.route", () => {
  let app: express.Express;
  let tempFilePath: string;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    app = createApp();

    tempFilePath = path.join(os.tmpdir(), `documents-route-test-${Date.now()}.txt`);
    fs.writeFileSync(tempFilePath, "hello world");
  });

  afterEach(() => {
    fs.rmSync(tempFilePath, { force: true });
  });

  describe("GET /documents", () => {
    it("should return 200 with the documents list from listDocuments", async () => {
      const documents = [
        {
          id: 1,
          name: "policy.pdf",
          chunkCount: 3,
          fileSize: 1024,
          uploadedAt: "2026-01-01T00:00:00.000Z",
          status: "processed" as const,
          errorMessage: null,
        },
      ];
      vi.mocked(listDocuments).mockReturnValue(documents);

      const res = await request(app).get("/documents");

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ documents });
    });
  });

  describe("GET /documents/by-name/:name/download", () => {
    it("should return 404 when the document does not exist", async () => {
      vi.mocked(getDocumentFilePath).mockReturnValue(null);

      const res = await request(app).get("/documents/by-name/missing.pdf/download");

      expect(res.status).toBe(404);
      expect(res.body).toEqual({ error: "Document not found." });
    });

    it("should download the latest version's file when the document exists", async () => {
      vi.mocked(getDocumentFilePath).mockReturnValue(tempFilePath);

      const res = await request(app).get("/documents/by-name/report.pdf/download");

      expect(getDocumentFilePath).toHaveBeenCalledWith("report.pdf");
      expect(res.status).toBe(200);
      expect(res.headers["content-disposition"]).toContain("attachment");
      expect(res.headers["content-disposition"]).toContain("report.pdf");
      expect(res.text).toBe("hello world");
    });
  });

  describe("GET /documents/by-name/:name/view", () => {
    it("should return 404 when the document does not exist", async () => {
      vi.mocked(getDocumentFilePath).mockReturnValue(null);

      const res = await request(app).get("/documents/by-name/missing.pdf/view");

      expect(res.status).toBe(404);
      expect(res.body).toEqual({ error: "Document not found." });
    });

    it("should set an inline Content-Disposition header and serve the latest version", async () => {
      vi.mocked(getDocumentFilePath).mockReturnValue(tempFilePath);

      const res = await request(app).get("/documents/by-name/report.pdf/view");

      expect(getDocumentFilePath).toHaveBeenCalledWith("report.pdf");
      expect(res.status).toBe(200);
      expect(res.headers["content-disposition"]).toBe('inline; filename="report.pdf"');
      expect(res.text).toBe("hello world");
    });
  });

  describe("GET /documents/:id/download", () => {
    it("should return 404 when the version does not exist", async () => {
      vi.mocked(getDocumentVersion).mockReturnValue(null);

      const res = await request(app).get("/documents/999/download");

      expect(res.status).toBe(404);
      expect(res.body).toEqual({ error: "Document not found." });
    });

    it("should download that specific version's file", async () => {
      vi.mocked(getDocumentVersion).mockReturnValue({
        name: "report.pdf",
        contentHash: "hash123",
        filePath: tempFilePath,
      });

      const res = await request(app).get("/documents/7/download");

      expect(getDocumentVersion).toHaveBeenCalledWith(7);
      expect(res.status).toBe(200);
      expect(res.headers["content-disposition"]).toContain("attachment");
      expect(res.headers["content-disposition"]).toContain("report.pdf");
      expect(res.text).toBe("hello world");
    });
  });

  describe("GET /documents/:id/view", () => {
    it("should return 404 when the version does not exist", async () => {
      vi.mocked(getDocumentVersion).mockReturnValue(null);

      const res = await request(app).get("/documents/999/view");

      expect(res.status).toBe(404);
      expect(res.body).toEqual({ error: "Document not found." });
    });

    it("should set an inline Content-Disposition header and serve that specific version", async () => {
      vi.mocked(getDocumentVersion).mockReturnValue({
        name: "report.pdf",
        contentHash: "hash123",
        filePath: tempFilePath,
      });

      const res = await request(app).get("/documents/7/view");

      expect(getDocumentVersion).toHaveBeenCalledWith(7);
      expect(res.status).toBe(200);
      expect(res.headers["content-disposition"]).toBe('inline; filename="report.pdf"');
      expect(res.text).toBe("hello world");
    });
  });

  describe("DELETE /documents/:id", () => {
    it("should return 404 and not delete anything when the version does not exist", async () => {
      vi.mocked(getDocumentVersion).mockReturnValue(null);

      const res = await request(app).delete("/documents/999");

      expect(res.status).toBe(404);
      expect(res.body).toEqual({ error: "Document not found." });
      expect(deleteDocumentChunks).not.toHaveBeenCalled();
      expect(removeDocumentVersion).not.toHaveBeenCalled();
    });

    it("should delete only that version's chunks and record, returning success", async () => {
      vi.mocked(getDocumentVersion).mockReturnValue({
        name: "report.pdf",
        contentHash: "hash123",
        filePath: tempFilePath,
      });
      vi.mocked(deleteDocumentChunks).mockResolvedValue(undefined);
      vi.mocked(removeDocumentVersion).mockReturnValue(undefined);

      const res = await request(app).delete("/documents/7");

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ success: true });
      expect(deleteDocumentChunks).toHaveBeenCalledWith("report.pdf", "hash123");
      expect(removeDocumentVersion).toHaveBeenCalledWith(7);
    });

    it("should forward errors from deleteDocumentChunks to the error handler", async () => {
      vi.mocked(getDocumentVersion).mockReturnValue({
        name: "report.pdf",
        contentHash: "hash123",
        filePath: tempFilePath,
      });
      vi.mocked(deleteDocumentChunks).mockRejectedValue(new Error("boom"));

      const res = await request(app).delete("/documents/7");

      expect(res.status).toBe(500);
      expect(res.body).toEqual({ error: "Internal server error" });
      expect(removeDocumentVersion).not.toHaveBeenCalled();
    });
  });
});
