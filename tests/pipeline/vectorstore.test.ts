import { beforeEach, describe, expect, it, vi } from "vitest";

process.env.CHROMA_URL = "http://localhost:8000";
process.env.OPENAI_API_KEY = "test-key";

const { mockCollection, mockStore } = vi.hoisted(() => {
  const mockCollection = {
    get: vi.fn(),
    count: vi.fn(),
  };

  const mockStore = {
    ensureCollection: vi.fn().mockResolvedValue(mockCollection),
    collection: mockCollection,
    delete: vi.fn(),
    addDocuments: vi.fn(),
    similaritySearchWithScore: vi.fn(),
  };

  return { mockCollection, mockStore };
});

vi.mock("@langchain/community/vectorstores/chroma", () => ({
  Chroma: class {
    constructor() {
      return mockStore as any;
    }
  },
}));

vi.mock("@langchain/openai", () => ({
  OpenAIEmbeddings: class {},
}));

vi.mock("../../src/lib/documentStore", () => ({
  listDocuments: vi.fn(),
}));

import { PER_DOCUMENT_RESULTS, TOP_K_RESULTS, VECTOR_STORE_BATCH_SIZE } from "../../src/constants/limits";

import { listDocuments } from "../../src/lib/documentStore";
import { AppError } from "../../src/lib/errors";

import {
  deleteDocumentChunks,
  searchChunks,
  storeChunks,
} from "../../src/pipeline/vectorstore";

let nextDocumentId = 1;

function documentListItem(name: string) {
  return {
    id: nextDocumentId++,
    name,
    chunkCount: 1,
    fileSize: 1,
    uploadedAt: "2026-01-01T00:00:00.000Z",
    status: "processed" as const,
    errorMessage: null,
  };
}

