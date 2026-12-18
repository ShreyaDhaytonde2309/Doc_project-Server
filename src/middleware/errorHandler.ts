import type { NextFunction, Request, Response } from "express";
import multer from "multer";

import type { ApiErrorBody } from "../types";

import { HTTP_STATUS } from "../constants/httpStatus";
import { MAX_UPLOAD_SIZE_LABEL } from "../constants/limits";

function errorHandler(err: any, req: Request, res: Response<ApiErrorBody>, next: NextFunction) {
  console.error(err);

  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        error: `File exceeds the ${MAX_UPLOAD_SIZE_LABEL} upload limit.`,
      });
    }

    return res.status(HTTP_STATUS.BAD_REQUEST).json({
      error: "File upload failed. Please try again.",
    });
  }

  if (err.type === "entity.parse.failed" || err instanceof SyntaxError) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({
      error: "Request body is not valid JSON.",
    });
  }

  const statusCode = err.statusCode || HTTP_STATUS.INTERNAL_SERVER_ERROR;
  const message = statusCode === HTTP_STATUS.INTERNAL_SERVER_ERROR ? "Internal server error" : err.message;

  return res.status(statusCode).json({
    error: message,
  });
}

export default errorHandler;
