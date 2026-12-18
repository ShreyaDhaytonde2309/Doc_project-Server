import fs from "fs";
import path from "path";

import type { Request, Response } from "express";
import type { ApiErrorBody, DocumentsUploadResponseBody } from "../../types";

import { HTTP_STATUS } from "../../constants/httpStatus";

import { createDocument } from "../../lib/documentStore";
import { enqueue } from "../../lib/documentProcessingQueue";
import { assertSupportedExtension } from "../../lib/fileValidation";
import { hashFile } from "../../lib/hash";
import { sanitizeDocumentName } from "../../lib/ingest.helpers";

import { extractDocument } from "../../pipeline";

export async function ingestUploadController(
  req: Request,
  res: Response<DocumentsUploadResponseBody | ApiErrorBody>,
  next: (error?: unknown) => void
) {
  const files = (req.files as Express.Multer.File[] | undefined) ?? [];

  try {
    if (files.length === 0) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({ error: "No files uploaded. Please attach at least one document." });
    }

    const uploaded: DocumentsUploadResponseBody["uploaded"] = [];
    const failed: DocumentsUploadResponseBody["failed"] = [];

    for (const file of files) {
      try {
        const extension = path.extname(file.originalname).toLowerCase();
        assertSupportedExtension(extension);
        await extractDocument(file.path, extension, { skipOcr: true });

        const documentName = sanitizeDocumentName(file.originalname);
        const contentHash = await hashFile(file.path);
        const created = createDocument(documentName, file.path, file.size, contentHash);

        uploaded.push(created);
      } catch (error) {
        failed.push({
          originalName: file.originalname,
          error: error instanceof Error ? error.message : "Upload failed.",
        });
      }
    }

    enqueue(uploaded.map((document) => document.id));

    return res.status(HTTP_STATUS.OK).json({ uploaded, failed });
  } catch (error) {
    next(error);
  } finally {
    for (const file of files) {
      fs.unlink(file.path, () => {});
    }
  }
}
