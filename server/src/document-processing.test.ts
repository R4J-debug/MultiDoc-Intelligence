import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { citationQuoteExists, extractDocument } from "./document-processing.js";
import type { SourceDocument } from "./document-processing.js";

function file(filename: string, mimetype: string, content: string | Buffer): Express.Multer.File {
  const buffer = Buffer.isBuffer(content) ? content : Buffer.from(content);
  return {
    fieldname: "documents",
    originalname: filename,
    encoding: "7bit",
    mimetype,
    size: buffer.length,
    buffer
  } as Express.Multer.File;
}

describe("document validation and citations", () => {
  it("extracts UTF-8 TXT after checking extension, MIME, and text content", async () => {
    const document = await extractDocument(file("report.txt", "text/plain", "Revenue is 120."));
    expect(document.extractedText).toBe("Revenue is 120.");
    expect(document.mediaType).toBe("text/plain");
  });

  it.each([
    ["vendor-due-diligence-report.pdf", "DEMO-TECH-221", "$845,000"],
    ["vendor-supporting-schedule.pdf", "DEMO-TECH-212", "$854,000"]
  ])("extracts text and synthetic facts from PDF sample %s", async (filename, licence, revenue) => {
    const buffer = fs.readFileSync(path.resolve("samples", filename));
    const document = await extractDocument(file(filename, "application/pdf", buffer));
    expect(document.mediaType).toBe("application/pdf");
    expect(document.extractedText).toContain(licence);
    expect(document.extractedText).toContain(revenue);
  });

  it("rejects a PDF extension with non-PDF bytes", async () => {
    await expect(extractDocument(file("report.pdf", "application/pdf", "not a pdf")))
      .rejects.toThrow(/signature do not match/);
  });

  it("rejects a mismatched extension and MIME type", async () => {
    await expect(extractDocument(file("report.txt", "application/pdf", "Revenue is 120.")))
      .rejects.toThrow(/extension and MIME type do not match/);
  });

  it("accepts only citations that quote extracted text", () => {
    const document: SourceDocument = {
      id: "doc-1",
      filename: "report.txt",
      mediaType: "text/plain",
      extractedText: "Revenue is 120 million dollars."
    };
    expect(citationQuoteExists(document, "Revenue is 120 million")).toBe(true);
    expect(citationQuoteExists(document, "Revenue is 999 million")).toBe(false);
  });
});
