import type { Request, Response } from "express";
import type { DocumentListResponseBody } from "../../types";

import { HTTP_STATUS } from "../../constants/httpStatus";

import { listDocuments } from "../../lib/documentStore";

export function documentsListController(req: Request, res: Response<DocumentListResponseBody>) {
  return res.status(HTTP_STATUS.OK).json({ documents: listDocuments() });
}
