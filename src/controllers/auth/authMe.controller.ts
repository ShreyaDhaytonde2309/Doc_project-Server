import type { Request, Response } from "express";
import type { MeResponseBody } from "../../types";

import { HTTP_STATUS } from "../../constants/httpStatus";

export function authMeController(req: Request, res: Response<MeResponseBody>) {
  return res.status(HTTP_STATUS.OK).json({
    username: req.user!.username,
    role: req.user!.role,
  });
}
