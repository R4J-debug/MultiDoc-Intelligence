import { afterAll, beforeAll, describe, expect, it } from "vitest";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { SourceDocument } from "./document-processing.js";
import type { Finding } from "./types.js";

let databaseModule: typeof import("./database.js");
let temporaryDirectory: string;

beforeAll(async () => {
  temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "workbench-db-test-"));
  process.env.DATABASE_PATH = path.join(temporaryDirectory, "test.sqlite");
  databaseModule = await import("./database.js");
});

afterAll(() => {
  databaseModule.database.close();
  fs.rmSync(temporaryDirectory, { recursive: true, force: true });
  delete process.env.DATABASE_PATH;
});

describe("SQLite analysis persistence", () => {
  it("stores analysis documents, separate findings, and citations", () => {
    const document: SourceDocument = {
      id: crypto.randomUUID(),
      filename: "synthetic.txt",
      mediaType: "text/plain",
      extractedText: "Sample amount: 42 units."
    };
    const finding: Finding = {
      id: crypto.randomUUID(),
      type: "fact",
      category: "extracted",
      title: "Sample amount",
      detail: "The document reports 42 units.",
      citations: [{
        documentId: document.id,
        filename: document.filename,
        quote: "Sample amount: 42 units."
      }]
    };
    const analysisId = crypto.randomUUID();

    databaseModule.saveAnalysis({
      analysisId,
      prompt: "Extract the amount.",
      model: "test-model",
      documents: [document],
      findings: [finding]
    });

    const saved = databaseModule.getAnalysis(analysisId);
    expect(saved?.documents).toHaveLength(1);
    expect(saved?.findings[0].category).toBe("extracted");
    expect(saved?.findings[0].citations[0].quote).toBe("Sample amount: 42 units.");
  });
});
