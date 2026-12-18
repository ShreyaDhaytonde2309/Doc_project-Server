import { OpenAIEmbeddings } from "@langchain/openai";

import { EMBEDDING_BATCH_SIZE } from "../constants/limits";
import { EMBEDDING_MODEL } from "../constants/models";

export const embeddings = new OpenAIEmbeddings({
  apiKey: process.env.OPENAI_API_KEY,
  model: EMBEDDING_MODEL,
  batchSize: EMBEDDING_BATCH_SIZE,
});
