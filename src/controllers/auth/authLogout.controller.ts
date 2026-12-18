import type { Request, Response } from "express";

import { AUTH_COOKIE_NAME } from "../../constants/auth";
import { HTTP_STATUS } from "../../constants/httpStatus";

export function authLogoutController(req: Request, res: Response) {
  res.clearCookie(AUTH_COOKIE_NAME);
  return res.status(HTTP_STATUS.OK).json({ success: true });
}
