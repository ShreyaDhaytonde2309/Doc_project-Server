import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/lib/db", () => ({
  db: { prepare: vi.fn() },
}));

import { findAccountByCredentials, signToken, verifyToken } from "../../src/lib/auth";
import { db } from "../../src/lib/db";

const JWT_SECRET = "test-jwt-secret";

describe("signToken", () => {
  beforeEach(() => {
    process.env.JWT_SECRET = JWT_SECRET;
  });

  it("should produce a JWT string", () => {
    const token = signToken({ username: "alice", role: "admin" });

    expect(typeof token).toBe("string");
    expect(token.split(".")).toHaveLength(3);
  });

  it("should produce a token that decodes back to the original payload plus standard claims", () => {
    const token = signToken({ username: "alice", role: "admin" });

    const decoded = jwt.verify(token, JWT_SECRET) as jwt.JwtPayload;

    expect(decoded.username).toBe("alice");
    expect(decoded.role).toBe("admin");
    expect(typeof decoded.iat).toBe("number");
    expect(typeof decoded.exp).toBe("number");
  });
});

describe("verifyToken", () => {
  beforeEach(() => {
    process.env.JWT_SECRET = JWT_SECRET;
  });

  it("should return the correct payload for a valid token", () => {
    const token = signToken({ username: "bob", role: "employee" });

    const payload = verifyToken(token);

    expect(payload).toMatchObject({ username: "bob", role: "employee" });
  });

  it("should return null for a garbage string", () => {
    expect(verifyToken("not-a-real-token")).toBeNull();
  });

  it("should return null for a token signed with a different secret", () => {
    const token = jwt.sign({ username: "bob", role: "employee" }, "some-other-secret", { expiresIn: "8h" });

    expect(verifyToken(token)).toBeNull();
  });

  it("should return null for an expired token", () => {
    const token = jwt.sign({ username: "bob", role: "employee" }, JWT_SECRET, { expiresIn: -10 });

    expect(verifyToken(token)).toBeNull();
  });
});

describe("findAccountByCredentials", () => {
  const preparedGet = vi.fn();

  beforeEach(() => {
    vi.mocked(db.prepare).mockReset();
    preparedGet.mockReset();
    vi.mocked(db.prepare).mockReturnValue({ get: preparedGet } as any);
  });

  it("should return null when no user row is found", async () => {
    preparedGet.mockReturnValue(undefined);

    const result = await findAccountByCredentials("nobody", "password123");

    expect(result).toBeNull();
  });

  it("should return null when the password doesn't match the stored hash", async () => {
    const passwordHash = await bcrypt.hash("correct-password", 10);
    preparedGet.mockReturnValue({ username: "carol", password_hash: passwordHash, role: "employee" });

    const result = await findAccountByCredentials("carol", "wrong-password");

    expect(result).toBeNull();
  });

  it("should return the username and role when the password matches", async () => {
    const passwordHash = await bcrypt.hash("correct-password", 10);
    preparedGet.mockReturnValue({ username: "carol", password_hash: passwordHash, role: "employee" });

    const result = await findAccountByCredentials("carol", "correct-password");

    expect(result).toEqual({ username: "carol", role: "employee" });
  });
});
