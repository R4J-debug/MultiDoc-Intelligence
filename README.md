# Multi-Document Intelligence Workbench

A React + TypeScript frontend and Express + TypeScript API for analyzing synthetic PDF/TXT document sets. Extracted evidence and Gemini interpretations are represented separately, and each finding must cite verified source text.

## Run locally

1. Install Node.js 20.19+.
2. Install dependencies: `npm install`.
3. Copy `.env.example` to `.env`, set `GEMINI_API_KEY` to your Google AI Studio API key, and leave `GEMINI_MODEL` set to `gemini-3.5-flash-lite` unless your project uses a different available model.
4. Start the frontend and API: `npm run dev`.
5. Open the Vite URL printed in the terminal (normally `http://127.0.0.1:5173`).

SQLite is created automatically at `data/workbench.sqlite`. Set `DATABASE_PATH` to change its location. Do not commit `.env` or the database file.

## Upload limits and formats

- PDF and UTF-8 TXT only.
- Up to 5 files per analysis.
- 4 MiB maximum per file and 16 MiB combined.
- 40,000 extracted characters per document and 100,000 combined.
- PDF files are checked for a PDF signature; extension and MIME must agree. TXT files must be valid UTF-8 and free of binary control characters.

The backend enforces these limits independently of frontend validation. Uploads are processed from memory and not retained as files on disk.

## Analysis behavior

Gemini receives separately labelled document IDs, names, and extracted text, plus the user instruction. Its structured response has two sections:

- **Extracted facts**: direct claims supported by exact quoted evidence.
- **Interpretations**: summaries, comparisons, discrepancies, or missing-information observations.

The server checks each citation's document ID and quoted passage against extracted source text. Findings without a valid citation are omitted. Citations show the original filename and exact quote. PDF citation page numbers are not currently available from the text-extraction pipeline.

Successful analysis runs, source text, findings, and citations are stored transactionally in SQLite. An analysis can be fetched with `GET /api/analyses/:id`.
The results panel can copy the structured JSON or download a separate PDF report containing the prompt, source document names, findings, and evidence citations.

## Architecture

- `src/`: React upload form and analysis/citation results.
- `server/src/document-processing.ts`: type, size-related content, and extraction validation.
- `server/src/gemini.ts`: Gemini structured generation and citation verification.
- `server/src/database.ts`: SQLite schema, persistence, and analysis retrieval.
- `server/src/index.ts`: Express API and request limits.
- `samples/`: fictional TXT and PDF records, including a vendor scenario with consistent fields, conflicting addresses/revenue, and missing employee data.

For a cross-format comparison, upload `vendor-onboarding-application.txt`, `vendor-financial-declaration.txt`, and both `vendor-*.pdf` sample records. Try: “Compare legal names, addresses, registration and licence IDs, revenue, employee counts, and liabilities. Report conflicts and missing information with citations.”

## Development checks

```bash
npm test
npm run build
```

## Assumptions and limitations

- The exercise includes fictional TXT and PDF examples; no customer, financial institution, or real banking data should be uploaded.
- PDFs must contain extractable text. Scanned/image-only PDFs require OCR and are rejected when no text can be extracted.
- Gemini output is AI-generated and may be incorrect. A citation proves only that the quoted text occurs in a source, not that an interpretation is correct.
- Citation matching normalizes whitespace and case; it does not yet report PDF page/line positions.
- This is a local exercise application without authentication, multi-tenant access control, encryption-at-rest configuration, background jobs, or retention management.
- An API key is required for analysis. Provider/network errors are returned rather than silently replaced by mock results.

## Candidate AI-tool disclosure

Before submitting, record the tools actually used and the decisions you personally made:

- AI development tools used: VS code - with co-pilot
- Architectural decisions made personally: I chose SQLite to keep relational storage simple to run locally. I selected Gemini for document analysis, with the API key supplied through environment configuration rather than hard-coded. I scoped uploads to PDF and TXT, and required findings to distinguish extracted facts from AI interpretations and include citations to their source documents. This keeps the results traceable and makes the analysis easier to verify.
- Implementation decisions made personally: I chose to validate files on the server, enforce upload limits, and extract each document separately so their sources remain distinct. I structured Gemini’s response into extracted facts and interpretations, then checked citations against the extracted text. I used SQLite transactions to save each analysis with its documents and findings, and added a PDF export so results can be reviewed and shared. I used AI assistance during implementation and reviewed the resulting design.



## Security considerations and productionisation

The app validates extensions, declared MIME types, PDF signatures, UTF-8 TXT content, upload sizes/counts, prompt lengths, and citations. It uses bounded in-memory uploads and parameterized SQLite statements. For production, add authentication and authorization, CSRF/origin controls, rate limits, malware scanning, encrypted storage, secrets management, retention/deletion policies, OCR in a sandbox, page-aware citations, audit logging, background jobs, and monitoring. Review data-handling terms before sending documents to an external LLM provider.
