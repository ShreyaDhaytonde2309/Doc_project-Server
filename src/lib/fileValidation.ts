import { FILE_TYPES, SUPPORTED_FORMATS_LABEL } from "../constants/fileTypes";
import { HTTP_STATUS } from "../constants/httpStatus";

import { AppError } from "./errors";

export function assertSupportedExtension(extension: string): void {
  if (!FILE_TYPES[extension]) {
    throw new AppError(HTTP_STATUS.BAD_REQUEST, `Unsupported file type. Supported formats: ${SUPPORTED_FORMATS_LABEL}.`);
  }
}