describe("vectorstore", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStore.ensureCollection.mockResolvedValue(mockCollection);
    nextDocumentId = 1;
  });

  describe("input validation", () => {
    it("should reject deleteDocumentChunks with an empty document name", async () => {
      await expect(deleteDocumentChunks("", "hash")).rejects.toThrow("A document name is required.");
    });

    it("should reject searchChunks with an empty question", async () => {
      await expect(searchChunks("")).rejects.toThrow("Question is required.");
    });

    it("should reject storeChunks with an empty chunks array", async () => {
      await expect(storeChunks([], { documentName: "test.pdf", contentHash: "hash" })).rejects.toThrow(
        "No content to store for this document."
      );
    });

    it("should reject storeChunks with a missing document name", async () => {
      await expect(
        storeChunks([{ text: "content", metadata: { page: null, heading: null, isTable: false } } as any], {
          documentName: "",
          contentHash: "hash",
        })
      ).rejects.toThrow("A document name is required.");
    });
  });

  describe("deleteDocumentChunks", () => {
    it("should delete chunks for the given document version", async () => {
      mockStore.delete.mockResolvedValue(undefined);

      await deleteDocumentChunks("test.pdf", "hash123");

      expect(mockStore.delete).toHaveBeenCalledWith({
        filter: { $and: [{ document: "test.pdf" }, { contentHash: "hash123" }] },
      });
    });

    it("should fall back to a document-only filter when no content hash is available", async () => {
      mockStore.delete.mockResolvedValue(undefined);

      await deleteDocumentChunks("test.pdf", "");

      expect(mockStore.delete).toHaveBeenCalledWith({ filter: { document: "test.pdf" } });
    });

    it("should throw a friendly error when deletion fails", async () => {
      mockStore.delete.mockRejectedValue(new Error("network error"));

      await expect(deleteDocumentChunks("test.pdf", "hash123")).rejects.toThrow(
        "Failed to remove this document version. Please try again."
      );
    });

    it("should pass through an AppError unchanged instead of wrapping it", async () => {
      mockStore.delete.mockRejectedValue(new AppError(429, "Too many requests, please slow down."));

      await expect(deleteDocumentChunks("test.pdf", "hash123")).rejects.toMatchObject({
        statusCode: 429,
        message: "Too many requests, please slow down.",
      });
    });
  });

  describe("storeChunks", () => {
    it("should embed and store chunks, then return true", async () => {
      mockStore.addDocuments.mockResolvedValue(["test.pdf::abcdef12::0"]);

      const chunks = [{ text: "some content", metadata: { page: 1, heading: "Introduction", isTable: false } } as any];

      const result = await storeChunks(chunks, {
        documentName: "test.pdf",
        contentHash: "abcdef1234",
      });

      expect(result).toBe(true);
      expect(mockStore.addDocuments).toHaveBeenCalledTimes(1);

      const [documents, options] = mockStore.addDocuments.mock.calls[0];
      expect(options).toEqual({ ids: ["test.pdf::abcdef12::0"] });
      expect(documents).toHaveLength(1);
      expect(documents[0].pageContent).toBe("some content");
      expect(documents[0].metadata).toEqual({
        document: "test.pdf",
        page: 1,
        heading: "Introduction",
        isTable: false,
        contentHash: "abcdef1234",
      });
    });

    it("should throw a friendly error when storing fails", async () => {
      mockStore.addDocuments.mockRejectedValue(new Error("network error"));

      const chunks = [{ text: "content", metadata: { page: null, heading: null, isTable: false } } as any];

      await expect(storeChunks(chunks, { documentName: "test.pdf", contentHash: "hash" })).rejects.toThrow(
        "Failed to store the document in the vector database. Please try again."
      );
    });

    it("should store chunks in multiple batches when they exceed the batch size", async () => {
      mockStore.addDocuments.mockResolvedValue(undefined);

      const chunkCount = VECTOR_STORE_BATCH_SIZE + 1;
      const chunks = Array.from({ length: chunkCount }, (_, index) => ({
        text: `content ${index}`,
        metadata: { page: null, heading: null, isTable: false },
      })) as any;

      await storeChunks(chunks, { documentName: "test.pdf", contentHash: "abcdef1234" });

      expect(mockStore.addDocuments).toHaveBeenCalledTimes(2);

      const [firstBatchDocs, firstBatchOptions] = mockStore.addDocuments.mock.calls[0];
      expect(firstBatchDocs).toHaveLength(VECTOR_STORE_BATCH_SIZE);
      expect(firstBatchOptions.ids).toHaveLength(VECTOR_STORE_BATCH_SIZE);
      expect(firstBatchOptions.ids[0]).toBe("test.pdf::abcdef12::0");

      const [secondBatchDocs, secondBatchOptions] = mockStore.addDocuments.mock.calls[1];
      expect(secondBatchDocs).toHaveLength(1);
      expect(secondBatchOptions.ids).toEqual([`test.pdf::abcdef12::${VECTOR_STORE_BATCH_SIZE}`]);
    });
  });

  describe("searchChunks", () => {
    it("should return empty results without searching when the collection is empty", async () => {
      mockCollection.count.mockResolvedValue(0);

      const result = await searchChunks("What is the policy?");

      expect(result).toEqual({ documents: [[]], metadatas: [[]], distances: [[]], empty: true });
      expect(mockStore.similaritySearchWithScore).not.toHaveBeenCalled();
    });

    it("should return empty results when no documents have been uploaded", async () => {
      mockCollection.count.mockResolvedValue(3);
      vi.mocked(listDocuments).mockReturnValue([]);

      const result = await searchChunks("What is the policy?");

      expect(result).toEqual({ documents: [[]], metadatas: [[]], distances: [[]], empty: true });
      expect(mockStore.similaritySearchWithScore).not.toHaveBeenCalled();
    });

    it("should query every uploaded document individually and return combined, interleaved-by-document results", async () => {
      mockCollection.count.mockResolvedValue(3);
      vi.mocked(listDocuments).mockReturnValue([documentListItem("a.pdf"), documentListItem("b.pdf")]);

      mockStore.similaritySearchWithScore
        .mockResolvedValueOnce([[{ pageContent: "chunk from doc a", metadata: { document: "a.pdf", page: 1 } }, 0.4]])
        .mockResolvedValueOnce([[{ pageContent: "chunk from doc b", metadata: { document: "b.pdf", page: 2 } }, 0.1]]);

      const result = await searchChunks("What is the policy?");

      expect(mockStore.similaritySearchWithScore).toHaveBeenNthCalledWith(1, "What is the policy?", PER_DOCUMENT_RESULTS, {
        document: "a.pdf",
      });
      expect(mockStore.similaritySearchWithScore).toHaveBeenNthCalledWith(2, "What is the policy?", PER_DOCUMENT_RESULTS, {
        document: "b.pdf",
      });
      expect(result).toEqual({
        documents: [["chunk from doc a", "chunk from doc b"]],
        metadatas: [
          [
            { document: "a.pdf", page: 1 },
            { document: "b.pdf", page: 2 },
          ],
        ],
        distances: [[0.4, 0.1]],
        empty: false,
      });
    });

    it("should interleave documents round-robin so no single document can fill every slot with its own chunks", async () => {
      mockCollection.count.mockResolvedValue(3);
      vi.mocked(listDocuments).mockReturnValue([documentListItem("dominant.pdf"), documentListItem("other.pdf")]);

      mockStore.similaritySearchWithScore
        .mockResolvedValueOnce([
          [{ pageContent: "dominant chunk 1", metadata: { document: "dominant.pdf", page: 1 } }, 0.1],
          [{ pageContent: "dominant chunk 2", metadata: { document: "dominant.pdf", page: 2 } }, 0.15],
          [{ pageContent: "dominant chunk 3", metadata: { document: "dominant.pdf", page: 3 } }, 0.2],
        ])
        .mockResolvedValueOnce([[{ pageContent: "other chunk", metadata: { document: "other.pdf", page: 1 } }, 0.5]]);

      const result = await searchChunks("What is the policy?");

      expect(result.documents[0]).toEqual(["dominant chunk 1", "other chunk", "dominant chunk 2", "dominant chunk 3"]);
    });

    it("should give every relevant document a chance even when one document dominates", async () => {
      mockCollection.count.mockResolvedValue(3);
      vi.mocked(listDocuments).mockReturnValue([documentListItem("dominant.pdf"), documentListItem("buried.docx")]);

      mockStore.similaritySearchWithScore
        .mockResolvedValueOnce([
          [{ pageContent: "dominant chunk 1", metadata: { document: "dominant.pdf", page: 1 } }, 0.02],
          [{ pageContent: "dominant chunk 2", metadata: { document: "dominant.pdf", page: 2 } }, 0.03],
        ])
        .mockResolvedValueOnce([[{ pageContent: "the buried chunk", metadata: { document: "buried.docx", page: 9 } }, 0.3]]);

      const result = await searchChunks("Compare dominant.pdf and buried.docx");

      expect(result.documents[0]).toContain("the buried chunk");
      expect(result.metadatas[0]).toContainEqual({ document: "buried.docx", page: 9 });
    });

    it("should include every uploaded document, not just the top-scoring ones", async () => {
      mockCollection.count.mockResolvedValue(3);
      const documentCount = 7;
      const documentNames = Array.from({ length: documentCount }, (_, i) => `doc-${i}.pdf`);
      vi.mocked(listDocuments).mockReturnValue(documentNames.map(documentListItem));

      documentNames.forEach((documentName, index) => {
        mockStore.similaritySearchWithScore.mockResolvedValueOnce([
          [{ pageContent: `chunk from ${documentName}`, metadata: { document: documentName, page: 1 } }, index * 0.1],
        ]);
      });

      const result = await searchChunks("What is the policy?");

      expect(result.documents[0]).toHaveLength(documentCount);
      expect(result.documents[0]).toContain(`chunk from doc-${documentCount - 1}.pdf`);
    });

    it("should query a document name only once even when multiple versions share it", async () => {
      mockCollection.count.mockResolvedValue(3);
      vi.mocked(listDocuments).mockReturnValue([documentListItem("test.pdf"), documentListItem("test.pdf")]);

      mockStore.similaritySearchWithScore.mockResolvedValueOnce([
        [{ pageContent: "a chunk", metadata: { document: "test.pdf", page: 1 } }, 0.1],
      ]);

      const result = await searchChunks("What is the policy?");

      expect(mockStore.similaritySearchWithScore).toHaveBeenCalledTimes(1);
      expect(result.documents[0]).toEqual(["a chunk"]);
    });

    it("should skip documents whose individual search returns no matches", async () => {
      mockCollection.count.mockResolvedValue(3);
      vi.mocked(listDocuments).mockReturnValue([documentListItem("empty.pdf"), documentListItem("a.pdf")]);

      mockStore.similaritySearchWithScore
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([[{ pageContent: "chunk from doc a", metadata: { document: "a.pdf", page: 1 } }, 0.1]]);

      const result = await searchChunks("What is the policy?");

      expect(result).toEqual({
        documents: [["chunk from doc a"]],
        metadatas: [[{ document: "a.pdf", page: 1 }]],
        distances: [[0.1]],
        empty: false,
      });
    });

    it("should never exclude a document just because the corpus has grown past TOP_K_RESULTS", async () => {
      mockCollection.count.mockResolvedValue(3);
      const documentCount = TOP_K_RESULTS + 3;
      const documentNames = Array.from({ length: documentCount }, (_, i) => `doc-${i}.pdf`);
      vi.mocked(listDocuments).mockReturnValue(documentNames.map(documentListItem));

      documentNames.forEach((documentName, index) => {
        mockStore.similaritySearchWithScore.mockResolvedValueOnce([
          [{ pageContent: `chunk from ${documentName}`, metadata: { document: documentName, page: 1 } }, index * 0.1],
        ]);
      });

      const result = await searchChunks("What is the policy?");

      expect(result.documents[0]).toHaveLength(documentCount);
      expect(result.documents[0]).toContain("chunk from doc-0.pdf");
      expect(result.documents[0]).toContain(`chunk from doc-${documentCount - 1}.pdf`);
    });

    it("should still cap extra per-document chunks at TOP_K_RESULTS when the corpus is small", async () => {
      mockCollection.count.mockResolvedValue(3);
      const documentNames = ["a.pdf", "b.pdf", "c.pdf"];
      vi.mocked(listDocuments).mockReturnValue(documentNames.map(documentListItem));

      documentNames.forEach((documentName) => {
        mockStore.similaritySearchWithScore.mockResolvedValueOnce(
          Array.from({ length: PER_DOCUMENT_RESULTS }, (_, i) => [
            { pageContent: `${documentName} chunk ${i}`, metadata: { document: documentName, page: i } },
            i * 0.1,
          ])
        );
      });

      const result = await searchChunks("What is the policy?");

      expect(result.documents[0]).toHaveLength(TOP_K_RESULTS);
    });

    it("should return empty results when no matches are found for any document", async () => {
      mockCollection.count.mockResolvedValue(3);
      vi.mocked(listDocuments).mockReturnValue([documentListItem("a.pdf")]);
      mockStore.similaritySearchWithScore.mockResolvedValueOnce([]);

      const result = await searchChunks("What is the policy?");

      expect(result).toEqual({ documents: [[]], metadatas: [[]], distances: [[]], empty: true });
    });

    it("should throw a friendly error when the count check fails", async () => {
      mockCollection.count.mockRejectedValue(new Error("network error"));

      await expect(searchChunks("What is the policy?")).rejects.toThrow(
        "The document store is currently unreachable. Please try again shortly."
      );
    });

    it("should throw a friendly error when the query itself fails", async () => {
      mockCollection.count.mockResolvedValue(2);
      vi.mocked(listDocuments).mockReturnValue([documentListItem("a.pdf")]);
      mockStore.similaritySearchWithScore.mockRejectedValue(new Error("network error"));

      await expect(searchChunks("What is the policy?")).rejects.toThrow(
        "The document store is currently unreachable. Please try again shortly."
      );
    });
  });
});
