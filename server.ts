import "dotenv/config";

import { validateEnv } from "./src/lib/validateEnv";
validateEnv();

import cookieParser from "cookie-parser";
import express from "express";

import { seedDefaultUsers } from "./src/lib/db";

import { requireAdmin, requireAuth } from "./src/middleware/auth";
import corsMiddleware from "./src/middleware/cors";
import errorHandler from "./src/middleware/errorHandler";

import authRoute from "./src/routes/auth.route";
import documentsRoute from "./src/routes/documents.route";
import ingestRoute from "./src/routes/ingest.route";
import queryRoute from "./src/routes/query.route";

process.on("uncaughtException", (error) => {
  console.error("Uncaught exception:", error);
});

process.on("unhandledRejection", (reason) => {
  console.error("Unhandled promise rejection:", reason);
});

seedDefaultUsers();

const app = express();

const PORT = process.env.PORT;

app.use(corsMiddleware);
app.use(express.json());
app.use(cookieParser());

app.use("/api/auth", authRoute);
app.use("/api/documents", requireAuth, documentsRoute);
app.use("/api/query", requireAuth, queryRoute);
app.use("/api/ingest", requireAuth, requireAdmin, ingestRoute);

app.get("/", (req, res) => {
  res.json({
    message: "RAG Document Q&A Assistant API is running.",
  });
});

app.use(errorHandler);

const server = app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});

server.on("error", (error: NodeJS.ErrnoException) => {
  if (error.code === "EADDRINUSE") {
    console.error(`Port ${PORT} is already in use. Stop the process using it or set a different PORT in your .env file.`);
  } else {
    console.error("Failed to start server:", error.message);
  }
  process.exit(1);
});
