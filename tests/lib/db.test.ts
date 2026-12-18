import bcrypt from "bcryptjs";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-sqlite3", async () => {
  const actual = await vi.importActual<any>("better-sqlite3");
  const RealDatabase = actual.default;
  class InMemoryDatabase extends RealDatabase {
    constructor() {
      super(":memory:");
    }
  }
  return { default: InMemoryDatabase };
});

vi.mock("fs", async () => {
  const actual = await vi.importActual<typeof import("fs")>("fs");
  return {
    ...actual,
    default: {
      ...actual,
      mkdirSync: vi.fn(),
    },
    mkdirSync: vi.fn(),
  };
});

const ENV_KEYS = ["ADMIN_USERNAME", "ADMIN_PASSWORD", "EMPLOYEE_USERNAME", "EMPLOYEE_PASSWORD"] as const;

describe("db", () => {
  beforeEach(() => {
    vi.resetModules();
    for (const key of ENV_KEYS) delete process.env[key];
  });

  describe("schema", () => {
    it("should create the users table with expected columns", async () => {
      const { db } = await import("../../src/lib/db");

      const columns = (db.prepare("PRAGMA table_info(users)").all() as { name: string }[]).map((c) => c.name);

      expect(columns).toEqual(["id", "username", "password_hash", "role", "created_at"]);
    });

    it("should create the documents table with expected columns", async () => {
      const { db } = await import("../../src/lib/db");

      const columns = (db.prepare("PRAGMA table_info(documents)").all() as { name: string }[]).map((c) => c.name);

      expect(columns).toEqual([
        "id",
        "name",
        "chunk_count",
        "file_size",
        "uploaded_at",
        "stored_file_name",
        "content_hash",
        "status",
        "error_message",
      ]);
    });
  });

  describe("migrateDocumentsTable", () => {
    it("should migrate an old single-version documents table without losing existing rows", async () => {
      const actual = await vi.importActual<any>("better-sqlite3");
      const { migrateDocumentsTable } = await import("../../src/lib/db");
      const legacyDb = new actual.default(":memory:");

      legacyDb.exec(`
        CREATE TABLE documents (
          name TEXT PRIMARY KEY,
          chunk_count INTEGER NOT NULL,
          file_size INTEGER NOT NULL,
          uploaded_at TEXT NOT NULL,
          stored_file_name TEXT NOT NULL
        );
      `);
      legacyDb
        .prepare(
          "INSERT INTO documents (name, chunk_count, file_size, uploaded_at, stored_file_name) VALUES (?, ?, ?, ?, ?)"
        )
        .run("legacy.pdf", 3, 100, "2026-01-01T00:00:00.000Z", "123-legacy.pdf");

      migrateDocumentsTable(legacyDb);

      const columns = (legacyDb.prepare("PRAGMA table_info(documents)").all() as { name: string }[]).map((c) => c.name);
      expect(columns).toContain("id");

      const rows = legacyDb.prepare("SELECT name, chunk_count, file_size, stored_file_name FROM documents").all();
      expect(rows).toEqual([{ name: "legacy.pdf", chunk_count: 3, file_size: 100, stored_file_name: "123-legacy.pdf" }]);
    });

    it("should do nothing when the documents table does not exist yet", async () => {
      const actual = await vi.importActual<any>("better-sqlite3");
      const { migrateDocumentsTable } = await import("../../src/lib/db");
      const freshDb = new actual.default(":memory:");

      expect(() => migrateDocumentsTable(freshDb)).not.toThrow();
    });

    it("should do nothing when the documents table already has the current schema", async () => {
      const actual = await vi.importActual<any>("better-sqlite3");
      const { migrateDocumentsTable } = await import("../../src/lib/db");
      const currentDb = new actual.default(":memory:");

      currentDb.exec(`
        CREATE TABLE documents (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          chunk_count INTEGER NOT NULL,
          file_size INTEGER NOT NULL,
          uploaded_at TEXT NOT NULL,
          stored_file_name TEXT NOT NULL,
          content_hash TEXT NOT NULL
        );
      `);
      currentDb
        .prepare(
          "INSERT INTO documents (name, chunk_count, file_size, uploaded_at, stored_file_name, content_hash) VALUES (?, ?, ?, ?, ?, ?)"
        )
        .run("current.pdf", 1, 10, "2026-01-01T00:00:00.000Z", "1-current.pdf", "hash1");

      migrateDocumentsTable(currentDb);

      const rows = currentDb.prepare("SELECT id, name FROM documents").all();
      expect(rows).toEqual([{ id: 1, name: "current.pdf" }]);
    });
  });

  describe("addDocumentStatusColumns", () => {
    it("should add status and error_message columns and backfill existing rows as processed", async () => {
      const actual = await vi.importActual<any>("better-sqlite3");
      const { addDocumentStatusColumns } = await import("../../src/lib/db");
      const legacyDb = new actual.default(":memory:");

      legacyDb.exec(`
        CREATE TABLE documents (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          chunk_count INTEGER NOT NULL,
          file_size INTEGER NOT NULL,
          uploaded_at TEXT NOT NULL,
          stored_file_name TEXT NOT NULL,
          content_hash TEXT NOT NULL
        );
      `);
      legacyDb
        .prepare(
          "INSERT INTO documents (name, chunk_count, file_size, uploaded_at, stored_file_name, content_hash) VALUES (?, ?, ?, ?, ?, ?)"
        )
        .run("legacy.pdf", 3, 100, "2026-01-01T00:00:00.000Z", "123-legacy.pdf", "hash1");

      addDocumentStatusColumns(legacyDb);

      const columns = (legacyDb.prepare("PRAGMA table_info(documents)").all() as { name: string }[]).map((c) => c.name);
      expect(columns).toContain("status");
      expect(columns).toContain("error_message");

      const rows = legacyDb.prepare("SELECT name, status, error_message FROM documents").all();
      expect(rows).toEqual([{ name: "legacy.pdf", status: "processed", error_message: null }]);
    });

    it("should do nothing when the documents table does not exist yet", async () => {
      const actual = await vi.importActual<any>("better-sqlite3");
      const { addDocumentStatusColumns } = await import("../../src/lib/db");
      const freshDb = new actual.default(":memory:");

      expect(() => addDocumentStatusColumns(freshDb)).not.toThrow();
    });

    it("should do nothing when the documents table already has the current schema", async () => {
      const { db, addDocumentStatusColumns } = await import("../../src/lib/db");

      expect(() => addDocumentStatusColumns(db)).not.toThrow();

      const columns = (db.prepare("PRAGMA table_info(documents)").all() as { name: string }[]).map((c) => c.name);
      expect(columns).toEqual([
        "id",
        "name",
        "chunk_count",
        "file_size",
        "uploaded_at",
        "stored_file_name",
        "content_hash",
        "status",
        "error_message",
      ]);
    });
  });

  describe("seedDefaultUsers", () => {
    it("should seed admin and employee accounts when the users table is empty", async () => {
      process.env.ADMIN_USERNAME = "admin";
      process.env.ADMIN_PASSWORD = "admin-pass";
      process.env.EMPLOYEE_USERNAME = "employee";
      process.env.EMPLOYEE_PASSWORD = "employee-pass";
      const { db, seedDefaultUsers } = await import("../../src/lib/db");

      seedDefaultUsers();

      const users = db.prepare("SELECT username, role FROM users ORDER BY username").all();
      expect(users).toEqual([
        { username: "admin", role: "admin" },
        { username: "employee", role: "employee" },
      ]);
    });

    it("should hash the password instead of storing it in plaintext", async () => {
      process.env.ADMIN_USERNAME = "admin";
      process.env.ADMIN_PASSWORD = "super-secret";
      const { db, seedDefaultUsers } = await import("../../src/lib/db");

      seedDefaultUsers();

      const user = db.prepare("SELECT password_hash FROM users WHERE username = ?").get("admin") as {
        password_hash: string;
      };
      expect(user.password_hash).not.toBe("super-secret");
      expect(bcrypt.compareSync("super-secret", user.password_hash)).toBe(true);
    });

    it("should not seed the admin account when ADMIN_USERNAME is missing", async () => {
      process.env.ADMIN_PASSWORD = "admin-pass";
      const { db, seedDefaultUsers } = await import("../../src/lib/db");

      seedDefaultUsers();

      expect(db.prepare("SELECT username FROM users").all()).toEqual([]);
    });

    it("should not seed the admin account when ADMIN_PASSWORD is missing", async () => {
      process.env.ADMIN_USERNAME = "admin";
      const { db, seedDefaultUsers } = await import("../../src/lib/db");

      seedDefaultUsers();

      expect(db.prepare("SELECT username FROM users").all()).toEqual([]);
    });

    it("should not seed the employee account when its env vars are missing", async () => {
      process.env.ADMIN_USERNAME = "admin";
      process.env.ADMIN_PASSWORD = "admin-pass";
      const { db, seedDefaultUsers } = await import("../../src/lib/db");

      seedDefaultUsers();

      expect(db.prepare("SELECT username FROM users").all()).toEqual([{ username: "admin" }]);
    });

    it("should not seed any accounts when neither pair of env vars is fully set", async () => {
      process.env.ADMIN_USERNAME = "admin";
      process.env.EMPLOYEE_PASSWORD = "employee-pass";
      const { db, seedDefaultUsers } = await import("../../src/lib/db");

      seedDefaultUsers();

      expect(db.prepare("SELECT username FROM users").all()).toEqual([]);
    });

    it("should be a no-op when the users table already has rows", async () => {
      process.env.ADMIN_USERNAME = "admin";
      process.env.ADMIN_PASSWORD = "admin-pass";
      const { db, seedDefaultUsers } = await import("../../src/lib/db");
      db.prepare("INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)").run(
        "existing-user",
        "hash",
        "employee"
      );

      seedDefaultUsers();

      expect(db.prepare("SELECT username FROM users").all()).toEqual([{ username: "existing-user" }]);
    });

    it("should not create a duplicate account when ADMIN_USERNAME and EMPLOYEE_USERNAME collide", async () => {
      process.env.ADMIN_USERNAME = "shared";
      process.env.ADMIN_PASSWORD = "admin-pass";
      process.env.EMPLOYEE_USERNAME = "shared";
      process.env.EMPLOYEE_PASSWORD = "employee-pass";
      const { db, seedDefaultUsers } = await import("../../src/lib/db");

      seedDefaultUsers();

      expect(db.prepare("SELECT username, role FROM users").all()).toEqual([{ username: "shared", role: "admin" }]);
    });
  });
});
