export const QA_RESPONSE_FORMAT = {
  type: "json_schema",
  json_schema: {
    name: "qa_response",
    schema: {
      type: "object",
      properties: {
        answer: { type: "string" },
        usedContext: { type: "boolean" },
        usedExcerpts: { type: "array", items: { type: "integer" } },
      },
      required: ["answer", "usedContext", "usedExcerpts"],
      additionalProperties: false,
    },
    strict: true,
  },
} as const;
