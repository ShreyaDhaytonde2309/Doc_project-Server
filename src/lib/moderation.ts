import OpenAI from "openai";

import { HTTP_STATUS } from "../constants/httpStatus";
import { MODERATION_BATCH_SIZE } from "../constants/limits";
import { MODERATION_MODEL } from "../constants/models";

import { AppError } from "./errors";

const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

function flaggedCategories(categories: OpenAI.Moderation["categories"]): string[] {
  return Object.entries(categories)
    .filter(([, flagged]) => flagged)
    .map(([category]) => category);
}

export async function assertSafeContent(texts: string[]): Promise<void> {
  const nonEmptyTexts = texts.filter((text) => text.trim().length > 0);
  if (nonEmptyTexts.length === 0) return;

  for (let start = 0; start < nonEmptyTexts.length; start += MODERATION_BATCH_SIZE) {
    const batch = nonEmptyTexts.slice(start, start + MODERATION_BATCH_SIZE);

    let response;
    try {
      response = await client.moderations.create({ model: MODERATION_MODEL, input: batch });
    } catch (error) {
      console.error("Content moderation check failed:", error);
      throw new AppError(HTTP_STATUS.SERVICE_UNAVAILABLE, "Content safety check is temporarily unavailable. Please try again shortly.");
    }

    const flaggedResult = response.results.find((result) => result.flagged);

    if (flaggedResult) {
      const categories = flaggedCategories(flaggedResult.categories);
      throw new AppError(
        HTTP_STATUS.BAD_REQUEST,
        `This document was rejected because it contains content flagged for: ${categories.join(", ")}.`
      );
    }
  }
}
