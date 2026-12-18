import type {
  ApiErrorBody,
  QueryRequestBody,
  QueryResponseBody,
} from "../../types";

import { HTTP_STATUS } from "../../constants/httpStatus";

import { asyncHandler } from "../../lib/asyncHandler";

import { askQuestion } from "../../pipeline/rag";

export const queryAskController = asyncHandler<object, QueryResponseBody | ApiErrorBody, QueryRequestBody>(async (req, res) => {
  const { question } = req.body;

  const result = await askQuestion(question);

  return res.status(HTTP_STATUS.OK).json(result);
});
