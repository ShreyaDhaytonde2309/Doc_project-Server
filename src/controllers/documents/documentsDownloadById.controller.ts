import type { ApiErrorBody } from "../../types";

import { HTTP_STATUS } from "../../constants/httpStatus";
import { DOCUMENT_NOT_FOUND_MESSAGE } from "../../constants/messages";

import { asyncHandler } from "../../lib/asyncHandler";
import { getDocumentVersion } from "../../lib/documentStore";
import { AppError } from "../../lib/errors";

export const documentsDownloadByIdController = asyncHandler<{ id: string }, ApiErrorBody>(async (req, res) => {
  const version = getDocumentVersion(Number(req.params.id));

  if (!version) {
    throw new AppError(HTTP_STATUS.NOT_FOUND, DOCUMENT_NOT_FOUND_MESSAGE);
  }

  return res.download(version.filePath, version.name);
});
