export interface ChatAnswer {
  answer: string;
  usedContext: boolean;
  usedExcerpts: number[];
}

export interface Citation {
  document: string;
  page: number | string | null;
  heading: string | null;
  text: string;
  matchPercent: number;
}

export interface QueryRequestBody {
  question: string;
}

export interface QueryResponseBody {
  answer: string;
  citations: Citation[];
}
