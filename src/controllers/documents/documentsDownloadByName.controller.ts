import type { ApiErrorBody } from "../../types";

import { HTTP_STATUS } from "../../constants/httpStatus";
import { DOCUMENT_NOT_FOUND_MESSAGE } from "../../constants/messages";

import { asyncHandler } from "../../lib/asyncHandler";
import { getDocumentFilePath } from "../../lib/documentStore";
import { AppError } from "../../lib/errors";

export const documentsDownloadByNameController = asyncHandler<{ name: string }, ApiErrorBody>(async (req, res) => {
  const filePath = getDocumentFilePath(req.params.name);

  if (!filePath) {
    throw new AppError(HTTP_STATUS.NOT_FOUND, DOCUMENT_NOT_FOUND_MESSAGE);
  }

  return res.download(filePath, req.params.name);
});
