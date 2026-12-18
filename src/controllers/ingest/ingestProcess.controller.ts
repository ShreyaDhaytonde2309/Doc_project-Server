import path from "path";

import type { ApiErrorBody, IngestProcessRequestBody, IngestProcessResponseBody } from "../../types";

import { HTTP_STATUS } from "../../constants/httpStatus";
import { MAX_BATCH_FILES } from "../../constants/limits";
import { NO_EXTRACTABLE_TEXT_MESSAGE } from "../../constants/messages";

import { asyncHandler } from "../../lib/asyncHandler";
import { getDocumentById, markDocumentFailed, markDocumentProcessed } from "../../lib/documentStore";
import { enqueue, registerHandler } from "../../lib/documentProcessingQueue";
import { AppError } from "../../lib/errors";
import { assertSafeContent } from "../../lib/moderation";

import { processDocument } from "../../pipeline";
import { storeChunks } from "../../pipeline/vectorstore";

function failureMessage(error: unknown): string {
  return error instanceof AppError ? error.message : "Failed to process this document. Please try again.";
}

async function processOne(documentId: number): Promise<void> {
  const document = getDocumentById(documentId);
  if (!document) return;

  try {
    const extension = path.extname(document.name).toLowerCase();
    const chunks = await processDocument(document.filePath, extension);

    if (chunks.length === 0) {
      markDocumentFailed(documentId, NO_EXTRACTABLE_TEXT_MESSAGE);
      return;
    }

    await assertSafeContent(chunks.map((chunk) => chunk.text));
    await storeChunks(chunks, { documentName: document.name, contentHash: document.contentHash });
    markDocumentProcessed(documentId, chunks.length);
  } catch (error) {
    markDocumentFailed(documentId, failureMessage(error));
  }
}

registerHandler(processOne);

export const ingestProcessController = asyncHandler<
  object,
  IngestProcessResponseBody | ApiErrorBody,
  IngestProcessRequestBody
>(async (req, res) => {
  const { documentIds } = req.body;

  if (!Array.isArray(documentIds) || documentIds.length === 0) {
    throw new AppError(HTTP_STATUS.BAD_REQUEST, "At least one document id is required.");
  }

  if (documentIds.length > MAX_BATCH_FILES) {
    throw new AppError(HTTP_STATUS.BAD_REQUEST, `You can process at most ${MAX_BATCH_FILES} documents at once.`);
  }

  const eligibleIds = documentIds.filter((id) => {
    const document = getDocumentById(id);
    return document && (document.status === "pending" || document.status === "failed");
  });

  if (eligibleIds.length === 0) {
    throw new AppError(HTTP_STATUS.BAD_REQUEST, "None of the selected documents can be processed right now.");
  }

  res.status(HTTP_STATUS.OK).json({ accepted: eligibleIds });

  enqueue(eligibleIds);
});
