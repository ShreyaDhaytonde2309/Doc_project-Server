import { Chroma } from "@langchain/community/vectorstores/chroma";
import { Document } from "@langchain/core/documents";

import type { DocChunk } from "../types";

import { COLLECTION_NAME } from "../constants/chroma";
import { HTTP_STATUS } from "../constants/httpStatus";
import { PER_DOCUMENT_RESULTS, TOP_K_RESULTS, VECTOR_STORE_BATCH_SIZE } from "../constants/limits";
import { UNREACHABLE_MESSAGE } from "../constants/messages";

import { listDocuments } from "../lib/documentStore";
import { AppError } from "../lib/errors";

import { embeddings } from "./embeddings";

const store = new Chroma(embeddings, {
  collectionName: COLLECTION_NAME,
  url: process.env.CHROMA_URL,
});

async function runChromaOperation<T>(operation: () => Promise<T>, errorMessage: string): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    throw new AppError(HTTP_STATUS.SERVICE_UNAVAILABLE, errorMessage);
  }
}

function assertNonEmptyString(value: string, message: string): void {
  if (!value || typeof value !== "string") {
    throw new AppError(HTTP_STATUS.BAD_REQUEST, message);
  }
}

async function getCollection() {
  return runChromaOperation(async () => {
    await store.ensureCollection();
    return store.collection!;
  }, UNREACHABLE_MESSAGE);
}

export async function deleteDocumentChunks(documentName: string, contentHash?: string): Promise<void> {
  assertNonEmptyString(documentName, "A document name is required.");

  await runChromaOperation(
    () => 
      contentHash
        ? store.delete({ filter: { $and: [{ document: documentName }, { contentHash }] } })
        : store.delete({ filter: { document: documentName } }),
    "Failed to remove this document version. Please try again."
  );
}

export async function storeChunks(chunks: DocChunk[], { documentName, contentHash }: { documentName: string; contentHash: string }): Promise<boolean> {
  if (!Array.isArray(chunks) || chunks.length === 0) {
    throw new AppError(HTTP_STATUS.BAD_REQUEST, "No content to store for this document.");
  }

  assertNonEmptyString(documentName, "A document name is required.");
  assertNonEmptyString(contentHash, "A content hash is required.");

  const ids = chunks.map((_, index) => `${documentName}::${contentHash.slice(0, 8)}::${index}`);

  const documents = chunks.map(
    (chunk) =>
      new Document({
        pageContent: chunk.text,
        metadata: {
          document: documentName,
          page: chunk.metadata.page,
          heading: chunk.metadata.heading,
          isTable: chunk.metadata.isTable,
          contentHash,
        },
      })
  );

 
  await runChromaOperation(async () => {
    for (let start = 0; start < documents.length; start += VECTOR_STORE_BATCH_SIZE) {
      await store.addDocuments(documents.slice(start, start + VECTOR_STORE_BATCH_SIZE), {
        ids: ids.slice(start, start + VECTOR_STORE_BATCH_SIZE),
      });
    }
  }, "Failed to store the document in the vector database. Please try again.");

  return true;
}

function interleaveByDocument<T>(perDocumentResults: T[][]): T[] {
  const merged: T[] = [];
  const maxPerDocument = Math.max(0, ...perDocumentResults.map((results) => results.length));

  for (let round = 0; round < maxPerDocument; round++) {
    for (const documentResults of perDocumentResults) {
      if (documentResults[round]) merged.push(documentResults[round]);
    }
  }

  return merged;
}

export async function searchChunks(question: string) {
  assertNonEmptyString(question, "Question is required.");

  const collection = await getCollection();

  const count = await runChromaOperation(
    () => collection.count(),
    UNREACHABLE_MESSAGE
  );

  if (count === 0) {
    return { documents: [[]], metadatas: [[]], distances: [[]], empty: true };
  }

  const documentNames = [...new Set(listDocuments().map((document) => document.name))];

  if (documentNames.length === 0) {
    return { documents: [[]], metadatas: [[]], distances: [[]], empty: true };
  }

  const perDocumentResults = await runChromaOperation(
    () =>
      Promise.all(
        documentNames.map((documentName) =>
          store.similaritySearchWithScore(question, PER_DOCUMENT_RESULTS, { document: documentName })
        )
      ),
    UNREACHABLE_MESSAGE
  );

  const resultLimit = Math.max(TOP_K_RESULTS, documentNames.length * 2);
  const combined = interleaveByDocument(perDocumentResults).slice(0, resultLimit);

  if (combined.length === 0) {
    return { documents: [[]], metadatas: [[]], distances: [[]], empty: true };
  }

  return {
    documents: [combined.map(([doc]) => doc.pageContent)],
    metadatas: [combined.map(([doc]) => doc.metadata)],
    distances: [combined.map(([, distance]) => distance)],
    empty: false,
  };
}
