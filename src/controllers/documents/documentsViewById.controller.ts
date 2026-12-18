import type { ApiErrorBody } from "../../types";

import { HTTP_STATUS } from "../../constants/httpStatus";
import { DOCUMENT_NOT_FOUND_MESSAGE } from "../../constants/messages";

import { asyncHandler } from "../../lib/asyncHandler";
import { getDocumentVersion } from "../../lib/documentStore";
import { AppError } from "../../lib/errors";

import { sendDocumentPreview } from "./documents.helpers";

export const documentsViewByIdController = asyncHandler<{ id: string }, ApiErrorBody>(async (req, res) => {
  const version = getDocumentVersion(Number(req.params.id));

  if (!version) {
    throw new AppError(HTTP_STATUS.NOT_FOUND, DOCUMENT_NOT_FOUND_MESSAGE);
  }

  return sendDocumentPreview(res, version.filePath, version.name);
});
