import { FormEvent, useState } from "react";
import type { AnalysisResponse } from "./types";

const MAX_FILES = 5;
const MAX_FILE_BYTES = 4 * 1024 * 1024;
const MAX_TOTAL_BYTES = 16 * 1024 * 1024;

export function App() {
  const [files, setFiles] = useState<File[]>([]);
  const [prompt, setPrompt] = useState(
    "Compare the documents, identify discrepancies and list missing information."
  );
  const [result, setResult] = useState<AnalysisResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  function chooseFiles(selectedFiles: File[]) {
    setError("");
    if (selectedFiles.length > MAX_FILES) {
      setFiles([]);
      setError(`Choose no more than ${MAX_FILES} documents.`);
      return;
    }
    const invalid = selectedFiles.find((file) => {
      const extension = file.name.toLowerCase().split(".").pop();
      const expectedMime = extension === "pdf" ? "application/pdf" : "text/plain";
      const mimeMatches = file.type === expectedMime || file.type === "application/octet-stream" || file.type === "";
      return !["pdf", "txt"].includes(extension || "") || !mimeMatches || file.size > MAX_FILE_BYTES;
    });
    if (invalid) {
      setFiles([]);
      setError(`"${invalid.name}" must be a PDF or TXT file no larger than 4 MB.`);
      return;
    }
    const totalBytes = selectedFiles.reduce((sum, file) => sum + file.size, 0);
    if (totalBytes > MAX_TOTAL_BYTES) {
      setFiles([]);
      setError("The combined upload must be no larger than 16 MB.");
      return;
    }
    setFiles(selectedFiles);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setResult(null);
    if (!files.length) {
      setError("Please select at least one PDF or TXT document.");
      return;
    }

    const form = new FormData();
    form.append("prompt", prompt);
    files.forEach((file) => form.append("documents", file));
    setLoading(true);
    try {
      const response = await fetch("/api/analyse", { method: "POST", body: form });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Analysis failed.");
      setResult(body);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Analysis failed.");
    } finally {
      setLoading(false);
    }
  }

  async function copyResult() {
    if (!result) return;
    await navigator.clipboard.writeText(JSON.stringify(result, null, 2));
  }

  async function exportPdf() {
    if (!result) return;

    const { jsPDF } = await import("jspdf");
    const pdf = new jsPDF({ format: "a4", unit: "mm" });
    const margin = 18;
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const contentWidth = pageWidth - margin * 2;
    let y = margin;

    function addText(text: string, size: number, bold = false, color: [number, number, number] = [24, 32, 47]) {
      pdf.setFont("helvetica", bold ? "bold" : "normal");
      pdf.setFontSize(size);
      pdf.setTextColor(...color);
      const lines = pdf.splitTextToSize(text, contentWidth) as string[];
      const lineHeight = size * 0.48;
      for (const line of lines) {
        if (y + lineHeight > pageHeight - margin - 8) {
          pdf.addPage();
          y = margin;
        }
        pdf.text(line, margin, y);
        y += lineHeight;
      }
    }

    function addGap(size = 3) {
      y += size;
    }

    addText("Document Intelligence Workbench", 10, true, [49, 87, 213]);
    addText("Analysis report", 20, true);
    addText(`Analysis ID: ${result.analysisId}`, 9, false, [100, 116, 139]);
    addGap(5);
    addText("Instruction", 12, true);
    addText(result.prompt, 10);
    addGap(4);
    addText("Documents", 12, true);
    for (const document of result.documents) {
      addText(`- ${document.filename} (${document.mediaType}, ${document.characterCount} characters)`, 10);
    }

    addGap(5);
    addText("Findings", 14, true);
    for (const finding of result.findings) {
      addGap(3);
      addText(`${finding.type.toUpperCase()} | ${finding.category.toUpperCase()}`, 9, true, [49, 87, 213]);
      addText(finding.title, 12, true);
      addText(finding.detail, 10);
      addText("Evidence citations", 9, true);
      for (const citation of finding.citations) {
        addText(`${citation.filename}: "${citation.quote}"`, 9, false, [71, 85, 105]);
      }
    }

    const pageCount = pdf.getNumberOfPages();
    for (let page = 1; page <= pageCount; page += 1) {
      pdf.setPage(page);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(8);
      pdf.setTextColor(100, 116, 139);
      pdf.text(`Page ${page} of ${pageCount}`, pageWidth - margin, pageHeight - 8, { align: "right" });
    }

    pdf.save(`document-analysis-${result.analysisId.slice(0, 8)}.pdf`);
  }

  return (
    <main className="shell">
      <header>
        <p className="eyebrow">Multi-document intelligence</p>
        <h1>Document Workbench</h1>
      </header>

      <section className="workspace">
        <form onSubmit={submit}>
          <label>
            Documents
            <input
              type="file"
              accept=".pdf,.txt,application/pdf,text/plain"
              multiple
              onChange={(event) => chooseFiles(Array.from(event.target.files || []))}
            />
          </label>
          <p className="helper">PDF or TXT · Up to 5 files · 4 MB each · 16 MB total</p>
          <div className="file-list">
            {files.map((file) => (
              <span key={`${file.name}-${file.size}`}>{file.name}</span>
            ))}
          </div>

          <label>
            Analysis instruction
            <textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} />
          </label>
          {error && <p className="error">{error}</p>}
          <button type="submit" disabled={loading}>
            {loading ? "Analysing..." : "Analyse documents"}
          </button>
        </form>

        {result && (
          <section className="results">
            <div className="results-heading">
              <h2>Analysis</h2>
              <div className="results-actions">
                <button type="button" className="secondary" onClick={copyResult}>
                  Copy JSON
                </button>
                <button type="button" onClick={exportPdf}>
                  Export PDF
                </button>
              </div>
            </div>

            {result.findings.map((finding) => (
              <article className="finding" key={finding.id}>
                <div className="finding-meta">
                  <span>{finding.type}</span>
                  <span className={finding.category}>{finding.category}</span>
                </div>
                <h3>{finding.title}</h3>
                <p>{finding.detail}</p>
                <div className="citations">
                  <strong>Evidence citations</strong>
                  {finding.citations.map((citation, index) => (
                    <blockquote key={`${citation.documentId}-${index}`}>
                      <span>{citation.filename}</span>
                      <q>{citation.quote}</q>
                    </blockquote>
                  ))}
                </div>
              </article>
            ))}
            <p className="run-id">Saved analysis: {result.analysisId}</p>
          </section>
        )}
      </section>
    </main>
  );
}
