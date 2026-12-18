import type { ApiErrorBody } from "../../types";

import { HTTP_STATUS } from "../../constants/httpStatus";
import { DOCUMENT_NOT_FOUND_MESSAGE } from "../../constants/messages";

import { asyncHandler } from "../../lib/asyncHandler";
import { getDocumentVersion, removeDocumentVersion } from "../../lib/documentStore";
import { AppError } from "../../lib/errors";

import { deleteDocumentChunks } from "../../pipeline/vectorstore";

export const documentsDeleteController = asyncHandler<{ id: string }, { success: true } | ApiErrorBody>(async (req, res) => {
  const version = getDocumentVersion(Number(req.params.id));

  if (!version) {
    throw new AppError(HTTP_STATUS.NOT_FOUND, DOCUMENT_NOT_FOUND_MESSAGE);
  }

  await deleteDocumentChunks(version.name, version.contentHash);
  removeDocumentVersion(Number(req.params.id));

  return res.status(HTTP_STATUS.OK).json({ success: true });
});
