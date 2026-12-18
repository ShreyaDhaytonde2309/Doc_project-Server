import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

import type { AuthPayload, UserRow } from "../types";

import { TOKEN_EXPIRY } from "../constants/auth";

import { db } from "./db";

function getJwtSecret(): string {
const secret = process.env.JWT_SECRET;
  
  if (!secret) {
    throw new Error("JWT_SECRET environment variable is missing.");
  }

  return secret;
}

export function signToken(payload: AuthPayload): string {
  return jwt.sign(payload, getJwtSecret(), { expiresIn: TOKEN_EXPIRY });
}

export function verifyToken(token: string): AuthPayload | null {
  try {
    return jwt.verify(token, getJwtSecret()) as AuthPayload;
  } catch {
    return null;
  }
}

export async function findAccountByCredentials(username: string, password: string): Promise<AuthPayload | null> {
  const user = db.prepare("SELECT username, password_hash, role FROM users WHERE username = ?").get(username) as
    | UserRow
    | undefined;

  if (!user) {
    return null;
  }

  const passwordMatches = await bcrypt.compare(password, user.password_hash);

  if (!passwordMatches) {
    return null;
  }

  return { username: user.username, role: user.role };
}
