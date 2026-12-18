import "dotenv/config";

import { validateEnv } from "./src/lib/validateEnv";
validateEnv();

import express from "express";

import corsMiddleware from "./src/middleware/cors";
import errorHandler from "./src/middleware/errorHandler";

process.on("uncaughtException", (error) => {
  console.error("Uncaught exception:", error);
});

process.on("unhandledRejection", (reason) => {
  console.error("Unhandled promise rejection:", reason);
});

const app = express();

const PORT = process.env.PORT;

app.use(corsMiddleware);
app.use(express.json());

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
