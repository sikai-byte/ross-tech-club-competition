import { PDFDocument } from "pdf-lib";
import { ROUND1_MAX_BYTES, ROUND1_MAX_PAGES } from "./model";

export async function inspectPaper(file: FormDataEntryValue | null) {
  if (!file || typeof file === "string" || file.type !== "application/pdf" ||
      file.size < 5 || file.size > ROUND1_MAX_BYTES || await file.slice(0, 5).text() !== "%PDF-") return null;
  try {
    const pdf = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false, throwOnInvalidObject: true });
    const pages = pdf.getPageCount();
    return pages >= 1 && pages <= ROUND1_MAX_PAGES ? { file, pages } : null;
  } catch {
    return null;
  }
}
