import { describe, expect, it } from "vitest";
import { validateAndMapFindings } from "./gemini.js";
import type { SourceDocument } from "./document-processing.js";

const documents: SourceDocument[] = [{
  id: "doc-1",
  filename: "company.txt",
  mediaType: "text/plain",
  extractedText: "Annual revenue: $120 million."
}];

describe("Gemini finding validation", () => {
  it("keeps facts distinct from interpretations and verifies citations", () => {
    const findings = validateAndMapFindings({
      facts: [{
        title: "Revenue",
        detail: "The document reports revenue of $120 million.",
        citations: [{ documentId: "doc-1", quote: "Annual revenue: $120 million." }]
      }],
      interpretations: [{
        type: "discrepancy",
        title: "Revenue differs",
        detail: "The reports describe different revenue amounts.",
        citations: [{ documentId: "doc-1", quote: "Annual revenue: $120 million." }]
      }]
    }, documents);

    expect(findings.map(({ category }) => category)).toEqual(["extracted", "interpretation"]);
    expect(findings[0].type).toBe("fact");
    expect(findings[1].citations[0].filename).toBe("company.txt");
  });

  it("drops findings whose citations do not match a source", () => {
    const findings = validateAndMapFindings({
      facts: [{
        title: "Invented",
        detail: "Unsupported value.",
        citations: [{ documentId: "doc-1", quote: "Revenue is $999 million." }]
      }],
      interpretations: []
    }, documents);
    expect(findings).toEqual([]);
  });
});
