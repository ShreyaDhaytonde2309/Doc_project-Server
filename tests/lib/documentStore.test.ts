import path from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-sqlite3", async () => {
  const actual = await vi.importActual<any>("better-sqlite3");
  const RealDatabase = actual.default;
  class InMemoryDatabase extends RealDatabase {
    constructor() {
      super(":memory:");
    }
  }
  return { default: InMemoryDatabase };
});

vi.mock("fs", async () => {
  const actual = await vi.importActual<typeof import("fs")>("fs");
  return {
    ...actual,
    default: {
      ...actual,
      mkdirSync: vi.fn(),
      copyFileSync: vi.fn(),
      rm: vi.fn(),
    },
    mkdirSync: vi.fn(),
    copyFileSync: vi.fn(),
    rm: vi.fn(),
  };
});

const FILES_DIR = path.join(__dirname, "../../storage/files");
const UUID_FILENAME_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$/;

describe("documentStore", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  describe("listDocuments", () => {
    it("should return an empty array when no documents exist", async () => {
      const { listDocuments } = await import("../../src/lib/documentStore");

      expect(listDocuments()).toEqual([]);
    });

    it("should return documents mapped to camelCase and ordered by uploaded_at DESC", async () => {
      const { createDocument, listDocuments } = await import("../../src/lib/documentStore");

      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
      createDocument("older.pdf", "/tmp/older.pdf", 100, "hash-older");

      vi.setSystemTime(new Date("2026-01-02T00:00:00.000Z"));
      createDocument("newer.pdf", "/tmp/newer.pdf", 200, "hash-newer");
      vi.useRealTimers();

      const documents = listDocuments();

      expect(documents).toHaveLength(2);
      expect(documents[0]).toMatchObject({ name: "newer.pdf", chunkCount: 0, fileSize: 200, status: "pending" });
      expect(documents[1]).toMatchObject({ name: "older.pdf", chunkCount: 0, fileSize: 100, status: "pending" });
      expect(typeof documents[0].id).toBe("number");
      expect(typeof documents[0].uploadedAt).toBe("string");
      expect(documents[0].errorMessage).toBeNull();
    });
  });

  describe("getDocumentFilePath", () => {
    it("should return null when the document does not exist", async () => {
      const { getDocumentFilePath } = await import("../../src/lib/documentStore");

      expect(getDocumentFilePath("missing.pdf")).toBeNull();
    });

    it("should return the joined path with a UUID-based stored file name for an existing document", async () => {
      const { createDocument, getDocumentFilePath } = await import("../../src/lib/documentStore");

      createDocument("report.pdf", "/tmp/report.pdf", 50, "hash-report");

      const filePath = getDocumentFilePath("report.pdf");

      expect(filePath).not.toBeNull();
      expect(path.dirname(filePath as string)).toBe(FILES_DIR);
      expect(path.basename(filePath as string)).toMatch(UUID_FILENAME_PATTERN);
    });
  });

  describe("getDocumentVersion", () => {
    it("should return null when the id does not exist", async () => {
      const { getDocumentVersion } = await import("../../src/lib/documentStore");

      expect(getDocumentVersion(999)).toBeNull();
    });

    it("should return the name, content hash, and file path for an existing version", async () => {
      const { createDocument, getDocumentVersion } = await import("../../src/lib/documentStore");

      const { id } = createDocument("report.pdf", "/tmp/report.pdf", 50, "hash-report");

      const version = getDocumentVersion(id);

      expect(version).not.toBeNull();
      expect(version?.name).toBe("report.pdf");
      expect(version?.contentHash).toBe("hash-report");
      expect(path.dirname(version!.filePath)).toBe(FILES_DIR);
    });
  });

  describe("getDocumentById", () => {
    it("should return null when the id does not exist", async () => {
      const { getDocumentById } = await import("../../src/lib/documentStore");

      expect(getDocumentById(999)).toBeNull();
    });

    it("should return the document's name, status, file path, and content hash", async () => {
      const { createDocument, getDocumentById } = await import("../../src/lib/documentStore");

      const { id } = createDocument("report.pdf", "/tmp/report.pdf", 50, "hash-report");

      const document = getDocumentById(id);

      expect(document).toMatchObject({ id, name: "report.pdf", status: "pending", contentHash: "hash-report" });
      expect(path.dirname(document!.filePath)).toBe(FILES_DIR);
    });
  });

  describe("createDocument", () => {
    it("should insert a pending row with zero chunks and copy the file", async () => {
      const fs = (await import("fs")).default;
      const { createDocument, listDocuments } = await import("../../src/lib/documentStore");

      const created = createDocument("new-doc.pdf", "/tmp/source/new-doc.pdf", 400, "hash-new-doc");

      expect(typeof created.id).toBe("number");
      expect(created.name).toBe("new-doc.pdf");
      expect(fs.copyFileSync).toHaveBeenCalledTimes(1);
      expect(fs.copyFileSync).toHaveBeenCalledWith(
        "/tmp/source/new-doc.pdf",
        expect.stringContaining(path.join(FILES_DIR, ""))
      );

      const documents = listDocuments();
      expect(documents).toHaveLength(1);
      expect(documents[0]).toMatchObject({ name: "new-doc.pdf", chunkCount: 0, fileSize: 400, status: "pending" });
    });

    it("should dedupe a second upload of the same original name instead of overwriting the first", async () => {
      const { createDocument, listDocuments } = await import("../../src/lib/documentStore");

      createDocument("dup.pdf", "/tmp/v1/dup.pdf", 10, "hash-v1");
      createDocument("dup.pdf", "/tmp/v2/dup.pdf", 900, "hash-v2");

      const documents = listDocuments();
      expect(documents).toHaveLength(2);
      expect(documents.map((doc) => doc.name).sort()).toEqual(["dup [1].pdf", "dup.pdf"]);
    });

    it("should never delete a file, even when the same original name is uploaded again", async () => {
      const fs = (await import("fs")).default;
      const { createDocument } = await import("../../src/lib/documentStore");

      createDocument("dup.pdf", "/tmp/v1/dup.pdf", 10, "hash-v1");
      createDocument("dup.pdf", "/tmp/v2/dup.pdf", 900, "hash-v2");

      expect(fs.rm).not.toHaveBeenCalled();
      expect(fs.copyFileSync).toHaveBeenCalledTimes(2);
    });

    it("should increment the counter until it finds a free name", async () => {
      const { createDocument } = await import("../../src/lib/documentStore");

      createDocument("report.pdf", "/tmp/report.pdf", 50, "hash-report");
      createDocument("report [1].pdf", "/tmp/report1.pdf", 50, "hash-report-1");

      expect(createDocument("report.pdf", "/tmp/report2.pdf", 50, "hash-report-2").name).toBe("report [2].pdf");
    });
  });

  describe("markDocumentProcessed", () => {
    it("should set status to processed and update the chunk count", async () => {
      const { createDocument, markDocumentProcessed, listDocuments } = await import("../../src/lib/documentStore");

      const { id } = createDocument("report.pdf", "/tmp/report.pdf", 50, "hash-report");
      markDocumentProcessed(id, 12);

      const [document] = listDocuments();
      expect(document).toMatchObject({ status: "processed", chunkCount: 12 });
      expect(document.errorMessage).toBeNull();
    });

    it("should clear a previous error message on success", async () => {
      const { createDocument, markDocumentFailed, markDocumentProcessed, listDocuments } = await import(
        "../../src/lib/documentStore"
      );

      const { id } = createDocument("report.pdf", "/tmp/report.pdf", 50, "hash-report");
      markDocumentFailed(id, "boom");
      markDocumentProcessed(id, 3);

      const [document] = listDocuments();
      expect(document.status).toBe("processed");
      expect(document.errorMessage).toBeNull();
    });
  });

  describe("markDocumentFailed", () => {
    it("should set status to failed and store the error message", async () => {
      const { createDocument, markDocumentFailed, listDocuments } = await import("../../src/lib/documentStore");

      const { id } = createDocument("report.pdf", "/tmp/report.pdf", 50, "hash-report");
      markDocumentFailed(id, "No extractable text was found.");

      const [document] = listDocuments();
      expect(document.status).toBe("failed");
      expect(document.errorMessage).toBe("No extractable text was found.");
    });
  });

  describe("removeDocumentVersion", () => {
    it("should remove the stored file and delete only that version's row", async () => {
      const fs = (await import("fs")).default;
      const { createDocument, removeDocumentVersion, getDocumentVersion, listDocuments } = await import(
        "../../src/lib/documentStore"
      );

      const toRemove = createDocument("to-remove.pdf", "/tmp/to-remove.pdf", 10, "hash-remove");
      const toKeep = createDocument("keep.pdf", "/tmp/keep.pdf", 10, "hash-keep");
      const storedPath = getDocumentVersion(toRemove.id)?.filePath;

      removeDocumentVersion(toRemove.id);

      expect(fs.rm).toHaveBeenCalledWith(storedPath, { force: true }, expect.any(Function));
      expect(getDocumentVersion(toRemove.id)).toBeNull();
      expect(getDocumentVersion(toKeep.id)).not.toBeNull();
      expect(listDocuments()).toHaveLength(1);
    });

    it("should not throw when removing a version that does not exist", async () => {
      const { removeDocumentVersion } = await import("../../src/lib/documentStore");

      expect(() => removeDocumentVersion(999)).not.toThrow();
    });
  });
});
