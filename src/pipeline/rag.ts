import { ChatOpenAI } from "@langchain/openai";

import type { ChatAnswer, Citation, QueryResponseBody } from "../types";

import { HTTP_STATUS } from "../constants/httpStatus";
import { CHAT_MODEL } from "../constants/models";
import { CHAT_SYSTEM_MESSAGE, NO_CONFIDENT_ANSWER_MESSAGE } from "../constants/prompts";
import { QA_RESPONSE_FORMAT } from "../constants/responseSchemas";

import { AppError } from "../lib/errors";
import { buildPrompt } from "../lib/prompts";

import { searchChunks } from "./vectorstore";

const baseModel = new ChatOpenAI({
  apiKey: process.env.OPENAI_API_KEY,
  model: CHAT_MODEL,
  temperature: 0,
});

const model = baseModel.withConfig({ response_format: QA_RESPONSE_FORMAT });

function completeChat(prompt: string) {
  return model.invoke([
    { role: "system", content: CHAT_SYSTEM_MESSAGE },
    { role: "user", content: prompt },
  ]);
}

function messageText(content: unknown): string {
  return typeof content === "string" ? content : "";
}

async function requestCompletion(prompt: string) {
  try {
    return await completeChat(prompt);
  } catch (error) {
    throw new AppError(HTTP_STATUS.SERVICE_UNAVAILABLE, "The assistant is temporarily unavailable. Please try again shortly.");
  }
}

async function getRawAnswer(prompt: string): Promise<string | null> {
  let response = await requestCompletion(prompt);

  if (response.response_metadata?.finish_reason === "content_filter") {
    return null;
  }

  let raw = messageText(response.content);

  if (!raw || raw.trim() === "") {
    try {
      response = await completeChat(prompt);
      raw = messageText(response.content);
    } catch (error) {
      console.error("Retry after empty response failed:", error);
    }
  }

  if (!raw || raw.trim() === "") {
    throw new AppError(HTTP_STATUS.BAD_GATEWAY, "The assistant returned an empty response. Please try again.");
  }

  return raw;
}

function parseAnswer(raw: string): ChatAnswer {
  let parsed: ChatAnswer;

  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new AppError(HTTP_STATUS.BAD_GATEWAY, "The assistant returned an unexpected response. Please try again.");
  }

  if (!parsed.answer || parsed.answer.trim() === "") {
    throw new AppError(HTTP_STATUS.BAD_GATEWAY, "The assistant returned an empty response. Please try again.");
  }

  return parsed;
}

const SIMILARITY_CEILING = 0.65;

function distanceToPercent(distance: number): number {
  const cosineSimilarity = 1 - distance / 2;
  const percent = (cosineSimilarity / SIMILARITY_CEILING) * 100;
  return Math.max(0, Math.min(100, Math.round(percent)));
}

function buildCitations(
  usedContext: boolean,
  usedExcerpts: number[],
  documents: string[],
  metadatas: Record<string, any>[],
  distances: number[]
): Citation[] {
  if (!usedContext || documents.length === 0) {
    return [];
  }

  const seenDocuments = new Set<string>();
  const citations: Citation[] = [];

  for (const index of usedExcerpts) {
    if (!Number.isInteger(index) || index < 0 || index >= documents.length) continue;

    const name = metadatas[index]?.document;
    if (!name || seenDocuments.has(name)) continue;
    seenDocuments.add(name);

    citations.push({
      document: name,
      page: metadatas[index].page ?? null,
      heading: metadatas[index].heading ?? null,
      text: documents[index],
      matchPercent: distanceToPercent(distances[index]),
    });
  }

  return citations.sort((a, b) => b.matchPercent - a.matchPercent);
}

export async function askQuestion(question: string): Promise<QueryResponseBody> {
  if (!question || question.trim() === "") {
    throw new Error("question is required.");
  }

  const results = await searchChunks(question);

  if (results.empty) {
    return {
      answer: "No documents have been uploaded yet.",
      citations: [],
    };
  }

  const documents = (results.documents[0] || []) as string[];
  const metadatas = (results.metadatas[0] || []) as Record<string, any>[];
  const distances = (results.distances[0] || []) as number[];

  const prompt = buildPrompt(question, documents, metadatas);
  const raw = await getRawAnswer(prompt);

  if (raw === null) {
    return {
      answer: "This question couldn't be answered due to content restrictions. Please try rephrasing it.",
      citations: [],
    };
  }

  const { answer, usedContext, usedExcerpts } = parseAnswer(raw);

  if (!usedContext) {
    return { answer, citations: [] };
  }

  const citations = buildCitations(usedContext, usedExcerpts ?? [], documents, metadatas, distances);

  if (citations.length === 0) {
    return {
      answer: NO_CONFIDENT_ANSWER_MESSAGE,
      citations: [],
    };
  }

  return { answer, citations };
}
