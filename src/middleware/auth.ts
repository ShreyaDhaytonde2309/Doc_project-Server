import type { NextFunction, Request, Response } from "express";

import type { ApiErrorBody } from "../types";

import { AUTH_COOKIE_NAME } from "../constants/auth";
import { HTTP_STATUS } from "../constants/httpStatus";
import { ROLES } from "../constants/roles";

import { verifyToken } from "../lib/auth";


export function requireAuth(req: Request, res: Response<ApiErrorBody>, next: NextFunction) {
  const token = req.cookies?.[AUTH_COOKIE_NAME];
  const user = token ? verifyToken(token) : null;

  if (!user) {
    return res.status(HTTP_STATUS.UNAUTHORIZED).json({ error: "Please log in to continue." });
  }

  req.user = user;
  next();
}

export function requireAdmin(req: Request, res: Response<ApiErrorBody>, next: NextFunction) {
  if (req.user?.role !== ROLES.ADMIN) {
    return res.status(HTTP_STATUS.FORBIDDEN).json({ error: "This action is restricted to admins." });
  }

  next();
}
