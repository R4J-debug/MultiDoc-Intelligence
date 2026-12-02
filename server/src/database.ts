import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type { Finding } from "./types.js";
import type { SourceDocument } from "./document-processing.js";

const databasePath = path.resolve(process.env.DATABASE_PATH || "data/workbench.sqlite");
fs.mkdirSync(path.dirname(databasePath), { recursive: true });

export const database = new Database(databasePath);
database.pragma("journal_mode = WAL");
database.pragma("foreign_keys = ON");

database.exec(`
  CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY,
    filename TEXT NOT NULL,
    media_type TEXT NOT NULL CHECK (media_type IN ('text/plain', 'application/pdf')),
    extracted_text TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS analysis_runs (
    id TEXT PRIMARY KEY,
    prompt TEXT NOT NULL,
    model TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS analysis_documents (
    analysis_id TEXT NOT NULL REFERENCES analysis_runs(id) ON DELETE CASCADE,
    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    PRIMARY KEY (analysis_id, document_id)
  );
  CREATE TABLE IF NOT EXISTS findings (
    id TEXT PRIMARY KEY,
    analysis_id TEXT NOT NULL REFERENCES analysis_runs(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN ('fact', 'summary', 'comparison', 'discrepancy', 'missing')),
    category TEXT NOT NULL CHECK (category IN ('extracted', 'interpretation')),
    title TEXT NOT NULL,
    detail TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS citations (
    id TEXT PRIMARY KEY,
    finding_id TEXT NOT NULL REFERENCES findings(id) ON DELETE CASCADE,
    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    quote TEXT NOT NULL
  );
`);

type PersistAnalysisInput = {
  analysisId: string;
  prompt: string;
  model: string;
  documents: SourceDocument[];
  findings: Finding[];
};

export function saveAnalysis(input: PersistAnalysisInput) {
  const insertDocument = database.prepare(
    "INSERT INTO documents (id, filename, media_type, extracted_text) VALUES (?, ?, ?, ?)"
  );
  const insertRun = database.prepare(
    "INSERT INTO analysis_runs (id, prompt, model) VALUES (?, ?, ?)"
  );
  const linkDocument = database.prepare(
    "INSERT INTO analysis_documents (analysis_id, document_id) VALUES (?, ?)"
  );
  const insertFinding = database.prepare(
    "INSERT INTO findings (id, analysis_id, type, category, title, detail) VALUES (?, ?, ?, ?, ?, ?)"
  );
  const insertCitation = database.prepare(
    "INSERT INTO citations (id, finding_id, document_id, quote) VALUES (?, ?, ?, ?)"
  );

  database.transaction(() => {
    for (const document of input.documents) {
      insertDocument.run(document.id, document.filename, document.mediaType, document.extractedText);
    }
    insertRun.run(input.analysisId, input.prompt, input.model);
    for (const document of input.documents) linkDocument.run(input.analysisId, document.id);
    for (const finding of input.findings) {
      insertFinding.run(
        finding.id,
        input.analysisId,
        finding.type,
        finding.category,
        finding.title,
        finding.detail
      );
      for (const citation of finding.citations) {
        insertCitation.run(cryptoRandomId(), finding.id, citation.documentId, citation.quote);
      }
    }
  })();
}

function cryptoRandomId() {
  return crypto.randomUUID();
}

export function getAnalysis(analysisId: string) {
  const run = database.prepare(
    "SELECT id, prompt, model, created_at AS createdAt FROM analysis_runs WHERE id = ?"
  ).get(analysisId) as { id: string; prompt: string; model: string; createdAt: string } | undefined;
  if (!run) return undefined;

  const documents = database.prepare(`
    SELECT d.id, d.filename, d.media_type AS mediaType, length(d.extracted_text) AS characterCount
    FROM documents d JOIN analysis_documents ad ON ad.document_id = d.id
    WHERE ad.analysis_id = ? ORDER BY d.filename
  `).all(analysisId);
  const findings = database.prepare(`
    SELECT f.id, f.type, f.category, f.title, f.detail, c.document_id AS documentId,
      d.filename, c.quote
    FROM findings f
    LEFT JOIN citations c ON c.finding_id = f.id
    LEFT JOIN documents d ON d.id = c.document_id
    WHERE f.analysis_id = ? ORDER BY f.rowid, c.rowid
  `).all(analysisId) as Array<{
    id: string; type: Finding["type"]; category: Finding["category"]; title: string; detail: string;
    documentId: string | null; filename: string | null; quote: string | null;
  }>;
  const grouped = new Map<string, Finding>();
  for (const row of findings) {
    let finding = grouped.get(row.id);
    if (!finding) {
      finding = {
        id: row.id,
        type: row.type,
        category: row.category,
        title: row.title,
        detail: row.detail,
        citations: []
      };
      grouped.set(row.id, finding);
    }
    if (row.documentId && row.filename && row.quote) {
      finding.citations.push({
        documentId: row.documentId,
        filename: row.filename,
        quote: row.quote
      });
    }
  }
  return { ...run, documents, findings: Array.from(grouped.values()) };
}
