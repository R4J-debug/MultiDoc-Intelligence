import crypto from "node:crypto";
import path from "node:path";
import { PDFParse } from "pdf-parse";

export const MAX_FILES = 5;
export const MAX_FILE_BYTES = 4 * 1024 * 1024;
export const MAX_TOTAL_BYTES = 16 * 1024 * 1024;
export const MAX_DOCUMENT_CHARS = 40_000;
export const MAX_TOTAL_CHARS = 100_000;

export type SourceDocument = {
  id: string;
  filename: string;
  mediaType: "text/plain" | "application/pdf";
  extractedText: string;
};

export class DocumentInputError extends Error {}

function normalizedName(filename: string) {
  return path.basename(filename.replace(/\\/g, "/"));
}

export async function extractDocument(
  file: Express.Multer.File
): Promise<SourceDocument> {
  const filename = normalizedName(file.originalname);
  const extension = path.extname(filename).toLowerCase();
  const declaredMime = file.mimetype.toLowerCase();
  if (!filename || ![".pdf", ".txt"].includes(extension)) {
    throw new DocumentInputError(`Unsupported file extension for "${filename || "upload"}". Use PDF or TXT.`);
  }
  if (!["application/pdf", "text/plain", "application/octet-stream"].includes(declaredMime)) {
    throw new DocumentInputError(`Unsupported MIME type "${declaredMime}" for "${filename}".`);
  }

  let mediaType: SourceDocument["mediaType"];
  let extractedText: string;
  if (extension === ".pdf") {
    if (declaredMime === "text/plain" || !file.buffer.subarray(0, 5).equals(Buffer.from("%PDF-"))) {
      throw new DocumentInputError(`The PDF extension, MIME type, and file signature do not match for "${filename}".`);
    }
    mediaType = "application/pdf";
    const parser = new PDFParse({ data: file.buffer });
    try {
      const parsed = await parser.getText();
      extractedText = parsed.text.trim();
    } catch {
      throw new DocumentInputError(`The PDF "${filename}" is invalid or unreadable.`);
    } finally {
      await parser.destroy();
    }
  } else {
    if (declaredMime === "application/pdf") {
      throw new DocumentInputError(`The TXT extension and MIME type do not match for "${filename}".`);
    }
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(file.buffer);
    } catch {
      throw new DocumentInputError(`The TXT file "${filename}" is not valid UTF-8 text.`);
    }
    if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(text)) {
      throw new DocumentInputError(`The TXT file "${filename}" contains binary or unsupported content.`);
    }
    mediaType = "text/plain";
    extractedText = text.trim();
  }

  if (!extractedText) {
    throw new DocumentInputError(`No readable text was found in "${filename}".`);
  }
  if (extractedText.length > MAX_DOCUMENT_CHARS) {
    throw new DocumentInputError(`"${filename}" exceeds the ${MAX_DOCUMENT_CHARS.toLocaleString()} character extraction limit.`);
  }

  return {
    id: crypto.randomUUID(),
    filename,
    mediaType,
    extractedText
  };
}

export function citationQuoteExists(document: SourceDocument, quote: string) {
  const normalize = (value: string) => value.replace(/\s+/g, " ").trim().toLocaleLowerCase();
  return quote.trim().length >= 8 && normalize(document.extractedText).includes(normalize(quote));
}
