import path from "path";

import type { Response } from "express";
import type { ApiErrorBody } from "../../types";

import { PPTX_EXTENSION } from "../../constants/fileTypes";

import { getPptxPreviewPdfPath } from "../../lib/pptxToPdf";

export async function sendDocumentPreview(res: Response<ApiErrorBody>, filePath: string, displayName: string) {
  const extension = path.extname(displayName).toLowerCase();

  if (extension === PPTX_EXTENSION) {
    const pdfPath = await getPptxPreviewPdfPath(path.basename(filePath), filePath);
    res.setHeader("Content-Disposition", `inline; filename="${displayName}.pdf"`);
    return res.sendFile(pdfPath);
  }

  res.setHeader("Content-Disposition", `inline; filename="${displayName}"`);
  return res.sendFile(filePath);
}
