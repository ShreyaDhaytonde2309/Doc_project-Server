import bcrypt from "bcryptjs";
import Database, { type Database as DatabaseInstance } from "better-sqlite3";
import fs from "fs";
import path from "path";

import { ROLES } from "../constants/roles";
import { CREATE_TABLES_SQL } from "../constants/sqlSchema";

const STORAGE_DIR = path.join(__dirname, "../../storage");
const DB_PATH = path.join(STORAGE_DIR, "app.db");

fs.mkdirSync(STORAGE_DIR, { recursive: true });

export function migrateDocumentsTable(database: DatabaseInstance): void {
  const tableExists = database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'documents'").get();
  if (!tableExists) return;

  const columns = (database.prepare("PRAGMA table_info(documents)").all() as { name: string }[]).map((column) => column.name);
  if (columns.includes("id")) return;

  database.exec(`
    ALTER TABLE documents RENAME TO documents_old;

    CREATE TABLE documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      chunk_count INTEGER NOT NULL,
      file_size INTEGER NOT NULL,
      uploaded_at TEXT NOT NULL,
      stored_file_name TEXT NOT NULL,
      content_hash TEXT NOT NULL
    );

    INSERT INTO documents (name, chunk_count, file_size, uploaded_at, stored_file_name, content_hash)
      SELECT name, chunk_count, file_size, uploaded_at, stored_file_name, '' FROM documents_old;

    DROP TABLE documents_old;
  `);
}

export function addDocumentStatusColumns(database: DatabaseInstance): void {
  const tableExists = database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'documents'").get();
  if (!tableExists) return;

  const columns = (database.prepare("PRAGMA table_info(documents)").all() as { name: string }[]).map((column) => column.name);

  if (!columns.includes("status")) {
    database.exec("ALTER TABLE documents ADD COLUMN status TEXT NOT NULL DEFAULT 'pending'");
    database.exec("UPDATE documents SET status = 'processed' WHERE stored_file_name != ''");
  }

  if (!columns.includes("error_message")) {
    database.exec("ALTER TABLE documents ADD COLUMN error_message TEXT");
  }
}

export const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");

migrateDocumentsTable(db);
db.exec(CREATE_TABLES_SQL);
addDocumentStatusColumns(db);

function seedAccount(username: string | undefined, password: string | undefined, role: string): void {
  if (!username || !password) return;

  const existing = db.prepare("SELECT id FROM users WHERE username = ?").get(username);
  if (existing) return;

  const passwordHash = bcrypt.hashSync(password, 10);
  db.prepare("INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)").run(username, passwordHash, role);
}

export function seedDefaultUsers(): void {
  const userCount = (db.prepare("SELECT COUNT(*) as count FROM users").get() as { count: number }).count;
  if (userCount > 0) return;

  seedAccount(process.env.ADMIN_USERNAME, process.env.ADMIN_PASSWORD, ROLES.ADMIN);
  seedAccount(process.env.EMPLOYEE_USERNAME, process.env.EMPLOYEE_PASSWORD, ROLES.EMPLOYEE);
}
