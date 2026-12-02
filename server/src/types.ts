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
