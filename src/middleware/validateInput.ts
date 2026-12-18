import type { NextFunction, Request, Response } from "express";

import type { ApiErrorBody, QueryRequestBody } from "../types";

import { HTTP_STATUS } from "../constants/httpStatus";
import { MAX_QUESTION_LENGTH } from "../constants/limits";

function validateQuestion(req: Request<object, ApiErrorBody, QueryRequestBody>, res: Response<ApiErrorBody>, next: NextFunction) {
  const { question } = req.body;

  if (!question || typeof question !== "string") {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({
      error: "Question is required.",
    });
  }

  const trimmed = question.trim();

  if (trimmed === "") {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({
      error: "Question cannot be empty.",
    });
  }

  if (trimmed.length > MAX_QUESTION_LENGTH) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({
      error: `Question is too long. Please limit to ${MAX_QUESTION_LENGTH} characters.`,
    });
  }

  req.body.question = trimmed;

  next();
}

export { validateQuestion };
