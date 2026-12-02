export type DocumentInput = {
  id: string;
  filename: string;
  mediaType: "text/plain" | "application/pdf";
  characterCount: number;
};

export type Citation = {
  documentId: string;
  filename: string;
  quote: string;
};

export type Finding = {
  id: string;
  type: "fact" | "summary" | "comparison" | "discrepancy" | "missing";
  category: "extracted" | "interpretation";
  title: string;
  detail: string;
  citations: Citation[];
};

export type AnalysisResponse = {
  analysisId: string;
  documents: DocumentInput[];
  prompt: string;
  findings: Finding[];
};
