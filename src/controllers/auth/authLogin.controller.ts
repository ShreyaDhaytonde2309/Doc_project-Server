import type { ApiErrorBody, LoginRequestBody, MeResponseBody } from "../../types";

import { AUTH_COOKIE_MAX_AGE_MS, AUTH_COOKIE_NAME } from "../../constants/auth";
import { HTTP_STATUS } from "../../constants/httpStatus";

import { asyncHandler } from "../../lib/asyncHandler";
import { findAccountByCredentials, signToken } from "../../lib/auth";
import { AppError } from "../../lib/errors";

export const authLoginController = asyncHandler<object, MeResponseBody | ApiErrorBody, LoginRequestBody>(async (req, res) => {
  const { username, password, rememberMe, portal } = req.body;

  if (!username || !password) {
    throw new AppError(HTTP_STATUS.BAD_REQUEST, "Username and password are required.");
  }

  const account = await findAccountByCredentials(username, password);

  if (!account) {
    throw new AppError(HTTP_STATUS.UNAUTHORIZED, "Invalid username or password.");
  }

  if (portal && account.role !== portal) {
    throw new AppError(HTTP_STATUS.FORBIDDEN, `This account does not have ${portal} access.`);
  }

  const token = signToken(account);

  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    ...(rememberMe ? { maxAge: AUTH_COOKIE_MAX_AGE_MS } : {}),
  });

  return res.status(HTTP_STATUS.OK).json({ username: account.username, role: account.role });
});
