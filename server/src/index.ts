import "dotenv/config";
import express, { NextFunction, Request, Response } from "express";
import multer from "multer";
import crypto from "node:crypto";
import path from "node:path";
import { z } from "zod";
import { database, getAnalysis, saveAnalysis } from "./database.js";
import {
  MAX_FILES,
  MAX_FILE_BYTES,
  MAX_TOTAL_BYTES,
  MAX_TOTAL_CHARS,
  DocumentInputError,
  extractDocument
} from "./document-processing.js";
import { analyseWithGemini, GeminiError, geminiModel } from "./gemini.js";

class InputError extends Error {}

const app = express();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    files: MAX_FILES,
    fileSize: MAX_FILE_BYTES,
    fields: 1,
    fieldSize: 10 * 1024,
    parts: MAX_FILES + 1
  }
});
const analysisSchema = z.object({
  prompt: z.string().trim().min(3).max(5000)
});

app.get("/api/analyses/:id", (request, response) => {
  const analysis = getAnalysis(request.params.id);
  if (!analysis) {
    response.status(404).json({ error: "Analysis not found." });
    return;
  }
  response.json(analysis);
});

app.post("/api/analyse", upload.array("documents", MAX_FILES), async (request, response, next) => {
  try {
    const parsedPrompt = analysisSchema.safeParse(request.body);
    if (!parsedPrompt.success) throw new InputError("Enter an analysis instruction between 3 and 5,000 characters.");

    const files = request.files as Express.Multer.File[] | undefined;
    if (!files?.length) throw new InputError("Upload at least one PDF or TXT document.");
    const totalBytes = files.reduce((total, file) => total + file.size, 0);
    if (totalBytes > MAX_TOTAL_BYTES) {
      throw new InputError(`The combined upload exceeds the ${MAX_TOTAL_BYTES / (1024 * 1024)} MB total limit.`);
    }

    const documents = await Promise.all(files.map(extractDocument));
    const totalCharacters = documents.reduce((total, document) => total + document.extractedText.length, 0);
    if (totalCharacters > MAX_TOTAL_CHARS) {
      throw new InputError(`Combined extracted text exceeds ${MAX_TOTAL_CHARS.toLocaleString()} characters.`);
    }

    const findings = await analyseWithGemini(documents, parsedPrompt.data.prompt);
    const analysisId = crypto.randomUUID();
    saveAnalysis({
      analysisId,
      prompt: parsedPrompt.data.prompt,
      model: geminiModel,
      documents,
      findings
    });

    response.json({
      analysisId,
      prompt: parsedPrompt.data.prompt,
      documents: documents.map((document) => ({
        id: document.id,
        filename: document.filename,
        mediaType: document.mediaType,
        characterCount: document.extractedText.length
      })),
      findings
    });
  } catch (error) {
    next(error);
  }
});

app.use(express.static(path.resolve("dist")));

app.use((error: unknown, _request: Request, response: Response, _next: NextFunction) => {
  if (error instanceof multer.MulterError) {
    response.status(400).json({
      error: error.code === "LIMIT_FILE_SIZE"
        ? `A file exceeds the ${MAX_FILE_BYTES / (1024 * 1024)} MB per-file limit.`
        : error.code === "LIMIT_FILE_COUNT"
          ? `Upload no more than ${MAX_FILES} files.`
          : `Upload error: ${error.message}`
    });
    return;
  }
  if (error instanceof InputError) {
    response.status(400).json({ error: error.message });
    return;
  }
  if (error instanceof GeminiError) {
    response.status(502).json({ error: error.message });
    return;
  }
  if (error instanceof DocumentInputError) {
    response.status(400).json({ error: error.message });
    return;
  }
  console.error("Request failed", error);
  response.status(500).json({ error: "The server could not complete this request." });
});

const port = Number(process.env.PORT || 3001);
const server = app.listen(port, () => {
  console.log(`API listening on http://127.0.0.1:${port}`);
});

function closeDatabase() {
  server.close(() => {
    database.close();
    process.exit(0);
  });
}
process.on("SIGINT", closeDatabase);
process.on("SIGTERM", closeDatabase);
