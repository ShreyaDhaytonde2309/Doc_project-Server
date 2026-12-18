import type { NextFunction, Request, Response } from "express";

import type { ApiErrorBody } from "../types";

import { HTTP_STATUS } from "../constants/httpStatus";
import { LOGIN_RATE_LIMIT_MAX_ATTEMPTS, LOGIN_RATE_LIMIT_WINDOW_MS } from "../constants/limits";

const attemptsByIp = new Map<string, { count: number; windowStart: number }>();

setInterval(() => {
  const now = Date.now();

  for (const [ip, entry] of attemptsByIp) {
    if (now - entry.windowStart > LOGIN_RATE_LIMIT_WINDOW_MS) {
      attemptsByIp.delete(ip);
    }
  }
}, LOGIN_RATE_LIMIT_WINDOW_MS).unref();

function loginRateLimit(req: Request, res: Response<ApiErrorBody>, next: NextFunction) {
  const key = req.ip ?? "unknown";
  const now = Date.now();
  const entry = attemptsByIp.get(key);

  if (!entry || now - entry.windowStart > LOGIN_RATE_LIMIT_WINDOW_MS) {
    attemptsByIp.set(key, { count: 1, windowStart: now });
    return next();
  }

  if (entry.count >= LOGIN_RATE_LIMIT_MAX_ATTEMPTS) {
    return res.status(HTTP_STATUS.TOO_MANY_REQUESTS).json({
      error: "Too many login attempts. Please try again in a few minutes.",
    });
  }

  entry.count++;
  next();
}

export default loginRateLimit;
