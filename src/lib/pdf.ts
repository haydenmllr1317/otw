import { PDFDocument } from "pdf-lib";
import { InputError } from "./validation.ts";
export const DEFAULT_MAX_PDF_BYTES = 20 * 1024 * 1024;
export function maxPdfBytes() {
  const mb = Number(process.env.MAX_PDF_MB ?? 20);
  if (!Number.isFinite(mb) || mb <= 0 || mb > 20)
    throw new Error(
      "MAX_PDF_MB must be in (0,20]. Raise the database and bucket limits explicitly before permitting larger files.",
    );
  return Math.floor(mb * 1024 * 1024);
}
export function uploadMetadata(
  name: unknown,
  type: unknown,
  size: unknown,
  maximum = DEFAULT_MAX_PDF_BYTES,
) {
  if (
    typeof name !== "string" ||
    !/\.pdf$/i.test(name) ||
    type !== "application/pdf"
  )
    throw new InputError("Choose a PDF file.");
  if (
    typeof size !== "number" ||
    !Number.isSafeInteger(size) ||
    size < 1 ||
    size > maximum
  )
    throw new InputError(
      `The PDF must be no larger than ${maximum / 1024 / 1024} MB.`,
    );
  return size;
}
export async function validatePdf(
  bytes: Uint8Array,
  expected: number,
  maximum = DEFAULT_MAX_PDF_BYTES,
) {
  if (bytes.length !== expected || bytes.length > maximum || bytes.length === 0)
    throw new InputError(
      "The uploaded PDF size does not match or exceeds the limit.",
    );
  if (!/^%PDF-\d\.\d/.test(new TextDecoder().decode(bytes.subarray(0, 8))))
    throw new InputError("This file is not a PDF.");
  try {
    const pdf = await PDFDocument.load(bytes, {
      ignoreEncryption: false,
      updateMetadata: false,
      throwOnInvalidObject: true,
    });
    if (pdf.getPageCount() < 1) throw new Error("No pages");
  } catch {
    throw new InputError(
      "The PDF is damaged, encrypted, or contains no readable pages.",
    );
  }
}
